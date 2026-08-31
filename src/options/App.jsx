import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell, CalendarCheck, Check, CheckCircle2, ChevronLeft, ChevronRight,
  Clock3, ExternalLink, History, Link2, Moon, Network, Plus,
  Save, Search, Send, ShieldCheck, SlidersHorizontal
} from 'lucide-react'
import { getNextRun, parseCron } from '../shared/cron.js'
import { loadConfig, saveConfig } from '../shared/config.js'
import { sites } from '../sites/catalog.js'
import { Button, Card, Field, Message, Switch } from './ui.jsx'

const siteColors = {
  hhclub: '#5273f4', hddolby: '#3971dc', hdsky: '#2b8ca7',
  opencd: '#e58b16', u2: '#7844ce', chdbits: '#d82f3c'
}

const navItems = [
  { id: 'sites', label: '站点管理', icon: Network },
  { id: 'history', label: '签到记录', icon: History },
  { id: 'notify', label: '通知设置', icon: Bell }
]

function fmtTime(value) {
  if (!value) return '--'
  return new Date(value).toLocaleString('zh-CN', { hour12: false }).replaceAll('/', '/')
}

function parseSchedule(cron) {
  const [minute = '0', hour = '8'] = String(cron || '').trim().split(/\s+/)
  return { minute: minute.padStart(2, '0'), hour: hour.padStart(2, '0') }
}

function makeCron(time) {
  const [hour = '08', minute = '00'] = time.split(':')
  return `${Number(minute)} ${Number(hour)} * * *`
}

function StatusDot({ active = true }) {
  return <span className={`status-dot ${active ? 'is-active' : ''}`} />
}

function Sidebar({ active, collapsed, page, onPage, onToggle, query, onQuery }) {
  const visible = useMemo(() => Object.values(sites).filter(site => site.name.toLowerCase().includes(query.toLowerCase())), [query])
  return (
    <aside className={`sidebar ${collapsed ? 'is-collapsed' : ''}`}>
      <div className="brand"><img src="../icons/logo-48.png" alt="" /><strong>PT 签到助手</strong></div>
      <nav className="main-nav">
        {navItems.map(item => <button title={collapsed ? item.label : ''} className={page === item.id ? 'active' : ''} onClick={() => onPage(item.id)} key={item.id}><item.icon /><span>{item.label}</span></button>)}
      </nav>
      <div className="site-head"><span>我的站点</span><div><button aria-label="搜索站点" onClick={() => document.querySelector('.site-search')?.focus()}><Search /></button><button aria-label="筛选站点"><SlidersHorizontal /></button></div></div>
      <input className="site-search" value={query} onChange={event => onQuery(event.target.value)} placeholder="搜索站点" />
      <div className="site-list">
        {visible.map(site => <button className={active === site.id ? 'active' : ''} onClick={() => { onPage('sites'); window.location.hash = site.id }} key={site.id}>
          <span className="site-mark" style={{ background: siteColors[site.id] }}>{site.name.slice(0, 3).toUpperCase()}</span>
          <span className="site-name">{site.name}</span><StatusDot />
        </button>)}
      </div>
      <Button kind="outline" className="add-site" title={collapsed ? '添加站点' : ''}><Plus /><span>添加站点</span></Button>
      <button className="collapse" onClick={onToggle} aria-label={collapsed ? '展开侧栏' : '收起侧栏'}>{collapsed ? <ChevronRight /> : <ChevronLeft />}</button>
    </aside>
  )
}

function Header({ page, site, onSave }) {
  const labels = { history: '签到记录', notify: '通知设置' }
  const section = labels[page] || '站点管理'
  return (
    <header className="app-header">
      <div className="header-path"><span>{section}</span>{page === 'sites' ? <><i>/</i><strong>{site.name}</strong></> : null}</div>
      <div className="top-tools"><button aria-label="通知"><Bell /></button><button aria-label="切换主题"><Moon /></button><span className="version">v0.3.0</span><Button onClick={onSave}><Save />保存更改</Button></div>
    </header>
  )
}

