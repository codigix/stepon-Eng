import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertOctagon, Boxes, CalendarClock, ClipboardList, IndianRupee, Percent, Timer, UserCheck } from 'lucide-react'
import { useStore } from '../../store'
import { Badge, Card } from '../../ui'
import { TODAY, fmtDate } from '../../utils'
import { compact, execInsights } from '../../insights'
import { DecisionCentre, Kpi, Section, WhatChanged, pctChange } from './parts'

const hi = (n) => (n > 0 ? '+' : '') + n

export default function ExecDashboard() {
  const { S } = useStore()
  const x = execInsights(S), h = x.h, i = x.i
  const high = x.decisions.filter((d) => d.sev === 'high').length
  const payDelta = pctChange(h.projNet, h.netPrev)
  const attDelta = Math.round((h.attNow - h.attPrev) * 10) / 10
  const risk = [{ name: 'Expired', v: Math.round(i.expiredValue) }, { name: 'Expiring ≤60 d', v: Math.round(i.soonValue) }, { name: 'Rejected', v: Math.round(i.rejectedValue) }, { name: 'QC delayed', v: Math.round(i.qcLate.reduce((t, y) => t + y.value, 0)) }]
  const ccChart = x.costCentres.map((c) => ({ name: c.c.name.split(' ').slice(0, 2).join(' '), Material: c.material, Expenses: c.expenses, Overtime: c.ot }))
  const expDelta = pctChange(x.expMonth, x.expPrev)
  const changes = [
    { tone: attDelta >= 0 ? 'good' : 'bad', head: 'Attendance', text: `${h.attNow}% over the last 6 working days, ${attDelta >= 0 ? 'up' : 'down'} ${Math.abs(attDelta)} pts from ${h.attPrev}%.` },
    { tone: payDelta > 3 ? 'warn' : 'info', head: 'Payroll', text: `projected net ${compact(h.projNet)} vs ${compact(h.netPrev)} last month${payDelta !== null ? ` (${hi(payDelta)}%)` : ''}.` },
    { tone: h.otPct > h.OT_BUDGET_PCT ? 'bad' : 'good', head: 'Overtime', text: `${h.otPct}% of payroll against a ${h.OT_BUDGET_PCT}% budget (last month ${h.otPctPrev}%).` },
    { tone: expDelta > 20 ? 'warn' : 'info', head: 'Site expenses', text: `${compact(x.expMonth)} this month vs ${compact(x.expPrev)} last month; ${compact(x.expPend)} still awaiting approval.` },
    { tone: i.atRisk > i.stockValue * 0.1 ? 'bad' : 'warn', head: 'Stock at risk', text: `${compact(i.atRisk)} (${i.stockValue ? Math.round((i.atRisk / i.stockValue) * 100) : 0}% of stock value) is expired, expiring, rejected or stuck in QC.` },
    h.incidents4w ? { tone: 'bad', head: 'Safety', text: `${h.incidents4w} incident(s) in the last 4 weeks.` } : { tone: 'good', head: 'Safety', text: 'no incidents in the last 4 weeks.' },
  ]

  return (
    <div className="page">
      <div className="hero">
        <div><h2>Owner dashboard</h2><p>{fmtDate(TODAY)} · What needs your decision, what it costs, and what is coming next</p>
          <div className="stat-row"><div><b>{x.decisions.length}</b><small>decisions open</small></div><div><b>{high}</b><small>high priority</small></div><div><b>{compact(i.atRisk)}</b><small>stock at risk</small></div><div><b>{h.pend.length}</b><small>approvals waiting</small></div></div></div>
        <div className="actions"><Link to="/payroll" className="btn">Payroll</Link><Link to="/stock/overview" className="btn primary">Stock</Link></div>
      </div>

      <div className="grid g6">
        <Kpi icon={IndianRupee} color="c-blue" label="Payroll (net, projected)" value={compact(h.projNet)} delta={payDelta} unit="%" goodWhen="down" sub={`Last month ${compact(h.netPrev)}`} to="/payroll" />
        <Kpi icon={UserCheck} color="c-green" label="Attendance (6 days)" value={`${h.attNow}%`} delta={attDelta} unit=" pt" sub={`${h.absentRecent}% unplanned absence`} to="/attendance" />
        <Kpi icon={Timer} color="c-amber" label="Overtime cost" value={`${h.otPct}%`} delta={Math.round((h.otPct - h.otPctPrev) * 10) / 10} unit=" pt" goodWhen="down" sub={`Budget ${h.OT_BUDGET_PCT}% · ${compact(h.otCostM)}`} to="/leave?tab=ot" />
        <Kpi icon={Boxes} color="c-violet" label="Stock value" value={compact(i.stockValue)} sub={`${i.reorder.length} to reorder (${compact(i.reorderValue)})`} to="/stock/overview" />
        <Kpi icon={AlertOctagon} color="c-red" label="Stock at risk" value={compact(i.atRisk)} sub={`${i.stockValue ? Math.round((i.atRisk / i.stockValue) * 100) : 0}% of stock`} to="/stock/batches" />
        <Kpi icon={ClipboardList} color="c-orange" label="Approvals waiting" value={h.pend.length + i.pendAdj.length + i.itemsPending.length} sub={h.pend[0] ? `Oldest ${h.pend[0].age} day(s)` : 'None'} />
      </div>

      <div className="dash-split">
        <div className="dash-left">


      <Section>What changed</Section>
      <div className="grid g-main">
        <Card title="Business summary" sub="Auto-generated from live data"><WhatChanged lines={changes} /></Card>
        <Card title="Outlook · next 30 days" sub="Cash and capacity to plan for">
          {x.outlook.map(([l, v, s]) => <div className="list-row" key={l}><div className="grow"><b>{l}</b><small>{s}</small></div><b>{v}</b></div>)}
        </Card>
      </div>

      <Section>Where the money goes</Section>
      <div className="grid g-main">
        <Card title="Cost by project · this month" sub="Material issued + site expenses + overtime, per cost centre">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={ccChart} layout="vertical" margin={{ left: 20 }}><CartesianGrid horizontal={false} stroke="#eef0f5" /><XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => compact(v)} /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => compact(v)} /><Legend />
              <Bar dataKey="Material" stackId="a" fill="#6658dd" /><Bar dataKey="Expenses" stackId="a" fill="#f7b84b" /><Bar dataKey="Overtime" stackId="a" fill="#f672a7" radius={[0, 6, 6, 0]} /></BarChart>
          </ResponsiveContainer>
          <table className="sub-tbl" style={{ marginTop: 8 }}><thead><tr><th>Project</th><th>Material</th><th>Expenses</th><th>Overtime</th><th>Total</th></tr></thead>
            <tbody>{x.costCentres.map((c) => <tr key={c.c.id}><td>{c.c.name}</td><td>{compact(c.material)}</td><td>{compact(c.expenses)}</td><td>{compact(c.ot)}</td><td><b>{compact(c.total)}</b></td></tr>)}</tbody></table>
        </Card>
        <Card title="Stock value at risk" sub="Money that may be lost or stuck">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={risk}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} width={46} tickFormatter={(v) => compact(v)} /><Tooltip formatter={(v) => compact(v)} /><Bar dataKey="v" name="Value" fill="#f1556c" radius={[6, 6, 0, 0]} /></BarChart>
          </ResponsiveContainer>
          <div className="note warn" style={{ marginTop: 8 }}>Slow-moving stock (no issue in 60 days): <b>{compact(i.slowValue)}</b> across {i.slow.length} items.</div>
        </Card>
      </div>

      <Section>People health</Section>
      <div className="grid g-main">
        <Card title="Attendance · last 14 working days" action={<Link to="/attendance" className="btn sm ghost">Details</Link>}>
          <ResponsiveContainer width="100%" height={290}>
            <AreaChart data={h.trend}><defs><linearGradient id="gx" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6658dd" stopOpacity={0.35} /><stop offset="100%" stopColor="#6658dd" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} width={28} allowDecimals={false} /><Tooltip /><Legend />
              <Area type="monotone" dataKey="Present" stroke="#6658dd" strokeWidth={2.5} fill="url(#gx)" /><Area type="monotone" dataKey="Late" stroke="#f7b84b" strokeWidth={2} fill="#f7b84b22" /><Area type="monotone" dataKey="Absent" stroke="#f1556c" strokeWidth={2} fill="#f1556c1a" /></AreaChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Site scorecard" sub="Last 6 working days">
          {h.bySite.map((s) => <div className="list-row" key={s.site.id}><div className="grow"><b>{s.site.name}</b><small>{s.n} staff · {s.late} late marks</small></div><Badge t={s.att >= 90 ? 'ok' : s.att >= 80 ? 'warn' : 'bad'}>{s.att}%</Badge></div>)}
          <div className="list-row"><CalendarClock size={18} color="var(--info)" /><div className="grow"><b>{h.upcoming.length} approved leave(s) coming up</b><small>Next 3 weeks</small></div></div>
        </Card>
      </div>
        </div>
        <aside className="dash-right">
          <DecisionCentre compact items={x.decisions} filters limit={7} />
        </aside>
      </div>
    </div>
  )
}
