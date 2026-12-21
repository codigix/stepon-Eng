import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { Check, ImagePlus, Plus, Save, Send, ShieldCheck, Trash2, UploadCloud, FileText } from 'lucide-react'
import { Badge, Confirm, PageHead, SelectBox, toOpts } from '../../ui'
import { useIM, Denied, StatusBadge } from '../../im/hooks'
import { COMPONENTS, DOC_TYPES, GST, ISSUE_METHODS, TAX_CATS, TRACKING, bundleOf, buildSave, diffCritical, emptyBundle, hasBatch, hasExpiry, live, nextCode, validateItem } from '../../im/logic'
import { canEditItem } from '../../im/perm'
import { fileToDataUrl, fmtDate, uid, TODAY } from '../../utils'

const SECTIONS = [['A', 'Basic Information'], ['B', 'Service Mapping'], ['C', 'Item Classification'], ['D', 'UOM & Tax'], ['E', 'Purchasing'], ['F', 'Inventory Controls'], ['G', 'Technical Specifications'], ['H', 'Batch & Chemical'], ['I', 'Documents'], ['J', 'Approval & Admin']]
const COUNTRIES = ['India', 'Germany', 'USA', 'Sweden', 'Norway', 'China', 'Japan', 'UAE', 'Italy', 'UK']

