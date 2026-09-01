import React, { useMemo, useRef, useState, useEffect } from 'react'
import { CalendarCheck2, CalendarClock, CircleAlert, CircleCheck, CircleMinus, CircleX, History, Inbox, Info, LoaderCircle, Moon, Pencil, Plus, RefreshCw, ScrollText, Settings2, Sun, Trash2 } from 'lucide-react'
import { getNextRun, parseCron, resolveCron } from '../shared/cron.js'
import { saveConfig } from '../shared/config.js'
import { sites } from '../sites/catalog.js'
import { Button, Dialog, Field, Message, Switch } from './ui.jsx'

const colors = ['#4e72ee', '#2e8ba5', '#df881d', '#744bd3', '#d63849', '#1eaa76']

function fmtTime(value) {
  if (!value) return '--'
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function nextRun(cron) {
  try { return fmtTime(getNextRun(cron)) } catch { return 'Cron 无效' }
}

function getHost(url) {
  try { return new URL(url).host } catch { return url }
}

function getSiteUrl(site) {
  if (site.homeUrl) return site.homeUrl
  try { return new URL(site.attendanceUrl).origin } catch { return site.attendanceUrl }
}

function SiteIcon({ site, color }) {
  const siteUrl = getSiteUrl(site)
  const [failed, setFailed] = useState(false)
  let favicon = ''
  try { favicon = new URL('/favicon.ico', siteUrl).href } catch {}

  useEffect(() => setFailed(false), [favicon])

  const hasIcon = favicon && !failed
  return <span className="site-mark" style={{ background: hasIcon ? 'transparent' : color }}>{hasIcon ? <img src={favicon} alt="" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }} /> : site.name.slice(0, 3).toUpperCase()}</span>
}

function ResultIcon({ state }) {
  const icons = {
    success: [CircleCheck, '#39d98d'],
    failure: [CircleX, '#ff6977'],
    running: [LoaderCircle, '#f5bc55']
  }
  const [Icon, color] = icons[state] || [CircleMinus, '#607086']
  return <Icon size={16} color={color} aria-hidden="true" />
}

function LogLevel({ level }) {
  const levels = {
    success: [CircleCheck, '#39d98d', 'rgba(57,217,141,.14)'],
    error: [CircleAlert, '#ff6977', 'rgba(255,105,119,.14)'],
    info: [Info, '#5b82ff', 'rgba(91,130,255,.14)']
  }
  const [Icon, color, background] = levels[level] || levels.info
  return <span title={level || 'info'} style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, color, background, borderRadius: 9 }}><Icon size={21} strokeWidth={2.4} aria-hidden="true" /></span>
}

function AppHeader({ onLogs, onMoviePilot, onTheme, theme }) {
  const ThemeIcon = theme === 'light' ? Moon : Sun
  return <header className="app-header"><div className="brand"><img src="../icons/logo-48.png" alt="" /><div><strong>PT 签到助手</strong></div></div><div className="header-actions"><button className="icon-btn" onClick={onLogs} title="实时日志" aria-label="实时日志"><ScrollText /></button><button className="icon-btn" onClick={onTheme} title={theme === 'light' ? '切换深色主题' : '切换浅色主题'} aria-label={theme === 'light' ? '切换深色主题' : '切换浅色主题'}><ThemeIcon /></button><Button kind="outline" onClick={onMoviePilot}><Settings2 />MoviePilot</Button></div></header>
}

