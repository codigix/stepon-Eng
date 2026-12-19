import { Logo } from '../../Logo'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { extract, fileToAoa } from '../../docio'
import * as XLSX from 'xlsx'
import { Boxes, CheckCircle2, Copy, Download, Eye, FileDown, FileSpreadsheet, FlaskConical, Hourglass, Package, Pencil, PackageCheck, Plus, Power, Trash2, TrendingDown, CalendarClock, Upload, X } from 'lucide-react'
import { Badge, Confirm, DataTable, Modal, PageHead, SelectBox } from '../../ui'
import { useIM, StatusBadge } from '../../im/hooks'
import { buildSave, emptyBundle, hasBatch, hasExpiry, live, softDelete, statusChange, stockSummary, usedByTxn } from '../../im/logic'
import { canEditItem } from '../../im/perm'

const F0 = { code: '', name: '', typeId: '', categoryId: '', subcategoryId: '', serviceId: '', mfrId: '', brandId: '', status: '', batch: '', qc: '' }
const YN = [{ value: '', label: 'All' }, { value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }]

export default function ItemList() {
  const nav = useNavigate()
  const im = useIM()
  const { S, can, role, user, commit, toast, typeName, catName, subName, brandName, svcOf } = im
  const [f, setF] = useState(F0)
  const [quick, setQuick] = useState('')
  const [del, setDel] = useState(null)
  const [tog, setTog] = useState(null)
  const [imp, setImp] = useState(false)
  const [pdf, setPdf] = useState(false)
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))

  const all = live(S)
  const stock = useMemo(() => Object.fromEntries(all.map((i) => [i.id, stockSummary(S, i)])), [S, all.length])
  const isLow = (i) => i.status === 'Approved' && stock[i.id].qty <= i.reorderLevel
  const isExp = (i) => i.status === 'Approved' && (stock[i.id].expired.length + stock[i.id].expiring.length) > 0

  const rows = all.filter((i) => {
    if (f.code && !i.code.toLowerCase().includes(f.code.toLowerCase())) return false
    if (f.name && !(i.name + ' ' + i.shortName).toLowerCase().includes(f.name.toLowerCase())) return false
    if (f.typeId && i.typeId !== f.typeId) return false
    if (f.categoryId && i.categoryId !== f.categoryId) return false
    if (f.subcategoryId && i.subcategoryId !== f.subcategoryId) return false
    if (f.serviceId && !S.itemServices.some((x) => x.itemId === i.id && x.serviceId === f.serviceId)) return false
    if (f.mfrId && i.manufacturerId !== f.mfrId) return false
    if (f.brandId && i.brandId !== f.brandId) return false
    if (f.status && i.status !== f.status) return false
    if (f.batch && hasBatch(i) !== (f.batch === 'Yes')) return false
    if (f.qc && i.qcRequired !== (f.qc === 'Yes')) return false
    if (quick === 'active' && i.status !== 'Approved') return false
    if (quick === 'low' && !isLow(i)) return false
    if (quick === 'exp' && !isExp(i)) return false
    if (quick === 'pending' && i.status !== 'Pending Approval') return false
    if (['RM', 'FG', 'CON'].includes(quick) && i.typeId !== quick) return false
    return true
  })
  const opt = (arr, all) => [{ value: '', label: all }, ...arr.map((x) => ({ value: x.id, label: x.name }))]
  const cards = [
    ['', 'Total Items', all.length, Boxes, 'c-blue'], ['active', 'Active Items', all.filter((i) => i.status === 'Approved').length, CheckCircle2, 'c-green'],
    ['RM', 'Raw Materials', all.filter((i) => i.typeId === 'RM').length, FlaskConical, 'c-orange'], ['FG', 'Finished Goods', all.filter((i) => i.typeId === 'FG').length, PackageCheck, 'c-violet'],
    ['CON', 'Consumables', all.filter((i) => i.typeId === 'CON').length, Package, 'c-blue'], ['low', 'Low Stock Items', all.filter(isLow).length, TrendingDown, 'c-red'],
    ['exp', 'Expiring Items', all.filter(isExp).length, CalendarClock, 'c-amber'], ['pending', 'Pending Approvals', all.filter((i) => i.status === 'Pending Approval').length, Hourglass, 'c-violet'],
  ]
  const Yes = (v) => <Badge t={v ? 'ok' : ''}>{v ? 'Yes' : 'No'}</Badge>

  const columns = [
    { h: 'Sr. No.', r: (_, n) => n + 1 },
    { h: 'Item Code', v: (i) => i.code, r: (i) => <a className="lnk" onClick={() => nav(`/im/items/${i.id}`)} style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 800 }}>{i.code}</a> },
    { h: 'Item Name', v: (i) => i.name, r: (i) => <div style={{ minWidth: 190 }}><b>{i.name}</b>{i.shortName && <small style={{ display: 'block', color: 'var(--muted)' }}>{i.shortName}</small>}</div> },
    { h: 'Item Type', v: (i) => typeName(i.typeId), r: (i) => <Badge t="info">{typeName(i.typeId)}</Badge> },
    { h: 'Category', v: (i) => catName(i.categoryId) },
    { h: 'Subcategory', v: (i) => subName(i.subcategoryId) },
    { h: 'Applicable Service', v: (i) => svcOf(i.id).map((s) => s.name).join(', '), r: (i) => { const s = svcOf(i.id); return s.length ? <span title={s.map((x) => x.name).join(', ')}>{s[0].name}{s.length > 1 && <Badge t="violet"> +{s.length - 1}</Badge>}</span> : '—' } },
    { h: 'Brand', v: (i) => brandName(i.brandId) },
    { h: 'Base UOM', v: (i) => i.baseUom },
    { h: 'HSN Code', v: (i) => i.hsn },
    { h: 'Batch Tracking', v: (i) => (hasBatch(i) ? 'Yes' : 'No'), r: (i) => Yes(hasBatch(i)) },
    { h: 'Expiry Tracking', v: (i) => (hasExpiry(i) ? 'Yes' : 'No'), r: (i) => Yes(hasExpiry(i)) },
    { h: 'QC Required', v: (i) => (i.qcRequired ? 'Yes' : 'No'), r: (i) => Yes(i.qcRequired) },
    { h: 'Item Status', v: (i) => i.status, r: (i) => <StatusBadge s={i.status} /> },
    {
      h: 'Actions', r: (i) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <button className="btn sm ghost" title="View" onClick={() => nav(`/im/items/${i.id}`)}><Eye size={15} /></button>
          {canEditItem(role, i) && <button className="btn sm ghost" title="Edit" onClick={() => nav(`/im/items/${i.id}/edit`)}><Pencil size={15} /></button>}
          {can('create') && <button className="btn sm ghost" title="Duplicate" onClick={() => nav(`/im/items/new?copy=${i.id}`)}><Copy size={15} /></button>}
          {can('approve') && (i.status === 'Approved' || i.status === 'Inactive') && <button className="btn sm ghost" title={i.status === 'Approved' ? 'Deactivate' : 'Activate'} onClick={() => setTog(i)}><Power size={15} color={i.status === 'Approved' ? 'var(--ok)' : 'var(--muted)'} /></button>}
          {can('delete') && <button className="btn sm ghost" title="Delete" onClick={() => (usedByTxn(S, i.id) ? toast(`Cannot delete ${i.code}: stock / transaction history exists. Deactivate it instead.`, 'err') : setDel(i))}><Trash2 size={15} color="var(--bad)" /></button>}
        </span>
      ),
    },
  ]

  const exportXlsx = () => {
    const data = rows.map((i, n) => ({ 'Sr. No.': n + 1, 'Item Code': i.code, 'Item Name': i.name, 'Item Type': typeName(i.typeId), Category: catName(i.categoryId), Subcategory: subName(i.subcategoryId), 'Applicable Services': svcOf(i.id).map((s) => s.name).join('; '), Brand: brandName(i.brandId), 'Base UOM': i.baseUom, 'HSN Code': i.hsn, 'Batch Tracking': hasBatch(i) ? 'Yes' : 'No', 'Expiry Tracking': hasExpiry(i) ? 'Yes' : 'No', 'QC Required': i.qcRequired ? 'Yes' : 'No', Status: i.status }))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Item Master'); XLSX.writeFile(wb, 'item-master.xlsx'); toast(`Exported ${data.length} items`)
  }

  return (
    <div className="page">
      <PageHead title="Item Master" sub="Manage materials, products, consumables and equipment.">
        {can('import') && <button className="btn" onClick={() => setImp(true)}><Upload size={15} /> Import Items</button>}
        {can('export') && <button className="btn" onClick={exportXlsx}><FileSpreadsheet size={15} /> Export Excel</button>}
        {can('export') && <button className="btn" onClick={() => setPdf(true)}><FileDown size={15} /> Export PDF</button>}
        {can('create') && <button className="btn primary" onClick={() => nav('/im/items/new')}><Plus size={15} /> Add New Item</button>}
      </PageHead>

      <div className="mini-stats">
        {cards.map(([k, l, n, I, c]) => (
          <div key={l} className={`mini ${quick === k ? 'on' : ''}`} onClick={() => setQuick(quick === k ? '' : k)}>
            <div className={`ico ${c}`}><I size={17} /></div><div><b>{n}</b><small>{l}</small></div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="filters">
          <input className="input" placeholder="Search item code" value={f.code} onChange={(e) => set('code')(e.target.value)} />
          <input className="input" placeholder="Search item name" value={f.name} onChange={(e) => set('name')(e.target.value)} />
          <SelectBox value={f.typeId} onChange={set('typeId')} noun="type" options={opt(S.itemTypes, 'All item types')} />
          <SelectBox value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v, subcategoryId: '' })} noun="category" options={opt(S.categories, 'All categories')} />
          <SelectBox value={f.subcategoryId} onChange={set('subcategoryId')} noun="subcategory" options={opt(S.subcategories.filter((s) => !f.categoryId || s.categoryId === f.categoryId), 'All subcategories')} />
          <SelectBox value={f.serviceId} onChange={set('serviceId')} noun="service" options={opt(S.services, 'All services')} />
          <SelectBox value={f.mfrId} onChange={set('mfrId')} noun="manufacturer" options={opt(S.manufacturers, 'All manufacturers')} />
          <SelectBox value={f.brandId} onChange={set('brandId')} noun="brand" options={opt(S.brands, 'All brands')} />
          <SelectBox value={f.status} onChange={set('status')} noun="status" options={[{ value: '', label: 'All statuses' }, ...['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Inactive'].map((s) => ({ value: s, label: s }))]} />
          <SelectBox value={f.batch} onChange={set('batch')} noun="option" placeholder="Batch tracking" options={YN.map((o) => ({ ...o, label: o.value ? 'Batch: ' + o.label : 'Batch tracking: All' }))} />
          <SelectBox value={f.qc} onChange={set('qc')} noun="option" placeholder="QC" options={YN.map((o) => ({ ...o, label: o.value ? 'QC: ' + o.label : 'QC required: All' }))} />
          <button className="btn" onClick={() => { setF(F0); setQuick('') }}><X size={14} /> Clear filters</button>
        </div>
        <DataTable rows={rows} columns={columns} pageSize={10} search={false} colVis empty="No items match the selected filters" />
      </div>

      {del && <Confirm danger title="Delete item" confirmLabel="Delete item" onClose={() => setDel(null)} onConfirm={() => { commit((s) => softDelete(s, del.id, user)); toast(`${del.code} deleted. The code is not reused.`) }}>
        Delete <b>{del.code} — {del.name}</b>? No stock or transactions exist for this item. The item code stays reserved and will not be reused.</Confirm>}
      {tog && <Confirm title={tog.status === 'Approved' ? 'Deactivate item' : 'Activate item'} onClose={() => setTog(null)} onConfirm={() => { commit((s) => statusChange(s, tog.id, tog.status === 'Approved' ? { status: 'Inactive', user, action: 'Deactivated', remarks: 'Deactivated from item master' } : { status: 'Approved', user, action: 'Activated', remarks: 'Reactivated' })); toast(tog.status === 'Approved' ? 'Item deactivated' : 'Item activated') }}>
        {tog.status === 'Approved' ? <>Deactivating <b>{tog.code}</b> blocks it from purchase, GRN and stock issue. Existing stock history is kept.</> : <>Reactivate <b>{tog.code}</b> for inventory transactions?</>}</Confirm>}
      {imp && <ImportModal onClose={() => setImp(false)} />}
      {pdf && (
        <Modal title="Item Master — PDF export" size="xl" onClose={() => setPdf(false)} footer={<button className="btn primary" onClick={() => window.print()}><Download size={15} /> Print / Save as PDF</button>}>
          <div className="paper" style={{ fontFamily: 'Nunito, sans-serif', padding: 24 }}>
            <div className="lh"><div><Logo h={54} /><span style={{ fontSize: 12, color: '#555' }}>{S.company.name} · Item Master Report · {rows.length} items</span></div><small>Generated by {user}</small></div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['#', 'Code', 'Item name', 'Type', 'Category', 'Services', 'UOM', 'HSN', 'Batch', 'Expiry', 'QC', 'Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{rows.map((i, n) => <tr key={i.id}><td>{n + 1}</td><td>{i.code}</td><td>{i.name}</td><td>{typeName(i.typeId)}</td><td>{catName(i.categoryId)}</td><td>{svcOf(i.id).map((s) => s.code || s.name).join(', ')}</td><td>{i.baseUom}</td><td>{i.hsn}</td><td>{hasBatch(i) ? 'Y' : 'N'}</td><td>{hasExpiry(i) ? 'Y' : 'N'}</td><td>{i.qcRequired ? 'Y' : 'N'}</td><td>{i.status}</td></tr>)}</tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  )
}

function ImportModal({ onClose }) {
  const { S, commit, toast, user } = useIM()
  const [rows, setRows] = useState(null)
  const file = useRef()
  const template = () => {
    const ws = XLSX.utils.json_to_sheet([{ 'Item Name': 'Epoxy Thinner', 'Item Type': 'RM', Category: 'Chemicals', Subcategory: 'Cleaner', Brand: 'Sika', 'Base UOM': 'LTR', 'HSN Code': '38140010', 'GST Rate': 18 }])
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Items'); XLSX.writeFile(wb, 'item-import-template.xlsx')
  }
  const parse = async (fl) => {
    const K = [['name', 'Item Name', ['Item', 'Description', 'Material']], ['type', 'Item Type', ['Type']], ['cat', 'Category'], ['sub', 'Subcategory', ['Sub Category']], ['brand', 'Brand', ['Make']], ['uom', 'Base UOM', ['UOM', 'Unit']], ['hsn', 'HSN Code', ['HSN', 'HSN/SAC']], ['gst', 'GST Rate', ['GST', 'GST %']]]
    const raw = extract(await fileToAoa(fl), { lines: K.map(([key, label, aliases]) => ({ key, label, aliases })) }).lines.map((l) => Object.fromEntries(K.map(([key, label]) => [label, l[key] ?? ''])))
    const seen = new Set()
    setRows(raw.map((r) => {
      const err = []
      const name = String(r['Item Name'] || '').trim()
      const type = S.itemTypes.find((t) => t.id === String(r['Item Type']).trim().toUpperCase() || t.name.toLowerCase() === String(r['Item Type']).trim().toLowerCase())
      const cat = S.categories.find((c) => c.name.toLowerCase() === String(r.Category || '').trim().toLowerCase())
      const sub = S.subcategories.find((c) => c.categoryId === cat?.id && c.name.toLowerCase() === String(r.Subcategory || '').trim().toLowerCase())
      const brand = S.brands.find((b) => b.name.toLowerCase() === String(r.Brand || '').trim().toLowerCase())
      const uom = S.uoms.find((u) => u.code === String(r['Base UOM'] || '').trim().toUpperCase())
      const hsn = String(r['HSN Code'] || '').trim()
      if (!name) err.push('Name missing'); if (!type) err.push('Invalid item type'); if (!cat) err.push('Category not found'); if (!uom) err.push('Invalid base UOM')
      if (!/^\d{4,8}$/.test(hsn)) err.push('HSN must be 4-8 digits')
      const key = (name + type?.id).toLowerCase()
      if (S.mItems.some((i) => !i.deleted && i.name.toLowerCase() === name.toLowerCase() && i.typeId === type?.id) || seen.has(key)) err.push('Duplicate item')
      seen.add(key)
      return { name, type, cat, sub, brand, uom, hsn, gst: +r['GST Rate'] || 18, err }
    }))
  }
  const ok = rows?.filter((r) => !r.err.length) || []
  const run = () => {
    commit((s) => {
      let cur = s
      ok.forEach((r) => {
        const b = { ...emptyBundle(cur), name: r.name, typeId: r.type.id, categoryId: r.cat.id, subcategoryId: r.sub?.id || '', brandId: r.brand?.id || '', baseUom: r.uom.code, purchaseUom: r.uom.code, salesUom: r.uom.code, issueUom: r.uom.code, hsn: r.hsn, gstRate: r.gst, createdBy: user }
        cur = { ...cur, ...buildSave(cur, b, { user, action: 'Imported', remarks: 'Imported from Excel', status: 'Draft' }).partial }
      })
      return cur
    })
    toast(`${ok.length} items imported as Draft`); onClose()
  }
  return (
    <Modal title="Import items from Excel" size="lg" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok.length} onClick={run}>Import {ok.length} valid item(s)</button></>}>
      <div className="toolbar"><button className="btn" onClick={template}><FileSpreadsheet size={15} /> Download template</button><button className="btn primary" onClick={() => file.current.click()}><Upload size={15} /> Choose file</button>
        <input ref={file} type="file" accept=".xlsx,.xls,.csv,.pdf" hidden onChange={(e) => e.target.files[0] && parse(e.target.files[0])} /></div>
      <div className="note">Imported items are created as <b>Draft</b> with auto-generated codes, validated for duplicates, type, category, UOM and HSN.</div>
      {rows && <div className="tbl-wrap" style={{ marginTop: 14 }}><table className="sub-tbl"><thead><tr><th>Name</th><th>Type</th><th>Category</th><th>UOM</th><th>HSN</th><th>Result</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.type?.id}</td><td>{r.cat?.name}</td><td>{r.uom?.code}</td><td>{r.hsn}</td><td>{r.err.length ? <Badge t="bad">{r.err.join(', ')}</Badge> : <Badge t="ok">Ready</Badge>}</td></tr>)}</tbody></table></div>}
    </Modal>
  )
}
