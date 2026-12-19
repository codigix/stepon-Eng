import { TODAY, pad, uid } from '../utils.js'

export const TRACKING = ['No Tracking', 'Batch Tracking', 'Batch & Expiry Tracking', 'Serial Number Tracking', 'Batch & Serial Tracking']
export const ISSUE_METHODS = ['FIFO', 'FEFO', 'Manual']
export const STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Inactive']
export const DOC_TYPES = ['Technical Data Sheet (TDS)', 'Safety Data Sheet (SDS / MSDS)', 'Certificate of Analysis (COA)', 'Quality Certificate', 'Product Specification', 'Manufacturer Datasheet', 'Product Photograph', 'Warranty Document', 'Compliance Certificate']
export const COMPONENTS = ['None', 'Component A', 'Component B']
export const GST = [0, 5, 12, 18, 28]
export const TAX_CATS = ['Taxable', 'Exempt', 'Nil Rated', 'Zero Rated']
export const CRITICAL = { name: 'Item name', typeId: 'Item type', categoryId: 'Category', baseUom: 'Base UOM', tracking: 'Tracking method', hazard: 'Hazard classification', componentType: 'Component type', compatibleItemId: 'Compatible item', mixRatio: 'Mixing ratio', hsn: 'HSN code' }
export const statusTone = { Draft: '', 'Pending Approval': 'warn', Approved: 'ok', Rejected: 'bad', Inactive: 'violet' }

export const hasExpiry = (i) => (i.tracking || '').includes('Expiry')
export const hasBatch = (i) => (i.tracking || '').includes('Batch')
export const live = (S) => S.mItems.filter((i) => !i.deleted)
export const findItem = (S, id) => S.mItems.find((i) => i.id === id)

export const emptyBundle = (S) => ({
  id: '', code: '', name: '', shortName: '', description: '', typeId: '', status: 'Draft', partNo: '', mfrPartNo: '', brandId: '', manufacturerId: '', barcode: '', image: null,
  primaryServiceId: '', industries: '', applicationArea: '', intendedUsage: '', specRef: '',
  categoryId: '', subcategoryId: '', materialGrade: '', productGroup: '', qualityGrade: '', composition: '', origin: 'India',
  baseUom: '', purchaseUom: '', salesUom: '', issueUom: '', hsn: '', gstRate: 18, taxCategory: 'Taxable', taxInclusive: 'Exclusive',
  purchasePrice: 0, currency: 'INR', moq: 1, leadDays: 7, tolerance: 5, lastPrice: 0, mfrRef: '', purchaseSpec: '', purchaseNotes: '',
  tracking: 'No Tracking', qcRequired: false, minStock: 0, reorderLevel: 0, maxStock: 0, safetyStock: 0, warehouseId: S.warehouses[0]?.id || '', location: '', bin: '', allowNegative: false, issueMethod: 'FIFO', shelfLifeDays: 0, storageConditions: '',
  componentType: 'None', compatibleItemId: '', mixRatio: '', sdsRef: '', hazard: '', storageTemp: '',
  createdBy: '', createdAt: '', updatedBy: '', updatedAt: '', approvedBy: '', approvedAt: '', rejectionRemarks: '', revision: 0, deleted: false,
  serviceIds: [], conversions: [], suppliers: [], specs: {}, docs: [],
})

export function bundleOf(S, id) {
  const it = findItem(S, id)
  if (!it) return null
  const specs = {}
  S.itemSpecs.filter((s) => s.itemId === id).forEach((s) => (specs[s.attrId] = s.value))
  return {
    ...it,
    serviceIds: S.itemServices.filter((x) => x.itemId === id).map((x) => x.serviceId),
    conversions: S.itemUomConv.filter((x) => x.itemId === id).map((x) => ({ uom: x.uom, factor: x.factor })),
    suppliers: S.itemSuppliers.filter((x) => x.itemId === id).map((x) => ({ ...x })),
    specs,
    docs: S.itemDocs.filter((x) => x.itemId === id).map((x) => ({ ...x })),
  }
}

