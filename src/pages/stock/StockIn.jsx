import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Ban, CheckCircle2, FileDown, Upload, Eye, History, Plus, Trash2, Unlock } from 'lucide-react'
import { Badge, Card, Confirm, DataTable, Field, Modal, PageHead, SelectBox, Tabs, toOpts } from '../../ui'
import { hasBatch, hasExpiry, toBase } from '../../im/logic'
import { bucketOf, disposeRejected, inspect, postGrn, stockByItem, toggleBlock } from '../../im/stock'
import { fmtDate, TODAY } from '../../utils'
import ImportFill from '../../ImportFill'
import { documentPdf } from '../../docio'
import { grnSpec } from '../../importSpecs'
import { ItemSelect, expiryTag, itemLabel, itemOf, qtyFmt, uomsOf, useStockHelpers, whName } from './common'

const stTone = { Pending: 'warn', 'Pending QC': 'warn', 'Partial (on hold)': 'warn', Accepted: 'ok', Completed: 'ok', Rejected: 'bad', 'Partially Accepted': 'info', 'Not required': '' }
const Chip = ({ s }) => <Badge t={stTone[s] ?? 'info'}>{s}</Badge>

/* ================= Stock Inward (GRN) ================= */
export function StockInward() {
  const h = useStockHelpers()
  const { S, can, user, commit, toast, run, vendorName } = h
  const [form, setForm] = useState(null)
  const [view, setView] = useState(null)
  const [imp, setImp] = useState(false)
  const blank = () => ({ date: TODAY, vendorId: '', billNo: '', warehouseId: S.warehouses[0]?.id || '', remarks: '', lines: [{ itemId: '', qty: '', uom: '', batchNo: '', mfgDate: '', expiryDate: '', rate: '' }] })
  const setLine = (i, p) => setForm((f) => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }))
  const save = () => run(postGrn(S, form, user), (r) => `${r.doc.no} posted`, () => setForm(null))
  const rows = [...S.grns].reverse()
  return (
    <div className="page">
      <PageHead title="Stock Inward" sub="Goods receipt against supplier bills. QC-required items go to Quarantine until inspected.">
        {can('stockPost') && <button className="btn primary" onClick={() => setForm(blank())}><Plus size={15} /> New GRN</button>}
      </PageHead>
      <Card pad={false}>
        <DataTable rows={rows} columns={[
          { h: 'GRN', v: (g) => g.no, r: (g) => <b>{g.no}</b> },
          { h: 'Date', v: (g) => g.date, r: (g) => fmtDate(g.date) },
          { h: 'Supplier', v: (g) => vendorName(g.vendorId) },
          { h: 'Bill no.', v: (g) => g.billNo },
          { h: 'Warehouse', v: (g) => whName(S, g.warehouseId) },
          { h: 'Lines', num: true, v: (g) => g.lines.length },
          { h: 'QC', v: (g) => g.status, r: (g) => <Chip s={g.status} /> },
          { h: '', nosort: true, r: (g) => <button className="btn sm ghost" onClick={() => setView(g)}><Eye size={14} /></button> },
        ]} />
      </Card>
      {view && (
        <Modal title={`${view.no} · ${vendorName(view.vendorId)}`} size="lg" onClose={() => setView(null)} footer={<button className="btn" onClick={() => documentPdf(`Goods Receipt ${view.no}`, [['Supplier', vendorName(view.vendorId)], ['Bill no.', view.billNo], ['Date', fmtDate(view.date)], ['Warehouse', whName(S, view.warehouseId)]], ['Item', 'Qty', 'Base qty', 'Batch', 'Expiry', 'QC'], view.lines.map((l) => [itemLabel(S, l.itemId), `${l.qty} ${l.uom}`, qtyFmt(S, l.itemId, l.baseQty), l.batchNo, l.expiryDate, l.qc]), view.no)}><FileDown size={14} /> Download PDF</button>}>
          <p className="hint">Bill {view.billNo} · {fmtDate(view.date)} · {whName(S, view.warehouseId)} · by {view.createdBy}</p>
          <table className="sub-tbl"><thead><tr><th>Item</th><th>Qty</th><th>Base qty</th><th>Batch</th><th>Expiry</th><th>QC</th></tr></thead>
            <tbody>{view.lines.map((l) => <tr key={l.id}><td>{itemLabel(S, l.itemId)}</td><td>{l.qty} {l.uom}</td><td>{qtyFmt(S, l.itemId, l.baseQty)}</td><td>{l.batchNo || '—'}</td><td>{l.expiryDate ? fmtDate(l.expiryDate) : '—'}</td><td><Chip s={l.qc} /></td></tr>)}</tbody></table>
        </Modal>
      )}
      {imp && <ImportFill spec={grnSpec(S)} applyLabel="Fill GRN" onClose={() => setImp(false)} onApply={(res) => {
        const spec = grnSpec(S); let vid = res.header.vendorId
        if (!vid && res.newVendor) { vid = 'V' + Date.now(); commit((s) => ({ vendors: [...s.vendors, { id: vid, name: res.newVendor.name, gst: res.newVendor.gst, phone: '' }] })); toast(`Supplier "${res.newVendor.name}" added`) }
        const f = spec.toForm(res); setForm((x) => ({ ...(x || blank()), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)), vendorId: vid || (x || {}).vendorId || '' })); toast(`${f.lines.length} line(s) read from file`)
      }} />}
      {form && (
        <Modal title="New goods receipt (GRN)" size="xl" onClose={() => setForm(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setImp(true)}><Upload size={14} /> Import PO / bill (Excel, CSV, PDF)</button><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Post GRN</button></>}>
          <div className="form-grid">
            <Field label="Supplier *"><SelectBox value={form.vendorId} noun="supplier" onChange={(v) => setForm({ ...form, vendorId: v })} options={S.vendors.map((v) => ({ value: v.id, label: v.name, sub: v.gst }))}
              onCreate={(t) => { const id = 'V' + Date.now(); commit((s) => ({ vendors: [...s.vendors, { id, name: t, gst: '', phone: '' }] })); toast('Supplier added'); return id }} /></Field>
            <Field label="Supplier bill / challan no. *"><input className="input" value={form.billNo} onChange={(e) => setForm({ ...form, billNo: e.target.value })} /></Field>
            <Field label="Receiving warehouse *"><SelectBox value={form.warehouseId} noun="warehouse" onChange={(v) => setForm({ ...form, warehouseId: v })} options={S.warehouses.map((w) => ({ value: w.id, label: w.name }))} /></Field>
            <Field label="Receipt date"><input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          </div>
          <h4 style={{ margin: '18px 0 8px' }}>Items received</h4>
          <div className="tbl-wrap"><table className="sub-tbl"><thead><tr><th style={{ minWidth: 230 }}>Item</th><th>Qty</th><th>UOM</th><th>Batch</th><th>Mfg</th><th>Expiry</th><th>Rate</th><th /></tr></thead>
            <tbody>{form.lines.map((l, i) => {
              const it = itemOf(S, l.itemId)
              return (<tr key={i}>
                <td><ItemSelect value={l.itemId} onChange={(v) => { const it = itemOf(S, v); const u = it?.purchaseUom || it?.baseUom || ''; setLine(i, { itemId: v, uom: u, rate: it ? Math.round((+it.purchasePrice || 0) * (toBase(S, it, u, 1) || 1) * 100) / 100 : '' }) }} /></td>
                <td><input className="input" type="number" style={{ width: 80 }} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /></td>
                <td style={{ minWidth: 100 }}><SelectBox value={l.uom} noun="UOM" onChange={(v) => setLine(i, { uom: v })} options={toOpts(uomsOf(S, it))} /></td>
                <td><input className="input" style={{ width: 100 }} disabled={it && !hasBatch(it)} value={l.batchNo} onChange={(e) => setLine(i, { batchNo: e.target.value })} /></td>
                <td><input className="input" type="date" disabled={it && !hasExpiry(it)} value={l.mfgDate} onChange={(e) => setLine(i, { mfgDate: e.target.value })} /></td>
                <td><input className="input" type="date" disabled={it && !hasExpiry(it)} value={l.expiryDate} onChange={(e) => setLine(i, { expiryDate: e.target.value })} /></td>
                <td><input className="input" type="number" style={{ width: 80 }} value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                <td><button className="btn sm ghost" onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td>
              </tr>)
            })}</tbody></table></div>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, { itemId: '', qty: '', uom: '', batchNo: '', mfgDate: '', expiryDate: '', rate: '' }] }))}><Plus size={13} /> Add line</button>
          <div className="note" style={{ marginTop: 12 }}>Items marked "QC required" enter Quarantine stock and become usable only after Quality Inspection accepts them.</div>
        </Modal>
      )}
    </div>
  )
}

