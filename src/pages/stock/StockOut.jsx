import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Download, Eye, FileDown, Upload, Plus, Printer, Trash2, X } from 'lucide-react'
import * as XLSX from 'xlsx'
import { Badge, Card, DataTable, Field, Modal, PageHead, SelectBox, SignaturePad, toOpts } from '../../ui'
import { ADJ_LIMIT, ADJ_REASONS, LEDGER_TYPES, WASTE_REASONS, bucketOf, decideAdjustment, issueMaterial, lineOpen, postAdjustment, postConsumption, postReturn, postTransfer, postWastage, rowsOf, slipOpen, whDelta } from '../../im/stock'
import { fmtDate, TODAY } from '../../utils'
import ImportFill from '../../ImportFill'
import { documentPdf } from '../../docio'
import { linesSpec } from '../../importSpecs'
import { ItemSelect, itemLabel, itemOf, qtyFmt, uomsOf, useStockHelpers, whName } from './common'

/* picker: open issue slip -> outstanding line */
function OpenLine({ S, f, set }) {
  const slips = S.matIssues.filter((s) => slipOpen(s) > 0)
  const slip = S.matIssues.find((s) => s.id === f.issueId)
  const line = slip?.lines.find((l) => l.id === f.lineId)
  return (
    <>
      <Field label="Issue slip *"><SelectBox value={f.issueId} noun="slip" onChange={(v) => set({ issueId: v, lineId: '' })} options={slips.map((s) => ({ value: s.id, label: s.no, sub: `${fmtDate(s.date)} · ${S.costCentres.find((c) => c.id === s.costCentreId)?.name || ''}` }))} /></Field>
      <Field label="Item line *"><SelectBox value={f.lineId} noun="line" onChange={(v) => set({ lineId: v, uom: S.mItems.find((i) => i.id === slip.lines.find((l) => l.id === v).itemId)?.baseUom })} options={(slip?.lines || []).filter((l) => lineOpen(l) > 0).map((l) => ({ value: l.id, label: itemLabel(S, l.itemId), sub: `Outstanding ${lineOpen(l)} ${itemOf(S, l.itemId)?.baseUom}` }))} /></Field>
      {line && <div className="note full" style={{ gridColumn: '1/-1' }}>Outstanding on site: <b>{qtyFmt(S, line.itemId, lineOpen(line))}</b> of {qtyFmt(S, line.itemId, line.baseQty)} issued</div>}
    </>
  )
}
const QtyUom = ({ S, f, set, line }) => {
  const it = itemOf(S, S.matIssues.find((s) => s.id === f.issueId)?.lines.find((l) => l.id === f.lineId)?.itemId)
  return <><Field label="Quantity *"><input className="input" type="number" value={f.qty} onChange={(e) => set({ qty: e.target.value })} /></Field>
    <Field label="UOM"><SelectBox value={f.uom} noun="UOM" onChange={(v) => set({ uom: v })} options={toOpts(uomsOf(S, it))} /></Field></>
}
const useForm = (init) => { const [f, setF] = useState(null); return [f, (p) => setF((x) => ({ ...x, ...p })), () => setF({ ...init }), () => setF(null)] }