export const nextCode = (S, typeId) => {
  const t = S.itemTypes.find((x) => x.id === typeId)
  const n = (S.itemSeq[typeId] || 0) + 1
  return t ? `${t.prefix}-${pad(n, 4)}` : ''
}

/* ---------- stock helpers (everything stored in base UOM) ---------- */
export const batchesOf = (S, id) => S.itemStock.filter((b) => b.itemId === id && b.qty > 0 && (b.bucket || 'Warehouse') === 'Warehouse')
export const daysTo = (d) => Math.round((new Date(d + 'T00:00:00') - new Date(TODAY + 'T00:00:00')) / 864e5)
export function stockSummary(S, it) {
  const b = batchesOf(S, it.id)
  const qty = b.reduce((s, x) => s + x.qty, 0)
  const expired = b.filter((x) => x.expiryDate && x.expiryDate < TODAY)
  const expiring = b.filter((x) => x.expiryDate && x.expiryDate >= TODAY && daysTo(x.expiryDate) <= 60)
  return { qty, batches: b, expired, expiring, expiredQty: expired.reduce((s, x) => s + x.qty, 0), usable: qty - expired.reduce((s, x) => s + x.qty, 0) }
}
export function toBase(S, itemLike, uom, qty) {
  if (!uom || uom === itemLike.baseUom) return +qty
  const c = (itemLike.conversions || S.itemUomConv.filter((x) => x.itemId === itemLike.id)).find((x) => x.uom === uom)
  return c ? +qty * c.factor : null
}
export const usedByTxn = (S, id) => S.itemTxns.some((t) => t.itemId === id) || S.itemStock.some((b) => b.itemId === id && b.qty > 0)

