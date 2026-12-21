import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { AlertOctagon, Boxes, FlaskConical, Hammer, PackagePlus, ShoppingCart, Trash2, Truck } from 'lucide-react'
import { useStore } from '../../store'
import { Badge, Card } from '../../ui'
import { TODAY, fmtDate } from '../../utils'
import { compact, invInsights } from '../../insights'
import { DecisionCentre, Kpi, Section } from './parts'

const COLORS = ['#6658dd', '#1abc9c', '#f7b84b', '#f672a7', '#4fc6e1', '#f1556c']

export default function InvDash() {
  const { S } = useStore()
  const i = invInsights(S)
  const risk = [{ name: 'Expired', v: Math.round(i.expiredValue) }, { name: 'Expiring ≤60 d', v: Math.round(i.soonValue) }, { name: 'Rejected', v: Math.round(i.rejectedValue) }, { name: 'QC delayed', v: Math.round(i.qcLate.reduce((t, y) => t + y.value, 0)) }]
  const recent = [...S.stockLedger].sort((a, b) => (b.date + (b.id || '')).localeCompare(a.date + (a.id || ''))).slice(0, 6)
  const nm = (id) => S.mItems.find((x) => x.id === id)?.name || id

  return (
    <div className="page">
      <div className="hero">
        <div><h2>Inventory dashboard</h2><p>{fmtDate(TODAY)} · What to buy, what is at risk, which suppliers to review, and where material is going</p></div>
        <div className="actions">
          <Link to="/stock/inward" className="btn"><PackagePlus size={15} /> Stock inward</Link>
          <Link to="/stock/issue" className="btn"><Hammer size={15} /> Issue material</Link>
          <Link to="/stock/overview" className="btn primary"><Boxes size={15} /> Stock overview</Link>
        </div>
      </div>

      <div className="grid g6">
        <Kpi icon={Boxes} color="c-blue" label="Stock value (warehouse)" value={compact(i.stockValue)} sub={`${i.rows.length} items`} to="/stock/overview" />
        <Kpi icon={ShoppingCart} color="c-violet" label="Items to reorder" value={i.reorder.length} sub={`Purchase ≈ ${compact(i.reorderValue)}`} to="/stock/inward" />
        <Kpi icon={AlertOctagon} color="c-red" label="Value at risk" value={compact(i.atRisk)} sub="Expired, expiring, rejected, QC stuck" to="/stock/batches" />
        <Kpi icon={FlaskConical} color="c-amber" label="QC backlog" value={compact(i.qcHoldValue)} sub={`${i.qcHold.length} hold(s), ${i.qcLate.length} overdue`} to="/stock/inspection" />
        <Kpi icon={Trash2} color="c-orange" label="Wastage (30 d)" value={`${i.wastePct}%`} sub={`${compact(i.wasteValue30)} lost`} to="/stock/wastage" />
        <Kpi icon={Truck} color="c-green" label="Material on site" value={compact(i.onSiteValue)} sub={`${i.openSlips.length} open slip(s)`} to="/stock/return" />
      </div>

      <div className="dash-split">
        <div className="dash-left">


      <Section>Purchase planning</Section>
      <Card title="Reorder planner" sub="Suggested quantity restores 2× reorder level (min. order qty respected). Critical = below 50% of level" action={<Link to="/stock/inward" className="btn sm primary">Raise purchase</Link>}>
        {i.reorder.length === 0 ? <div className="empty">Nothing needs reordering</div> : (
          <div className="tbl-wrap"><table className="sub-tbl"><thead><tr><th>Item</th><th>On hand</th><th>Reorder level</th><th>Suggested qty</th><th>Est. value</th><th>Supplier</th><th>Lead</th><th>Priority</th></tr></thead>
            <tbody>{i.reorder.map((x) => <tr key={x.r.item.id}><td><b>{x.r.item.name}</b><br /><small className="hint">{x.r.item.code}{x.cover !== null ? ` · ${x.cover} d cover` : ''}</small></td><td>{x.r.wh} {x.r.item.baseUom}</td><td>{x.r.item.reorderLevel}</td><td><b>{x.qty}</b> {x.r.item.baseUom}</td><td>{compact(x.value)}</td><td>{x.vendor}</td><td>{x.lead} d</td><td><Badge t={x.critical ? 'bad' : 'warn'}>{x.critical ? 'Critical' : 'Low'}</Badge></td></tr>)}</tbody></table></div>)}
      </Card>

      <Section>Risk & quality</Section>
      <div className="grid g-main">
        <Card title="Value at risk" sub="Capital that may be lost or stuck">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={risk}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} width={46} tickFormatter={(v) => compact(v)} /><Tooltip formatter={(v) => compact(v)} /><Bar dataKey="v" name="Value" fill="#f1556c" radius={[6, 6, 0, 0]} /></BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="ABC analysis" sub="A = top 70% of value">
          {i.abcSum.map((a) => <div className="list-row" key={a.cls}><Badge t={a.cls === 'A' ? 'bad' : a.cls === 'B' ? 'warn' : 'info'}>{a.cls}</Badge><div className="grow"><b>{a.items} item(s)</b><small>{i.stockValue ? Math.round((a.value / i.stockValue) * 100) : 0}% of value</small></div><b>{compact(a.value)}</b></div>)}
          <small className="hint">Class A items deserve tight control and frequent counts.</small>
        </Card>
      </div>

      <Section>Stock mix & usage</Section>
      <div className="grid g2">
        <Card title="Value by item type">
          <ResponsiveContainer width="100%" height={230}><PieChart><Pie data={i.byType} dataKey="value" nameKey="name" innerRadius={50} outerRadius={82} cx="50%" cy="45%" paddingAngle={2}>{i.byType.map((_, k) => <Cell key={k} fill={COLORS[k % COLORS.length]} />)}</Pie><Tooltip formatter={(v) => compact(v)} /><Legend layout="vertical" align="right" verticalAlign="middle" iconSize={9} wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer>
        </Card>
        <Card title="Value by warehouse">
          <ResponsiveContainer width="100%" height={210}><BarChart data={i.byWh} layout="vertical" margin={{ left: 10 }}><CartesianGrid horizontal={false} stroke="#eef0f5" /><XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => compact(v)} /><YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => compact(v)} /><Bar dataKey="value" name="Value" fill="#6658dd" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>
        </Card>
      </div>

      <Section>Usage & movement</Section>
      <div className="grid g2">
        <Card title="Consumption by project · 30 d" sub="Material issued per cost centre">
          {i.costCentres.map((c) => <div className="list-row" key={c.c.id}><div className="grow"><b>{c.c.name}</b></div><b>{compact(c.material)}</b></div>)}
        </Card>
        <Card title="Recent movement" action={<Link to="/stock/ledger" className="btn sm ghost">Ledger</Link>}>
          {recent.map((e, k) => <div className="list-row" key={k}><div className="grow"><b>{nm(e.itemId)}</b><small>{fmtDate(e.date)} · {e.type}</small></div><Badge t="info">{e.qty ?? e.baseQty ?? ''}</Badge></div>)}
        </Card>
      </div>
        </div>
        <aside className="dash-right">
          <DecisionCentre compact items={i.decisions} limit={6} title="Recommended stores decisions" />
                  <Card title="Supplier scorecard" sub="Rejection at QC and price vs item master">
          {i.scorecard.length === 0 && <div className="empty">No receipts yet</div>}
          {i.scorecard.map((x) => <div className="list-row" key={x.v.id}><div className="grow"><b>{x.v.name}</b><small>{x.grns} GRN · received {compact(x.recv)}</small></div><Badge t={x.rejPct >= 10 ? 'bad' : x.rejPct >= 3 ? 'warn' : 'ok'}>{x.rejPct}% rej</Badge><Badge t={Math.abs(x.varPct) >= 5 ? 'warn' : 'info'}>{x.varPct > 0 ? '+' : ''}{x.varPct}% price</Badge></div>)}
        </Card>
          <Card title="Slow-moving stock" sub="No issue in 60 days">
          {i.slow.length === 0 && <div className="empty">None</div>}
          {i.slow.slice(0, 5).map((r) => <div className="list-row" key={r.item.id}><div className="grow"><b>{r.item.name}</b><small>{r.wh} {r.item.baseUom}</small></div><b>{compact(r.value)}</b></div>)}
        </Card>
        </aside>
      </div>
    </div>
  )
}