function SitePage({ site, config, result, history, onConfig, onRun, onToggle, onVisit, running }) {
  const setting = config.sites[site.id]
  const schedule = parseSchedule(setting.cron)
  const time = `${schedule.hour}:${schedule.minute}`
  let next = '--'
  try { next = fmtTime(getNextRun(setting.cron)) } catch { next = 'Cron 表达式无效' }
  const rows = history.filter(item => item.siteId === site.id).slice(0, 4)
  const success = result?.state === 'success'

  return <>
    <header className="site-title">
      <div><h1>{site.name} <Link2 /></h1><p>{site.homeUrl || site.attendanceUrl} <span className="run-badge"><StatusDot />运行中</span></p></div>
      <div className="site-actions"><span>启用站点</span><Switch label="启用站点" checked={setting.enabled} onCheckedChange={onToggle} /><Button kind="outline" onClick={onVisit}>访问站点 <ExternalLink /></Button></div>
    </header>
    <div className="dashboard-grid">
      <Card>
        <h2><CalendarCheck />签到计划</h2>
        <div className="schedule-fields">
          <Field label="签到频率"><select value="daily" disabled><option>每天</option></select></Field>
          <Field label="签到时间"><div className="input-icon"><Clock3 /><input type="time" value={time} onChange={event => onConfig({ ...setting, cron: makeCron(event.target.value) })} /></div></Field>
        </div>
        <div className="next-run"><span><CalendarCheck />下次执行时间</span><strong>{next}</strong></div>
        <div className="info-line">ⓘ&nbsp;&nbsp;将在设定时间自动执行签到任务</div>
        <Button className="run-btn" disabled={running} onClick={onRun}><Send />{running ? '正在启动…' : '立即签到'}</Button>
      </Card>
      <Card>
        <h2><CheckCircle2 />最近签到</h2>
        <div className={`latest ${success ? 'success' : ''}`}>
          <span className="result-icon"><Check /></span>
          <div><strong>{result ? result.message : '暂无签到记录'}</strong><small>{fmtTime(result?.time)}</small></div>
          {result?.streak && <div className="metric"><small>连续天数</small><strong>{result.streak} 天</strong></div>}
          {result?.bonus && <div className="metric"><small>获得奖励</small><strong>{result.bonus}</strong></div>}
        </div>
        <div className="history-table">
          <div className="table-row head"><span>时间</span><span>状态</span><span>奖励</span></div>
          {(rows.length ? rows : result ? [{ ...result, siteId: site.id }] : []).map((item, idx) => <div className="table-row" key={`${item.time}-${idx}`}><span>{fmtTime(item.time)}</span><span className={item.state === 'success' ? 'ok' : 'bad'}><StatusDot active={item.state === 'success'} />{item.state === 'success' ? '成功' : item.state === 'running' ? '执行中' : '失败'}</span><span>{item.bonus || '--'}</span></div>)}
          {!rows.length && !result && <div className="empty">尚无执行记录</div>}
        </div>
        <button className="more">查看完整签到记录 <ChevronRight /></button>
      </Card>
    </div>
    <Card className="tip"><ShieldCheck /><div><strong>温馨提示</strong><p>请确保您的账号 Cookie 有效且未过期，建议定期检查以保证签到任务正常运行。</p></div></Card>
  </>
}

function RecordsPage({ history }) {
  return <div className="simple-page"><h1>签到记录</h1><Card><div className="history-table all"><div className="table-row head"><span>站点</span><span>时间</span><span>状态</span><span>结果</span></div>{history.map((item, idx) => <div className="table-row" key={`${item.time}-${idx}`}><span>{sites[item.siteId]?.name || item.siteId}</span><span>{fmtTime(item.time)}</span><span className={item.state === 'success' ? 'ok' : 'bad'}>{item.state === 'success' ? '成功' : '失败'}</span><span>{item.message}</span></div>)}</div></Card></div>
}

function NotifyPage({ config, onChange }) {
  const mp = config.moviePilot
  return <div className="simple-page"><h1>通知设置</h1><Card className="form-card"><div className="setting-head"><div><h2><Bell />MoviePilot 通知</h2><p>签到完成后通过 MsgNotify 推送执行结果。</p></div><Switch label="启用通知" checked={mp.enabled} onCheckedChange={enabled => onChange({ ...mp, enabled })} /></div><Field label="MoviePilot 地址"><input value={mp.baseUrl} onChange={e => onChange({ ...mp, baseUrl: e.target.value })} placeholder="https://moviepilot.example.com" /></Field><Field label="API 令牌"><input type="password" value={mp.apiKey} onChange={e => onChange({ ...mp, apiKey: e.target.value })} /></Field><Field label="Agent 路径"><input value={mp.agentPath} onChange={e => onChange({ ...mp, agentPath: e.target.value })} /></Field><Field label="Agent Bearer Token"><input type="password" value={mp.agentToken} onChange={e => onChange({ ...mp, agentToken: e.target.value })} /></Field></Card></div>
}

