import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Download, Eye, FileText, Pencil, Plus, ShieldCheck, ShieldX, Trash2, Upload, Settings2 } from 'lucide-react'
import { Badge, Card, Confirm, DataTable, Field, Modal, PageHead, SelectBox, Tabs, toOpts } from '../../ui'
import { useIM, StatusBadge } from '../../im/hooks'
import { DOC_TYPES, live, statusChange } from '../../im/logic'
import { canEditItem } from '../../im/perm'
import { RejectModal } from './ItemView'
import ImportFill from '../../ImportFill'
import { vendorSpec } from '../../importSpecs'
import { fileToDataUrl, fmtDate, inr, uid, TODAY } from '../../utils'

/* ================= Supplier Mapping ================= */
export function SupplierMapping() {
  const im = useIM()
  const { S, can, role, user, commit, toast, vendorName } = im
  const [tab, setTab] = useState('By item')
  const [edit, setEdit] = useState(null)
  const [impV, setImpV] = useState(false)
  const items = live(S)
  const sup = (id) => S.itemSuppliers.filter((x) => x.itemId === id)
  const editable = (i) => can('purchase') && (canEditItem(role, i) || can('editAny'))

  const cols = [
    { h: 'Item', v: (i) => `${i.code} ${i.name}`, r: (i) => <div><b>{i.name}</b><small style={{ display: 'block', color: 'var(--muted)' }}>{i.code}</small></div> },
    { h: 'Status', v: (i) => i.status, r: (i) => <StatusBadge s={i.status} /> },
    { h: 'Preferred supplier', v: (i) => vendorName(sup(i.id).find((s) => s.preferred)?.vendorId), r: (i) => { const p = sup(i.id).find((s) => s.preferred); return p ? <Badge t="ok">{vendorName(p.vendorId)}</Badge> : <Badge t="warn">Not set</Badge> } },
    { h: 'Suppliers', num: true, v: (i) => sup(i.id).length },
    { h: 'Best price', num: true, v: (i) => Math.min(...sup(i.id).map((s) => +s.price), Infinity), r: (i) => (sup(i.id).length ? inr(Math.min(...sup(i.id).map((s) => +s.price))) : '—') },
    { h: 'Lead time', num: true, v: (i) => Math.min(...sup(i.id).map((s) => +s.leadDays), Infinity), r: (i) => (sup(i.id).length ? `${Math.min(...sup(i.id).map((s) => +s.leadDays))} d` : '—') },
    { h: 'Actions', r: (i) => editable(i) ? <button className="btn sm" onClick={() => setEdit({ item: i, rows: sup(i.id).map((s) => ({ ...s })) })}><Pencil size={13} /> Manage</button> : <button className="btn sm ghost" onClick={() => setEdit({ item: i, rows: sup(i.id), ro: true })}><Eye size={14} /></button> },
  ]
  const bySupplier = S.vendors.map((v) => ({ v, rows: S.itemSuppliers.filter((x) => x.vendorId === v.id && items.some((i) => i.id === x.itemId)) })).filter((x) => x.rows.length)

  const save = () => {
    const rows = edit.rows.filter((r) => r.vendorId)
    const ids = rows.map((r) => r.vendorId)
    if (ids.some((v, i) => ids.indexOf(v) !== i)) return toast('Duplicate supplier in list', 'err')
    if (rows.filter((r) => r.preferred).length > 1) return toast('Only one preferred supplier is allowed', 'err')
    commit((s) => ({
      itemSuppliers: [...s.itemSuppliers.filter((x) => x.itemId !== edit.item.id), ...rows.map((r) => ({ ...r, id: r.id || uid('SU'), itemId: edit.item.id }))],
      audit: [...s.audit, { id: uid('AU'), ts: TODAY, user, module: 'Supplier Mapping', action: 'Update', ref: edit.item.code, detail: `${rows.length} supplier(s)` }],
    }))
    toast('Supplier mapping saved'); setEdit(null)
  }
  const upd = (i, k, v) => setEdit((e) => ({ ...e, rows: e.rows.map((r, j) => (j === i ? { ...r, [k]: v } : k === 'preferred' && v ? { ...r, preferred: false } : r)) }))

  return (
    <div className="page">
      <PageHead title="Supplier Mapping" sub="Map approved suppliers, preferred supplier, price and lead time to items.">{can('purchase') && <button className="btn" onClick={() => setImpV(true)}><Upload size={15} /> Import vendors</button>}</PageHead>
      {impV && <ImportFill spec={vendorSpec(S)} applyLabel="Add vendors" onClose={() => setImpV(false)} onApply={(res) => { const ok = res.lines.filter((l) => !l.err.length); commit((s) => ({ vendors: [...s.vendors, ...ok.map((l) => ({ id: uid('V'), name: l.name, gst: l.gst || '', phone: l.phone || '', email: l.email || '', contact: l.contact || '', address: l.address || '' }))] })); toast(`${ok.length} vendor(s) imported`) }} />}
      <Tabs tabs={['By item', 'By supplier']} value={tab} onChange={setTab} />
      <Card className="mt" pad={false}>
        {tab === 'By item' ? <DataTable rows={items} columns={cols} /> : (
          <DataTable rows={bySupplier} columns={[
            { h: 'Supplier', v: (x) => x.v.name, r: (x) => <div><b>{x.v.name}</b><small style={{ display: 'block', color: 'var(--muted)' }}>{x.v.gst}</small></div> },
            { h: 'Items supplied', num: true, v: (x) => x.rows.length },
            { h: 'Preferred for', num: true, v: (x) => x.rows.filter((r) => r.preferred).length },
            { h: 'Items', v: (x) => x.rows.map((r) => S.mItems.find((i) => i.id === r.itemId)?.name).join(', '), r: (x) => <span style={{ fontSize: 12.5 }}>{x.rows.slice(0, 3).map((r) => S.mItems.find((i) => i.id === r.itemId)?.code).join(', ')}{x.rows.length > 3 && ` +${x.rows.length - 3} more`}</span> },
          ]} />)}
      </Card>
      {edit && (
        <Modal title={`${edit.ro ? 'Suppliers' : 'Manage suppliers'} · ${edit.item.code}`} size="lg" onClose={() => setEdit(null)} footer={edit.ro ? null : <><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" onClick={save}>Save mapping</button></>}>
          <table className="sub-tbl"><thead><tr><th style={{ minWidth: 220 }}>Supplier</th><th>Preferred</th><th>Price</th><th>MOQ</th><th>Lead (d)</th><th>Last price</th>{!edit.ro && <th />}</tr></thead>
            <tbody>{edit.rows.map((r, i) => edit.ro ? (
              <tr key={i}><td>{vendorName(r.vendorId)}</td><td>{r.preferred ? <Badge t="ok">Preferred</Badge> : '—'}</td><td>{inr(r.price)}</td><td>{r.moq}</td><td>{r.leadDays}</td><td>{inr(r.lastPrice)}</td></tr>
            ) : (
              <tr key={i}><td><SelectBox value={r.vendorId} noun="supplier" onChange={(v) => upd(i, 'vendorId', v)} options={S.vendors.map((v) => ({ value: v.id, label: v.name, sub: v.gst }))} onCreate={(t) => { const nid = uid('V'); commit((st) => ({ vendors: [...st.vendors, { id: nid, name: t, gst: '', phone: '' }] })); toast('Supplier added'); return nid }} /></td>
                <td style={{ textAlign: 'center' }}><input type="radio" style={{ width: 'auto' }} checked={!!r.preferred} onChange={() => upd(i, 'preferred', true)} /></td>
                {['price', 'moq', 'leadDays', 'lastPrice'].map((k) => <td key={k}><input className="input" type="number" style={{ width: 85 }} value={r[k]} onChange={(e) => upd(i, k, e.target.value)} /></td>)}
                <td><button className="btn sm ghost" onClick={() => setEdit((e) => ({ ...e, rows: e.rows.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td></tr>))}
              {!edit.rows.length && <tr><td colSpan={7} className="hint">No suppliers mapped.</td></tr>}</tbody></table>
          {!edit.ro && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setEdit((e) => ({ ...e, rows: [...e.rows, { vendorId: '', preferred: !e.rows.length, price: edit.item.purchasePrice, moq: 1, leadDays: edit.item.leadDays, lastPrice: 0 }] }))}><Plus size={13} /> Add supplier</button>}
        </Modal>
      )}
    </div>
  )
}

/* ================= Technical Specifications ================= */
export function TechSpecs() {
  const { S, can, commit, toast, user, svcName } = useIM()
  const nav = useNavigate()
  const [tab, setTab] = useState('Item specifications')
  const [form, setForm] = useState(null)
  const [del, setDel] = useState(null)
  const items = live(S)
  const applicable = (i) => S.attrDefs.filter((a) => a.active && (a.scope === 'common' || S.itemServices.some((x) => x.itemId === i.id && x.serviceId === a.scope)))
  const filled = (i) => S.itemSpecs.filter((x) => x.itemId === i.id && x.value !== '').length
  const usedAttr = (a) => S.itemSpecs.filter((x) => x.attrId === a.id).length
  const scopes = [{ value: 'common', label: 'Common (all items)' }, ...S.services.map((s) => ({ value: s.id, label: s.name }))]
  const [view, setView] = useState(null)

  const save = () => {
    if (!form.name.trim()) return toast('Attribute name is required', 'err')
    if (S.attrDefs.some((a) => a.id !== form.id && a.name.toLowerCase() === form.name.trim().toLowerCase() && a.scope === form.scope)) return toast('Attribute already exists for this scope', 'err')
    const row = { ...form, name: form.name.trim(), options: form.type === 'select' ? String(form.optionsText || form.options.join(',')).split(',').map((x) => x.trim()).filter(Boolean) : [] }
    delete row.optionsText
    commit((s) => ({ attrDefs: form.id ? s.attrDefs.map((a) => (a.id === form.id ? row : a)) : [...s.attrDefs, { ...row, id: uid('AT') }], audit: [...s.audit, { id: uid('AU'), ts: TODAY, user, module: 'Technical Specs', action: form.id ? 'Update' : 'Create', ref: row.name, detail: 'Attribute definition' }] }))
    toast('Attribute saved'); setForm(null)
  }

  return (
    <div className="page">
      <PageHead title="Technical Specifications" sub="Configurable attributes per item type and service, stored separately from the item record.">
        {tab === 'Attribute configuration' && can('master') && <button className="btn primary" onClick={() => setForm({ name: '', scope: 'common', type: 'text', unit: '', options: [], active: true })}><Plus size={15} /> Add attribute</button>}
      </PageHead>
      <Tabs tabs={['Item specifications', 'Attribute configuration']} value={tab} onChange={setTab} />
      <Card className="mt" pad={false}>
        {tab === 'Item specifications' ? (
          <DataTable rows={items} columns={[
            { h: 'Item', v: (i) => `${i.code} ${i.name}`, r: (i) => <div><b>{i.name}</b><small style={{ display: 'block', color: 'var(--muted)' }}>{i.code}</small></div> },
            { h: 'Services', v: (i) => S.itemServices.filter((x) => x.itemId === i.id).length, num: true },
            { h: 'Applicable attributes', num: true, v: (i) => applicable(i).length },
            { h: 'Recorded', num: true, v: (i) => filled(i) },
            { h: 'Completeness', v: (i) => filled(i) / Math.max(1, applicable(i).length), r: (i) => <div style={{ width: 120 }}><div className={`bar ${filled(i) ? 'green' : 'red'}`}><i style={{ width: Math.min(100, (filled(i) / Math.max(1, applicable(i).length)) * 100) + '%' }} /></div></div> },
            { h: 'QC', v: (i) => (i.qcRequired ? 'Yes' : 'No'), r: (i) => <Badge t={i.qcRequired ? 'violet' : ''}>{i.qcRequired ? 'QC required' : 'No QC'}</Badge> },
            { h: 'Actions', r: (i) => <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" title="View" onClick={() => setView(i)}><Eye size={15} /></button>{can('edit') && <button className="btn sm ghost" title="Edit in item form" onClick={() => nav(`/im/items/${i.id}/edit`)}><Pencil size={15} /></button>}</span> },
          ]} />
        ) : (
          <DataTable rows={S.attrDefs} columns={[
            { h: 'Attribute', v: (a) => a.name, r: (a) => <b>{a.name}</b> },
            { h: 'Applies to', v: (a) => (a.scope === 'common' ? 'Common' : svcName(a.scope)), r: (a) => <Badge t={a.scope === 'common' ? 'info' : 'violet'}>{a.scope === 'common' ? 'Common' : svcName(a.scope)}</Badge> },
            { h: 'Type', v: (a) => a.type },
            { h: 'Unit', v: (a) => a.unit },
            { h: 'Used', num: true, v: (a) => usedAttr(a) },
            { h: 'Status', v: (a) => (a.active ? 'Active' : 'Inactive'), r: (a) => <Badge t={a.active ? 'ok' : ''}>{a.active ? 'Active' : 'Inactive'}</Badge> },
            ...(can('master') ? [{ h: 'Actions', r: (a) => <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => setForm({ ...a, optionsText: a.options.join(', ') })}><Pencil size={15} /></button>
              <button className="btn sm ghost" onClick={() => (usedAttr(a) ? toast('Attribute has recorded values; deactivate instead', 'err') : setDel(a))}><Trash2 size={15} color="var(--bad)" /></button></span> }] : []),
          ]} />
        )}
      </Card>
      {form && <Modal title={`${form.id ? 'Edit' : 'Add'} attribute`} onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
        <div className="form-grid">
          <Field label="Attribute name *" full><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Applies to"><SelectBox value={form.scope} onChange={(v) => setForm({ ...form, scope: v })} noun="scope" options={scopes} /></Field>
          <Field label="Input type"><SelectBox value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={toOpts(['text', 'number', 'select'])} /></Field>
          <Field label="Unit"><input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
          <Field label="Status"><SelectBox value={form.active ? 'Active' : 'Inactive'} onChange={(v) => setForm({ ...form, active: v === 'Active' })} options={toOpts(['Active', 'Inactive'])} /></Field>
          {form.type === 'select' && <Field label="Options (comma separated)" full><input value={form.optionsText ?? ''} onChange={(e) => setForm({ ...form, optionsText: e.target.value })} /></Field>}
        </div></Modal>}
      {del && <Confirm danger title="Delete attribute" confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={() => { commit((s) => ({ attrDefs: s.attrDefs.filter((a) => a.id !== del.id) })); toast('Attribute deleted') }}>Delete <b>{del.name}</b>?</Confirm>}
      {view && <Modal title={`${view.code} · specifications`} onClose={() => setView(null)}>
        <table className="sub-tbl"><thead><tr><th>Attribute</th><th>Value</th></tr></thead><tbody>
          {applicable(view).map((a) => { const v = S.itemSpecs.find((x) => x.itemId === view.id && x.attrId === a.id)?.value; return <tr key={a.id}><td>{a.name}</td><td>{v ? `${v} ${a.unit}` : <span className="hint">not recorded</span>}</td></tr> })}</tbody></table></Modal>}
    </div>
  )
}

/* ================= Item Documents ================= */
export function ItemDocuments() {
  const { S, can, commit, toast, user } = useIM()
  const [type, setType] = useState('')
  const [form, setForm] = useState(null)
  const [del, setDel] = useState(null)
  const items = live(S)
  const item = (id) => S.mItems.find((i) => i.id === id)
  const rows = S.itemDocs.filter((d) => item(d.itemId) && !item(d.itemId).deleted && (!type || d.type === type))
  const pick = async (f) => {
    if (!f) return
    const big = f.size > 900 * 1024
    if (big) toast('File over 900 KB: only metadata is stored in this demo', 'err')
    setForm((x) => ({ ...x, name: f.name, file: null }))
    if (!big) { const data = await fileToDataUrl(f, 1200); setForm((x) => ({ ...x, file: data })) }
  }
  const save = () => {
    if (!form.itemId || !form.name) return toast('Select an item and a file', 'err')
    commit((s) => ({ itemDocs: [...s.itemDocs, { id: uid('D'), itemId: form.itemId, type: form.type, name: form.name, rev: form.rev, date: TODAY, file: form.file }], audit: [...s.audit, { id: uid('AU'), ts: TODAY, user, module: 'Documents', action: 'Upload', ref: item(form.itemId).code, detail: `${form.type} ${form.rev}` }] }))
    toast('Document attached'); setForm(null)
  }
  const counts = DOC_TYPES.map((t) => ({ t, n: S.itemDocs.filter((d) => d.type === t).length })).filter((x) => x.n)
  return (
    <div className="page">
      <PageHead title="Item Documents" sub="TDS, SDS, COA, certificates and attachments with revision control.">
        {can('docs') && <button className="btn primary" onClick={() => setForm({ itemId: '', type: DOC_TYPES[0], rev: 'R1', name: '', file: null })}><Upload size={15} /> Upload document</button>}
      </PageHead>
      <div className="chips" style={{ marginBottom: 14 }}>
        <button className={`chip ${!type ? 'on' : ''}`} onClick={() => setType('')}>All ({S.itemDocs.length})</button>
        {counts.map((c) => <button key={c.t} className={`chip ${type === c.t ? 'on' : ''}`} onClick={() => setType(c.t)}>{c.t.replace(/ \(.*\)/, '')} ({c.n})</button>)}
      </div>
      <Card pad={false}>
        <DataTable rows={rows} columns={[
          { h: 'Item', v: (d) => item(d.itemId).code + ' ' + item(d.itemId).name, r: (d) => <Link to={`/im/items/${d.itemId}`} style={{ color: 'var(--primary)', fontWeight: 700 }}>{item(d.itemId).code} · {item(d.itemId).name}</Link> },
          { h: 'Document type', v: (d) => d.type },
          { h: 'File', v: (d) => d.name, r: (d) => <span><FileText size={14} /> {d.name}</span> },
          { h: 'Revision', v: (d) => d.rev },
          { h: 'Uploaded', v: (d) => d.date, r: (d) => fmtDate(d.date) },
          { h: 'Actions', r: (d) => <span style={{ whiteSpace: 'nowrap' }}>{d.file ? <a className="btn sm" href={d.file} download={d.name}><Download size={13} /></a> : <Badge>Metadata</Badge>}{can('docs') && <button className="btn sm ghost" onClick={() => setDel(d)}><Trash2 size={15} color="var(--bad)" /></button>}</span> },
        ]} />
      </Card>
      {form && <Modal title="Upload document" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Attach</button></>}>
        <div className="form-grid">
          <Field label="Item *" full><SelectBox value={form.itemId} onChange={(v) => setForm({ ...form, itemId: v })} noun="item" placeholder="Select item" options={items.map((i) => ({ value: i.id, label: i.name, sub: i.code }))} /></Field>
          <Field label="Document type"><SelectBox value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={toOpts(DOC_TYPES)} /></Field>
          <Field label="Revision"><input value={form.rev} onChange={(e) => setForm({ ...form, rev: e.target.value })} /></Field>
          <Field label="File *" full><label className="btn" style={{ cursor: 'pointer' }}><Upload size={14} /> {form.name || 'Choose file'}<input type="file" hidden onChange={(e) => pick(e.target.files[0])} /></label></Field>
        </div></Modal>}
      {del && <Confirm danger title="Remove document" confirmLabel="Remove" onClose={() => setDel(null)} onConfirm={() => { commit((s) => ({ itemDocs: s.itemDocs.filter((d) => d.id !== del.id) })); toast('Document removed') }}>Remove <b>{del.name}</b> ({del.type})?</Confirm>}
    </div>
  )
}

/* ================= Item Approval ================= */
export function ItemApproval() {
  const { S, can, commit, toast, user } = useIM()
  const [tab, setTab] = useState('Pending approval')
  const [rej, setRej] = useState(null)
  const items = live(S)
  const pending = items.filter((i) => i.status === 'Pending Approval')
  const lastHist = (id) => [...S.itemHistory].reverse().find((h) => h.itemId === id && ['Submitted', 'Revision submitted'].includes(h.action))
  const approve = (i) => { commit((s) => statusChange(s, i.id, { status: 'Approved', user, action: 'Approved', remarks: 'Approved', extra: { approvedBy: user, approvedAt: TODAY, revision: Math.max(1, i.revision) } })); toast(`${i.code} approved`) }
  return (
    <div className="page">
      <PageHead title="Item Approval" sub="Only approved items can be used in purchase, GRN, stock issue and other inventory transactions." />
      <Tabs tabs={['Pending approval', 'Audit trail']} value={tab} onChange={setTab} />
      <Card className="mt" pad={false}>
        {tab === 'Pending approval' ? (
          <DataTable rows={pending} empty="No items waiting for approval" columns={[
            { h: 'Item', v: (i) => `${i.code} ${i.name}`, r: (i) => <Link to={`/im/items/${i.id}`}><b style={{ color: 'var(--primary)' }}>{i.code}</b><small style={{ display: 'block', color: 'var(--text)' }}>{i.name}</small></Link> },
            { h: 'Revision', num: true, v: (i) => i.revision, r: (i) => `R${i.revision}` },
            { h: 'Submitted by', v: (i) => lastHist(i.id)?.user || i.updatedBy },
            { h: 'Submitted', v: (i) => lastHist(i.id)?.date || '', r: (i) => fmtDate(lastHist(i.id)?.date || i.updatedAt) },
            { h: 'Remarks', v: (i) => lastHist(i.id)?.remarks || '', cls: 'hide-sm' },
            { h: 'Actions', r: (i) => <span style={{ whiteSpace: 'nowrap' }}><Link className="btn sm" to={`/im/items/${i.id}`}><Eye size={13} /> Review</Link>{can('approve') ? <> <button className="btn sm ok" onClick={() => approve(i)}><ShieldCheck size={13} /> Approve</button> <button className="btn sm bad" onClick={() => setRej(i)}><ShieldX size={13} /> Reject</button></> : <Badge> Approver only</Badge>}</span> },
          ]} />
        ) : (
          <DataTable pageSize={10} rows={[...S.audit].reverse()} columns={[
            { h: 'Date', v: (a) => a.ts, r: (a) => fmtDate(a.ts) },
            { h: 'User', v: (a) => a.user },
            { h: 'Module', v: (a) => a.module, r: (a) => <Badge t="info">{a.module}</Badge> },
            { h: 'Action', v: (a) => a.action },
            { h: 'Reference', v: (a) => a.ref, r: (a) => <b>{a.ref}</b> },
            { h: 'Detail', v: (a) => a.detail, cls: 'hide-sm' },
          ]} />
        )}
      </Card>
      {rej && <RejectModal item={rej} onClose={() => setRej(null)} />}
    </div>
  )
}
export { Settings2 }
