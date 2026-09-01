import { getMinuteKey, matchesCron, resolveCron } from '../shared/cron.js'
import { loadConfig } from '../shared/config.js'
import { sites } from '../sites/catalog.js'
import { watchReload } from '../shared/reload.js'

const ALARM_NAME = 'pt-scheduler'
const TASK_TTL = 10 * 60 * 1000
const DEV_RELOAD_KEY = 'devReloadPending'

function getAgentText(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(getAgentText).filter(Boolean).join('')
  if (typeof value !== 'object') return ''

  for (const key of ['delta', 'text', 'content', 'message', 'answer', 'output', 'data', 'result', 'event']) {
    const text = getAgentText(value[key])
    if (text) return text
  }
  return ''
}

function parseAgent(raw) {
  const source = String(raw || '').trim()
  if (!source) throw new Error('MoviePilot Agent 返回为空')

  if (!source.includes('data:')) {
    try {
      return getAgentText(JSON.parse(source)) || source
    } catch {
      return source
    }
  }

  const chunks = []
  for (const line of source.split(/\r?\n/)) {
    const data = line.trim()
    if (!data.startsWith('data:')) continue
    const payload = data.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      const text = getAgentText(JSON.parse(payload))
      if (text && chunks.at(-1) !== text) chunks.push(text)
    } catch {
      if (chunks.at(-1) !== payload) chunks.push(payload)
    }
  }
  return chunks.join('')
}

async function askAgent(siteId, imageUrl, prompt) {
  const config = await loadConfig()
  const mp = config.moviePilot
  const base = mp.baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('MoviePilot 地址为空')

  const path = `/${String(mp.agentPath || '/api/v1/message/agent/stream').replace(/^\/+/, '')}`
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  if (mp.agentToken.trim()) headers.Authorization = `Bearer ${mp.agentToken.trim()}`

  const body = {
    session_id: `pt-extension-${siteId}-${Date.now().toString(36)}`,
    text: prompt
  }
  if (imageUrl) body.images = [imageUrl]

  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  })
  const raw = await response.text()
  if (!response.ok) throw new Error(`MoviePilot Agent HTTP ${response.status}\n${raw}`)
  return parseAgent(raw)
}

let agentQueue = Promise.resolve()

function enqueueAgent(request) {
  const current = agentQueue.then(request)
  agentQueue = current.catch(() => {})
  return current
}

async function getStore(key, fallback) {
  const data = await chrome.storage.local.get(key)
  return data[key] ?? fallback
}

async function setStore(key, value) {
  await chrome.storage.local.set({ [key]: value })
}

async function waitForTab(tabId, timeout = 10000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    const tab = await chrome.tabs.get(tabId)
    if (tab.status === 'complete') return tab
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('等待 MoviePilot 页面加载超时')
}

async function waitForStableTab(tabId, timeout = 15000) {
  const startedAt = Date.now()
  let lastUrl = ''
  let stableSince = startedAt

  while (Date.now() - startedAt < timeout) {
    const tab = await chrome.tabs.get(tabId)
    const currentUrl = tab.url || tab.pendingUrl || ''
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl
      stableSince = Date.now()
    }
    if (tab.status === 'complete' && currentUrl && Date.now() - stableSince >= 800) return tab
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('等待签到页面跳转完成超时')
}

function isLoginUrl(value) {
  try {
    const url = new URL(value)
    return /(?:^|[\/#])login(?:[\/.?#]|$)/i.test(`${url.pathname}${url.hash}`)
  } catch {
    return false
  }
}

async function detectTabPattern(tabId, pattern) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [pattern],
    func: source => {
      const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
      const parts = String(source || '').trim().split('${value}')
      const hasValue = parts.length > 1
      const expression = parts.map(escape).join('([^\\s<]{1,64})')
      const match = (document.body?.innerText || '').match(new RegExp(expression, 'i'))
      const value = hasValue ? (match?.[1]?.trim() || '').replace(/[）)\]】,，.。;；:：]+$/g, '') : ''
      return { matched: Boolean(match), value }
    }
  })
  return result || { matched: false, value: '' }
}

