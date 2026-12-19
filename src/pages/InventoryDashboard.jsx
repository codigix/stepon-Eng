import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Boxes, ClipboardCheck, FileOutput, Hourglass, IndianRupee, PackagePlus, Timer, Workflow } from 'lucide-react'
import { useStore } from '../store'
import { Badge, Card, Stat } from '../ui'
import { TODAY, fmtDate, inr } from '../utils'
import { bucketOf, slipOpen, stockByItem } from '../im/stock'

const COLORS = ['#6658dd', '#1abc9c', '#f7b84b', '#f672a7', '#4fc6e1', '#f1556c']

export default function InventoryDashboard() {
  const { S } = useStore()
  const rows = stockByItem(S)
  const approved = rows.filter((r) => r.item.status === 'Approved')
  const low = approved.filter((r) => r.low)
  const value = rows.reduce((t, r) => t + r.value, 0)
  const pendQc = S.qcRecords.filter((q) => q.holdQty > 0).length
  const expiring = S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === 'Warehouse' && r.expiryDate && (new Date(r.expiryDate) - new Date(TODAY)) / 864e5 <= 60)
  const openSlips = S.matIssues.filter((s) => slipOpen(s) > 0)
  const byType = S.itemTypes.map((t) => ({ name: t.name, value: rows.filter((r) => r.item.typeId === t.id).reduce((s, r) => s + r.value, 0) })).filter((x) => x.value > 0)
  const buckets = ['Warehouse', 'Quarantine', 'Rejected'].map((b) => ({ name: b, lots: S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === b).length }))
  const byWh = S.warehouses.map((w) => ({ name: w.name.split(' ')[0], lots: S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === 'Warehouse' && r.warehouseId === w.id).length }))
  const recent = [...S.stockLedger].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  const nm = (id) => S.mItems.find((i) => i.id === id)

  return (
    <div className="page">
      <div className="hero">
        <div><h2>Inventory &amp; Stores</h2><p>{fmtDate(TODAY)} · {approved.length} approved items · {pendQc} awaiting QC · {openSlips.length} issue slips open</p></div>
        <div className="actions">
          <Link to="/stock/inward" className="btn"><PackagePlus size={15} /> New GRN</Link>
          <Link to="/stock/issue" className="btn"><FileOutput size={15} /> Issue material</Link>
          <Link to="/stock" className="btn primary"><Workflow size={15} /> Stock flow</Link>
        </div>
      </div>
      <div className="grid g4">
        <Stat icon={Boxes} color="c-blue" value={approved.length} label="Active items" sub={`${rows.filter((r) => r.wh > 0).length} in stock`} />
        <Stat icon={IndianRupee} color="c-green" value={inr(value)} label="Warehouse stock value" sub="At purchase price" />
        <Stat icon={Hourglass} color="c-amber" value={pendQc} label="Awaiting QC" sub={`${rows.reduce((t, r) => t + (r.q > 0 ? 1 : 0), 0)} items in quarantine`} subColor="var(--warn)" />
        <Stat icon={AlertTriangle} color="c-red" value={low.length} label="Low stock items" sub={`${expiring.length} batches expiring / expired`} subColor={low.length ? 'var(--bad)' : 'var(--ok)'} />
      </div>
      <div className="grid g3 mt">
        <Card title="Stock value by type"><ResponsiveContainer width="100%" height={200}><PieChart><Pie data={byType} dataKey="value" innerRadius={52} outerRadius={80} paddingAngle={3}>{byType.map((_, i) => <Cell key={i} fill={COLORS[i % 6]} />)}</Pie><Tooltip formatter={(v) => inr(v)} /></PieChart></ResponsiveContainer>
          <div className="legend">{byType.map((b, i) => <span key={b.name}><i style={{ background: COLORS[i % 6] }} />{b.name}</span>)}</div></Card>
        <Card title="Stock lots by bucket" sub="Warehouse · Quarantine · Rejected"><ResponsiveContainer width="100%" height={220}><BarChart data={buckets}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={28} /><Tooltip /><Bar dataKey="lots" radius={[6, 6, 0, 0]}>{buckets.map((b, i) => <Cell key={i} fill={['#1abc9c', '#f7b84b', '#f1556c'][i]} />)}</Bar></BarChart></ResponsiveContainer></Card>
        <Card title="Warehouse stock lots"><ResponsiveContainer width="100%" height={220}><BarChart data={byWh}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={28} /><Tooltip /><Bar dataKey="lots" fill="#6658dd" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></Card>
      </div>
      <div className="grid g3 mt">
        <Card title="Low stock alerts" action={<Link to="/stock/overview" className="btn sm ghost">Overview</Link>}>
          {low.length === 0 && <div className="empty">All items above reorder level</div>}
          {low.slice(0, 6).map((p) => <div className="list-row" key={p.item.id}><AlertTriangle size={18} color="var(--bad)" /><div className="grow"><b>{p.item.name}</b><small>{p.item.code} · reorder at {p.item.reorderLevel} {p.item.baseUom}</small></div><Badge t="bad">{p.wh} {p.item.baseUom}</Badge></div>)}
        </Card>
        <Card title="Expiry watch" action={<Link to="/stock/batches" className="btn sm ghost">Batches</Link>}>
          {expiring.length === 0 && <div className="empty">No batches near expiry</div>}
          {expiring.slice(0, 6).map((r) => <div className="list-row" key={r.id}><Timer size={18} color="var(--warn)" /><div className="grow"><b>{nm(r.itemId)?.name}</b><small>Batch {r.batchNo}</small></div><Badge t={r.expiryDate < TODAY ? 'bad' : 'warn'}>{fmtDate(r.expiryDate)}</Badge></div>)}
        </Card>
        <Card title="Recent stock movement" action={<Link to="/stock/ledger" className="btn sm ghost">Ledger</Link>}>
          {recent.map((e) => <div className="list-row" key={e.id}><ClipboardCheck size={18} color="var(--info)" /><div className="grow"><b>{e.type} · {e.doc}</b><small>{nm(e.itemId)?.name} · {fmtDate(e.date)}</small></div><Badge t="info">{e.qty} {nm(e.itemId)?.baseUom}</Badge></div>)}
        </Card>
      </div>
    </div>
  )
}