function SiteTable({ batchMode, config, items, results, selected, onDelete, onEdit, onRun, onSelect, onSelectAll, onToggle }) {
  const allSelected = items.length > 0 && items.every(site => selected.includes(site.id))
  return <div className={`table-shell ${batchMode ? 'batch-table' : ''}`}><table><thead><tr>{batchMode ? <th><input type="checkbox" aria-label="全选站点" checked={allSelected} onChange={event => onSelectAll(event.target.checked)} /></th> : null}<th>站点</th><th>类型</th><th>签到计划</th><th>最近执行</th><th>启用</th><th>操作</th></tr></thead><tbody>{items.map((site, idx) => {
    const setting = site.mode === 'redirect' ? site : config.sites[site.id]
    const cron = resolveCron(setting, config.defaultCron)
    const result = results[site.id]
    const siteUrl = getSiteUrl(site)
    const name = <><SiteIcon site={site} color={colors[idx % colors.length]} /><span><strong>{site.name}</strong><a href={siteUrl} target="_blank" rel="noreferrer" style={{ color: '#74849a', fontSize: 11, textDecoration: 'none' }}>{getHost(siteUrl)}</a></span></>
    return <tr key={site.id}>{batchMode ? <td><input type="checkbox" aria-label={`选择 ${site.name}`} checked={selected.includes(site.id)} onChange={event => onSelect(site.id, event.target.checked)} /></td> : null}<td><div className="site-cell">{name}</div></td><td><span className={`tag ${site.mode === 'redirect' ? 'custom' : ''}`}>{site.mode === 'redirect' ? '跳转型' : '内置适配器'}</span></td><td><div className="cron-cell"><strong>{setting.useDefaultCron ? '通用 Cron' : cron}</strong><small>下次：{nextRun(cron)}</small></div></td><td><div className="result-cell"><ResultIcon state={result?.state} /><span><strong>{result?.message || '暂无执行记录'}</strong><small>{fmtTime(result?.time)}</small></span></div></td><td><Switch label={`启用 ${site.name}`} checked={setting.enabled} onCheckedChange={enabled => onToggle(site, { ...setting, enabled })} /></td><td><div className="row-actions"><button title="编辑" onClick={() => onEdit(site)}><Pencil /></button><button title="签到" aria-label={`签到 ${site.name}`} onClick={() => onRun(site)}><CalendarCheck2 /></button><button title="删除" onClick={() => onDelete(site)}><Trash2 /></button></div></td></tr>
  })}</tbody></table>{!items.length ? <div className="empty"><Inbox />暂无站点</div> : null}</div>
}