/* ================= Quality Inspection ================= */
export function QualityInspection() {
  const h = useStockHelpers()
  const { S, can, user, run } = h
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') === 'return' ? 'Return Inspection' : sp.get('tab') === 'history' ? 'History' : 'Inward Inspection'
  const [f, setF] = useState(null)
  const setTab = (t) => setSp({ tab: t === 'Return Inspection' ? 'return' : t === 'History' ? 'history' : 'inward' })
  const list = S.qcRecords.filter((q) => (tab === 'History' ? q.holdQty === 0 || q.history.length : q.type === (tab === 'Return Inspection' ? 'Return' : 'Inward') && q.holdQty > 0))
  const open = (q) => setF({ q, accepted: q.holdQty, rejected: 0, inspector: user, remarks: '' })
  const save = () => run(inspect(S, f.q.id, f, user), (r) => `Inspection recorded: ${r.status}`, () => setF(null))
  return (
    <div className="page">
      <PageHead title="Quality Inspection" sub="Accepted → Warehouse stock · Pending → Quarantine · Rejected → Rejected stock." />
      <Tabs tabs={['Inward Inspection', 'Return Inspection', 'History']} value={tab} onChange={setTab} />
      <Card className="mt" pad={false}>
        <DataTable rows={[...list].reverse()} columns={[
          { h: 'QC no.', v: (q) => q.no, r: (q) => <b>{q.no}</b> },
          { h: 'Source', v: (q) => q.refDoc, r: (q) => <span>{q.refDoc} <small style={{ color: 'var(--muted)' }}>{q.type}</small></span> },
          { h: 'Item', v: (q) => itemLabel(S, q.itemId) },
          { h: 'Batch', v: (q) => q.batchNo || '—' },
          { h: 'Received', num: true, v: (q) => q.receivedQty, r: (q) => qtyFmt(S, q.itemId, q.receivedQty) },
          { h: 'Accepted', num: true, v: (q) => q.acceptedQty },
          { h: 'Rejected', num: true, v: (q) => q.rejectedQty },
          { h: 'Pending', num: true, v: (q) => q.holdQty },
          { h: 'Status', v: (q) => q.status, r: (q) => <Chip s={q.status} /> },
          { h: '', nosort: true, r: (q) => (q.holdQty > 0 ? can('qc') ? <button className="btn sm primary" onClick={() => open(q)}><CheckCircle2 size={13} /> Inspect</button> : <small className="hint">QC role only</small> : <small className="hint">{q.inspector}</small>) },
        ]} empty="No inspections here" />
      </Card>
      {f && (
        <Modal title={`Inspect ${f.q.no}`} onClose={() => setF(null)} footer={<><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" onClick={save}>Save inspection</button></>}>
          <p className="hint">{itemLabel(S, f.q.itemId)} · batch {f.q.batchNo || '—'} · pending <b>{qtyFmt(S, f.q.itemId, f.q.holdQty)}</b>. Any quantity left unassigned stays in Quarantine.</p>
          <div className="form-grid">
            <Field label="Accepted qty → Warehouse"><input className="input" type="number" value={f.accepted} onChange={(e) => setF({ ...f, accepted: e.target.value })} /></Field>
            <Field label="Rejected qty → Rejected stock"><input className="input" type="number" value={f.rejected} onChange={(e) => setF({ ...f, rejected: e.target.value })} /></Field>
            <Field label="Inspector *"><input className="input" value={f.inspector} onChange={(e) => setF({ ...f, inspector: e.target.value })} /></Field>
            <Field label="Remarks (required if rejecting)" full><input className="input" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  )
}

/* ================= Stock Overview ================= */
export function StockOverview() {
  const h = useStockHelpers()
  const { S, can, user, run } = h
  const [sp, setSp] = useSearchParams()
  const tabs = { overview: 'Overview', warehouse: 'Warehouse Stock', quarantine: 'Quarantine Stock', rejected: 'Rejected Stock' }
  const tab = tabs[sp.get('tab')] || 'Overview'
  const [wh, setWh] = useState('')
  const [dsp, setDsp] = useState(null)
  const setTab = (t) => setSp({ tab: Object.keys(tabs).find((k) => tabs[k] === t) })
  const by = stockByItem(S).filter((r) => r.wh || r.q || r.rej || r.site)
  const bucket = { 'Warehouse Stock': 'Warehouse', 'Quarantine Stock': 'Quarantine', 'Rejected Stock': 'Rejected' }[tab]
  const rows = S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === bucket && (!wh || r.warehouseId === wh))
  const whFilter = <div style={{ width: 230, marginBottom: 10 }}><SelectBox value={wh} onChange={setWh} placeholder="All warehouses" noun="warehouse" options={[{ value: '', label: 'All warehouses' }, ...S.warehouses.map((w) => ({ value: w.id, label: w.name }))]} /></div>
  return (
    <div className="page">
      <PageHead title="Stock Overview" sub="Live position across Warehouse, Quarantine, Rejected and material on site." />
      <Tabs tabs={Object.values(tabs)} value={tab} onChange={setTab} />
      <Card className="mt" pad={false}>
        {tab === 'Overview' ? (
          <DataTable rows={by} colVis columns={[
            { h: 'Item', v: (r) => `${r.item.code} ${r.item.name}`, r: (r) => <div><b>{r.item.name}</b><small style={{ display: 'block', color: 'var(--muted)' }}>{r.item.code}</small></div> },
            { h: 'Type', v: (r) => h.typeName(r.item.typeId) },
            { h: 'Warehouse', num: true, v: (r) => r.wh, r: (r) => <b>{r.wh} {r.item.baseUom}</b> },
            { h: 'Quarantine', num: true, v: (r) => r.q },
            { h: 'Rejected', num: true, v: (r) => r.rej },
            { h: 'On site', num: true, v: (r) => r.site },
            { h: 'Expired', num: true, v: (r) => r.expired, r: (r) => (r.expired ? <Badge t="bad">{r.expired}</Badge> : '—') },
            { h: 'Reorder lvl', num: true, v: (r) => +r.item.reorderLevel || 0 },
            { h: 'Status', v: (r) => (r.low ? 'Low' : 'OK'), r: (r) => (r.low ? <Badge t="bad">Low stock</Badge> : <Badge t="ok">OK</Badge>) },
          ]} />
        ) : (
          <div style={{ padding: '14px 18px' }}>{whFilter}
            <DataTable rows={rows} columns={[
              { h: 'Item', v: (r) => itemLabel(S, r.itemId) },
              { h: 'Batch', v: (r) => r.batchNo || '—' },
              { h: 'Warehouse', v: (r) => whName(S, r.warehouseId) },
              { h: 'Qty', num: true, v: (r) => r.qty, r: (r) => qtyFmt(S, r.itemId, r.qty) },
              { h: 'Expiry', v: (r) => r.expiryDate || '', r: (r) => (r.expiryDate ? <Badge t={expiryTag(r.expiryDate) === 'expired' ? 'bad' : expiryTag(r.expiryDate) === 'expiring' ? 'warn' : 'ok'}>{fmtDate(r.expiryDate)}</Badge> : '—') },
              { h: 'Source', v: (r) => r.source || '—' },
              ...(bucket === 'Rejected' && can('stockPost') ? [{ h: '', nosort: true, r: (r) => <div style={{ display: 'flex', gap: 6 }}>{['Return to supplier', 'Scrap'].map((a) => <button key={a} className="btn sm" onClick={() => setDsp({ r, a })}>{a}</button>)}</div> }] : []),
            ]} />
          </div>
        )}
      </Card>
      {dsp && <Confirm title={dsp.a} danger confirmLabel={dsp.a} onClose={() => setDsp(null)} onConfirm={() => { run(disposeRejected(S, dsp.r.id, dsp.a, user), `${dsp.a} recorded`); setDsp(null) }}>
        {dsp.a} {qtyFmt(S, dsp.r.itemId, dsp.r.qty)} of {itemLabel(S, dsp.r.itemId)} (batch {dsp.r.batchNo || '—'})? This removes it from Rejected stock and is logged in the Stock Ledger.</Confirm>}
    </div>
  )
}

/* ================= Batch Management ================= */
export function BatchManagement() {
  const h = useStockHelpers()
  const { S, can, user, commit, toast } = h
  const [hist, setHist] = useState(null)
  const rows = S.itemStock.filter((r) => r.qty > 0 && r.batchNo)
  const mv = hist ? S.stockLedger.filter((e) => e.itemId === hist.itemId && e.batchNo === hist.batchNo) : []
  return (
    <div className="page">
      <PageHead title="Batch Management" sub="Batch-wise stock with expiry control, blocking and movement trace. Expired or blocked batches are never issued." />
      <Card pad={false}>
        <DataTable colVis rows={rows} columns={[
          { h: 'Item', v: (r) => itemLabel(S, r.itemId) },
          { h: 'Batch', v: (r) => r.batchNo, r: (r) => <b>{r.batchNo}</b> },
          { h: 'Bucket', v: (r) => bucketOf(r), r: (r) => <Badge t={{ Warehouse: 'ok', Quarantine: 'warn', Rejected: 'bad' }[bucketOf(r)]}>{bucketOf(r)}</Badge> },
          { h: 'Warehouse', v: (r) => whName(S, r.warehouseId) },
          { h: 'Qty', num: true, v: (r) => r.qty, r: (r) => qtyFmt(S, r.itemId, r.qty) },
          { h: 'Mfg', v: (r) => r.mfgDate || '', r: (r) => (r.mfgDate ? fmtDate(r.mfgDate) : '—') },
          { h: 'Expiry', v: (r) => r.expiryDate || '9999', r: (r) => { const t = expiryTag(r.expiryDate); return r.expiryDate ? <Badge t={t === 'expired' ? 'bad' : t === 'expiring' ? 'warn' : 'ok'}>{fmtDate(r.expiryDate)}{t === 'expired' ? ' · expired' : ''}</Badge> : '—' } },
          { h: 'Blocked', v: (r) => (r.blocked ? 'Yes' : 'No'), r: (r) => (r.blocked ? <Badge t="bad">Blocked</Badge> : '—') },
          { h: '', nosort: true, r: (r) => <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn sm ghost" title="Movement history" onClick={() => setHist(r)}><History size={14} /></button>
            {can('qc') && <button className="btn sm ghost" title={r.blocked ? 'Unblock' : 'Block'} onClick={() => { commit((s) => toggleBlock(s, r.id, user)); toast(r.blocked ? 'Batch unblocked' : 'Batch blocked') }}>{r.blocked ? <Unlock size={14} /> : <Ban size={14} />}</button>}
          </div> },
        ]} />
      </Card>
      {hist && (
        <Modal title={`Batch ${hist.batchNo} · movement history`} size="lg" onClose={() => setHist(null)}>
          <p className="hint">{itemLabel(S, hist.itemId)}</p>
          <table className="sub-tbl"><thead><tr><th>Date</th><th>Type</th><th>Doc</th><th>Qty</th><th>From → To</th></tr></thead>
            <tbody>{mv.map((e) => <tr key={e.id}><td>{fmtDate(e.date)}</td><td>{e.type}</td><td>{e.doc}</td><td>{qtyFmt(S, e.itemId, e.qty)}</td><td>{e.from || '—'} → {e.to || '—'}</td></tr>)}
              {!mv.length && <tr><td colSpan={5} className="hint">No movements recorded.</td></tr>}</tbody></table>
        </Modal>
      )}
    </div>
  )
}