export function App() {
  const [config, setConfig] = useState(null)
  const [results, setResults] = useState({})
  const [history, setHistory] = useState([])
  const [page, setPage] = useState('sites')
  const [siteId, setSiteId] = useState(location.hash.slice(1) || 'hhclub')
  const [query, setQuery] = useState('')
  const [running, setRunning] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebarCollapsed') === 'true')
  const [msg, setMsg] = useState(null)
  const msgTimer = useRef()

  useEffect(() => {
    const onHash = () => setSiteId(location.hash.slice(1) || 'hhclub')
    addEventListener('hashchange', onHash)
    chrome.runtime.sendMessage({ type: 'GET_STATE' }).then(state => { setConfig(state.config); setResults(state.results); setHistory(state.history || []) })
    const onStore = changes => {
      if (changes.results) setResults(changes.results.newValue || {})
      if (changes.history) setHistory(changes.history.newValue || [])
    }
    chrome.storage.onChanged.addListener(onStore)
    return () => {
      clearTimeout(msgTimer.current)
      removeEventListener('hashchange', onHash)
      chrome.storage.onChanged.removeListener(onStore)
    }
  }, [])

  function showMsg(next) {
    clearTimeout(msgTimer.current)
    setMsg(next)
    msgTimer.current = setTimeout(() => setMsg(null), 3200)
  }

  function toggleSidebar() {
    setCollapsed(value => {
      const next = !value
      localStorage.setItem('sidebarCollapsed', String(next))
      return next
    })
  }

  async function save() {
    try {
      for (const setting of Object.values(config.sites)) parseCron(setting.cron)
      await saveConfig(config)
      showMsg({ kind: 'success', title: '保存成功', text: '配置已保存到当前浏览器' })
    } catch (err) {
      showMsg({ kind: 'error', title: '保存失败', text: err.message })
    }
  }

  async function run() {
    setRunning(true)
    try {
      const reply = await chrome.runtime.sendMessage({ type: 'RUN_SITE', siteId })
      if (reply?.ok === false) throw new Error(reply.error)
      showMsg({ kind: 'success', title: '任务已启动', text: `正在打开 ${sites[siteId].name} 签到页面` })
    } catch (err) {
      showMsg({ kind: 'error', title: '启动失败', text: err.message })
    } finally { setRunning(false) }
  }

  if (!config) return <div className="boot"><CalendarCheck /><span>正在载入签到控制台…</span></div>
  const site = sites[siteId] || sites.hhclub
  return <div className={`app-shell ${collapsed ? 'is-collapsed' : ''}`}>
    <Sidebar active={site.id} collapsed={collapsed} page={page} onPage={setPage} onToggle={toggleSidebar} query={query} onQuery={setQuery} />
    <Header page={page} site={site} onSave={save} />
    <Message msg={msg} onClose={() => setMsg(null)} />
    <main className="app-main">
      {page === 'sites' && <SitePage site={site} config={config} result={results[site.id]} history={history} running={running} onRun={run} onVisit={() => { chrome.tabs.create({ url: site.attendanceUrl }); showMsg({ kind: 'info', title: '正在打开站点', text: site.name }) }} onToggle={enabled => { const setting = { ...config.sites[site.id], enabled }; setConfig({ ...config, sites: { ...config.sites, [site.id]: setting } }); showMsg({ kind: 'info', title: enabled ? '站点已启用' : '站点已停用', text: '点击“保存更改”后生效' }) }} onConfig={setting => setConfig({ ...config, sites: { ...config.sites, [site.id]: setting } })} />}
      {page === 'history' && <RecordsPage history={history} />}
      {page === 'notify' && <NotifyPage config={config} onChange={moviePilot => setConfig({ ...config, moviePilot })} />}
    </main>
  </div>
}