function SiteDialog({ config, site, onClose, onDelete, onSave }) {
  const isNew = !site
  const isRedirect = isNew || site.mode === 'redirect'
  const source = isNew ? { name: '', homeUrl: '', attendanceUrl: '', enabled: true, notify: true, waitTime: 5, checkinPattern: '签到已得${value}', useDefaultCron: true, cron: config.defaultCron, prompt: '' } : site.mode === 'redirect' ? { notify: true, waitTime: 0, checkinPattern: '', ...site } : { notify: true, ...site, ...config.sites[site.id] }
  const [draft, setDraft] = useState(source)
  const [err, setErr] = useState('')

  function submit(event) {
    event.preventDefault()
    try {
      parseCron(draft.useDefaultCron ? config.defaultCron : draft.cron)
      if (!draft.name.trim()) throw new Error('请输入站点名称')
      if (isRedirect) {
        const home = new URL(draft.homeUrl)
        const attendance = new URL(draft.attendanceUrl)
        const waitTime = Number(draft.waitTime)
        if (!['http:', 'https:'].includes(home.protocol) || !['http:', 'https:'].includes(attendance.protocol)) throw new Error('只支持 HTTP 或 HTTPS 地址')
        if (!Number.isFinite(waitTime) || waitTime < 0 || waitTime > 300) throw new Error('等待时间必须是 0 至 300 秒')
        onSave({ ...draft, id: site?.id || `custom-${crypto.randomUUID()}`, name: draft.name.trim(), homeUrl: home.href, attendanceUrl: attendance.href, waitTime, hosts: [...new Set([home.host, attendance.host])], matches: [`${attendance.origin}/*`], mode: 'redirect' })
      } else {
        const attendance = new URL(draft.attendanceUrl)
        if (!['http:', 'https:'].includes(attendance.protocol)) throw new Error('只支持 HTTP 或 HTTPS 地址')
        if (!site.hosts.includes(attendance.host)) throw new Error(`签到地址必须使用支持的域名：${site.hosts.join('、')}`)
        onSave({ name: draft.name.trim(), attendanceUrl: attendance.href, enabled: draft.enabled, notify: draft.notify, useDefaultCron: draft.useDefaultCron, cron: draft.cron, checkinPattern: draft.checkinPattern || '', prompt: draft.prompt || '' })
      }
    } catch (error) { setErr(error.message) }
  }

  return <Dialog open title={isNew ? '添加跳转型站点' : `编辑 ${site.name}`} text={isRedirect ? '跳转型站点将在计划时间直接打开签到页面。' : '配置该站点的签到计划和识图提示词。'} onOpenChange={open => { if (!open) onClose() }}><form className="modal-form" onSubmit={submit}><Field label="站点名称"><input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></Field>{isRedirect ? <Field label="站点首页"><input required type="url" value={draft.homeUrl} onChange={event => setDraft({ ...draft, homeUrl: event.target.value })} /></Field> : null}<Field label="签到地址"><input required type="url" value={draft.attendanceUrl} onChange={event => setDraft({ ...draft, attendanceUrl: event.target.value })} /></Field>{isRedirect ? <Field label="等待时间（秒）"><input type="number" min="0" max="300" step="1" value={draft.waitTime} onChange={event => setDraft({ ...draft, waitTime: event.target.value })} /><small>页面加载后等待自动验证和重定向完成，0 表示不额外等待</small></Field> : null}<div className="toggle-row"><div><strong>使用通用 Cron</strong><span>{config.defaultCron}</span></div><Switch label="使用通用 Cron" checked={draft.useDefaultCron} onCheckedChange={useDefaultCron => setDraft({ ...draft, useDefaultCron })} /></div>{!draft.useDefaultCron ? <Field label="独立 Cron 表达式"><input value={draft.cron} onChange={event => setDraft({ ...draft, cron: event.target.value })} placeholder="0 8 * * *" /><small>格式：分 时 日 月 周</small></Field> : null}<Field label="签到识别规则"><input value={draft.checkinPattern || ''} onChange={event => setDraft({ ...draft, checkinPattern: event.target.value })} placeholder="例如：签到已得${value} 或 已签到" /><small>使用占位符 {'${value}'} 提取奖励；不含占位符时只识别签到状态；留空使用默认逻辑</small></Field>{!isRedirect ? <Field label="Prompt 提示词"><textarea rows="4" value={draft.prompt || ''} onChange={event => setDraft({ ...draft, prompt: event.target.value })} placeholder="仅在该站点需要 Agent 处理时使用" /></Field> : null}<div className="toggle-row"><div><strong>开启通知</strong><span>签到完成后发送 MoviePilot 通知</span></div><Switch label="开启通知" checked={draft.notify} onCheckedChange={notify => setDraft({ ...draft, notify })} /></div><div className="toggle-row"><div><strong>启用站点</strong><span>关闭后不再执行自动签到</span></div><Switch label="启用站点" checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} /></div>{err ? <div className="form-error">{err}</div> : null}<footer style={{ display: 'flex', justifyContent: 'flex-end' }}>{!isNew && isRedirect ? <Button className="delete-btn" kind="outline" type="button" style={{ marginRight: 'auto' }} onClick={() => onDelete(site)}><Trash2 />删除</Button> : null}<Button kind="outline" type="button" onClick={onClose}>取消</Button><Button type="submit">保存站点</Button></footer></form></Dialog>
}