/* ---------- validation ---------- */
export function findDuplicate(S, b) {
  const norm = (x) => (x || '').toLowerCase().replace(/\s+/g, ' ').trim()
  return live(S).find((i) => i.id !== b.id && norm(i.name) === norm(b.name) && i.typeId === b.typeId && (i.brandId || '') === (b.brandId || '') && norm(i.mfrPartNo) === norm(b.mfrPartNo))
}
export function validateItem(S, b, draft = false) {
  const e = []
  const add = (k, sec, msg) => e.push({ k, sec, msg })
  if (!b.name.trim()) add('name', 'A', 'Item name is required')
  if (!b.typeId) add('typeId', 'A', 'Item type is required')
  const dup = b.name && b.typeId && findDuplicate(S, b)
  if (dup) add('name', 'A', `Duplicate: ${dup.code} already exists with the same name, type, brand and part number`)
  if (b.barcode && live(S).some((i) => i.id !== b.id && i.barcode === b.barcode)) add('barcode', 'A', 'Barcode already used by another item')
  if (b.partNo && live(S).some((i) => i.id !== b.id && i.partNo === b.partNo)) add('partNo', 'A', 'Internal part number must be unique')
  if (draft) return e
  const cat = S.categories.find((c) => c.id === b.categoryId)
  if (!b.categoryId) add('categoryId', 'C', 'Category is required')
  if (['RM', 'SFG', 'FG'].includes(b.typeId) && !b.serviceIds.length) add('serviceIds', 'B', 'Select at least one applicable service')
  if (b.serviceIds.length && !b.serviceIds.includes(b.primaryServiceId)) add('primaryServiceId', 'B', 'Primary service must be one of the selected services')
  if (!b.baseUom) add('baseUom', 'D', 'Base UOM is required')
  ;[['purchaseUom', 'Purchase'], ['salesUom', 'Sales'], ['issueUom', 'Issue']].forEach(([k, l]) => {
    if (b[k] && b[k] !== b.baseUom && !b.conversions.some((c) => c.uom === b[k] && +c.factor > 0)) add(k, 'D', `Add a conversion factor for ${b[k]} → ${b.baseUom || 'base UOM'}`)
  })
  const seen = new Set()
  b.conversions.forEach((c, i) => {
    if (!c.uom || !(+c.factor > 0)) add('conv' + i, 'D', 'Each conversion needs a UOM and a factor > 0')
    else if (c.uom === b.baseUom) add('conv' + i, 'D', 'Conversion UOM cannot be the base UOM')
    else if (seen.has(c.uom)) add('conv' + i, 'D', `Duplicate conversion for ${c.uom}`)
    seen.add(c.uom)
  })
  if (!/^\d{4,8}$/.test(b.hsn || '')) add('hsn', 'D', 'HSN code must be 4 to 8 digits')
  if (cat?.expiryRequired && !hasExpiry(b)) add('tracking', 'F', `${cat.name} is an expiry-controlled category — use Batch & Expiry Tracking`)
  if (hasExpiry(b) && !(+b.shelfLifeDays > 0)) add('shelfLifeDays', 'F', 'Shelf life (days) is required for expiry-tracked items')
  const mn = +b.minStock, ro = +b.reorderLevel, mx = +b.maxStock
  if ([mn, ro, mx, +b.safetyStock].some((x) => x < 0 || isNaN(x))) add('minStock', 'F', 'Stock levels cannot be negative')
  else if (!(mn <= ro && (mx === 0 || ro <= mx))) add('reorderLevel', 'F', 'Levels must satisfy Minimum ≤ Reorder ≤ Maximum')
  if (b.suppliers.filter((s) => s.preferred).length > 1) add('suppliers', 'E', 'Only one preferred supplier is allowed')
  const vs = b.suppliers.map((s) => s.vendorId)
  if (vs.some((v, i) => !v || vs.indexOf(v) !== i)) add('suppliers', 'E', 'Each supplier row needs a unique supplier')
  if (b.suppliers.some((s) => +s.price < 0)) add('suppliers', 'E', 'Supplier price cannot be negative')
  if (b.componentType !== 'None' && b.compatibleItemId) {
    const o = findItem(S, b.compatibleItemId)
    if (!o) add('compatibleItemId', 'H', 'Compatible item not found')
    else if (o.id === b.id) add('compatibleItemId', 'H', 'An item cannot be compatible with itself')
    else if (o.componentType === b.componentType) add('compatibleItemId', 'H', `Incompatible: both items are ${b.componentType}`)
  }
  if (b.componentType !== 'None' && !b.mixRatio) add('mixRatio', 'H', 'Mixing ratio is required for Component A / B items')
  if (b.docs.some((d) => !d.type)) add('docs', 'I', 'Every document needs a type')
  return e
}

export const diffCritical = (S, oldB, newB) => {
  const out = Object.entries(CRITICAL).filter(([k]) => String(oldB[k] ?? '') !== String(newB[k] ?? '')).map(([, l]) => l)
  if ([...oldB.serviceIds].sort().join() !== [...newB.serviceIds].sort().join()) out.push('Service mapping')
  const keys = new Set([...Object.keys(oldB.specs), ...Object.keys(newB.specs)])
  if ([...keys].some((k) => (oldB.specs[k] || '') !== (newB.specs[k] || ''))) out.push('Technical specifications')
  return out
}

