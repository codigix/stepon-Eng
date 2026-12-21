import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, Minus } from 'lucide-react'
import { Badge } from '../../ui'

const SEV = { high: ['bad', 'High'], med: ['warn', 'Medium'], low: ['info', 'Low'] }

/** KPI tile with change vs previous period. goodWhen: which direction is good ('up' | 'down'). */
export function Kpi({ icon: Icon, color, label, value, delta, unit = '', goodWhen = 'up', sub, to, hint }) {
  const has = delta !== undefined && delta !== null && Number.isFinite(delta)
  const flat = has && Math.abs(delta) < 0.05
  const good = has && !flat && (goodWhen === 'up' ? delta > 0 : delta < 0)
  const body = (
    <div className="card kpi">
      <div className="kpi-top"><div className={`ico ${color}`}><Icon size={20} /></div>
        {has && <span className={`kpi-delta ${flat ? 'flat' : good ? 'good' : 'bad'}`}>{flat ? <Minus size={13} /> : delta > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(delta)}{unit}</span>}</div>
      <div className="kpi-val">{value}</div>
      <div className="kpi-lbl">{label}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
      {hint && <div className="kpi-hint">{hint}</div>}
    </div>
  )
  return to ? <Link to={to} className="kpi-link">{body}</Link> : body
}

/** Ranked list of recommended decisions, each with impact and a direct action */
export function DecisionCentre({ items, limit = 8, filters = false, compact = false, title = 'Decisions needed', sub = 'Ranked by urgency and money at stake' }) {
  const [f, setF] = useState('All')
  const [all, setAll] = useState(false)
  const list = items.filter((d) => f === 'All' || (f === 'High' ? d.sev === 'high' : d.area === f))
  const shown = all ? list : list.slice(0, limit)
  const high = items.filter((d) => d.sev === 'high').length
  return (
    <div className={`card ${compact ? "dec-compact" : ""}`} id="decisions">
      <div className="card-h"><div><h3>{title}</h3><small>{sub}</small></div>
        <div className="chips">{filters ? ['All', 'High', 'HRM', 'Inventory'].map((x) => <button key={x} className={`chip ${f === x ? 'on' : ''}`} onClick={() => setF(x)}>{x}{x === 'High' ? ` (${high})` : ''}</button>) : <Badge t={high ? 'bad' : 'ok'}>{high} high priority</Badge>}</div></div>
      <div className="card-b">
        {shown.length === 0 && <div className="empty"><CheckCircle2 size={18} /> No decisions pending. Everything is within policy.</div>}
        {shown.map((d) => (
          <div className={`dec dec-${d.sev}`} key={d.id}>
            <div className="dec-bar" />
            <div className="dec-main">
              <div className="dec-t"><Badge t={SEV[d.sev][0]}>{SEV[d.sev][1]}</Badge> <Badge t={d.area === 'HRM' ? 'violet' : 'info'}>{d.area}</Badge> <b>{d.title}</b></div>
              <div className="dec-d">{d.detail}</div>
            </div>
            <div className="dec-side">{d.impactLabel && <div className="dec-imp">{d.impactLabel}</div>}<Link to={d.to} className="btn sm primary">{d.action} <ArrowRight size={13} /></Link></div>
          </div>
        ))}
        {list.length > limit && <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>{all ? 'Show top ' + limit : `Show all ${list.length} decisions`}</button>}
      </div>
    </div>
  )
}

/** "What changed" bullets */
export function WhatChanged({ lines }) {
  return <ul className="insights">{lines.filter(Boolean).map((l, i) => <li key={i} className={l.tone}><b>{l.head}</b> {l.text}</li>)}</ul>
}

export const pctChange = (now, prev) => (prev ? Math.round(((now - prev) / prev) * 1000) / 10 : null)
export const Section = ({ children }) => <div className="sec-title">{children}</div>