/* ================= Material Issue ================= */
export function MaterialIssue() {
  const h = useStockHelpers()
  const { S, can, user, run } = h
  const [sp] = useSearchParams()
  const first = sp.get('item') || ''
  const [f, setF] = useState(null)
  const [view, setView] = useState(null)
  const [imp, setImp] = useState(false)
  const blank = () => ({ date: TODAY, warehouseId: S.warehouses[0]?.id || '', costCentreId: '', issuedTo: '', serviceId: '', purpose: '', authorisedBy: '', signature: null, lines: [{ itemId: first, qty: '', uom: itemOf(S, first)?.baseUom || '', stockId: '' }] })
  const setLine = (i, p) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }))
  const save = () => run(issueMaterial(S, f, user), (r) => `${r.doc.no} issued`, () => setF(null))
  const issueSpec = linesSpec(S, 'Import issue slip items', 'issue-slip', [{ key: 'warehouse', label: 'Warehouse', aliases: ['Store'] }, { key: 'cc', label: 'Cost Centre', aliases: ['Cost Center', 'Project'] }, { key: 'issuedTo', label: 'Issued To' }, { key: 'purpose', label: 'Purpose' }], (h) => ({ warehouseId: S.warehouses.find((w) => w.name.toLowerCase().includes(String(h.warehouse || '#').toLowerCase()))?.id, costCentreId: S.costCentres.find((c) => c.name.toLowerCase().includes(String(h.cc || '#').toLowerCase()))?.id, issuedToId: S.employees.find((e) => e.name.toLowerCase() === String(h.issuedTo || '#').toLowerCase())?.id }))
  useEffect(() => { if (first && can('stockPost')) setF(blank()) /* eslint-disable-next-line */ }, [first])
  return (
    <div className="page">
      <PageHead title="Material Issue" sub="Issue from Warehouse stock to a cost centre. Requires authorised name and signature.">
        {can('stockPost') && <button className="btn primary" onClick={() => setF(blank())}><Plus size={15} /> New issue slip</button>}
      </PageHead>
      <Card pad={false}>
        <DataTable rows={[...S.matIssues].reverse()} columns={[
          { h: 'Slip', v: (s) => s.no, r: (s) => <b>{s.no}</b> },
          { h: 'Date', v: (s) => s.date, r: (s) => fmtDate(s.date) },
          { h: 'Cost centre', v: (s) => S.costCentres.find((c) => c.id === s.costCentreId)?.name || '—' },
          { h: 'Issued to', v: (s) => h.emp?.(s.issuedTo)?.name || s.issuedTo, r: (s) => S.employees.find((e) => e.id === s.issuedTo)?.name || s.issuedTo },
          { h: 'Authorised by', v: (s) => s.authorisedBy },
          { h: 'Lines', num: true, v: (s) => s.lines.length },
          { h: 'Outstanding', num: true, v: (s) => slipOpen(s), r: (s) => (slipOpen(s) > 0 ? <Badge t="info">{slipOpen(s)} on site</Badge> : <Badge t="ok">Settled</Badge>) },
          { h: '', nosort: true, r: (s) => <button className="btn sm ghost" onClick={() => setView(s)}><Eye size={14} /></button> },
        ]} />
      </Card>
      {view && (
        <Modal title={`Issue slip ${view.no}`} size="lg" onClose={() => setView(null)} footer={<><button className="btn" onClick={() => window.print()}><Printer size={14} /> Print</button><button className="btn" onClick={() => documentPdf(`Material Issue Slip ${view.no}`, [['Date', fmtDate(view.date)], ['Warehouse', whName(S, view.warehouseId)], ['Cost centre', S.costCentres.find((c) => c.id === view.costCentreId)?.name], ['Issued to', S.employees.find((e) => e.id === view.issuedTo)?.name], ['Purpose', view.purpose], ['Authorised by', view.authorisedBy]], ['Item', 'Issued', 'Batches', 'Consumed', 'Returned', 'Wasted', 'Outstanding'], view.lines.map((l) => [itemLabel(S, l.itemId), qtyFmt(S, l.itemId, l.baseQty), l.allocations.map((a) => `${a.batchNo} (${a.qty})`).join(', '), l.consumed, l.returned, l.wasted, lineOpen(l)]), view.no, view.signature ? ['Authorised signature:', { img: view.signature }] : [])}><FileDown size={14} /> Download PDF</button></>}>
          <p className="hint">{fmtDate(view.date)} · from {whName(S, view.warehouseId)} · {S.costCentres.find((c) => c.id === view.costCentreId)?.name} · {view.purpose}</p>
          <table className="sub-tbl"><thead><tr><th>Item</th><th>Issued</th><th>Batches</th><th>Consumed</th><th>Returned</th><th>Wasted</th><th>Outstanding</th></tr></thead>
            <tbody>{view.lines.map((l) => <tr key={l.id}><td>{itemLabel(S, l.itemId)}</td><td>{qtyFmt(S, l.itemId, l.baseQty)}</td><td>{l.allocations.map((a) => `${a.batchNo} (${a.qty})`).join(', ')}</td><td>{l.consumed}</td><td>{l.returned}</td><td>{l.wasted}</td><td><b>{lineOpen(l)}</b></td></tr>)}</tbody></table>
          <div style={{ marginTop: 16, display: 'flex', gap: 24, alignItems: 'flex-end' }}><div>Authorised by <b>{view.authorisedBy}</b></div>{view.signature && <img src={view.signature} alt="signature" style={{ height: 60 }} />}</div>
        </Modal>
      )}
      {imp && <ImportFill spec={issueSpec} applyLabel="Add to slip" onClose={() => setImp(false)} onApply={(res) => setF((x) => ({ ...x, ...(res.header.warehouseId ? { warehouseId: res.header.warehouseId } : {}), ...(res.header.costCentreId ? { costCentreId: res.header.costCentreId } : {}), ...(res.header.issuedToId ? { issuedTo: res.header.issuedToId } : {}), purpose: res.header.purpose || x.purpose, lines: [...x.lines.filter((l) => l.itemId), ...issueSpec.toLines(res)] }))} />}
      {f && (
        <Modal title="New material issue slip" size="xl" onClose={() => setF(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setImp(true)}><Upload size={14} /> Import items (Excel, CSV, PDF)</button><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" onClick={save}>Issue material</button></>}>
          <div className="form-grid">
            <Field label="Issuing warehouse *"><SelectBox value={f.warehouseId} noun="warehouse" onChange={(v) => setF({ ...f, warehouseId: v })} options={S.warehouses.map((w) => ({ value: w.id, label: w.name }))} /></Field>
            <Field label="Cost centre *"><SelectBox value={f.costCentreId} noun="cost centre" onChange={(v) => setF({ ...f, costCentreId: v })} options={S.costCentres.map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Issued to *"><SelectBox value={f.issuedTo} noun="person" onChange={(v) => setF({ ...f, issuedTo: v })} options={S.employees.map((e) => ({ value: e.id, label: e.name, sub: e.designation }))} /></Field>
            <Field label="Service (optional)"><SelectBox value={f.serviceId} noun="service" onChange={(v) => setF({ ...f, serviceId: v })} options={S.services.map((s) => ({ value: s.id, label: s.name }))} /></Field>
            <Field label="Purpose"><input className="input" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></Field>
            <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          </div>
          <h4 style={{ margin: '18px 0 8px' }}>Materials</h4>
          <table className="sub-tbl"><thead><tr><th style={{ minWidth: 240 }}>Item</th><th>Qty</th><th>UOM</th><th style={{ minWidth: 230 }}>Batch (blank = auto FEFO/FIFO)</th><th /></tr></thead>
            <tbody>{f.lines.map((l, i) => {
              const it = itemOf(S, l.itemId)
              const batches = l.itemId ? rowsOf(S, l.itemId, 'Warehouse', f.warehouseId).filter((r) => !r.blocked && !(r.expiryDate && r.expiryDate < TODAY)) : []
              return (<tr key={i}>
                <td><ItemSelect value={l.itemId} onChange={(v) => setLine(i, { itemId: v, uom: itemOf(S, v)?.baseUom, stockId: '' })} /></td>
                <td><input className="input" type="number" style={{ width: 90 }} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /></td>
                <td style={{ minWidth: 100 }}><SelectBox value={l.uom} noun="UOM" onChange={(v) => setLine(i, { uom: v })} options={toOpts(uomsOf(S, it))} /></td>
                <td><SelectBox value={l.stockId} noun="batch" placeholder="Auto" onChange={(v) => setLine(i, { stockId: v })} options={[{ value: '', label: 'Auto (FEFO / FIFO)' }, ...batches.map((r) => ({ value: r.id, label: `${r.batchNo || 'No batch'} · ${r.qty}`, sub: r.expiryDate ? `exp ${fmtDate(r.expiryDate)}` : '' }))]} /></td>
                <td><button className="btn sm ghost" onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td></tr>)
            })}</tbody></table>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setF((x) => ({ ...x, lines: [...x.lines, { itemId: '', qty: '', uom: '', stockId: '' }] }))}><Plus size={13} /> Add line</button>
          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label="Authorised by (name) *"><input className="input" value={f.authorisedBy} onChange={(e) => setF({ ...f, authorisedBy: e.target.value })} /></Field>
            <Field label="Authorised signature *"><SignaturePad value={f.signature} onChange={(v) => setF({ ...f, signature: v })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  )
}

/* ================= generic "post against an open issue line" pages ================= */
function ActionPage({ title, sub, btn, cols, rows, post, fields, init, ok }) {
  const h = useStockHelpers()
  const { S, can, user, run } = h
  const [f, set, open, close] = useForm(init)
  return (
    <div className="page">
      <PageHead title={title} sub={sub}>{can('stockPost') && <button className="btn primary" onClick={open}><Plus size={15} /> {btn}</button>}</PageHead>
      <Card pad={false}><DataTable rows={[...rows(S)].reverse()} columns={cols(S, h)} /></Card>
      {f && <Modal title={btn} onClose={close} footer={<><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={() => run(post(S, f, user), ok, close)}>Save</button></>}>
        <div className="form-grid">{fields(S, f, set)}</div></Modal>}
    </div>
  )
}
const dateF = (f, set) => <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
const remF = (f, set, l = 'Remarks') => <Field label={l} full><input className="input" value={f.remarks || ''} onChange={(e) => set({ remarks: e.target.value })} /></Field>

export const MaterialReturn = () => (
  <ActionPage title="Material Return" sub="Unused material comes back from site into Quarantine and must pass Return Inspection before re-entering Warehouse stock." btn="New return" ok={(r) => `${r.doc.no} sent for return inspection`} post={postReturn}
    init={{ date: TODAY, issueId: '', lineId: '', qty: '', uom: '', condition: 'Good', reason: '', remarks: '' }} rows={(S) => S.matReturns}
    cols={(S) => [{ h: 'Return', v: (r) => r.no, r: (r) => <b>{r.no}</b> }, { h: 'Date', v: (r) => r.date, r: (r) => fmtDate(r.date) }, { h: 'Issue slip', v: (r) => r.issueNo }, { h: 'Item', v: (r) => itemLabel(S, r.itemId) }, { h: 'Qty', num: true, v: (r) => r.baseQty, r: (r) => qtyFmt(S, r.itemId, r.baseQty) }, { h: 'Condition', v: (r) => r.condition }, { h: 'Reason', v: (r) => r.reason }, { h: 'Status', v: (r) => r.status, r: (r) => <Badge t={r.status === 'Inspected' ? 'ok' : 'warn'}>{r.status}</Badge> }]}
    fields={(S, f, set) => <><OpenLine S={S} f={f} set={set} /><QtyUom S={S} f={f} set={set} />{dateF(f, set)}
      <Field label="Condition"><SelectBox value={f.condition} noun="condition" onChange={(v) => set({ condition: v })} options={toOpts(['Good', 'Opened', 'Damaged'])} /></Field>
      <Field label="Reason for return *" full><input className="input" value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field></>} />
)

export const MaterialConsumption = () => (
  <ActionPage title="Material Consumption" sub="Record material actually used on site against an issue slip." btn="Record consumption" ok={(r) => `${r.doc.no} recorded`} post={postConsumption}
    init={{ date: TODAY, issueId: '', lineId: '', qty: '', uom: '', area: '', workRef: '', remarks: '' }} rows={(S) => S.consumptions}
    cols={(S) => [{ h: 'Entry', v: (r) => r.no, r: (r) => <b>{r.no}</b> }, { h: 'Date', v: (r) => r.date, r: (r) => fmtDate(r.date) }, { h: 'Issue slip', v: (r) => r.issueNo }, { h: 'Cost centre', v: (r) => S.costCentres.find((c) => c.id === r.costCentreId)?.name || '—' }, { h: 'Item', v: (r) => itemLabel(S, r.itemId) }, { h: 'Qty', num: true, v: (r) => r.baseQty, r: (r) => qtyFmt(S, r.itemId, r.baseQty) }, { h: 'Area (sqm)', num: true, v: (r) => r.area || 0 }, { h: 'Work ref', v: (r) => r.workRef || '—' }]}
    fields={(S, f, set) => <><OpenLine S={S} f={f} set={set} /><QtyUom S={S} f={f} set={set} />{dateF(f, set)}
      <Field label="Area covered (sqm)"><input className="input" type="number" value={f.area} onChange={(e) => set({ area: e.target.value })} /></Field>
      <Field label="Work reference"><input className="input" value={f.workRef} onChange={(e) => set({ workRef: e.target.value })} /></Field>{remF(f, set)}</>} />
)

export const WastageDamage = () => (
  <ActionPage title="Wastage / Damage" sub="Write off issued material or stock on hand with a reason. Posts to the Stock Ledger." btn="Record wastage" ok={(r) => `${r.doc.no} recorded`} post={postWastage}
    init={{ date: TODAY, source: 'Issued', issueId: '', lineId: '', stockId: '', qty: '', uom: '', reason: '', remarks: '' }} rows={(S) => S.wastages}
    cols={(S) => [{ h: 'Entry', v: (r) => r.no, r: (r) => <b>{r.no}</b> }, { h: 'Date', v: (r) => r.date, r: (r) => fmtDate(r.date) }, { h: 'Source', v: (r) => r.source }, { h: 'Item', v: (r) => itemLabel(S, r.itemId) }, { h: 'Batch', v: (r) => r.batchNo || '—' }, { h: 'Qty', num: true, v: (r) => r.baseQty, r: (r) => qtyFmt(S, r.itemId, r.baseQty) }, { h: 'Reason', v: (r) => r.reason, r: (r) => <Badge t="bad">{r.reason}</Badge> }, { h: 'Remarks', v: (r) => r.remarks }]}
    fields={(S, f, set) => <>
      <Field label="Written off from" full><SelectBox value={f.source} noun="source" onChange={(v) => set({ source: v, issueId: '', lineId: '', stockId: '' })} options={[{ value: 'Issued', label: 'Issued material (on site)' }, { value: 'Stock', label: 'Stock on hand' }]} /></Field>
      {f.source === 'Issued' ? <OpenLine S={S} f={f} set={set} /> : <Field label="Stock batch *" full><SelectBox value={f.stockId} noun="batch" onChange={(v) => set({ stockId: v, uom: itemOf(S, S.itemStock.find((r) => r.id === v)?.itemId)?.baseUom })} options={S.itemStock.filter((r) => r.qty > 0).map((r) => ({ value: r.id, label: `${itemLabel(S, r.itemId)} · ${r.batchNo || 'no batch'}`, sub: `${bucketOf(r)} · ${r.qty}` }))} /></Field>}
      <Field label="Quantity *"><input className="input" type="number" value={f.qty} onChange={(e) => set({ qty: e.target.value })} /></Field>
      <Field label="UOM"><SelectBox value={f.uom} noun="UOM" onChange={(v) => set({ uom: v })} options={toOpts(uomsOf(S, itemOf(S, f.source === 'Issued' ? S.matIssues.find((s) => s.id === f.issueId)?.lines.find((l) => l.id === f.lineId)?.itemId : S.itemStock.find((r) => r.id === f.stockId)?.itemId)))} /></Field>
      <Field label="Reason *"><SelectBox value={f.reason} noun="reason" onChange={(v) => set({ reason: v })} options={toOpts(WASTE_REASONS)} /></Field>{dateF(f, set)}{remF(f, set)}</>} />
)

/* ================= Stock Transfer ================= */
export function StockTransfer() {
  const h = useStockHelpers()
  const { S, can, user, run } = h
  const [f, setF] = useState(null)
  const [imp, setImp] = useState(false)
  const trSpec = linesSpec(S, 'Import transfer items', 'stock-transfer', [{ key: 'from', label: 'From Warehouse' }, { key: 'to', label: 'To Warehouse' }], (h) => ({ fromWh: S.warehouses.find((w) => w.name.toLowerCase().includes(String(h.from || '#').toLowerCase()))?.id, toWh: S.warehouses.find((w) => w.name.toLowerCase().includes(String(h.to || '#').toLowerCase()))?.id }))
  const setLine = (i, p) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }))
  return (
    <div className="page">
      <PageHead title="Stock Transfer" sub="Move usable stock between warehouses. Batches and expiry travel with the stock.">{can('stockPost') && <button className="btn primary" onClick={() => setF({ date: TODAY, fromWh: '', toWh: '', remarks: '', lines: [{ itemId: '', qty: '', uom: '' }] })}><Plus size={15} /> New transfer</button>}</PageHead>
      <Card pad={false}><DataTable rows={[...S.transfers].reverse()} columns={[
        { h: 'Transfer', v: (t) => t.no, r: (t) => <b>{t.no}</b> }, { h: 'Date', v: (t) => t.date, r: (t) => fmtDate(t.date) },
        { h: 'From', v: (t) => whName(S, t.fromWh) }, { h: 'To', v: (t) => whName(S, t.toWh) },
        { h: 'Items', v: (t) => t.lines.map((l) => itemLabel(S, l.itemId)).join(', '), r: (t) => t.lines.map((l) => `${itemOf(S, l.itemId)?.name} (${l.baseQty})`).join(', ') },
      ]} /></Card>
      {imp && <ImportFill spec={trSpec} applyLabel="Add to transfer" onClose={() => setImp(false)} onApply={(res) => setF((x) => ({ ...x, ...(res.header.fromWh ? { fromWh: res.header.fromWh } : {}), ...(res.header.toWh ? { toWh: res.header.toWh } : {}), lines: [...x.lines.filter((l) => l.itemId), ...trSpec.toLines(res)] }))} />}
      {f && <Modal title="New stock transfer" size="lg" onClose={() => setF(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setImp(true)}><Upload size={14} /> Import items</button><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" onClick={() => run(postTransfer(S, f, user), (r) => `${r.doc.no} posted`, () => setF(null))}>Transfer</button></>}>
        <div className="form-grid">
          <Field label="From warehouse *"><SelectBox value={f.fromWh} noun="warehouse" onChange={(v) => setF({ ...f, fromWh: v })} options={S.warehouses.map((w) => ({ value: w.id, label: w.name }))} /></Field>
          <Field label="To warehouse *"><SelectBox value={f.toWh} noun="warehouse" onChange={(v) => setF({ ...f, toWh: v })} options={S.warehouses.filter((w) => w.id !== f.fromWh).map((w) => ({ value: w.id, label: w.name }))} /></Field>
          <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Remarks"><input className="input" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
        </div>
        <table className="sub-tbl" style={{ marginTop: 14 }}><thead><tr><th style={{ minWidth: 240 }}>Item</th><th>Qty</th><th>UOM</th><th>Available at source</th><th /></tr></thead>
          <tbody>{f.lines.map((l, i) => <tr key={i}>
            <td><ItemSelect value={l.itemId} onChange={(v) => setLine(i, { itemId: v, uom: itemOf(S, v)?.baseUom })} /></td>
            <td><input className="input" type="number" style={{ width: 90 }} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /></td>
            <td style={{ minWidth: 100 }}><SelectBox value={l.uom} noun="UOM" onChange={(v) => setLine(i, { uom: v })} options={toOpts(uomsOf(S, itemOf(S, l.itemId)))} /></td>
            <td>{l.itemId && f.fromWh ? qtyFmt(S, l.itemId, rowsOf(S, l.itemId, 'Warehouse', f.fromWh).reduce((t, r) => t + r.qty, 0)) : '—'}</td>
            <td><button className="btn sm ghost" onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td></tr>)}</tbody></table>
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setF((x) => ({ ...x, lines: [...x.lines, { itemId: '', qty: '', uom: '' }] }))}><Plus size={13} /> Add line</button>
      </Modal>}
    </div>
  )
}

