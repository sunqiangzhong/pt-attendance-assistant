import React, { useMemo, useRef, useState, useEffect } from 'react'
import { CalendarClock, ExternalLink, History, Pencil, Plus, Save, Search, Send, Settings2, Trash2 } from 'lucide-react'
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

function AppHeader({ onAdd, onCron, onHistory, onMoviePilot, onSave }) {
  return <header className="app-header"><div className="brand"><img src="../icons/logo-48.png" alt="" /><div><strong>PT 签到助手</strong><span>自动签到控制台</span></div></div><div className="header-actions"><button className="icon-btn" onClick={onCron} title="通用 Cron" aria-label="通用 Cron"><CalendarClock /></button><Button kind="outline" onClick={onMoviePilot}><Settings2 />MoviePilot</Button><button className="icon-btn" onClick={onHistory} title="签到记录" aria-label="签到记录"><History /></button><Button kind="outline" onClick={onSave}><Save />保存</Button><Button onClick={onAdd}><Plus />添加站点</Button></div></header>
}

function SiteTable({ config, items, results, onEdit, onRun, onToggle, onVisit }) {
  return <div className="table-shell"><table><thead><tr><th>站点</th><th>类型</th><th>签到计划</th><th>最近执行</th><th>启用</th><th>操作</th></tr></thead><tbody>{items.map((site, idx) => {
    const setting = site.mode === 'redirect' ? site : config.sites[site.id]
    const cron = resolveCron(setting, config.defaultCron)
    const result = results[site.id]
    const name = <><span className="site-mark" style={{ background: colors[idx % colors.length] }}>{site.name.slice(0, 3).toUpperCase()}</span><span><strong>{site.name}</strong><small>{getHost(site.attendanceUrl)}</small></span></>
    return <tr key={site.id}><td><div className={`site-cell ${site.mode === 'redirect' ? 'is-link' : ''}`} onClick={site.mode === 'redirect' ? () => onVisit(site) : undefined}>{name}{site.mode === 'redirect' ? <ExternalLink /> : null}</div></td><td><span className={`tag ${site.mode === 'redirect' ? 'custom' : ''}`}>{site.mode === 'redirect' ? '跳转型' : '内置适配器'}</span></td><td><div className="cron-cell"><strong>{setting.useDefaultCron ? '通用 Cron' : cron}</strong><small>下次：{nextRun(cron)}</small></div></td><td><div className="result-cell"><span className={`result-dot ${result?.state === 'success' ? 'ok' : result?.state || ''}`} /><span><strong>{result?.message || '暂无执行记录'}</strong><small>{fmtTime(result?.time)}</small></span></div></td><td><Switch label={`启用 ${site.name}`} checked={setting.enabled} onCheckedChange={enabled => onToggle(site, { ...setting, enabled })} /></td><td><div className="row-actions"><button title="编辑" onClick={() => onEdit(site)}><Pencil /></button><button title="立即执行" onClick={() => onRun(site)}><Send /></button></div></td></tr>
  })}</tbody></table>{!items.length ? <div className="empty"><Search />没有匹配的站点</div> : null}</div>
}