export default function ItemForm() {
  const { id } = useParams()
  const [qs] = useSearchParams()
  const nav = useNavigate()
  const im = useIM()
  const { S, can, role, user, commit, toast, typeName } = im
  const copyId = qs.get('copy')
  const original = useMemo(() => (id ? bundleOf(S, id) : null), [id]) // eslint-disable-line
  const [b, setB] = useState(() => {
    if (original) return original
    if (copyId) {
      const c = bundleOf(S, copyId)
      return { ...c, id: '', code: '', name: c.name + ' (Copy)', status: 'Draft', revision: 0, barcode: '', partNo: '', approvedBy: '', approvedAt: '', rejectionRemarks: '', createdBy: '', createdAt: '', docs: [], deleted: false, suppliers: c.suppliers.map((s) => ({ ...s, id: undefined })) }
    }
    return emptyBundle(S)
  })
  const [sec, setSec] = useState('A')
  const [touched, setTouched] = useState({})
  const [attempted, setAttempted] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const imgRef = useRef()
  const docRef = useRef()
  const [docDraft, setDocDraft] = useState({ type: DOC_TYPES[0], rev: 'R1', name: '', file: null })
  const isNew = !b.id

  if (id && !original) return <div className="page"><div className="note warn">Item not found. <Link to="/im/items">Back to items</Link></div></div>
  if (isNew ? !can('create') : !canEditItem(role, original)) return <div className="page"><PageHead title="Item Master" /><Denied what="edit this item (your role or the item's approval status does not allow it)" /></div>

  const errs = validateItem(S, b, false)
  const em = Object.fromEntries(errs.map((e) => [e.k, e.msg]))
  const secErr = (k) => errs.filter((e) => e.sec === k && (attempted || touched[e.k])).length
  const up = (k, v) => { setB((x) => ({ ...x, [k]: v })); setTouched((t) => ({ ...t, [k]: 1 })) }
  const fd = (k, label, children, o = {}) => {
    const e = em[k] && (attempted || touched[k]) ? em[k] : null
    return (
      <div key={k} className={`field ${o.full ? 'full' : ''} ${e ? 'has-err' : ''}`}>
        <label>{label}{o.req && <span style={{ color: 'var(--bad)' }}> *</span>}</label>{children}{e && <div className="err">{e}</div>}
      </div>
    )
  }
  const inp = (k, extra = {}) => <input value={b[k] ?? ''} onChange={(e) => up(k, e.target.value)} {...extra} />
  const num = (k) => <input type="number" min="0" value={b[k]} onChange={(e) => up(k, e.target.value)} />
  const area = (k) => <textarea value={b[k] || ''} onChange={(e) => up(k, e.target.value)} />
  const sel = (k, options, o = {}) => <SelectBox value={b[k]} onChange={(v) => up(k, o.num ? +v : v)} noun={o.noun || 'option'} placeholder={o.ph} options={options} disabled={o.disabled} onCreate={o.create} />

  const uomOpts = S.uoms.filter((u) => u.active).map((u) => ({ value: u.code, label: u.code, sub: u.name }))
  const cat = S.categories.find((c) => c.id === b.categoryId)
  const mkBrand = (t) => { const nid = uid('B'); commit((s) => ({ brands: [...s.brands, { id: nid, name: t, active: true }] })); toast('Brand added'); return nid }
  const mkMfr = (t) => { const nid = uid('M'); commit((s) => ({ manufacturers: [...s.manufacturers, { id: nid, name: t, country: 'India', contact: '', active: true }] })); toast('Manufacturer added'); return nid }

  /* ---------------- save ---------------- */
  const persist = (target, critical = []) => {
    const now = { ...b }
    let status = b.status, action = isNew ? 'Created' : 'Updated', remarks = '', revBump = false
    if (target === 'draft') status = 'Draft'
    if (target === 'submit') { status = 'Pending Approval'; action = 'Submitted'; remarks = 'Submitted for approval'; now.rejectionRemarks = '' }
    if (target === 'approve') { status = 'Approved'; action = 'Approved'; remarks = 'Submitted and approved'; now.approvedBy = user; now.approvedAt = TODAY; now.revision = Math.max(1, b.revision || 0); now.rejectionRemarks = '' }
    if (target === 'update') {
      if (critical.length) { status = 'Pending Approval'; action = 'Revision submitted'; remarks = `Critical change: ${critical.join(', ')}`; revBump = true } else remarks = 'Non-critical update'
    }
    let newId = b.id
    commit((s) => {
      const { partial, id: nid } = buildSave(s, now, { user, action, remarks, status, revBump })
      newId = nid
      let mItems = partial.mItems
      if (b.compatibleItemId) mItems = mItems.map((i) => (i.id === b.compatibleItemId && !i.compatibleItemId ? { ...i, compatibleItemId: nid } : i))
      return { ...partial, mItems }
    })
    toast(target === 'submit' ? 'Item submitted for approval' : target === 'approve' ? 'Item saved and approved' : critical.length ? 'Critical change — sent for re-approval' : isNew ? 'Item saved as draft' : 'Item updated')
    nav(isNew ? '/im/items' : `/im/items/${newId}`)
  }
  const doSave = (target) => {
    const e = validateItem(S, b, target === 'draft')
    if (e.length) { setAttempted(true); setSec(e[0].sec); toast(`Fix ${e.length} validation error(s): ${e[0].msg}`, 'err'); return }
    if (target === 'update' && original.status === 'Approved') {
      const crit = diffCritical(S, original, b)
      if (crit.length) return setConfirm(crit)
    }
    persist(target)
  }

  const toggleSvc = (sid) => {
    setTouched((t) => ({ ...t, serviceIds: 1 }))
    setB((x) => { const on = x.serviceIds.includes(sid); const ids = on ? x.serviceIds.filter((s) => s !== sid) : [...x.serviceIds, sid]; return { ...x, serviceIds: ids, primaryServiceId: ids.includes(x.primaryServiceId) ? x.primaryServiceId : ids[0] || '' } })
  }
  const addDoc = () => {
    if (!docDraft.name) return toast('Choose a file first', 'err')
    setB((x) => ({ ...x, docs: [...x.docs, { id: uid('D'), type: docDraft.type, name: docDraft.name, rev: docDraft.rev || 'R1', date: TODAY, file: docDraft.file }] }))
    setDocDraft({ ...docDraft, name: '', file: null })
  }
  const pickDoc = async (f) => {
    if (!f) return
    const big = f.size > 900 * 1024
    if (big) toast('File over 900 KB: only its metadata is stored in this demo', 'err')
    setDocDraft((d) => ({ ...d, name: f.name, file: big ? null : null }))
    if (!big) { const data = await fileToDataUrl(f, 1200); setDocDraft((d) => ({ ...d, file: data })) }
  }

  const attrDefs = S.attrDefs.filter((a) => a.active && (a.scope === 'common' || b.serviceIds.includes(a.scope)))
  const groups = [['common', 'Common attributes'], ...b.serviceIds.map((s) => [s, `${S.services.find((x) => x.id === s)?.name} attributes`])].filter(([k]) => attrDefs.some((a) => a.scope === k))
  const compatOpts = live(S).filter((i) => i.id !== b.id && ((b.componentType === 'Component A' && i.componentType === 'Component B') || (b.componentType === 'Component B' && i.componentType === 'Component A'))).map((i) => ({ value: i.id, label: i.name, sub: `${i.code} · ${i.componentType}` }))
  const setSup = (i, k, v) => { setTouched((t) => ({ ...t, suppliers: 1 })); setB((x) => ({ ...x, suppliers: x.suppliers.map((y, j) => (j === i ? { ...y, [k]: v } : k === 'preferred' && v ? { ...y, preferred: false } : y)) })) }
  const setConv = (i, k, v) => setB((x) => ({ ...x, conversions: x.conversions.map((y, j) => (j === i ? { ...y, [k]: v } : y)) }))

  const content = {
    A: (
      <div className="form-grid">
        {fd('code', 'Item Code', <input disabled value={b.code || (b.typeId ? `Auto-generated · ${nextCode(S, b.typeId)}` : 'Select item type to generate')} />)}
        {fd('status', 'Item Status', <div style={{ paddingTop: 6 }}><StatusBadge s={b.status} /></div>)}
        {fd('name', 'Item Name', inp('name', { placeholder: 'e.g. Epoxy Resin LR-100' }), { req: 1, full: 1 })}
        {fd('shortName', 'Short Name', inp('shortName'))}
        {fd('typeId', 'Item Type', sel('typeId', S.itemTypes.filter((t) => t.active).map((t) => ({ value: t.id, label: t.name, sub: t.prefix + '-0001' })), { noun: 'type', ph: 'Select item type', disabled: !isNew }), { req: 1 })}
        {fd('description', 'Item Description', area('description'), { full: 1 })}
        {fd('partNo', 'Internal Part Number', inp('partNo'))}
        {fd('mfrPartNo', 'Manufacturer Part Number', inp('mfrPartNo'))}
        {fd('brandId', 'Brand', sel('brandId', S.brands.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name })), { noun: 'brand', ph: 'Select or add brand', create: mkBrand }))}
        {fd('manufacturerId', 'Manufacturer', sel('manufacturerId', S.manufacturers.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name, sub: x.country })), { noun: 'manufacturer', ph: 'Select or add manufacturer', create: mkMfr }))}
        {fd('barcode', 'Barcode / QR Code', inp('barcode'))}
        {fd('image', 'Item Image', <><div className="img-box" onClick={() => imgRef.current.click()}>{b.image ? <img src={b.image} alt="" /> : <ImagePlus size={26} />}</div>
          <input ref={imgRef} type="file" accept="image/*" hidden onChange={async (e) => e.target.files[0] && up('image', await fileToDataUrl(e.target.files[0], 400))} /></>)}
      </div>
    ),
    B: (
      <div className="form-grid">
        {fd('serviceIds', 'Applicable Services (multi-select)', <>
          <div className="svc-grid">{S.services.filter((s) => s.active).map((s) => (
            <div key={s.id} className={`svc ${b.serviceIds.includes(s.id) ? 'on' : ''}`} onClick={() => toggleSvc(s.id)}>
              <input type="checkbox" readOnly checked={b.serviceIds.includes(s.id)} style={{ width: 'auto' }} /> {s.name}</div>))}</div>
          <div className="hint" style={{ marginTop: 6 }}>One item master serves many services (mapping, never duplicated). {b.serviceIds.length} selected.</div></>, { full: 1 })}
        {fd('primaryServiceId', 'Primary Service', sel('primaryServiceId', b.serviceIds.map((s) => ({ value: s, label: S.services.find((x) => x.id === s)?.name })), { noun: 'service', ph: 'Select primary service' }))}
        {fd('industries', 'Applicable Industries', inp('industries', { placeholder: 'Automotive, Pharma, FMCG…' }))}
        {fd('applicationArea', 'Application Area', inp('applicationArea'))}
        {fd('specRef', 'Project Specification Reference', inp('specRef'))}
        {fd('intendedUsage', 'Intended Usage', area('intendedUsage'), { full: 1 })}
      </div>
    ),
    C: (
      <div className="form-grid">
        {fd('typeId2', 'Item Type', <input disabled value={typeName(b.typeId)} />)}
        {fd('categoryId', 'Item Category', <SelectBox value={b.categoryId} onChange={(v) => { setTouched((t) => ({ ...t, categoryId: 1 })); setB((x) => ({ ...x, categoryId: v, subcategoryId: '' })) }} noun="category" placeholder="Select category" options={S.categories.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name, sub: c.expiryRequired ? 'Expiry-controlled' : '' }))} />, { req: 1 })}
        {fd('subcategoryId', 'Item Subcategory', sel('subcategoryId', S.subcategories.filter((s) => s.active && s.categoryId === b.categoryId).map((s) => ({ value: s.id, label: s.name })), { noun: 'subcategory', ph: b.categoryId ? 'Select subcategory' : 'Select category first' }))}
        {fd('materialGrade', 'Material Grade', inp('materialGrade'))}
        {fd('productGroup', 'Product Group', inp('productGroup'))}
        {fd('qualityGrade', 'Quality Grade', inp('qualityGrade'))}
        {fd('composition', 'Material Composition', area('composition'), { full: 1 })}
        {fd('origin', 'Country of Origin', sel('origin', toOpts([...new Set([...COUNTRIES, b.origin].filter(Boolean))]), { noun: 'country', create: (t) => t }))}
        {cat?.expiryRequired && <div className="full note warn">{cat.name} is expiry-controlled: Batch &amp; Expiry Tracking is mandatory (Section F).</div>}
      </div>
    ),
    D: (
      <div>
        <div className="form-grid">
          {fd('baseUom', 'Base UOM (stock is always stored in this unit)', sel('baseUom', uomOpts, { noun: 'UOM', ph: 'Select base UOM' }), { req: 1 })}
          {fd('purchaseUom', 'Purchase UOM', sel('purchaseUom', uomOpts, { noun: 'UOM' }))}
          {fd('salesUom', 'Sales UOM', sel('salesUom', uomOpts, { noun: 'UOM' }))}
          {fd('issueUom', 'Issue UOM', sel('issueUom', uomOpts, { noun: 'UOM' }))}
        </div>
        <h4 style={{ margin: '20px 0 8px' }}>UOM Conversion Factors</h4>
        <table className="sub-tbl"><thead><tr><th>Alternate UOM</th><th>Factor</th><th>Meaning</th><th /></tr></thead>
          <tbody>{b.conversions.map((c, i) => (
            <tr key={i}>
              <td style={{ minWidth: 150 }}><SelectBox value={c.uom} noun="UOM" onChange={(v) => setConv(i, 'uom', v)} options={uomOpts} /></td>
              <td><input className="input" type="number" min="0" step="any" value={c.factor} onChange={(e) => setConv(i, 'factor', e.target.value)} /></td>
              <td>1 <b>{c.uom || '?'}</b> = <b>{c.factor || '?'}</b> {b.baseUom || 'base'}{em['conv' + i] && <div style={{ color: 'var(--bad)', fontSize: 12 }}>{em['conv' + i]}</div>}</td>
              <td><button className="btn sm ghost" onClick={() => setB((x) => ({ ...x, conversions: x.conversions.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td>
            </tr>))}
            {!b.conversions.length && <tr><td colSpan={4} className="hint">No conversions. Add one if purchase / sales / issue UOM differs from base.</td></tr>}</tbody></table>
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setB((x) => ({ ...x, conversions: [...x.conversions, { uom: [x.purchaseUom, x.salesUom, x.issueUom].find((u) => u && u !== x.baseUom && !x.conversions.some((c) => c.uom === u)) || '', factor: '' }] }))}><Plus size={13} /> Add conversion</button>
        <div className="note" style={{ margin: '12px 0 18px' }}>Example: 1 DRUM = 20 KG · 1 BAG = 25 KG · 1 BOX = 12 PCS. Stock is stored in the base UOM and converted automatically.</div>
        <div className="form-grid">
          {fd('hsn', 'HSN Code', inp('hsn', { maxLength: 8, placeholder: '4 to 8 digits' }), { req: 1 })}
          {fd('gstRate', 'GST Rate (%)', sel('gstRate', GST.map((g) => ({ value: g, label: g + '%' })), { noun: 'rate', num: true }))}
          {fd('taxCategory', 'Tax Category', sel('taxCategory', toOpts(TAX_CATS), { noun: 'category' }))}
          {fd('taxInclusive', 'Tax Inclusive / Exclusive', sel('taxInclusive', toOpts(['Exclusive', 'Inclusive'])))}
        </div>
      </div>
    ),
    E: !can('purchase') ? <Denied what="purchasing details" /> : (
      <div>
        <h4 style={{ marginBottom: 8 }}>Approved suppliers</h4>
        <div className="tbl-wrap"><table className="sub-tbl"><thead><tr><th style={{ minWidth: 220 }}>Supplier</th><th>Preferred</th><th>Price</th><th>MOQ</th><th>Lead (d)</th><th>Last price</th><th /></tr></thead>
          <tbody>{b.suppliers.map((s, i) => (
            <tr key={i}>
              <td><SelectBox value={s.vendorId} noun="supplier" onChange={(v) => setSup(i, 'vendorId', v)} options={S.vendors.map((v) => ({ value: v.id, label: v.name, sub: v.gst }))} onCreate={(t) => { const nid = uid('V'); commit((st) => ({ vendors: [...st.vendors, { id: nid, name: t, gst: '', phone: '' }] })); toast('Supplier added'); return nid }} /></td>
              <td style={{ textAlign: 'center' }}><input type="radio" style={{ width: 'auto' }} checked={!!s.preferred} onChange={() => setSup(i, 'preferred', true)} /></td>
              {['price', 'moq', 'leadDays', 'lastPrice'].map((k) => <td key={k}><input className="input" type="number" value={s[k]} onChange={(e) => setSup(i, k, e.target.value)} style={{ width: 90 }} /></td>)}
              <td><button className="btn sm ghost" onClick={() => setB((x) => ({ ...x, suppliers: x.suppliers.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td>
            </tr>))}
            {!b.suppliers.length && <tr><td colSpan={7} className="hint">No suppliers mapped yet.</td></tr>}</tbody></table></div>
        {em.suppliers && (attempted || touched.suppliers) && <div style={{ color: 'var(--bad)', fontSize: 12, marginTop: 4 }}>{em.suppliers}</div>}
        <button className="btn sm" style={{ margin: '8px 0 18px' }} onClick={() => setB((x) => ({ ...x, suppliers: [...x.suppliers, { vendorId: '', preferred: !x.suppliers.length, price: x.purchasePrice, moq: x.moq, leadDays: x.leadDays, lastPrice: 0, ref: '' }] }))}><Plus size={13} /> Add supplier</button>
        <div className="form-grid">
          {fd('purchasePrice', 'Purchase Price (per base UOM)', num('purchasePrice'))}
          {fd('currency', 'Currency', sel('currency', toOpts(['INR', 'USD', 'EUR', 'AED']), { noun: 'currency' }))}
          {fd('moq', 'Minimum Order Quantity', num('moq'))}
          {fd('leadDays', 'Standard Lead Time (Days)', num('leadDays'))}
          {fd('tolerance', 'Purchase Tolerance (%)', num('tolerance'))}
          {fd('lastPrice', 'Last Purchase Price', num('lastPrice'))}
          {fd('mfrRef', 'Manufacturer Reference', inp('mfrRef'))}
          {fd('purchaseSpec', 'Purchase Specification', inp('purchaseSpec'))}
          {fd('purchaseNotes', 'Purchase Notes', area('purchaseNotes'), { full: 1 })}
        </div>
      </div>
    ),
    F: (
      <div className="form-grid">
        {fd('tracking', 'Inventory Tracking Method', sel('tracking', toOpts(TRACKING), { noun: 'method' }), { req: 1 })}
        {fd('qcRequired', 'QC Required', <SelectBox value={b.qcRequired ? 'Yes' : 'No'} onChange={(v) => up('qcRequired', v === 'Yes')} options={toOpts(['Yes', 'No'])} />)}
        {fd('minStock', `Minimum Stock Level (${b.baseUom || 'base UOM'})`, num('minStock'))}
        {fd('reorderLevel', 'Reorder Level', num('reorderLevel'))}
        {fd('maxStock', 'Maximum Stock Level', num('maxStock'))}
        {fd('safetyStock', 'Safety Stock', num('safetyStock'))}
        {fd('warehouseId', 'Default Warehouse', sel('warehouseId', S.warehouses.map((w) => ({ value: w.id, label: w.name })), { noun: 'warehouse' }))}
        {fd('location', 'Default Storage Location', inp('location'))}
        {fd('bin', 'Bin Location', inp('bin'))}
        {fd('issueMethod', 'Issue Method', sel('issueMethod', toOpts(ISSUE_METHODS), { noun: 'method' }))}
        {fd('shelfLifeDays', 'Shelf Life (days)', num('shelfLifeDays'))}
        {fd('allowNegative', 'Allow Negative Stock', <SelectBox value={b.allowNegative ? 'Yes' : 'No'} onChange={(v) => up('allowNegative', v === 'Yes')} options={toOpts(['No', 'Yes'])} />)}
        {fd('storageConditions', 'Storage Conditions', area('storageConditions'), { full: 1 })}
        <div className="full note">Opening stock is <b>not</b> entered here. Post it as a separate, authorised <b>Opening Stock</b> transaction from the item's Stock tab.</div>
      </div>
    ),
    G: (
      <div>
        <div className="note" style={{ marginBottom: 16 }}>Attributes are configurable (Technical Specifications page) and stored separately from the item record. Service-specific attributes appear from the services selected in Section B.</div>
        {groups.map(([k, title]) => (
          <div className="spec-group" key={k}><h4>{title}</h4>
            <div className="form-grid">{attrDefs.filter((a) => a.scope === k).map((a) => fd(a.id, `${a.name}${a.unit ? ` (${a.unit})` : ''}`,
              a.type === 'select'
                ? <SelectBox value={b.specs[a.id] || ''} noun="option" placeholder="Select…" onChange={(v) => setB((x) => ({ ...x, specs: { ...x.specs, [a.id]: v } }))} options={a.options.map((o) => ({ value: o, label: o }))} />
                : <input type={a.type === 'number' ? 'number' : 'text'} value={b.specs[a.id] || ''} onChange={(e) => setB((x) => ({ ...x, specs: { ...x.specs, [a.id]: e.target.value } }))} />))}</div></div>))}
      </div>
    ),
    H: (
      <div className="form-grid">
        {fd('bt', 'Batch Tracking Enabled', <div style={{ paddingTop: 6 }}><Badge t={hasBatch(b) ? 'ok' : ''}>{hasBatch(b) ? 'Yes' : 'No'}</Badge> <span className="hint">derived from tracking method</span></div>)}
        {fd('et', 'Expiry Tracking Enabled', <div style={{ paddingTop: 6 }}><Badge t={hasExpiry(b) ? 'ok' : ''}>{hasExpiry(b) ? 'Yes' : 'No'}</Badge> {cat?.expiryRequired && <Badge t="warn">Mandatory for {cat.name}</Badge>}</div>)}
        {fd('componentType', 'Component Type', <SelectBox value={b.componentType} onChange={(v) => { setTouched((t) => ({ ...t, componentType: 1 })); setB((x) => ({ ...x, componentType: v, compatibleItemId: v === 'None' ? '' : x.compatibleItemId })) }} options={toOpts(COMPONENTS)} />)}
        {fd('compatibleItemId', 'Compatible Item (Resin ↔ Hardener)', sel('compatibleItemId', compatOpts, { noun: 'item', ph: b.componentType === 'None' ? 'Not applicable' : 'Select compatible item', disabled: b.componentType === 'None' }))}
        {fd('mixRatio', 'Mixing Ratio (A : B)', inp('mixRatio', { placeholder: '100 : 25' }))}
        {fd('storageTemp', 'Storage Temperature', inp('storageTemp'))}
        {fd('sdsRef', 'SDS Reference', inp('sdsRef'))}
        {fd('hazard', 'Hazard Classification', inp('hazard', { placeholder: 'Flammable; Irritant…' }))}
        <div className="full note">Manufacturing and expiry dates are captured per batch at GRN / opening stock. Incompatible components (e.g. A with A) and expired batches are blocked at issue.</div>
      </div>
    ),
    I: (
      <div>
        <div className="form-grid" style={{ marginBottom: 14 }}>
          {fd('dt', 'Document type', <SelectBox value={docDraft.type} onChange={(v) => setDocDraft({ ...docDraft, type: v })} noun="type" options={toOpts(DOC_TYPES)} />)}
          {fd('dr', 'Revision', <input value={docDraft.rev} onChange={(e) => setDocDraft({ ...docDraft, rev: e.target.value })} />)}
          <div className="full" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="btn" onClick={() => docRef.current.click()}><UploadCloud size={15} /> {docDraft.name || 'Choose file'}</button>
            <input ref={docRef} type="file" hidden onChange={(e) => pickDoc(e.target.files[0])} />
            <button className="btn primary" disabled={!docDraft.name} onClick={addDoc}><Plus size={15} /> Attach</button>
          </div>
        </div>
        <table className="sub-tbl"><thead><tr><th>Type</th><th>File</th><th>Rev</th><th>Uploaded</th><th /></tr></thead>
          <tbody>{b.docs.map((d, i) => <tr key={d.id || i}><td>{d.type}</td><td><FileText size={13} /> {d.name}</td><td>{d.rev}</td><td>{fmtDate(d.date)}</td><td><button className="btn sm ghost" onClick={() => setB((x) => ({ ...x, docs: x.docs.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td></tr>)}
            {!b.docs.length && <tr><td colSpan={5} className="hint">No documents attached.</td></tr>}</tbody></table>
      </div>
    ),
    J: (
      <div>
        <dl className="kv" style={{ marginBottom: 16 }}>
          <dt>Created by</dt><dd>{b.createdBy || user} · {fmtDate(b.createdAt || TODAY)}</dd>
          <dt>Updated by</dt><dd>{b.updatedBy || '—'} {b.updatedAt && `· ${fmtDate(b.updatedAt)}`}</dd>
          <dt>Approval status</dt><dd><StatusBadge s={b.status} /></dd>
          <dt>Approved by</dt><dd>{b.approvedBy || '—'} {b.approvedAt && `· ${fmtDate(b.approvedAt)}`}</dd>
          <dt>Revision</dt><dd>R{b.revision || 0}</dd>
          <dt>Rejection remarks</dt><dd>{b.rejectionRemarks || '—'}</dd>
        </dl>
        <div className="note">Only <b>Approved</b> items can be used in purchase, GRN, stock issue and other inventory transactions. Editing critical fields of an approved item (name, type, UOM, tracking, HSN, hazard, components, services or technical specs) sends it back for re-approval with a new revision.</div>
        {!isNew && <><h4 style={{ margin: '18px 0 8px' }}>Change history</h4>
          {S.itemHistory.filter((h) => h.itemId === b.id).slice().reverse().map((h) => <div className="list-row" key={h.id}><div className="grow"><b>{h.action}</b> <small>{h.user} · {fmtDate(h.date)} · R{h.rev}</small><small>{h.remarks}</small></div></div>)}</>}
      </div>
    ),
  }

  const editingApproved = !isNew && ['Approved', 'Inactive'].includes(original.status)
  const idx = SECTIONS.findIndex((s) => s[0] === sec)

  return (
    <div className="page">
      <PageHead title={isNew ? (copyId ? 'Duplicate Item' : 'Add New Item') : `Edit Item · ${b.code}`} sub={isNew ? 'Create a new item master record' : b.name}>
        <Link to={isNew ? '/im/items' : `/im/items/${b.id}`} className="btn">Cancel</Link>
      </PageHead>
      <div className="form-layout">
        <div className="card"><div className="card-b" style={{ padding: 12 }}>
          <div className="stepper">{SECTIONS.map(([k, label]) => (
            <button key={k} className={`step ${sec === k ? 'on' : ''} ${secErr(k) ? 'err' : ''}`} onClick={() => setSec(k)}>
              <i>{secErr(k) ? '!' : k}</i>{label}{secErr(k) > 0 && <span className="e">{secErr(k)}</span>}</button>))}</div>
        </div></div>
        <div className="card" style={{ minWidth: 0 }}>
          <div className="card-h"><h3>Section {sec} · {SECTIONS[idx][1]}</h3><StatusBadge s={b.status} /></div>
          <div className="card-b" style={{ minHeight: 360 }}>{content[sec]}</div>
          <div className="sticky-bar">
            <span className="hint" style={{ marginRight: 'auto' }}>{errs.length ? `${errs.length} validation issue(s) to resolve before submission` : <><Check size={13} /> All validations pass</>}</span>
            {idx > 0 && <button className="btn" onClick={() => setSec(SECTIONS[idx - 1][0])}>Previous</button>}
            {idx < SECTIONS.length - 1 && <button className="btn" onClick={() => setSec(SECTIONS[idx + 1][0])}>Next</button>}
            {editingApproved ? <button className="btn primary" onClick={() => doSave('update')}><Save size={15} /> Save changes</button> : <>
              <button className="btn" onClick={() => doSave('draft')}><Save size={15} /> Save draft</button>
              <button className="btn primary" onClick={() => doSave('submit')}><Send size={15} /> Submit for approval</button>
              {can('approve') && <button className="btn ok" onClick={() => doSave('approve')}><ShieldCheck size={15} /> Submit &amp; approve</button>}</>}
          </div>
        </div>
      </div>
      {confirm && <Confirm title="Critical change: approval required" confirmLabel="Send for re-approval" onClose={() => setConfirm(null)} onConfirm={() => persist('update', confirm)}>
        You changed critical specification(s): <b>{confirm.join(', ')}</b>. The item will move to <b>Pending Approval</b> with a new revision and cannot be used in transactions until approved again.</Confirm>}
    </div>
  )
}