/* ================= Stock Adjustment ================= */
export function StockAdjustment() {
  const h = useStockHelpers()
  const { S, can, user, run, commit, toast } = h
  const [f, setF] = useState(null)
  const row = f && S.itemStock.find((r) => r.id === f.stockId)
  const approve = (a, yes) => run(decideAdjustment(S, a.id, yes, user), yes ? 'Adjustment approved and applied' : 'Adjustment rejected')
  return (
    <div className="page">
      <PageHead title="Stock Adjustment" sub={`Correct system stock to the physical count. Variance above ${ADJ_LIMIT * 100}% needs manager approval.`}>{can('stockPost') && <button className="btn primary" onClick={() => setF({ date: TODAY, stockId: '', physical: '', uom: '', reason: '', remarks: '' })}><Plus size={15} /> New adjustment</button>}</PageHead>
      <Card pad={false}><DataTable rows={[...S.adjustments].reverse()} columns={[
        { h: 'Adj.', v: (a) => a.no, r: (a) => <b>{a.no}</b> }, { h: 'Date', v: (a) => a.date, r: (a) => fmtDate(a.date) },
        { h: 'Item', v: (a) => itemLabel(S, a.itemId) }, { h: 'Batch', v: (a) => a.batchNo || '—' },
        { h: 'System', num: true, v: (a) => a.systemQty }, { h: 'Physical', num: true, v: (a) => a.physicalQty },
        { h: 'Difference', num: true, v: (a) => a.diff, r: (a) => <b style={{ color: a.diff < 0 ? 'var(--bad)' : 'var(--ok)' }}>{a.diff > 0 ? '+' : ''}{a.diff}</b> },
        { h: 'Reason', v: (a) => a.reason },
        { h: 'Status', v: (a) => a.status, r: (a) => <Badge t={{ Applied: 'ok', Rejected: 'bad' }[a.status] || 'warn'}>{a.status}</Badge> },
        { h: '', nosort: true, r: (a) => a.status === 'Pending Approval' && can('approve') ? <div style={{ display: 'flex', gap: 4 }}><button className="btn sm primary" onClick={() => approve(a, true)}><Check size={13} /></button><button className="btn sm" onClick={() => approve(a, false)}><X size={13} /></button></div> : null },
      ]} /></Card>
      {f && <Modal title="New stock adjustment" onClose={() => setF(null)} footer={<><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" onClick={() => run(postAdjustment(S, f, user), (r) => (r.doc.status === 'Applied' ? `${r.doc.no} applied` : `${r.doc.no} sent for approval`), () => setF(null))}>Submit</button></>}>
        <div className="form-grid">
          <Field label="Stock batch *" full><SelectBox value={f.stockId} noun="batch" onChange={(v) => setF({ ...f, stockId: v, uom: itemOf(S, S.itemStock.find((r) => r.id === v)?.itemId)?.baseUom })} options={S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === 'Warehouse').map((r) => ({ value: r.id, label: `${itemLabel(S, r.itemId)} · ${r.batchNo || 'no batch'}`, sub: `${whName(S, r.warehouseId)} · system ${r.qty}` }))} /></Field>
          {row && <div className="note" style={{ gridColumn: '1/-1' }}>System quantity: <b>{qtyFmt(S, row.itemId, row.qty)}</b></div>}
          <Field label="Physical qty counted *"><input className="input" type="number" value={f.physical} onChange={(e) => setF({ ...f, physical: e.target.value })} /></Field>
          <Field label="UOM"><SelectBox value={f.uom} noun="UOM" onChange={(v) => setF({ ...f, uom: v })} options={toOpts(uomsOf(S, itemOf(S, row?.itemId)))} /></Field>
          <Field label="Reason *"><SelectBox value={f.reason} noun="reason" onChange={(v) => setF({ ...f, reason: v })} options={toOpts(ADJ_REASONS)} /></Field>
          <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          {remF(f, (p) => setF((x) => ({ ...x, ...p })))}
        </div></Modal>}
    </div>
  )
}

