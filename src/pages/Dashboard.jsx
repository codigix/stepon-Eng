import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Check, X, Users, UserCheck, CalendarOff, Clock4, Receipt, Wallet, ArrowRight, Trophy, Fingerprint } from 'lucide-react'
import { useStore } from '../store'
import InventoryDashboard from './InventoryDashboard'
import { Badge, Card, Person, Stat } from '../ui'
import { TODAY, computePayroll, fmtDate, inr, pad } from '../utils'

const COLORS = ['#6658dd', '#1abc9c', '#f7b84b', '#f672a7', '#4fc6e1']

export function HrmDashboard() {
  const { S, set, emp, cc, toast } = useStore()
  const active = S.employees.filter((e) => e.status === 'Active')
  const todayIds = new Set(S.attendance.filter((a) => a.date === TODAY).map((a) => a.empId))
  const onLeave = S.leaves.filter((l) => l.status === 'Approved' && l.from <= TODAY && l.to >= TODAY)
  const lateToday = S.attendance.filter((a) => a.date === TODAY && a.inTime > S.company.lateAfter)
  const lateIds = new Set(lateToday.map((a) => a.empId))

  // last 10 working days attendance trend
  const trend = []
  for (let i = 12; i >= 0; i--) {
    const d = new Date(TODAY + 'T00:00:00'); d.setDate(d.getDate() - i)
    if (d.getDay() === 0) continue
    const ds = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const rows = S.attendance.filter((a) => a.date === ds)
    trend.push({ day: ds.slice(8) + ' ' + d.toLocaleDateString('en', { weekday: 'short' }), Present: new Set(rows.map((r) => r.empId)).size, Late: new Set(rows.filter((r) => r.inTime > S.company.lateAfter).map((r) => r.empId)).size })
  }

  const byRole = Object.entries(active.reduce((m, e) => ((m[e.role] = (m[e.role] || 0) + 1), m), {})).map(([name, value]) => ({ name, value }))
  const holidays = S.holidays.filter((h) => h.date >= TODAY).slice(0, 5)

  const decEx = S.expenses.filter((e) => e.date.startsWith('2026-12'))
  const exCat = Object.entries(decEx.reduce((m, e) => ((m[e.category] = (m[e.category] || 0) + e.amount), m), {})).map(([name, value]) => ({ name: name.split(' ')[0], value }))

  const payNov = active.reduce((s, e) => s + computePayroll(e, '2026-11', S).net, 0)

  const scores = S.employees.map((e) => {
    const r = S.performance.filter((p) => p.empId === e.id && p.ratings)
    if (!r.length) return null
    const avg = r.reduce((s, p) => s + Object.values(p.ratings).reduce((a, b) => a + b, 0) / Object.values(p.ratings).length, 0) / r.length
    return { e, avg }
  }).filter(Boolean).sort((a, b) => b.avg - a.avg).slice(0, 4)

  const pendings = [
    ...S.leaves.filter((l) => l.status === 'Pending').map((l) => ({ k: 'leaves', id: l.id, who: l.empId, t: `${l.type} · ${l.days}d`, sub: fmtDate(l.from) })),
    ...S.overtime.filter((l) => l.status === 'Pending').map((l) => ({ k: 'overtime', id: l.id, who: l.empId, t: `Overtime · ${l.hours}h`, sub: fmtDate(l.date) })),
    ...S.expenses.filter((l) => l.status === 'Pending').map((l) => ({ k: 'expenses', id: l.id, who: l.empId, t: `Expense · ${inr(l.amount)}`, sub: l.category })),
  ]
  const decide = (p, status) => { set(p.k, (a) => a.map((x) => (x.id === p.id ? { ...x, status } : x))); toast(`Request ${status.toLowerCase()}`) }

  return (
    <div className="page">
      <div className="hero">
        <div><h2>Good morning, Rajesh</h2><p>{fmtDate(TODAY)} · {todayIds.size} of {active.length} employees checked in · {pendings.length} approvals waiting</p></div>
        <div className="actions">
          <Link to="/attendance" className="btn"><Fingerprint size={15} /> Mark attendance</Link>
          <Link to="/leave?tab=ot&new=1" className="btn"><Clock4 size={15} /> Add overtime</Link>
          <Link to="/leave?tab=leave&new=1" className="btn"><CalendarOff size={15} /> Apply leave</Link>
          <Link to="/payroll" className="btn"><Wallet size={15} /> Run payroll</Link>
          <Link to="/employees" className="btn primary"><Users size={15} /> Add employee</Link>
        </div>
      </div>

      <div className="grid g4">
        <Stat icon={Users} color="c-blue" value={active.length} label="Active employees" sub={`${S.employees.length - active.length} resigned`} />
        <Stat icon={UserCheck} color="c-green" value={todayIds.size} label="Present today" sub={`${Math.round((todayIds.size / active.length) * 100)}% attendance`} subColor="var(--ok)" />
        <Stat icon={Clock4} color="c-amber" value={lateIds.size} label="Late coming today" sub={`after ${S.company.lateAfter}`} subColor="var(--warn)" />
        <Stat icon={CalendarOff} color="c-violet" value={onLeave.length} label="On leave today" sub={`${S.leaves.filter((l) => l.status === 'Pending').length} requests pending`} />
      </div>
      <div className="grid g4 mt">
        <Stat icon={Wallet} color="c-orange" value={inr(payNov)} label="Nov 2026 net payroll" sub="Calculated from attendance" />
        <Stat icon={CalendarOff} color="c-blue" value={S.overtime.filter((o) => o.status === 'Pending').length} label="Overtime pending" sub="Awaiting approval" />
        <Stat icon={Receipt} color="c-green" value={inr(decEx.reduce((s, e) => s + e.amount, 0))} label="Onsite expenses (Dec)" sub={`${decEx.filter((e) => e.status === 'Pending').length} awaiting approval`} subColor="var(--warn)" />
        <Stat icon={Trophy} color="c-violet" value={scores.length} label="Employees rated" sub="Weekly performance" />
      </div>

      <div className="grid g-main mt">
        <Card title="Attendance trend" sub="Last 2 weeks · employees punched in" action={<Link to="/attendance" className="btn sm ghost">Details <ArrowRight size={13} /></Link>}>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={trend}>
              <defs>
                <linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6658dd" stopOpacity={0.35} /><stop offset="100%" stopColor="#6658dd" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#eef0f5" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={28} />
              <Tooltip />
              <Area type="monotone" dataKey="Present" stroke="#6658dd" strokeWidth={2.5} fill="url(#gp)" />
              <Area type="monotone" dataKey="Late" stroke="#f7b84b" strokeWidth={2.5} fill="#f7b84b22" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Pending approvals" sub="Leave · Overtime · Expenses">
          {pendings.length === 0 && <div className="empty">All caught up</div>}
          {pendings.slice(0, 6).map((p) => (
            <div className="list-row" key={p.k + p.id}>
              <div className="grow"><Person e={emp(p.who)} sub={`${p.t} · ${p.sub}`} /></div>
              <button className="btn sm ok" onClick={() => decide(p, 'Approved')}><Check size={14} /></button>
              <button className="btn sm bad" onClick={() => decide(p, 'Rejected')}><X size={14} /></button>
            </div>
          ))}
        </Card>
      </div>

      <div className="grid g3 mt">
        <Card title="Workforce by role" sub="Active employees">
          <ResponsiveContainer width="100%" height={200}>
            <PieChart><Pie data={byRole} dataKey="value" innerRadius={52} outerRadius={80} paddingAngle={3}>{byRole.map((_, i) => <Cell key={i} fill={COLORS[i % 5]} />)}</Pie><Tooltip /></PieChart>
          </ResponsiveContainer>
          <div className="legend">{byRole.map((b, i) => <span key={b.name}><i style={{ background: COLORS[i % 5] }} />{b.name} · {b.value}</span>)}</div>
        </Card>
        <Card title="Upcoming holidays">
          {holidays.length === 0 && <div className="empty">No upcoming holidays</div>}
          {holidays.map((h) => <div className="list-row" key={h.date}><CalendarOff size={18} color="var(--info)" /><div className="grow"><b>{h.name}</b><small>{fmtDate(h.date)}</small></div></div>)}
        </Card>

        <Card title="Expenses by category" sub="December 2026">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={exCat}>
              <CartesianGrid vertical={false} stroke="#eef0f5" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
              <Tooltip formatter={(v) => inr(v)} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} fill="#f7b84b" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <div className="grid g2 mt">
        <Card title="Top performers" sub="Average weekly checklist rating" action={<Link to="/performance" className="btn sm ghost">Report <ArrowRight size={13} /></Link>}>
          {scores.map((s, i) => (
            <div className="list-row" key={s.e.id}>
              <Trophy size={18} color={['#f59e0b', '#94a3b8', '#b45309', '#64748b'][i]} />
              <div className="grow"><Person e={s.e} /></div>
              <div style={{ width: 120 }}><div className="bar green"><i style={{ width: `${(s.avg / 5) * 100}%` }} /></div></div>
              <b>{s.avg.toFixed(1)}</b>
            </div>
          ))}
        </Card>
        <Card title="Recent expenses" action={<Link to="/expenses" className="btn sm ghost">All</Link>}>
          {[...S.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((e) => <div className="list-row" key={e.id}><div className="grow"><b>{e.category}</b><small>{fmtDate(e.date)}</small></div><Badge t="info">{inr(e.amount)}</Badge></div>)}
        </Card>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { S } = useStore()
  return S.dept === 'Inventory' ? <InventoryDashboard /> : <HrmDashboard />
}