async function syncMoviePilotToken(baseUrl) {
  let origin
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
    origin = url.origin
  } catch {
    throw new Error('MoviePilot 地址无效')
  }

  const matches = [`${origin}/*`]
  const tabs = await chrome.tabs.query({ url: matches })
  let tab = tabs[0]
  let temporaryTabId = null

  try {
    if (!tab?.id) {
      tab = await chrome.tabs.create({ url: origin, active: false })
      temporaryTabId = tab.id
      tab = await waitForTab(tab.id)
    }

    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => {
        try {
          const auth = JSON.parse(localStorage.getItem('auth') || '{}')
          return typeof auth.token === 'string' ? auth.token : ''
        } catch {
          return ''
        }
      }
    })
    if (!result) throw new Error('未读取到 localStorage.auth.token，请确认 MoviePilot 已登录')
    return result
  } finally {
    if (temporaryTabId) await chrome.tabs.remove(temporaryTabId).catch(() => {})
  }
}

async function notifyMoviePilot(site, status, result = {}, error = '') {
  const config = await loadConfig()
  const mp = config.moviePilot
  const setting = site.mode === 'redirect' ? site : config.sites[site.id]
  if (setting?.notify === false) return
  if (!mp.enabled || !mp.baseUrl.trim() || !mp.apiKey.trim()) return

  const displayStatus = error ? status : /已签到/.test(status) ? '已签到' : '签到成功'
  const title = `【${error ? '❌' : '✅'}  ${site.name}${displayStatus}】`
  const lines = ['📢 执行结果', `🕐 时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`, `✨ 状态：${displayStatus}`]
  const bonus = String(result.bonus || '').trim().replace(/[）)\]】,，.。;；:：]+$/g, '')
  if (bonus) lines.push(`🎁 获得: ${bonus}`)
  if (error) lines.push(`⚠️ 原因：${error}`)

  const base = mp.baseUrl.trim().replace(/\/+$/, '')
  const url = `${base}/api/v1/plugin/MsgNotify/send_json?apikey=${encodeURIComponent(mp.apiKey.trim())}`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, text: lines.join('\n'), url: site.attendanceUrl })
  })

  if (!response.ok) throw new Error(`MoviePilot 通知 HTTP ${response.status}`)
}

async function saveResult(siteId, value) {
  const results = await getStore('results', {})
  const item = { ...value, siteId, time: Date.now() }
  results[siteId] = item
  await setStore('results', results)
  const history = await getStore('history', [])
  await setStore('history', [item, ...history].slice(0, 100))
}

let logQueue = Promise.resolve()

function appendLog(site, message, level = 'info') {
  logQueue = logQueue.then(async () => {
    const logs = await getStore('logs', [])
    const item = {
      id: crypto.randomUUID(),
      time: Date.now(),
      siteId: site?.id || '',
      siteName: site?.name || '',
      level,
      message
    }
    await setStore('logs', [item, ...logs].slice(0, 300))
  }).catch(console.error)
  return logQueue
}

async function closeTaskTab(task, sender) {
  const tabId = sender.tab?.id || task.tabId
  if (!tabId) return
  await chrome.tabs.remove(tabId).catch(error => console.warn('关闭签到标签页失败', error))
}

async function openSite(site, source) {
  const tasks = await getStore('tasks', {})
  tasks[site.id] = {
    siteId: site.id,
    source,
    state: 'pending',
    reloads: 0,
    startedAt: Date.now()
  }
  await setStore('tasks', tasks)
  await saveResult(site.id, { state: 'running', message: '正在打开签到页' })
  await appendLog(site, `打开签到页：${site.attendanceUrl}`)

  const tabs = await chrome.tabs.query({ url: site.matches })
  if (tabs[0]?.id) {
    await chrome.tabs.update(tabs[0].id, { url: site.attendanceUrl, active: false })
  } else {
    await chrome.tabs.create({ url: site.attendanceUrl, active: false })
  }
}

function resolveSite(config, siteId) {
  const builtIn = sites[siteId]
  if (builtIn) return { ...builtIn, name: config.sites[siteId]?.name?.trim() || builtIn.name, attendanceUrl: config.sites[siteId]?.attendanceUrl || builtIn.attendanceUrl }
  return config.customSites.find(item => item.id === siteId)
}