/* ================= Stock Ledger ================= */
export function StockLedger() {
  const { S } = useStockHelpers()
  const [fl, setFl] = useState({ item: '', type: '', wh: '', from: '', to: '' })
  const all = [...S.stockLedger].sort((a, b) => a.date.localeCompare(b.date))
  const rows = all.filter((e) => (!fl.item || e.itemId === fl.item) && (!fl.type || e.type === fl.type) && (!fl.wh || e.whFrom === fl.wh || e.whTo === fl.wh) && (!fl.from || e.date >= fl.from) && (!fl.to || e.date <= fl.to))
  // running warehouse balance (per selected item / warehouse scope)
  let bal = 0
  const withBal = rows.map((e) => { bal = +(bal + whDelta(e, fl.wh)).toFixed(4); return { ...e, bal } }).reverse()
  const exp = () => {
    const ws = XLSX.utils.json_to_sheet(withBal.map((e) => ({ Date: e.date, Type: e.type, Document: e.doc, Item: itemLabel(S, e.itemId), Batch: e.batchNo, Qty: e.qty, From: e.from || '', To: e.to || '', 'Warehouse From': e.whFrom ? whName(S, e.whFrom) : '', 'Warehouse To': e.whTo ? whName(S, e.whTo) : '', User: e.user, Remarks: e.remarks })))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Stock Ledger'); XLSX.writeFile(wb, 'stock-ledger.xlsx')
  }
  const tone = { Inward: 'ok', 'QC Accept': 'ok', Opening: 'info', Issue: 'warn', Return: 'info', Consumption: 'warn', Wastage: 'bad', 'QC Reject': 'bad', Disposal: 'bad', Transfer: 'info', Adjustment: 'warn' }
  return (
    <div className="page">
      <PageHead title="Stock Ledger" sub="Every stock movement in one trail: inward, QC, issue, return, consumption, wastage, transfer and adjustment."><button className="btn" onClick={exp}><Download size={14} /> Export Excel</button></PageHead>
      <Card>
        <div className="filters" style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 12 }}>
          <SelectBox value={fl.item} noun="item" placeholder="All items" onChange={(v) => setFl({ ...fl, item: v })} options={[{ value: '', label: 'All items' }, ...S.mItems.map((i) => ({ value: i.id, label: i.name, sub: i.code }))]} />
          <SelectBox value={fl.type} noun="type" placeholder="All types" onChange={(v) => setFl({ ...fl, type: v })} options={[{ value: '', label: 'All types' }, ...toOpts(LEDGER_TYPES)]} />
          <SelectBox value={fl.wh} noun="warehouse" placeholder="All warehouses" onChange={(v) => setFl({ ...fl, wh: v })} options={[{ value: '', label: 'All warehouses' }, ...S.warehouses.map((w) => ({ value: w.id, label: w.name }))]} />
          <input className="input" type="date" value={fl.from} onChange={(e) => setFl({ ...fl, from: e.target.value })} />
          <input className="input" type="date" value={fl.to} onChange={(e) => setFl({ ...fl, to: e.target.value })} />
        </div>
      </Card>
      <Card className="mt" pad={false}><DataTable pageSize={25} rows={withBal} columns={[
        { h: 'Date', v: (e) => e.date, r: (e) => fmtDate(e.date) },
        { h: 'Type', v: (e) => e.type, r: (e) => <Badge t={tone[e.type]}>{e.type}</Badge> },
        { h: 'Document', v: (e) => e.doc },
        { h: 'Item', v: (e) => itemLabel(S, e.itemId) },
        { h: 'Batch', v: (e) => e.batchNo || '—' },
        { h: 'Qty', num: true, v: (e) => e.qty, r: (e) => qtyFmt(S, e.itemId, e.qty) },
        { h: 'Movement', v: (e) => `${e.from || ''}${e.to || ''}`, r: (e) => `${e.from || '—'} → ${e.to || '—'}` },
        { h: 'Warehouse balance (Δ)', num: true, v: (e) => e.bal },
        { h: 'User', v: (e) => e.user },
        { h: 'Remarks', v: (e) => e.remarks || '' },
      ]} /></Card>
    </div>
  )
}
