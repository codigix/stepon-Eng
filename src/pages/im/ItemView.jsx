import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Copy, Pencil, Play, PackagePlus, Send, ShieldCheck, ShieldX, FileText, Download, AlertTriangle } from 'lucide-react'
import { Badge, Card, Field, Modal, PageHead, SelectBox, Tabs, toOpts } from '../../ui'
import { useIM, Denied, StatusBadge } from '../../im/hooks'
import { bundleOf, daysTo, hasBatch, hasExpiry, live, postOpening, statusChange, stockSummary, validateItem } from '../../im/logic'
import { canEditItem } from '../../im/perm'
import { fmtDate, inr, TODAY } from '../../utils'

export default function ItemView() {
  const { id } = useParams()
  const nav = useNavigate()
  const im = useIM()
  const { S, can, role, user, commit, toast, typeName, catName, subName, brandName, mfrName, whName, vendorName } = im
  const [tab, setTab] = useState('Overview')
  const [modal, setModal] = useState(null)
  const b = bundleOf(S, id)
  if (!b || b.deleted) return <div className="page"><div className="note warn">Item not found or deleted. <Link to="/im/items">Back to items</Link></div></div>

  const stock = stockSummary(S, b)
  const svcs = b.serviceIds.map((s) => S.services.find((x) => x.id === s)).filter(Boolean)
  const tabs = ['Overview', 'Services & UOM', ...(can('purchase') ? ['Suppliers'] : []), 'Technical Specs', 'Batch & Chemical', 'Documents', 'Stock', 'History']
  const compat = S.mItems.find((i) => i.id === b.compatibleItemId)

  const submit = () => {
    const e = validateItem(S, bundleOf(S, id), false)
    if (e.length) return toast(`Cannot submit: ${e[0].msg} (open Edit to fix ${e.length} issue(s))`, 'err')
    commit((s) => statusChange(s, id, { status: 'Pending Approval', user, action: 'Submitted', remarks: 'Submitted for approval', extra: { rejectionRemarks: '' } })); toast('Submitted for approval')
  }
  const approve = () => { commit((s) => statusChange(s, id, { status: 'Approved', user, action: 'Approved', remarks: 'Approved', extra: { approvedBy: user, approvedAt: TODAY, revision: Math.max(1, b.revision) } })); toast(`${b.code} approved`) }
  const KV = ({ rows }) => <dl className="kv">{rows.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + 'v'}>{v === '' || v == null ? '—' : v}</dd>])}</dl>

  return (
    <div className="page">
      <PageHead title={`${b.code} · ${b.name}`} sub={`${typeName(b.typeId)} · ${catName(b.categoryId)} · Revision R${b.revision}`}>
        <Link to="/im/items" className="btn">Back</Link>
        {can('create') && <button className="btn" onClick={() => nav(`/im/items/new?copy=${b.id}`)}><Copy size={15} /> Duplicate</button>}
        {canEditItem(role, b) && <button className="btn" onClick={() => nav(`/im/items/${b.id}/edit`)}><Pencil size={15} /> Edit</button>}
        {can('submit') && ['Draft', 'Rejected'].includes(b.status) && <button className="btn primary" onClick={submit}><Send size={15} /> Submit for approval</button>}
        {can('approve') && b.status === 'Pending Approval' && <><button className="btn bad" onClick={() => setModal('reject')}><ShieldX size={15} /> Reject</button><button className="btn ok" onClick={approve}><ShieldCheck size={15} /> Approve</button></>}
      </PageHead>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-b" style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="img-box" style={{ cursor: 'default' }}>{b.image ? <img src={b.image} alt="" /> : <span style={{ fontWeight: 800, fontSize: 22 }}>{b.code.split('-')[0]}</span>}</div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}><StatusBadge s={b.status} /><Badge t="info">{typeName(b.typeId)}</Badge>{hasBatch(b) && <Badge t="ok">Batch</Badge>}{hasExpiry(b) && <Badge t="warn">Expiry</Badge>}{b.qcRequired && <Badge t="violet">QC</Badge>}</div>
            <p style={{ margin: 0 }}>{b.description || 'No description'}</p>
          </div>
          <div style={{ display: 'flex', gap: 28 }}>
            <div><small className="hint">In stock</small><div style={{ fontSize: 22, fontWeight: 800, color: 'var(--head)' }}>{stock.qty} {b.baseUom}</div></div>
            <div><small className="hint">Reorder level</small><div style={{ fontSize: 22, fontWeight: 800, color: stock.qty <= b.reorderLevel ? 'var(--bad)' : 'var(--head)' }}>{b.reorderLevel}</div></div>
          </div>
        </div>
      </div>
      {b.status === 'Rejected' && <div className="note warn" style={{ marginBottom: 18 }}><AlertTriangle size={16} /> Rejected: {b.rejectionRemarks}</div>}
      {b.status === 'Pending Approval' && <div className="note" style={{ marginBottom: 18 }}>This item is awaiting approval and cannot be used in transactions yet.</div>}

      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt">
        {tab === 'Overview' && (
          <div className="grid g3">
            <Card title="Basic information"><KV rows={[['Item code', b.code], ['Short name', b.shortName], ['Internal part no.', b.partNo], ['Mfr part no.', b.mfrPartNo], ['Brand', brandName(b.brandId)], ['Manufacturer', mfrName(b.manufacturerId)], ['Barcode', b.barcode]]} /></Card>
            <Card title="Classification"><KV rows={[['Category', catName(b.categoryId)], ['Subcategory', subName(b.subcategoryId)], ['Material grade', b.materialGrade], ['Product group', b.productGroup], ['Quality grade', b.qualityGrade], ['Origin', b.origin], ['Composition', b.composition]]} /></Card>
            <Card title="Inventory controls"><KV rows={[['Tracking', b.tracking], ['QC required', b.qcRequired ? 'Yes' : 'No'], ['Min / Reorder / Max', `${b.minStock} / ${b.reorderLevel} / ${b.maxStock}`], ['Safety stock', b.safetyStock], ['Warehouse', whName(b.warehouseId)], ['Location / Bin', `${b.location} / ${b.bin}`], ['Issue method', b.issueMethod], ['Negative stock', b.allowNegative ? 'Allowed' : 'Blocked'], ['Shelf life', b.shelfLifeDays ? `${b.shelfLifeDays} days` : '']]} /></Card>
          </div>
        )}
        {tab === 'Services & UOM' && (
          <div className="grid g2">
            <Card title="Mapped services" sub={`${svcs.length} service(s)`}>
              {svcs.length === 0 && <div className="empty">Not mapped to any service</div>}
              {svcs.map((s) => <div className="list-row" key={s.id}><div className="grow"><b>{s.name}</b></div>{s.id === b.primaryServiceId && <Badge t="ok">Primary</Badge>}</div>)}
              <KV rows={[['Industries', b.industries], ['Application area', b.applicationArea], ['Intended usage', b.intendedUsage], ['Spec reference', b.specRef]]} />
            </Card>
            <Card title="UOM & tax">
              <KV rows={[['Base UOM', b.baseUom], ['Purchase UOM', b.purchaseUom], ['Sales UOM', b.salesUom], ['Issue UOM', b.issueUom], ['HSN code', b.hsn], ['GST', `${b.gstRate}% · ${b.taxCategory} · ${b.taxInclusive}`]]} />
              <h4 style={{ margin: '16px 0 6px' }}>Conversions</h4>
              {b.conversions.length === 0 ? <div className="hint">None defined</div> : b.conversions.map((c) => <div key={c.uom}>1 <b>{c.uom}</b> = <b>{c.factor}</b> {b.baseUom}</div>)}
            </Card>
          </div>
        )}
        {tab === 'Suppliers' && (can('purchase') ? (
          <Card title="Supplier mapping" pad={false}><div className="tbl-wrap"><table><thead><tr><th>Supplier</th><th>Preferred</th><th className="num">Price</th><th className="num">MOQ</th><th className="num">Lead time</th><th className="num">Last price</th></tr></thead>
            <tbody>{b.suppliers.map((s) => <tr key={s.id}><td><b>{vendorName(s.vendorId)}</b></td><td>{s.preferred ? <Badge t="ok">Preferred</Badge> : '—'}</td><td className="num">{inr(s.price)}</td><td className="num">{s.moq}</td><td className="num">{s.leadDays} d</td><td className="num">{inr(s.lastPrice)}</td></tr>)}
              {!b.suppliers.length && <tr><td colSpan={6} className="empty">No suppliers mapped</td></tr>}</tbody></table>
            <div style={{ padding: 16 }}><KV rows={[['Purchase price (per base UOM)', `${inr(b.purchasePrice)} ${b.currency} / ${b.baseUom}`], ['Tolerance', `${b.tolerance}%`], ['Notes', b.purchaseNotes]]} /></div></div></Card>) : <Denied what="supplier details" />)}
        {tab === 'Technical Specs' && (
          <Card title="Technical specifications" sub="Configurable attributes stored separately from the item">
            {S.attrDefs.filter((a) => b.specs[a.id] != null).length === 0 ? <div className="empty">No specifications recorded</div> :
              <table><thead><tr><th>Attribute</th><th>Applies to</th><th>Value</th></tr></thead><tbody>{S.attrDefs.filter((a) => b.specs[a.id] != null).map((a) => <tr key={a.id}><td><b>{a.name}</b></td><td>{a.scope === 'common' ? 'Common' : S.services.find((s) => s.id === a.scope)?.name}</td><td>{b.specs[a.id]} {a.unit}</td></tr>)}</tbody></table>}
          </Card>
        )}
        {tab === 'Batch & Chemical' && (
          <div className="grid g2">
            <Card title="Chemical management"><KV rows={[['Batch tracking', hasBatch(b) ? 'Enabled' : 'Disabled'], ['Expiry tracking', hasExpiry(b) ? 'Enabled' : 'Disabled'], ['Component type', b.componentType], ['Compatible item', compat ? `${compat.code} · ${compat.name}` : ''], ['Mixing ratio', b.mixRatio], ['SDS reference', b.sdsRef], ['Hazard', b.hazard], ['Storage temperature', b.storageTemp], ['Storage conditions', b.storageConditions]]} /></Card>
            <Card title="Safety rules enforced"><ul style={{ lineHeight: 1.9, paddingLeft: 18, margin: 0 }}><li>Expired batches cannot be issued</li><li>Component A can only be combined with its linked Component B</li><li>Only approved items can be issued</li><li>Negative stock is {b.allowNegative ? 'allowed' : 'blocked'}</li></ul></Card>
          </div>
        )}
        {tab === 'Documents' && (
          <Card title="Documents & attachments" pad={false}><div className="tbl-wrap"><table><thead><tr><th>Type</th><th>File</th><th>Revision</th><th>Uploaded</th><th /></tr></thead>
            <tbody>{b.docs.map((d) => <tr key={d.id}><td>{d.type}</td><td><FileText size={14} /> {d.name}</td><td>{d.rev}</td><td>{fmtDate(d.date)}</td><td>{d.file ? <a className="btn sm" href={d.file} download={d.name}><Download size={13} /> Download</a> : <Badge>Metadata only</Badge>}</td></tr>)}
              {!b.docs.length && <tr><td colSpan={5} className="empty">No documents</td></tr>}</tbody></table></div></Card>
        )}
        {tab === 'Stock' && (
          <Card title="Stock by batch" sub={`All quantities stored in base UOM (${b.baseUom})`} pad={false}
            action={<div className="actions">{can('stock') && b.status === 'Approved' && <button className="btn" onClick={() => setModal('open')}><PackagePlus size={15} /> Post opening stock</button>}
              {can('stock') && <Link className="btn primary" to={`/stock/issue?item=${b.id}`}><Play size={15} /> Issue material</Link>}</div>}>
            <div className="tbl-wrap"><table><thead><tr><th>Batch</th><th>Warehouse</th><th>Mfg date</th><th>Expiry</th><th className="num">Qty ({b.baseUom})</th><th>Status</th></tr></thead>
              <tbody>{stock.batches.map((x) => <tr key={x.id}><td><b>{x.batchNo || '—'}</b></td><td>{whName(x.warehouseId)}</td><td>{fmtDate(x.mfgDate)}</td><td>{fmtDate(x.expiryDate)}</td><td className="num">{x.qty}</td>
                <td>{x.expiryDate ? (x.expiryDate < TODAY ? <Badge t="bad">Expired · blocked</Badge> : daysTo(x.expiryDate) <= 60 ? <Badge t="warn">Expires in {daysTo(x.expiryDate)} d</Badge> : <Badge t="ok">OK</Badge>) : <Badge t="ok">OK</Badge>}</td></tr>)}
                {!stock.batches.length && <tr><td colSpan={6} className="empty">No stock. Post opening stock (authorised transaction).</td></tr>}</tbody>
              <tfoot><tr><td colSpan={4}>Total · usable {stock.usable} {b.baseUom}</td><td className="num">{stock.qty}</td><td /></tr></tfoot></table></div>
          </Card>
        )}
        {tab === 'History' && (
          <Card title="Change history & approval trail">
            {S.itemHistory.filter((h) => h.itemId === id).slice().reverse().map((h) => <div className="list-row" key={h.id}><Badge t={{ Approved: 'ok', Rejected: 'bad', Submitted: 'warn' }[h.action] || 'info'}>{h.action}</Badge><div className="grow"><b>{h.user}</b> <small>{fmtDate(h.date)} · Revision R{h.rev}</small>{h.remarks && <small>{h.remarks}</small>}</div></div>)}
            <dl className="kv" style={{ marginTop: 14 }}><dt>Created</dt><dd>{b.createdBy} · {fmtDate(b.createdAt)}</dd><dt>Last updated</dt><dd>{b.updatedBy} · {fmtDate(b.updatedAt)}</dd><dt>Approved</dt><dd>{b.approvedBy ? `${b.approvedBy} · ${fmtDate(b.approvedAt)}` : '—'}</dd></dl>
          </Card>
        )}
      </div>

      {modal === 'reject' && <RejectModal item={b} onClose={() => setModal(null)} />}
      {modal === 'open' && <OpeningModal item={b} onClose={() => setModal(null)} />}
    </div>
  )
}

