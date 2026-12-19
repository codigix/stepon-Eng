import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Boxes, FlaskConical, AlertTriangle, CalendarClock, FileCheck2, Plus } from 'lucide-react'
import { Badge, Card, PageHead, Stat } from '../../ui'
import { useIM, StatusBadge } from '../../im/hooks'
import { live, stockSummary, daysTo } from '../../im/logic'
import { fmtDate } from '../../utils'

const COL = ['#6658dd', '#1abc9c', '#f7b84b', '#f672a7', '#4fc6e1', '#f1556c', '#98a6ad']

export default function ImDashboard() {
  const { S, can } = useIM()
  const items = live(S)
  const approved = items.filter((i) => i.status === 'Approved')
  const rows = approved.map((i) => ({ i, s: stockSummary(S, i) }))
  const low = rows.filter((r) => r.s.qty <= r.i.reorderLevel)
  const exp = rows.flatMap((r) => [...r.s.expired, ...r.s.expiring].map((b) => ({ i: r.i, b }))).sort((a, b) => a.b.expiryDate.localeCompare(b.b.expiryDate))
  const pending = items.filter((i) => i.status === 'Pending Approval')
  const byType = S.itemTypes.map((t) => ({ name: t.name, value: items.filter((i) => i.typeId === t.id).length })).filter((x) => x.value)
  const bySvc = S.services.map((s) => ({ name: s.name.replace(' Floor Coatings', '').replace(' Coatings', '').replace('Industrial ', ''), value: S.itemServices.filter((x) => x.serviceId === s.id && items.some((i) => i.id === x.itemId)).length })).sort((a, b) => b.value - a.value)
  const byStatus = ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Inactive'].map((s) => ({ s, n: items.filter((i) => i.status === s).length }))

  return (
    <div className="page">
      <PageHead title="Inventory Dashboard" sub="Item master health, stock alerts and approvals at a glance">
        <Link to="/im/approval" className="btn"><FileCheck2 size={15} /> Approvals ({pending.length})</Link>
        {can('create') && <Link to="/im/items/new" className="btn primary"><Plus size={15} /> Add new item</Link>}
      </PageHead>
      <div className="grid g4">
        <Stat icon={Boxes} color="c-blue" value={items.length} label="Total items" sub={`${approved.length} approved`} />
        <Stat icon={FlaskConical} color="c-green" value={items.filter((i) => i.typeId === 'RM').length} label="Raw materials" />
        <Stat icon={AlertTriangle} color="c-red" value={low.length} label="Low stock items" sub="At / below reorder level" subColor="var(--bad)" />
        <Stat icon={CalendarClock} color="c-amber" value={exp.length} label="Expiring / expired batches" sub="Within 60 days" subColor="var(--warn)" />
      </div>
      <div className="grid g-main mt">
        <Card title="Items by applicable service" sub="One item can serve multiple services (mapping, no duplicates)">
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={bySvc} layout="vertical" margin={{ left: 30 }}>
              <CartesianGrid horizontal={false} stroke="#eef0f5" /><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11.5 }} tickLine={false} axisLine={false} /><Tooltip />
              <Bar dataKey="value" fill="#6658dd" radius={[0, 5, 5, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <div className="grid" style={{ alignContent: 'start' }}>
          <Card title="Items by type">
            <ResponsiveContainer width="100%" height={190}>
              <PieChart><Pie data={byType} dataKey="value" innerRadius={45} outerRadius={75} paddingAngle={3}>{byType.map((_, i) => <Cell key={i} fill={COL[i % COL.length]} />)}</Pie><Tooltip /></PieChart>
            </ResponsiveContainer>
            <div className="legend">{byType.map((b, i) => <span key={b.name}><i style={{ background: COL[i % COL.length] }} />{b.name} · {b.value}</span>)}</div>
          </Card>
          <Card title="Approval pipeline">
            {byStatus.map((x) => <div className="list-row" key={x.s}><div className="grow"><StatusBadge s={x.s} /></div><b>{x.n}</b></div>)}
          </Card>
        </div>
      </div>
      <div className="grid g3 mt">
        <Card title="Low stock alerts" action={<Link to="/im/items" className="btn sm ghost">Items</Link>}>
          {low.length === 0 && <div className="empty">No items below reorder level</div>}
          {low.slice(0, 6).map(({ i, s }) => (
            <div className="list-row" key={i.id}><div className="grow"><b>{i.name}</b><small>{i.code} · reorder at {i.reorderLevel} {i.baseUom}</small></div><Badge t="bad">{s.qty} {i.baseUom}</Badge></div>))}
        </Card>
        <Card title="Expiry watch" sub="Expired or expiring within 60 days">
          {exp.length === 0 && <div className="empty">No expiring batches</div>}
          {exp.slice(0, 6).map(({ i, b }) => (
            <div className="list-row" key={b.id}><div className="grow"><b>{i.name}</b><small>Batch {b.batchNo} · {b.qty} {i.baseUom}</small></div>
              <Badge t={daysTo(b.expiryDate) < 0 ? 'bad' : 'warn'}>{daysTo(b.expiryDate) < 0 ? 'Expired' : `${daysTo(b.expiryDate)} d`}</Badge></div>))}
        </Card>
        <Card title="Recent activity" action={<Link to="/im/approval" className="btn sm ghost">Audit trail</Link>}>
          {[...S.audit].reverse().slice(0, 6).map((a) => (
            <div className="list-row" key={a.id}><div className="grow"><b>{a.action} · {a.ref}</b><small>{a.user} · {fmtDate(a.ts)}</small></div></div>))}
        </Card>
      </div>
    </div>
  )
}