function SiteDialog({ config, site, onClose, onDelete, onSave }) {
  const isNew = !site
  const isRedirect = isNew || site.mode === 'redirect'
  const source = isNew ? { name: '', homeUrl: '', attendanceUrl: '', enabled: true, useDefaultCron: true, cron: config.defaultCron, prompt: '' } : site.mode === 'redirect' ? site : { ...site, ...config.sites[site.id] }
  const [draft, setDraft] = useState(source)
  const [err, setErr] = useState('')

  function submit(event) {
    event.preventDefault()
    try {
      parseCron(draft.useDefaultCron ? config.defaultCron : draft.cron)
      if (isRedirect) {
        if (!draft.name.trim()) throw new Error('请输入站点名称')
        const home = new URL(draft.homeUrl)
        const attendance = new URL(draft.attendanceUrl)
        if (!['http:', 'https:'].includes(home.protocol) || !['http:', 'https:'].includes(attendance.protocol)) throw new Error('只支持 HTTP 或 HTTPS 地址')
        onSave({ ...draft, id: site?.id || `custom-${crypto.randomUUID()}`, name: draft.name.trim(), homeUrl: home.href, attendanceUrl: attendance.href, hosts: [...new Set([home.host, attendance.host])], matches: [`${attendance.origin}/*`], mode: 'redirect' })
      } else onSave({ enabled: draft.enabled, useDefaultCron: draft.useDefaultCron, cron: draft.cron, prompt: draft.prompt || '' })
    } catch (error) { setErr(error.message) }
  }

  return <Dialog open title={isNew ? '添加跳转型站点' : `编辑 ${site.name}`} text={isRedirect ? '跳转型站点将在计划时间直接打开签到页面。' : '配置该站点的签到计划和识图提示词。'} onOpenChange={open => { if (!open) onClose() }}><form className="modal-form" onSubmit={submit}>{isRedirect ? <><Field label="站点名称"><input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></Field><Field label="站点首页"><input required type="url" value={draft.homeUrl} onChange={event => setDraft({ ...draft, homeUrl: event.target.value })} /></Field><Field label="签到地址"><input required type="url" value={draft.attendanceUrl} onChange={event => setDraft({ ...draft, attendanceUrl: event.target.value })} /></Field></> : <div className="site-readonly"><strong>{site.name}</strong><span>{site.attendanceUrl}</span></div>}<div className="toggle-row"><div><strong>使用通用 Cron</strong><span>{config.defaultCron}</span></div><Switch label="使用通用 Cron" checked={draft.useDefaultCron} onCheckedChange={useDefaultCron => setDraft({ ...draft, useDefaultCron })} /></div>{!draft.useDefaultCron ? <Field label="独立 Cron 表达式"><input value={draft.cron} onChange={event => setDraft({ ...draft, cron: event.target.value })} placeholder="0 8 * * *" /><small>格式：分 时 日 月 周</small></Field> : null}{!isRedirect ? <Field label="Prompt 提示词"><textarea rows="4" value={draft.prompt || ''} onChange={event => setDraft({ ...draft, prompt: event.target.value })} placeholder="仅在该站点需要 Agent 处理时使用" /></Field> : null}<div className="toggle-row"><div><strong>启用站点</strong><span>关闭后不再执行自动签到</span></div><Switch label="启用站点" checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} /></div>{err ? <div className="form-error">{err}</div> : null}<footer>{!isNew && isRedirect ? <Button className="delete-btn" kind="outline" type="button" onClick={() => onDelete(site)}><Trash2 />删除</Button> : null}<span /><Button kind="outline" type="button" onClick={onClose}>取消</Button><Button type="submit">保存站点</Button></footer></form></Dialog>
}

function CronDialog({ cron, onClose, onSave }) {
  const [value, setValue] = useState(cron)
  const [err, setErr] = useState('')
  function submit(event) { event.preventDefault(); try { parseCron(value); onSave(value.trim()) } catch (error) { setErr(error.message) } }
  return <Dialog open title="通用 Cron" text="选择使用通用计划的站点将统一采用此表达式。" onOpenChange={open => { if (!open) onClose() }}><form className="modal-form" onSubmit={submit}><Field label="Cron 表达式"><input autoFocus value={value} onChange={event => setValue(event.target.value)} placeholder="0 8 * * *" /><small>当前下次执行：{nextRun(value)}</small></Field>{err ? <div className="form-error">{err}</div> : null}<footer><Button kind="outline" type="button" onClick={onClose}>取消</Button><Button type="submit">保存通用计划</Button></footer></form></Dialog>
}

function MoviePilotDialog({ config, onChange, onClose }) {
  const mp = config.moviePilot
  return <Dialog open title="MoviePilot 设置" text="用于结果通知和 Agent 识图。" onOpenChange={open => { if (!open) onClose() }}><div className="modal-form"><div className="toggle-row"><div><strong>启用通知</strong><span>签到完成后推送执行结果</span></div><Switch label="启用通知" checked={mp.enabled} onCheckedChange={enabled => onChange({ ...mp, enabled })} /></div><Field label="MoviePilot 地址"><input value={mp.baseUrl} onChange={event => onChange({ ...mp, baseUrl: event.target.value })} /></Field><Field label="API 令牌"><input type="password" value={mp.apiKey} onChange={event => onChange({ ...mp, apiKey: event.target.value })} /></Field><Field label="Agent 路径"><input value={mp.agentPath} onChange={event => onChange({ ...mp, agentPath: event.target.value })} /></Field><Field label="Agent Bearer Token"><input type="password" value={mp.agentToken} onChange={event => onChange({ ...mp, agentToken: event.target.value })} /></Field><footer><Button onClick={onClose}>完成</Button></footer></div></Dialog>
}

function HistoryDialog({ history, onClose }) {
  return <Dialog open title="签到记录" text={`最近 ${history.length} 条执行结果`} onOpenChange={open => { if (!open) onClose() }}><div className="record-list">{history.map((item, idx) => <div className="record" key={`${item.time}-${idx}`}><span className={`result-dot ${item.state === 'success' ? 'ok' : item.state}`} /><div><strong>{item.siteName || sites[item.siteId]?.name || item.siteId}</strong><small>{item.message}</small></div><time>{fmtTime(item.time)}</time></div>)}{!history.length ? <div className="empty"><History />暂无签到记录</div> : null}</div></Dialog>
}