function CronDialog({ cron, onClose, onSave }) {
  const [value, setValue] = useState(cron)
  const [err, setErr] = useState('')
  function submit(event) { event.preventDefault(); try { parseCron(value); onSave(value.trim()) } catch (error) { setErr(error.message) } }
  return <Dialog open title="通用 Cron" text="选择使用通用计划的站点将统一采用此表达式。" onOpenChange={open => { if (!open) onClose() }}><form className="modal-form" onSubmit={submit}><Field label="Cron 表达式"><input autoFocus value={value} onChange={event => setValue(event.target.value)} placeholder="0 8 * * *" /><small>当前下次执行：{nextRun(value)}</small></Field>{err ? <div className="form-error">{err}</div> : null}<footer style={{ display: 'flex', justifyContent: 'flex-end' }}><Button kind="outline" type="button" onClick={onClose}>取消</Button><Button type="submit">保存通用计划</Button></footer></form></Dialog>
}

function MoviePilotDialog({ config, onChange, onClose, onSave }) {
  const mp = config.moviePilot
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState('')
  const syncLock = useRef(false)

  async function syncToken() {
    if (syncLock.current || !mp.baseUrl.trim()) return
    syncLock.current = true
    setSyncing(true)
    setSyncMessage('')
    try {
      const reply = await chrome.runtime.sendMessage({ type: 'SYNC_MP_TOKEN', baseUrl: mp.baseUrl })
      if (!reply?.ok) throw new Error(reply?.error || '同步失败')
      onChange({ ...mp, agentToken: reply.token })
      setSyncMessage('Token 已从 MoviePilot 同步')
    } catch (error) {
      setSyncMessage(error.message)
    } finally {
      syncLock.current = false
      setSyncing(false)
    }
  }

  return <Dialog open title="MoviePilot 设置" text="用于结果通知和 Agent 识图。" onOpenChange={open => { if (!open) onClose() }}><div className="modal-form"><div className="toggle-row"><div><strong>启用通知</strong><span>签到完成后推送执行结果</span></div><Switch label="启用通知" checked={mp.enabled} onCheckedChange={enabled => onChange({ ...mp, enabled })} /></div><Field label="MoviePilot 地址"><input value={mp.baseUrl} onChange={event => onChange({ ...mp, baseUrl: event.target.value })} onBlur={syncToken} /></Field><Field label="API 令牌"><input type="password" value={mp.apiKey} onChange={event => onChange({ ...mp, apiKey: event.target.value })} /></Field><Field label="Agent 路径"><input value={mp.agentPath} onChange={event => onChange({ ...mp, agentPath: event.target.value })} /></Field><Field label="Agent Bearer Token"><div style={{ display: 'flex', gap: 8 }}><input type="password" value={mp.agentToken} onChange={event => onChange({ ...mp, agentToken: event.target.value })} /><Button type="button" title="同步 Token" aria-label="同步 Token" disabled={syncing || !mp.baseUrl.trim()} onClick={syncToken} style={{ flex: '0 0 42px', width: 42, padding: 0 }}>{syncing ? <LoaderCircle /> : <RefreshCw />}</Button></div>{syncMessage ? <small>{syncMessage}</small> : null}</Field><footer style={{ display: 'flex', justifyContent: 'flex-end' }}><Button onClick={onSave}>确定</Button></footer></div></Dialog>
}

function HistoryDialog({ history, onClose }) {
  return <Dialog open title="签到记录" text={`最近 ${history.length} 条执行结果`} onOpenChange={open => { if (!open) onClose() }}><div className="record-list">{history.map((item, idx) => <div className="record" key={`${item.time}-${idx}`}><ResultIcon state={item.state} /><div><strong>{item.siteName || sites[item.siteId]?.name || item.siteId}</strong><small>{item.message}</small></div><time>{fmtTime(item.time)}</time></div>)}{!history.length ? <div className="empty"><History />暂无签到记录</div> : null}</div></Dialog>
}