export function RejectModal({ item, onClose }) {
  const { commit, toast, user } = useIM()
  const [r, setR] = useState('')
  return (
    <Modal title={`Reject ${item.code}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn bad" onClick={() => { if (!r.trim()) return toast('Rejection remarks are required', 'err'); commit((s) => statusChange(s, item.id, { status: 'Rejected', user, action: 'Rejected', remarks: r, extra: { rejectionRemarks: r } })); toast('Item rejected'); onClose() }}>Reject item</button></>}>
      <Field label="Rejection remarks *" full><textarea value={r} onChange={(e) => setR(e.target.value)} placeholder="Explain what needs to be corrected" /></Field>
    </Modal>
  )
}

function OpeningModal({ item, onClose }) {
  const { S, commit, toast, user, whName } = useIM()
  const [f, setF] = useState({ batchNo: '', mfgDate: '', expiryDate: '', qty: '', uom: item.baseUom, warehouseId: item.warehouseId })
  const uoms = [item.baseUom, ...S.itemUomConv.filter((c) => c.itemId === item.id).map((c) => c.uom)]
  const preview = f.qty ? postOpening(S, item, f, user) : null
  const save = () => {
    const r = postOpening(S, item, f, user)
    if (r.err.length) return toast(r.err[0], 'err')
    commit(() => r.state); toast(`Opening stock posted: ${r.base} ${item.baseUom}`); onClose()
  }
  return (
    <Modal title={`Opening stock — ${item.code}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Post opening stock</button></>}>
      <div className="note" style={{ marginBottom: 14 }}>Authorised transaction. Quantity is converted to base UOM ({item.baseUom}) before storing.</div>
      <div className="form-grid">
        <Field label={`Batch no.${hasBatch(item) ? ' *' : ''}`}><input value={f.batchNo} onChange={(e) => setF({ ...f, batchNo: e.target.value })} /></Field>
        <Field label="Warehouse"><SelectBox value={f.warehouseId} onChange={(v) => setF({ ...f, warehouseId: v })} noun="warehouse" options={S.warehouses.map((w) => ({ value: w.id, label: w.name }))} /></Field>
        <Field label="Manufacturing date"><input type="date" value={f.mfgDate} onChange={(e) => setF({ ...f, mfgDate: e.target.value })} /></Field>
        <Field label={`Expiry date${hasExpiry(item) ? ' *' : ''}`}><input type="date" value={f.expiryDate} onChange={(e) => setF({ ...f, expiryDate: e.target.value })} /></Field>
        <Field label="Quantity *"><input type="number" min="0" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
        <Field label="UOM"><SelectBox value={f.uom} onChange={(v) => setF({ ...f, uom: v })} noun="UOM" options={toOpts(uoms)} /></Field>
      </div>
      {preview && !preview.err.length && <div className="note" style={{ marginTop: 12 }}>Will be stored as <b>{preview.base} {item.baseUom}</b> at {whName(f.warehouseId)}.</div>}
    </Modal>
  )
}