async function runSite(siteId, source = 'manual') {
  const config = await loadConfig()
  const site = resolveSite(config, siteId)
  if (!site) throw new Error(`未知站点：${siteId}`)
  await appendLog(site, `开始签到任务（${source === 'batch' ? '批量' : source === 'cron' ? 'Cron' : '手动'}）`)
  if (site.mode === 'redirect') {
    const tabs = await chrome.tabs.query({ url: site.matches })
    const tab = tabs[0]?.id
      ? await chrome.tabs.update(tabs[0].id, { url: site.attendanceUrl, active: false })
      : await chrome.tabs.create({ url: site.attendanceUrl, active: false })

    try {
      let finalTab = await waitForStableTab(tab.id)
      const waitSeconds = Math.min(300, Math.max(0, Number(site.waitTime) || 0))
      if (waitSeconds > 0) {
        await appendLog(site, `等待自动验证和页面跳转：${waitSeconds} 秒`)
        await new Promise(resolve => setTimeout(resolve, waitSeconds * 1000))
        finalTab = await waitForStableTab(tab.id)
      }
      await appendLog(site, `页面加载完成：${finalTab.url}`)
      if (isLoginUrl(finalTab.url)) {
        const error = 'Cookie 已失效，需要重新登录站点'
        await saveResult(site.id, { state: 'failure', message: error, siteName: site.name })
        await notifyMoviePilot(site, 'Cookie 已失效', {}, error).catch(console.error)
        await appendLog(site, error, 'error')
        if (source === 'batch') await chrome.tabs.remove(finalTab.id).catch(error => console.warn('关闭批量签到标签页失败', error))
        return { state: 'failure', message: error }
      }

      const pattern = String(site.checkinPattern || '').trim()
      let bonus = ''
      if (pattern) {
        await appendLog(site, `正在识别签到状态：${pattern}`)
        const detected = await detectTabPattern(finalTab.id, pattern)
        if (!detected.matched) {
          const error = `未匹配签到识别规则：${pattern}`
          await saveResult(site.id, { state: 'failure', message: error, siteName: site.name })
          await notifyMoviePilot(site, '签到失败', {}, error).catch(console.error)
          await appendLog(site, error, 'error')
          if (source === 'batch') await chrome.tabs.remove(finalTab.id).catch(closeError => console.warn('关闭批量签到标签页失败', closeError))
          return { state: 'failure', message: error }
        }
        bonus = detected.value
        await appendLog(site, bonus ? `签到状态已匹配，奖励：${bonus}` : '签到状态已匹配', 'success')
      }

      const message = pattern ? (pattern.includes('${value}') ? pattern.replace('${value}', bonus) : pattern) : '签到成功'
      const result = { state: 'success', message, bonus, siteName: site.name }
      await saveResult(site.id, result)
      await notifyMoviePilot(site, result.message, result).catch(console.error)
      await appendLog(site, '签到成功，准备关闭标签页', 'success')
      await chrome.tabs.remove(finalTab.id).catch(error => console.warn('关闭签到标签页失败', error))
      return result
    } catch (error) {
      await saveResult(site.id, { state: 'failure', message: error.message, siteName: site.name })
      await notifyMoviePilot(site, '签到失败', {}, error.message).catch(console.error)
      await appendLog(site, error.message, 'error')
      if (source === 'batch' && tab.id) await chrome.tabs.remove(tab.id).catch(closeError => console.warn('关闭批量签到标签页失败', closeError))
      return { state: 'failure', message: error.message }
    }
  }
  await openSite(site, source)
}

async function tick() {
  const now = new Date()
  const minute = getMinuteKey(now)
  const config = await loadConfig()
  const runs = await getStore('runs', {})

  const allSites = [...Object.values(sites), ...config.customSites]
  for (const site of allSites) {
    if (config.hiddenSites.includes(site.id)) continue
    const setting = site.mode === 'redirect' ? site : config.sites[site.id]
    if (!setting?.enabled) continue

    try {
      const cron = resolveCron(setting, config.defaultCron)
      if (!matchesCron(cron, now) || runs[site.id] === minute) continue
      runs[site.id] = minute
      await setStore('runs', runs)
      await runSite(site.id, 'cron')
    } catch (error) {
      await saveResult(site.id, { state: 'failure', message: error.message })
    }
  }
}

async function ensureAlarm() {
  const alarm = await chrome.alarms.get(ALARM_NAME)
  if (!alarm) await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
  await tick()
}