function LogDialog({ logs, onClose }) {
  return <Dialog open title="实时日志" text="签到任务执行步骤会实时更新" onOpenChange={open => { if (!open) onClose() }}><div className="record-list">{logs.map(item => <div className="record" key={item.id} style={{ gridTemplateColumns: '40px 1fr auto' }}><LogLevel level={item.level} /><div><strong>{item.siteName || '系统'}</strong><small>{item.message}</small></div><time>{fmtTime(item.time)}</time></div>)}{!logs.length ? <div className="empty"><ScrollText />暂无执行日志</div> : null}</div></Dialog>
}

export function App() {
  const [config, setConfig] = useState(null)
  const [results, setResults] = useState({})
  const [history, setHistory] = useState([])
  const [logs, setLogs] = useState([])
  const [modal, setModal] = useState('')
  const [batchMode, setBatchMode] = useState(false)
  const [selectedSites, setSelectedSites] = useState([])
  const [editSite, setEditSite] = useState(null)
  const [msg, setMsg] = useState(null)
  const msgTimer = useRef()

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }).then(state => { setConfig(state.config); setResults(state.results); setHistory(state.history || []); setLogs(state.logs || []) })
    const onStore = changes => { if (changes.results) setResults(changes.results.newValue || {}); if (changes.history) setHistory(changes.history.newValue || []); if (changes.logs) setLogs(changes.logs.newValue || []) }
    chrome.storage.onChanged.addListener(onStore)
    return () => { clearTimeout(msgTimer.current); chrome.storage.onChanged.removeListener(onStore) }
  }, [])

  useEffect(() => {
    if (config) document.documentElement.dataset.theme = config.theme || 'dark'
  }, [config?.theme])

  function showMsg(next) { clearTimeout(msgTimer.current); setMsg(next); msgTimer.current = setTimeout(() => setMsg(null), 3200) }
  const allSites = useMemo(() => config ? [...Object.values(sites).filter(site => !config.hiddenSites.includes(site.id)).map(site => ({ ...site, name: config.sites[site.id]?.name || site.name, attendanceUrl: config.sites[site.id]?.attendanceUrl || site.attendanceUrl })), ...config.customSites] : [], [config])

  async function store(next, title, text) { setConfig(next); await saveConfig(next); showMsg({ kind: 'success', title, text }) }
  async function updateSite(site, setting) { const next = site.mode === 'redirect' ? { ...config, customSites: config.customSites.map(item => item.id === site.id ? { ...item, ...setting } : item) } : { ...config, sites: { ...config.sites, [site.id]: setting } }; setConfig(next); await saveConfig(next) }
  async function saveSite(value) { const next = editSite ? editSite.mode === 'redirect' ? { ...config, customSites: config.customSites.map(item => item.id === editSite.id ? value : item) } : { ...config, sites: { ...config.sites, [editSite.id]: value } } : { ...config, customSites: [...config.customSites, value] }; await store(next, editSite ? '站点已更新' : '站点已添加', value.name || editSite.name); setModal(''); setEditSite(null) }
  async function deleteSite(site) { if (!confirm(`确定删除站点“${site.name}”吗？`)) return; const next = site.mode === 'redirect' ? { ...config, customSites: config.customSites.filter(item => item.id !== site.id) } : { ...config, hiddenSites: [...new Set([...config.hiddenSites, site.id])] }; await store(next, '站点已删除', site.name); setModal(''); setEditSite(null) }
  async function runSite(site) { try { const reply = await chrome.runtime.sendMessage({ type: 'RUN_SITE', siteId: site.id }); if (reply?.ok === false) throw new Error(reply.error); if (site.mode === 'redirect' && reply.result) showMsg({ kind: reply.result.state === 'success' ? 'success' : 'error', title: reply.result.state === 'success' ? '签到成功' : '签到失败', text: reply.result.message }); else showMsg({ kind: 'success', title: '任务已启动', text: `正在执行 ${site.name} 签到` }) } catch (error) { showMsg({ kind: 'error', title: '执行失败', text: error.message }) } }
  async function runAllSites() { if (!batchMode) { setSelectedSites([]); setBatchMode(true); return } const selected = allSites.filter(site => selectedSites.includes(site.id)); if (!selected.length) return showMsg({ kind: 'info', title: '请选择站点', text: '勾选需要批量签到的站点' }); showMsg({ kind: 'info', title: '批量签到已启动', text: `正在执行 ${selected.length} 个站点` }); const replies = await Promise.allSettled(selected.map(site => chrome.runtime.sendMessage({ type: 'RUN_SITE', siteId: site.id, source: 'batch' }))); const failed = replies.filter(item => item.status === 'rejected' || item.value?.ok === false || item.value?.result?.state === 'failure').length; setBatchMode(false); setSelectedSites([]); showMsg({ kind: failed ? 'error' : 'success', title: failed ? '批量签到已完成' : '批量签到已启动', text: failed ? `${failed} 个站点执行失败或需要登录` : `已启动 ${selected.length} 个站点` }) }
  function selectSite(siteId, checked) { setSelectedSites(current => checked ? [...new Set([...current, siteId])] : current.filter(id => id !== siteId)) }
  function selectAllSites(checked) { setSelectedSites(checked ? allSites.map(site => site.id) : []) }
  async function toggleTheme() { const next = { ...config, theme: config.theme === 'light' ? 'dark' : 'light' }; setConfig(next); await saveConfig(next) }

  if (!config) return <div className="boot"><img src="../icons/logo-128.png" alt="" /><span>正在载入签到助手…</span></div>
  return <div className="app-shell"><Message msg={msg} onClose={() => setMsg(null)} /><AppHeader theme={config.theme} onLogs={() => setModal('logs')} onTheme={toggleTheme} onMoviePilot={() => setModal('moviepilot')} /><main className="app-main" style={{ paddingTop: 18 }}><section className="page-title"><div style={{ display: 'flex', alignItems: 'center', gap: 9 }}><h1 style={{ margin: 0 }}>站点管理</h1><button className="icon-btn" onClick={() => setModal('cron')} title="通用 Cron" aria-label="通用 Cron"><CalendarClock /></button><button className="icon-btn" onClick={() => setModal('history')} title="签到记录" aria-label="签到记录"><History /></button></div><div className="list-tools"><span>共 {allSites.length} 个站点</span>{batchMode ? <Button kind="outline" onClick={() => { setBatchMode(false); setSelectedSites([]) }}>取消</Button> : null}<Button kind="outline" onClick={runAllSites}><CalendarCheck2 />{batchMode ? `执行签到${selectedSites.length ? ` (${selectedSites.length})` : ''}` : '批量签到'}</Button><Button onClick={() => { setEditSite(null); setModal('site') }}><Plus />添加站点</Button></div></section><SiteTable batchMode={batchMode} config={config} items={allSites} results={results} selected={selectedSites} onDelete={deleteSite} onEdit={site => { setEditSite(site); setModal('site') }} onRun={runSite} onSelect={selectSite} onSelectAll={selectAllSites} onToggle={updateSite} /></main>{modal === 'site' ? <SiteDialog key={editSite?.id || 'new'} config={config} site={editSite} onClose={() => setModal('')} onDelete={deleteSite} onSave={saveSite} /> : null}{modal === 'cron' ? <CronDialog cron={config.defaultCron} onClose={() => setModal('')} onSave={cron => { store({ ...config, defaultCron: cron }, '通用 Cron 已更新', cron); setModal('') }} /> : null}{modal === 'moviepilot' ? <MoviePilotDialog config={config} onChange={moviePilot => setConfig({ ...config, moviePilot })} onClose={() => setModal('')} onSave={async () => { await store(config, 'MoviePilot 设置已保存', '立即签到将使用最新通知配置'); setModal('') }} /> : null}{modal === 'history' ? <HistoryDialog history={history} onClose={() => setModal('')} /> : null}{modal === 'logs' ? <LogDialog logs={logs} onClose={() => setModal('')} /> : null}</div>
}
