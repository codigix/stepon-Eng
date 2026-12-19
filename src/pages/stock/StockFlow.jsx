import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ClipboardCheck, Hourglass, PackageSearch, ShieldAlert, Timer, Truck } from 'lucide-react'
import { Badge, Card, PageHead, Stat } from '../../ui'
import { useIM } from '../../im/hooks'
import { bucketOf, lineOpen, slipOpen, stockByItem } from '../../im/stock'
import { fmtDate, TODAY } from '../../utils'

/* Interactive version of the standard inventory flow. Nodes show live counts and link to their screens. */
const rp = (pts, r = 18) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1]
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1)
    const k1 = Math.min(r, l1 / 2) / l1, k2 = Math.min(r, l2 / 2) / l2
    d += ` L${x1 + (x0 - x1) * k1} ${y1 + (y0 - y1) * k1} Q${x1} ${y1} ${x1 + (x2 - x1) * k2} ${y1 + (y2 - y1) * k2}`
  }
  const l = pts[pts.length - 1]
  return d + ` L${l[0]} ${l[1]}`
}

export default function StockFlow() {
  const { S } = useIM()
  const nav = useNavigate()
  const rows = stockByItem(S)
  const pendingQc = S.qcRecords.filter((q) => q.type === 'Inward' && q.holdQty > 0)
  const pendingRet = S.qcRecords.filter((q) => q.type === 'Return' && q.holdQty > 0)
  const sumB = (b) => S.itemStock.filter((r) => bucketOf(r) === b && r.qty > 0)
  const wh = sumB('Warehouse'), qu = sumB('Quarantine'), rj = sumB('Rejected')
  const expiring = wh.filter((r) => r.expiryDate && (r.expiryDate < TODAY || (new Date(r.expiryDate) - new Date(TODAY)) / 864e5 <= 60))
  const openSlips = S.matIssues.filter((s) => slipOpen(s) > 0)
  const pendAdj = S.adjustments.filter((a) => a.status === 'Pending Approval')

  const N = [
    ['im', 'Item Master', 447, 15, 290, 117, '/im/items', `${S.mItems.filter((i) => i.status === 'Approved').length} approved items`, 'blue'],
    ['inw', 'Stock Inward', 442, 210, 300, 117, '/stock/inward', `${S.grns.length} GRNs`, 'blue'],
    ['qi', 'Quality Inspection', 410, 443, 364, 117, '/stock/inspection', `${pendingQc.length} pending`, 'amber'],
    ['rej', 'Rejected Stock', 15, 832, 322, 117, '/stock/overview?tab=rejected', `${rj.length} lots`, 'red'],
    ['qua', 'Quarantine Stock', 415, 832, 354, 117, '/stock/overview?tab=quarantine', `${qu.length} lots`, 'amber'],
    ['whs', 'Warehouse Stock', 875, 832, 355, 117, '/stock/overview?tab=warehouse', `${wh.length} lots`, 'green'],
    ['bm', 'Batch Management', 861, 1027, 382, 117, '/stock/batches', `${expiring.length} expiry alerts`, 'blue'],
    ['so', 'Stock Overview', 1108, 1221, 332, 117, '/stock/overview', `${rows.filter((r) => r.wh > 0).length} items in stock`, 'blue'],
    ['tr', 'Stock Transfer', 758, 1416, 314, 117, '/stock/transfer', `${S.transfers.length} transfers`, 'blue'],
    ['adj', 'Stock Adjustment', 1150, 1416, 359, 117, '/stock/adjustment', `${pendAdj.length} awaiting approval`, 'blue'],
    ['mi', 'Material Issue', 1391, 210, 313, 117, '/stock/issue', `${openSlips.length} open slips`, 'violet'],
    ['mr', 'Material Return', 945, 443, 332, 117, '/stock/return', `${S.matReturns.length} returns`, 'violet'],
    ['ri', 'Return Inspection', 932, 638, 359, 117, '/stock/inspection?tab=return', `${pendingRet.length} pending`, 'amber'],
    ['mc', 'Material Consumption', 1370, 1027, 416, 117, '/stock/consumption', `${S.consumptions.length} entries`, 'violet'],
    ['wd', 'Wastage / Damage', 1636, 1221, 378, 117, '/stock/wastage', `${S.wastages.length} entries`, 'violet'],
    ['sl', 'Stock Ledger', 1585, 1688, 301, 117, '/stock/ledger', `${S.stockLedger.length} entries`, 'dark'],
  ]
  const pills = [
    ['Rejected', 105, 671, 142, S.qcRecords.filter((q) => q.rejectedQty > 0).length],
    ['Pending', 522, 671, 140, pendingQc.length],
    ['Accepted', 700, 671, 154, S.qcRecords.filter((q) => q.acceptedQty > 0).length],
  ]
  const E = [
    [[592, 132], [592, 195]], [[592, 327], [592, 430]],
    [[500, 560], [500, 599], [176, 599], [176, 671]], [[176, 721], [176, 818]],
    [[592, 560], [592, 671]], [[592, 721], [592, 818]],
    [[683, 560], [683, 599], [778, 599], [778, 671]], [[778, 721], [778, 793], [993, 793], [993, 818]],
    [[1111, 560], [1111, 625]], [[1111, 755], [1111, 818]],
    [[1052, 949], [1052, 1013]], [[1052, 1144], [1052, 1182], [1219, 1182], [1219, 1208]],
    [[1219, 1338], [1219, 1377], [915, 1377], [915, 1403]], [[1330, 1338], [1330, 1403]],
    [[1329, 1221], [1329, 405], [1516, 405], [1516, 342]],
    [[1453, 327], [1453, 366], [1111, 366], [1111, 430]], [[1579, 327], [1579, 1013]], [[1641, 327], [1641, 366], [1825, 366], [1825, 1208]],
    [[1579, 1144], [1579, 1572], [1765, 1572], [1765, 1675]], [[1825, 1338], [1825, 1675]],
    [[1330, 1533], [1330, 1611], [1705, 1611], [1705, 1675]], [[915, 1533], [915, 1650], [1645, 1650], [1645, 1675]],
  ]
  const tone = { blue: ['#e3f2fd', '#bcd6ee', '#0b4a99'], amber: ['#fff4de', '#f1d9a6', '#8a5d0c'], red: ['#fde8ec', '#f1b8c2', '#b02a41'], green: ['#e2f6ef', '#aedfcc', '#0b7a5e'], violet: ['#f1ebfd', '#d3c6f1', '#5b3fb0'], dark: ['#e8ebf0', '#c4cad4', '#313a46'] }

  const low = rows.filter((r) => r.low)
  const k = [
    [Hourglass, 'c-amber', pendingQc.length + pendingRet.length, 'Awaiting QC', 'Inward + return inspections'],
    [PackageSearch, 'c-blue', qu.reduce((t) => t + 1, 0), 'Quarantine lots', 'Not yet usable'],
    [AlertTriangle, 'c-red', low.length, 'Low stock items', 'At / below reorder level'],
    [Timer, 'c-violet', expiring.length, 'Expiry alerts', 'Expired or ≤ 60 days'],
  ]

  return (
    <div className="page">
      <PageHead title="Stock Dashboard" sub="Standard inventory flow with live counts. Click any step to open it." />
      <div className="grid g4">{k.map(([I, c, v, l, s]) => <Stat key={l} icon={I} color={c} value={v} label={l} sub={s} />)}</div>

      <Card className="mt" title="Inventory flow" sub="Item Master → Inward → Quality → Stock → Issue → Return / Consumption / Wastage → Ledger" pad={false}>
        <div style={{ overflowX: 'auto', padding: 14 }}>
          <svg viewBox="0 0 2040 1830" style={{ width: '100%', minWidth: 900, display: 'block' }} fontFamily="Nunito, sans-serif">
            <defs>
              <marker id="ah" markerUnits="userSpaceOnUse" markerWidth="26" markerHeight="26" refX="20" refY="13" orient="auto"><path d="M4 4 L20 13 L4 22" fill="none" stroke="#8a919c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></marker>
            </defs>
            {E.map((p, i) => <path key={i} d={rp(p)} fill="none" stroke="#9aa1ab" strokeWidth="2.6" markerEnd="url(#ah)" />)}
            {pills.map(([t, x, y, w, c]) => (
              <g key={t}><rect x={x} y={y} width={w} height="50" rx="25" fill="#f1f8ff" stroke="#bcd6ee" strokeWidth="2" /><text x={x + w / 2} y={y + 33} textAnchor="middle" fontSize="28" fontWeight="700" fill="#0b4a99">{t}</text>
                <circle cx={x + w - 4} cy={y + 2} r="17" fill="#6658dd" /><text x={x + w - 4} y={y + 9} textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff">{c}</text></g>
            ))}
            {N.map(([id, label, x, y, w, h, to, sub, t]) => {
              const [bg, bd, fg] = tone[t]
              return (
                <g key={id} style={{ cursor: 'pointer' }} onClick={() => nav(to)}>
                  <rect x={x} y={y} width={w} height={h} rx="34" fill={bg} stroke={bd} strokeWidth="2.5" style={{ filter: 'drop-shadow(0 6px 10px rgba(56,65,74,.10))' }} />
                  <text x={x + w / 2} y={y + h / 2 - 2} textAnchor="middle" fontSize="35" fontWeight="800" fill={fg}>{label}</text>
                  <text x={x + w / 2} y={y + h / 2 + 34} textAnchor="middle" fontSize="25" fontWeight="600" fill={fg} opacity=".75">{sub}</text>
                </g>
              )
            })}
          </svg>
        </div>
        <div className="legend" style={{ padding: '0 22px 18px' }}>
          {[['Inbound / stock', '#bcd6ee'], ['Quality', '#f1d9a6'], ['Usable stock', '#aedfcc'], ['Rejected', '#f1b8c2'], ['Outbound / site', '#d3c6f1'], ['Ledger', '#c4cad4']].map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}
        </div>
      </Card>

      <div className="grid g3 mt">
        <Card title="Pending inspections" action={<Link to="/stock/inspection" className="btn sm ghost">Open</Link>}>
          {[...pendingQc, ...pendingRet].length === 0 && <div className="empty">Nothing waiting for QC</div>}
          {[...pendingQc, ...pendingRet].slice(0, 5).map((q) => { const it = S.mItems.find((i) => i.id === q.itemId); return <div className="list-row" key={q.id}><div className="grow"><b>{it?.name}</b><small>{q.no} · {q.type} · batch {q.batchNo || '—'}</small></div><Badge t="warn">{q.holdQty} {it?.baseUom}</Badge></div> })}
        </Card>
        <Card title="Material on site" sub="Issued but not yet consumed / returned" action={<Link to="/stock/issue" className="btn sm ghost">Slips</Link>}>
          {openSlips.length === 0 && <div className="empty">All issued material is settled</div>}
          {openSlips.slice(0, 5).map((s) => <div className="list-row" key={s.id}><div className="grow"><b>{s.no}</b><small>{fmtDate(s.date)} · {s.purpose || 'Site issue'}</small></div><Badge t="info">{s.lines.filter((l) => lineOpen(l) > 0).length} open line(s)</Badge></div>)}
        </Card>
        <Card title="Needs attention" action={<Link to="/stock/batches" className="btn sm ghost">Batches</Link>}>
          {pendAdj.map((a) => <div className="list-row" key={a.id}><ShieldAlert size={17} color="var(--warn)" /><div className="grow"><b>{a.no}</b><small>Adjustment awaiting approval · {a.diff > 0 ? '+' : ''}{a.diff}</small></div></div>)}
          {expiring.slice(0, 3).map((r) => <div className="list-row" key={r.id}><Timer size={17} color="var(--bad)" /><div className="grow"><b>{S.mItems.find((i) => i.id === r.itemId)?.name}</b><small>Batch {r.batchNo} · expires {fmtDate(r.expiryDate)}</small></div></div>)}
          {low.slice(0, 2).map((r) => <div className="list-row" key={r.item.id}><Truck size={17} color="var(--info)" /><div className="grow"><b>{r.item.name}</b><small>Low stock: {r.wh} {r.item.baseUom}</small></div></div>)}
        </Card>
      </div>
    </div>
  )
}
export { ClipboardCheck }