export function App() {
  const [config, setConfig] = useState(null)
  const [results, setResults] = useState({})
  const [history, setHistory] = useState([])
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState('')
  const [editSite, setEditSite] = useState(null)
  const [msg, setMsg] = useState(null)
  const msgTimer = useRef()

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }).then(state => { setConfig(state.config); setResults(state.results); setHistory(state.history || []) })
    const onStore = changes => { if (changes.results) setResults(changes.results.newValue || {}); if (changes.history) setHistory(changes.history.newValue || []) }
    chrome.storage.onChanged.addListener(onStore)
    return () => { clearTimeout(msgTimer.current); chrome.storage.onChanged.removeListener(onStore) }
  }, [])

  function showMsg(next) { clearTimeout(msgTimer.current); setMsg(next); msgTimer.current = setTimeout(() => setMsg(null), 3200) }
  const allSites = useMemo(() => config ? [...Object.values(sites), ...config.customSites] : [], [config])
  const visible = useMemo(() => allSites.filter(site => `${site.name} ${site.attendanceUrl}`.toLowerCase().includes(query.toLowerCase())), [allSites, query])

  async function store(next, title, text) { setConfig(next); await saveConfig(next); showMsg({ kind: 'success', title, text }) }
  async function save() { try { parseCron(config.defaultCron); Object.values(config.sites).forEach(item => parseCron(item.useDefaultCron ? config.defaultCron : item.cron)); config.customSites.forEach(item => parseCron(item.useDefaultCron ? config.defaultCron : item.cron)); await saveConfig(config); showMsg({ kind: 'success', title: '保存成功', text: '全部配置已更新' }) } catch (error) { showMsg({ kind: 'error', title: '保存失败', text: error.message }) } }
  function updateSite(site, setting) { if (site.mode === 'redirect') setConfig(current => ({ ...current, customSites: current.customSites.map(item => item.id === site.id ? { ...item, ...setting } : item) })); else setConfig(current => ({ ...current, sites: { ...current.sites, [site.id]: setting } })) }
  async function saveSite(value) { const next = editSite ? editSite.mode === 'redirect' ? { ...config, customSites: config.customSites.map(item => item.id === editSite.id ? value : item) } : { ...config, sites: { ...config.sites, [editSite.id]: value } } : { ...config, customSites: [...config.customSites, value] }; await store(next, editSite ? '站点已更新' : '站点已添加', value.name || editSite.name); setModal(''); setEditSite(null) }
  async function deleteSite(site) { if (!confirm(`确定删除站点“${site.name}”吗？`)) return; await store({ ...config, customSites: config.customSites.filter(item => item.id !== site.id) }, '站点已删除', site.name); setModal(''); setEditSite(null) }
  async function runSite(site) { try { const reply = await chrome.runtime.sendMessage({ type: 'RUN_SITE', siteId: site.id }); if (reply?.ok === false) throw new Error(reply.error); showMsg({ kind: 'success', title: '任务已启动', text: site.mode === 'redirect' ? '已打开签到页面' : `正在执行 ${site.name} 签到` }) } catch (error) { showMsg({ kind: 'error', title: '执行失败', text: error.message }) } }

  if (!config) return <div className="boot"><img src="../icons/logo-128.png" alt="" /><span>正在载入签到助手…</span></div>
  return <div className="app-shell"><Message msg={msg} onClose={() => setMsg(null)} /><AppHeader onAdd={() => { setEditSite(null); setModal('site') }} onCron={() => setModal('cron')} onHistory={() => setModal('history')} onMoviePilot={() => setModal('moviepilot')} onSave={save} /><main className="app-main"><section className="page-title"><div><h1>站点管理</h1><p>集中管理签到计划与站点执行状态。</p></div><div className="list-tools"><div className="search"><Search /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索站点或域名" /></div><span>共 {visible.length} 个站点</span></div></section><SiteTable config={config} items={visible} results={results} onEdit={site => { setEditSite(site); setModal('site') }} onRun={runSite} onToggle={updateSite} onVisit={site => chrome.tabs.create({ url: site.attendanceUrl })} /></main>{modal === 'site' ? <SiteDialog key={editSite?.id || 'new'} config={config} site={editSite} onClose={() => setModal('')} onDelete={deleteSite} onSave={saveSite} /> : null}{modal === 'cron' ? <CronDialog cron={config.defaultCron} onClose={() => setModal('')} onSave={cron => { store({ ...config, defaultCron: cron }, '通用 Cron 已更新', cron); setModal('') }} /> : null}{modal === 'moviepilot' ? <MoviePilotDialog config={config} onChange={moviePilot => setConfig({ ...config, moviePilot })} onClose={() => setModal('')} /> : null}{modal === 'history' ? <HistoryDialog history={history} onClose={() => setModal('')} /> : null}</div>
}
