import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, Check, CalendarOff, IndianRupee, Percent, Star, Timer, UserCheck, Users, X } from 'lucide-react'
import { useStore } from '../../store'
import { Badge, Card, Person } from '../../ui'
import { TODAY, fmtDate } from '../../utils'
import { compact, hrmInsights } from '../../insights'
import { DecisionCentre, Kpi, Section, WhatChanged, pctChange } from './parts'

export default function HrmDash() {
  const { S, set, emp, toast } = useStore()
  const h = hrmInsights(S)
  const attDelta = Math.round((h.attNow - h.attPrev) * 10) / 10
  const payDelta = pctChange(h.projNet, h.netPrev)
  const decide = (p, status) => { set(p.k, (a) => a.map((x) => (x.id === p.id ? { ...x, status, decidedBy: 'Rajesh Patil', decidedOn: TODAY } : x))); toast(`Request ${status.toLowerCase()}`) }
  const dist = [['≥ 4.5', (r) => r.score >= 4.5], ['4.0–4.5', (r) => r.score >= 4 && r.score < 4.5], ['3.0–4.0', (r) => r.score >= 3 && r.score < 4], ['< 3.0', (r) => r.weeks && r.score < 3]].map(([name, f], k) => ({ name, n: h.rated.filter(f).length, fill: ['#f672a7', '#1abc9c', '#6658dd', '#f1556c'][k] }))
  const pay = [{ name: 'Last month', v: Math.round(h.netPrev) }, { name: 'This month (proj.)', v: Math.round(h.projNet) }]
  const changes = [
    { tone: attDelta >= 0 ? 'good' : 'bad', head: 'Attendance', text: `${h.attNow}% in the last 6 working days (${attDelta >= 0 ? '+' : ''}${attDelta} pts vs previous 6).` },
    { tone: h.lateOff.length ? 'warn' : 'good', head: 'Punctuality', text: h.lateOff.length ? `${h.lateOff.length} employee(s) crossed 3 late marks this month.` : 'nobody has crossed the late-mark limit this month.' },
    { tone: h.otPct > h.OT_BUDGET_PCT ? 'bad' : 'good', head: 'Overtime', text: `${compact(h.otCostM)} projected (${h.otPct}% of payroll, budget ${h.OT_BUDGET_PCT}%).` },
    { tone: 'info', head: 'Salary lost to absence & late', text: `${compact(h.lopCost)} projected this month, money not paid for unworked days.` },
    { tone: h.pip.length ? 'warn' : 'good', head: 'Performance', text: `average rating ${h.avgRating}/5; ${h.promo.length} promotion candidate(s); ${h.pip.length} below 3.0.` },
  ]

  return (
    <div className="page">
      <div className="hero">
        <div><h2>HRM dashboard</h2><p>{fmtDate(TODAY)} · Workforce cost, attendance discipline, approvals and performance, with a recommended action for each</p></div>
        <div className="actions">
          <Link to="/leave?tab=ot&new=1" className="btn"><Timer size={15} /> Add overtime</Link>
          <Link to="/leave?tab=leave&new=1" className="btn"><CalendarOff size={15} /> Apply leave</Link>
          <Link to="/attendance" className="btn primary"><UserCheck size={15} /> Attendance</Link>
        </div>
      </div>

      <div className="grid g6">
        <Kpi icon={Users} color="c-blue" label="Active headcount" value={h.active.length} sub={`${S.employees.length - h.active.length} resigned · ${h.staff.length} field/plant`} to="/employees" />
        <Kpi icon={UserCheck} color="c-green" label="Attendance (6 days)" value={`${h.attNow}%`} delta={attDelta} unit=" pt" sub={`Unplanned absence ${h.absentRecent}%`} to="/attendance" />
        <Kpi icon={IndianRupee} color="c-violet" label="Payroll (net, projected)" value={compact(h.projNet)} delta={payDelta} unit="%" goodWhen="down" sub={`Last month ${compact(h.netPrev)}`} to="/payroll" />
        <Kpi icon={Timer} color="c-amber" label="OT cost vs budget" value={`${h.otPct}%`} delta={Math.round((h.otPct - h.otPctPrev) * 10) / 10} unit=" pt" goodWhen="down" sub={`Budget ${h.OT_BUDGET_PCT}% of payroll`} to="/leave?tab=ot" />
        <Kpi icon={Star} color="c-orange" label="Average rating" value={`${h.avgRating} / 5`} sub={`${h.awaitingRating} awaiting rating`} to="/performance" />
        <Kpi icon={Award} color="c-red" label="Bonus pool (indicative)" value={compact(h.bonusPool)} sub={`${h.promo.length} promotion candidate(s)`} to="/performance" />
      </div>

      <div className="dash-split">
        <div className="dash-left">


      <Section>Workforce & attendance</Section>
      <div className="grid g-main">
        <Card title="Attendance · last 14 working days" sub="Present, late and unplanned absent" action={<Link to="/attendance" className="btn sm ghost">Open</Link>}>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={h.trend}><defs><linearGradient id="gh" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6658dd" stopOpacity={0.35} /><stop offset="100%" stopColor="#6658dd" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} width={28} allowDecimals={false} /><Tooltip /><Legend />
              <Area type="monotone" dataKey="Present" stroke="#6658dd" strokeWidth={2.5} fill="url(#gh)" /><Area type="monotone" dataKey="Late" stroke="#f7b84b" strokeWidth={2} fill="#f7b84b22" /><Area type="monotone" dataKey="Absent" stroke="#f1556c" strokeWidth={2} fill="#f1556c1a" /></AreaChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Site scorecard" sub="Last 6 working days vs the 6 before">
          <div className="tbl-wrap"><table className="sub-tbl"><thead><tr><th>Site</th><th>Staff</th><th>Attend.</th><th>Trend</th></tr></thead>
            <tbody>{h.bySite.map((s) => { const d = Math.round((s.att - s.prev) * 10) / 10; return <tr key={s.site.id}><td>{s.site.name}<br /><small className="hint">{s.site.mode} · {s.late} late</small></td><td>{s.n}</td><td><Badge t={s.att >= 90 ? 'ok' : s.att >= 80 ? 'warn' : 'bad'}>{s.att}%</Badge></td><td style={{ color: d >= 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 800 }}>{d >= 0 ? '▲' : '▼'} {Math.abs(d)}</td></tr> })}</tbody></table></div>
          <div style={{ marginTop: 14 }}><small className="hint">Overtime vs {h.OT_BUDGET_PCT}% budget</small>
            <div className="meter" style={{ marginTop: 8 }}><i style={{ width: `${Math.min(100, (h.otPct / (h.OT_BUDGET_PCT * 2)) * 100)}%`, background: h.otPct > h.OT_BUDGET_PCT ? 'var(--bad)' : 'var(--ok)' }} /><u style={{ left: '50%' }} /></div></div>
        </Card>
      </div>

      <Section>Cost outlook</Section>
      <div className="grid g2">
        <Card title="Payroll: last month vs projection"><ResponsiveContainer width="100%" height={240}><BarChart data={pay}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis interval={0} dataKey="name" tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false} /><YAxis width={48} tick={{ fontSize: 11 }} tickFormatter={(v) => compact(v)} /><Tooltip formatter={(v) => compact(v)} /><Bar dataKey="v" name="Net payroll" radius={[6, 6, 0, 0]}><Cell fill="#8391a2" /><Cell fill="#6658dd" /></Bar></BarChart></ResponsiveContainer></Card>
        <Card title="Gross salary by site"><ResponsiveContainer width="100%" height={240}><BarChart data={h.costBySite}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis width={48} tick={{ fontSize: 11 }} tickFormatter={(v) => compact(v)} /><Tooltip formatter={(v) => compact(v)} /><Bar dataKey="Salary" fill="#1abc9c" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></Card>
      </div>

      <Section>Approvals & people</Section>
      <div className="grid g-main">
        <Card title="Approval queue" sub="Oldest first. Approve here or open the request" action={<Badge t={h.pend.some((p) => p.age >= 3) ? 'bad' : 'info'}>{h.pend.length} open</Badge>}>
          {h.pend.length === 0 && <div className="empty">All caught up</div>}
          {h.pend.slice(0, 7).map((p) => (
            <div className="list-row" key={p.k + p.id}>
              <div className="grow"><Person e={emp(p.who)} sub={p.label} /></div>
              <Badge t={p.age >= 3 ? 'bad' : p.age >= 1 ? 'warn' : 'info'}>{p.age}d</Badge>
              {['leaves', 'overtime', 'expenses', 'lateRequests'].includes(p.k) ? <><button className="btn sm ok" onClick={() => decide(p, 'Approved')}><Check size={14} /></button><button className="btn sm bad" onClick={() => decide(p, 'Rejected')}><X size={14} /></button></> : <Link to={p.to} className="btn sm">Open</Link>}
            </div>))}
        </Card>
        <Card title="Performance snapshot" sub="Average rating distribution" action={<Link to="/performance" className="btn sm ghost">Report</Link>}>
          <ResponsiveContainer width="100%" height={150}><BarChart data={dist}><XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} width={22} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="n" name="Employees" radius={[6, 6, 0, 0]}>{dist.map((d, k) => <Cell key={k} fill={d.fill} />)}</Bar></BarChart></ResponsiveContainer>
          {h.promo.slice(0, 2).map((r) => <div className="list-row" key={r.e.id}><Award size={17} color="#f672a7" /><div className="grow"><b>{r.e.name}</b><small>Promotion candidate · {r.score.toFixed(2)}</small></div></div>)}
          {h.pip.slice(0, 2).map((r) => <div className="list-row" key={r.e.id}><Percent size={17} color="var(--bad)" /><div className="grow"><b>{r.e.name}</b><small>Improvement plan · {r.score.toFixed(2)}</small></div></div>)}
        </Card>
      </div>
        </div>
        <aside className="dash-right">
          <DecisionCentre compact items={h.decisions} limit={6} title="Recommended HR decisions" />
        
          <Card title="What changed" sub="Auto summary"><WhatChanged lines={changes} /></Card>
        </aside>
      </div>
    </div>
  )
}