async function getTask(siteId) {
  const tasks = await getStore('tasks', {})
  const task = tasks[siteId]
  if (!task || task.state !== 'pending') return null
  if (Date.now() - task.startedAt <= TASK_TTL) return task

  task.state = 'failure'
  await setStore('tasks', tasks)
  await saveResult(siteId, { state: 'failure', message: '签到任务已超时' })
  return null
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  ;(async () => {
    if (__DEV__ && message.type === 'DEV_RELOAD') {
      await setStore(DEV_RELOAD_KEY, true)
      sendResponse({ ok: true })
      setTimeout(() => chrome.runtime.reload(), 50)
      return
    }

    if (message.type === 'RUN_SITE') {
      const result = await runSite(message.siteId, message.source || 'manual')
      sendResponse({ ok: true, result })
      return
    }

    if (message.type === 'ASK_AGENT') {
      const config = await loadConfig()
      const site = resolveSite(config, message.siteId)
      await appendLog(site, 'MoviePilot Agent 请求已进入识别队列')
      const text = await enqueueAgent(async () => {
        await appendLog(site, '正在调用 MoviePilot Agent 识别验证码')
        return askAgent(message.siteId, message.imageUrl, message.prompt)
      })
      await appendLog(site, '验证码识别完成', 'success')
      sendResponse({ ok: true, text })
      return
    }

    if (message.type === 'SYNC_MP_TOKEN') {
      const token = await syncMoviePilotToken(message.baseUrl)
      sendResponse({ ok: true, token })
      return
    }

    if (message.type === 'GET_STATE') {
      sendResponse({
        config: await loadConfig(),
        results: await getStore('results', {}),
        history: await getStore('history', []),
        logs: await getStore('logs', [])
      })
      return
    }

    if (message.type === 'SITE_READY') {
      sendResponse(await getTask(message.siteId))
      return
    }

    const tasks = await getStore('tasks', {})
    const task = tasks[message.siteId]
    if (!task) return sendResponse(null)

    if (message.type === 'SITE_STEP') {
      if (message.step === 'reload') task.reloads = (task.reloads || 0) + 1
      task.steps = (task.steps || 0) + 1
      task.stage = message.step
      task.tabId = sender.tab?.id
      await setStore('tasks', tasks)
      const config = await loadConfig()
      const site = resolveSite(config, message.siteId)
      const labels = { navigate: '正在跳转签到页面', reload: '正在刷新签到页面', submitted: '验证码已提交，等待签到结果', wait: '等待页面响应' }
      await appendLog(site, labels[message.step] || `执行步骤：${message.step}`)
      sendResponse(task)
      return
    }

    const config = await loadConfig()
    const site = resolveSite(config, message.siteId)
    if (message.type === 'SITE_LOGIN_REQUIRED') {
      const error = 'Cookie 已失效，需要重新登录站点'
      task.state = 'failure'
      task.error = error
      await setStore('tasks', tasks)
      await saveResult(site.id, { state: 'failure', message: error, siteName: site.name })
      await notifyMoviePilot(site, 'Cookie 已失效', {}, error).catch(console.error)
      await appendLog(site, error, 'error')
      if (task.source === 'batch') await closeTaskTab(task, sender)
      sendResponse({ ok: true })
      return
    }

    if (message.type === 'SITE_SUCCESS') {
      task.state = 'success'
      task.result = message.result
      await setStore('tasks', tasks)
      await saveResult(site.id, { state: 'success', message: message.result.status, bonus: message.result.bonus, siteName: site.name })
      await notifyMoviePilot(site, message.result.status, message.result).catch(console.error)
      await appendLog(site, message.result.bonus ? `${message.result.status}，获得 ${message.result.bonus}` : message.result.status, 'success')
      await closeTaskTab(task, sender)
      await appendLog(site, '签到标签页已关闭')
    }

    if (message.type === 'SITE_FAILURE') {
      task.state = 'failure'
      task.error = message.error
      await setStore('tasks', tasks)
      await saveResult(site.id, { state: 'failure', message: message.error, siteName: site.name })
      await notifyMoviePilot(site, '签到失败', {}, message.error).catch(console.error)
      await appendLog(site, message.error, 'error')
      await closeTaskTab(task, sender)
      await appendLog(site, '签到标签页已关闭')
    }

    sendResponse({ ok: true })
  })().catch(error => sendResponse({ ok: false, error: error.message }))

  return true
})

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) tick().catch(console.error)
})

chrome.runtime.onInstalled.addListener(() => ensureAlarm().catch(console.error))
chrome.runtime.onStartup.addListener(() => ensureAlarm().catch(console.error))
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage())

ensureAlarm().catch(console.error)

if (__DEV__) {
  ;(async () => {
    const pending = await getStore(DEV_RELOAD_KEY, false)
    if (pending) {
      await chrome.storage.local.remove(DEV_RELOAD_KEY)
      const patterns = Object.values(sites).flatMap(site => site.matches)
      const tabs = await chrome.tabs.query({ url: patterns })
      await Promise.all(tabs.filter(tab => tab.id).map(tab => chrome.tabs.reload(tab.id)))
    }

    watchReload(async () => {
      await setStore(DEV_RELOAD_KEY, true)
      chrome.runtime.reload()
    })
  })().catch(console.error)
}