/* ---------- persistence (returns a partial state for store.commit) ---------- */
export function buildSave(S, b, { user, action, remarks = '', status, revBump = false }) {
  const now = TODAY
  const isNew = !b.id
  const id = b.id || 'MI' + pad(S.mItems.length + 1, 3) + uid('').slice(0, 2)
  const seq = { ...S.itemSeq }
  let code = b.code
  if (isNew) { code = nextCode(S, b.typeId); seq[b.typeId] = (seq[b.typeId] || 0) + 1 }
  const rev = revBump ? (b.revision || 0) + 1 : b.revision || 0
  const { serviceIds, conversions, suppliers, specs, docs, ...row } = b
  const pref = suppliers.find((s) => s.preferred)
  const item = { ...row, id, code, status, revision: rev, updatedBy: user, updatedAt: now, createdBy: row.createdBy || user, createdAt: row.createdAt || now, lastPrice: pref ? +pref.lastPrice || row.lastPrice : row.lastPrice }
  const keep = (arr) => arr.filter((x) => x.itemId !== id)
  const partial = {
    itemSeq: seq,
    mItems: isNew ? [...S.mItems, item] : S.mItems.map((i) => (i.id === id ? item : i)),
    itemServices: [...keep(S.itemServices), ...serviceIds.map((serviceId) => ({ id: uid('IS'), itemId: id, serviceId }))],
    itemUomConv: [...keep(S.itemUomConv), ...conversions.filter((c) => c.uom && +c.factor > 0).map((c) => ({ id: uid('UC'), itemId: id, uom: c.uom, factor: +c.factor }))],
    itemSuppliers: [...keep(S.itemSuppliers), ...suppliers.filter((s) => s.vendorId).map((s) => ({ ...s, id: s.id || uid('SU'), itemId: id }))],
    itemSpecs: [...keep(S.itemSpecs), ...Object.entries(specs).filter(([, v]) => v !== '' && v != null).map(([attrId, value]) => ({ id: uid('SP'), itemId: id, attrId, value }))],
    itemDocs: [...keep(S.itemDocs), ...docs.map((d) => ({ ...d, id: d.id || uid('D'), itemId: id }))],
    itemHistory: [...S.itemHistory, { id: uid('H'), itemId: id, date: now, user, action, rev, remarks }],
    audit: [...S.audit, { id: uid('AU'), ts: now, user, module: 'Item Master', action, ref: code, detail: remarks || item.name }],
  }
  return { partial, id, code }
}

export function statusChange(S, id, { status, user, action, remarks = '', extra = {} }) {
  const it = findItem(S, id)
  const upd = { ...it, status, updatedBy: user, updatedAt: TODAY, ...extra }
  return {
    mItems: S.mItems.map((i) => (i.id === id ? upd : i)),
    itemHistory: [...S.itemHistory, { id: uid('H'), itemId: id, date: TODAY, user, action, rev: upd.revision, remarks }],
    audit: [...S.audit, { id: uid('AU'), ts: TODAY, user, module: 'Item Master', action, ref: it.code, detail: remarks || it.name }],
  }
}

export function softDelete(S, id, user) {
  const it = findItem(S, id)
  return {
    mItems: S.mItems.map((i) => (i.id === id ? { ...i, deleted: true, updatedBy: user, updatedAt: TODAY } : i)), // code stays reserved in sequence
    audit: [...S.audit, { id: uid('AU'), ts: TODAY, user, module: 'Item Master', action: 'Delete', ref: it.code, detail: it.name }],
  }
}

/* ---------- stock transactions ---------- */
export function postOpening(S, it, f, user) {
  const err = []
  if (it.status !== 'Approved') err.push('Only approved items can be used in stock transactions')
  const base = toBase(S, it, f.uom, f.qty)
  if (!(+f.qty > 0)) err.push('Quantity must be greater than zero')
  if (base === null) err.push(`No conversion defined from ${f.uom} to ${it.baseUom}`)
  if (hasBatch(it) && !f.batchNo.trim()) err.push('Batch number is required for batch-tracked items')
  if (hasExpiry(it)) {
    if (!f.expiryDate) err.push('Expiry date is required for expiry-tracked items')
    else if (f.mfgDate && f.expiryDate <= f.mfgDate) err.push('Expiry date must be after manufacturing date')
    else if (f.expiryDate < TODAY) err.push('Cannot post stock that is already expired')
  }
  if (hasBatch(it) && S.itemStock.some((b) => b.itemId === it.id && b.batchNo === f.batchNo.trim() && f.batchNo.trim())) err.push('Batch number already exists for this item')
  if (err.length) return { err }
  return {
    err: [],
    state: {
      itemStock: [...S.itemStock, { id: uid('SB'), itemId: it.id, batchNo: f.batchNo.trim(), mfgDate: f.mfgDate, expiryDate: f.expiryDate, qty: base, warehouseId: f.warehouseId || it.warehouseId, source: 'Opening Stock', bucket: 'Warehouse' }],
      stockLedger: [...(S.stockLedger || []), { id: uid('LG'), date: TODAY, type: 'Opening', doc: 'OPN', itemId: it.id, batchNo: f.batchNo.trim(), qty: base, from: null, to: 'Warehouse', whFrom: null, whTo: f.warehouseId || it.warehouseId, user, remarks: 'Opening stock' }],
      itemTxns: [...S.itemTxns, { id: uid('TX'), itemId: it.id, type: 'Opening Stock', ref: 'OPN-' + uid('').slice(0, 4), date: TODAY }],
      audit: [...S.audit, { id: uid('AU'), ts: TODAY, user, module: 'Stock', action: 'Opening Stock', ref: it.code, detail: `${f.qty} ${f.uom} (${base} ${it.baseUom})` }],
    },
    base,
  }
}

export function planIssue(S, it, qty, uom, withItemId) {
  const err = []
  if (it.status !== 'Approved') return { err: [`Blocked: item is "${it.status}" — only approved items can be issued`] }
  const base = toBase(S, it, uom, qty)
  if (!(+qty > 0)) return { err: ['Enter a quantity greater than zero'] }
  if (base === null) return { err: [`No conversion defined from ${uom} to ${it.baseUom}`] }
  if (withItemId) {
    const o = findItem(S, withItemId)
    if (o && it.componentType !== 'None' && o.componentType !== 'None') {
      if (it.componentType === o.componentType) err.push(`Incompatible combination: both are ${it.componentType}`)
      else if (it.compatibleItemId !== o.id && o.compatibleItemId !== it.id) err.push(`Incompatible combination: ${o.code} is not linked as a compatible item`)
    }
  }
  const sum = stockSummary(S, it)
  const order = [...sum.batches].filter((b) => !(b.expiryDate && b.expiryDate < TODAY))
  if (it.issueMethod === 'FEFO' || hasExpiry(it)) order.sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'))
  else order.sort((a, b) => (a.mfgDate || '').localeCompare(b.mfgDate || ''))
  let need = base
  const plan = []
  for (const b of order) { if (need <= 0) break; const take = Math.min(b.qty, need); plan.push({ batch: b, take }); need -= take }
  if (need > 0 && !it.allowNegative) {
    err.push(`Insufficient usable stock: need ${base} ${it.baseUom}, available ${sum.usable} ${it.baseUom}${sum.expiredQty ? ` (${sum.expiredQty} ${it.baseUom} in expired batches is blocked)` : ''}`)
  }
  return { err, plan, base, short: need > 0 ? need : 0 }
}
export function applyIssue(S, it, plan, base, user) {
  const take = Object.fromEntries(plan.map((p) => [p.batch.id, p.take]))
  return {
    itemStock: S.itemStock.map((b) => (take[b.id] ? { ...b, qty: +(b.qty - take[b.id]).toFixed(4) } : b)),
    itemTxns: [...S.itemTxns, { id: uid('TX'), itemId: it.id, type: 'Material Issue', ref: 'MIS-' + uid('').slice(0, 4), date: TODAY }],
    audit: [...S.audit, { id: uid('AU'), ts: TODAY, user, module: 'Stock', action: 'Material Issue', ref: it.code, detail: `${base} ${it.baseUom} via ${it.issueMethod}` }],
  }
}
