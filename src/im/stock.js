// Stock operations engine: Inward -> QC -> Warehouse/Quarantine/Rejected -> Issue -> Return/Consumption/Wastage,
// Transfer, Adjustment and the Stock Ledger. Pure functions: each returns { err } or { state, doc } where `state`
// is a partial store state applied atomically with store.commit() (acts like one DB transaction).
// All quantities are stored in the item's BASE UOM.
import { TODAY, pad, uid } from '../utils.js'
import { findItem, hasBatch, hasExpiry, toBase } from './logic.js'

export const r4 = (x) => +Number(x).toFixed(4)
export const bucketOf = (r) => r.bucket || 'Warehouse'
export const WASTE_REASONS = ['Spillage', 'Damaged in handling', 'Expired', 'Pot life exceeded', 'Wrong mixing', 'Contamination', 'Other']
export const ADJ_REASONS = ['Physical count difference', 'Counting error', 'Spillage / evaporation', 'Data correction', 'Other']
export const LEDGER_TYPES = ['Opening', 'Inward', 'QC Accept', 'QC Reject', 'Issue', 'Return', 'Consumption', 'Wastage', 'Transfer', 'Adjustment', 'Disposal']
export const lineOpen = (l) => r4(l.baseQty - l.consumed - l.returned - l.wasted)
export const slipOpen = (s) => r4(s.lines.reduce((t, l) => t + lineOpen(l), 0))

export const nextNo = (arr, key, prefix) => `${prefix}-${pad((arr.reduce((m, x) => Math.max(m, parseInt(String(x[key]).split('-').pop(), 10) || 0), 0)) + 1, 4)}`
const led = (e, user) => ({ id: uid('LG'), date: TODAY, user, remarks: '', batchNo: '', whFrom: null, whTo: null, from: null, to: null, ...e })

function addStock(stock, row, merge = true) {
  const i = merge ? stock.findIndex((r) => r.itemId === row.itemId && r.batchNo === row.batchNo && r.warehouseId === row.warehouseId && bucketOf(r) === bucketOf(row) && (r.expiryDate || '') === (row.expiryDate || '') && !r.blocked && r.qty > 0) : -1
  if (i >= 0) { stock[i] = { ...stock[i], qty: r4(stock[i].qty + row.qty) }; return stock[i].id }
  const id = uid('SB'); stock.push({ ...row, id }); return id
}
const txn = (S, itemId, type, ref) => ({ id: uid('TX'), itemId, type, ref, date: TODAY })
const audit = (user, module, action, ref, detail, date) => ({ id: uid('AU'), ts: date || TODAY, user, module, action, ref, detail })

/* ---------------- read helpers ---------------- */
export const rowsOf = (S, itemId, bucket = 'Warehouse', wh) => S.itemStock.filter((r) => r.itemId === itemId && bucketOf(r) === bucket && r.qty > 0 && (!wh || r.warehouseId === wh))
export const onSite = (S, itemId) => r4(S.matIssues.reduce((t, s) => t + s.lines.filter((l) => l.itemId === itemId).reduce((a, l) => a + lineOpen(l), 0), 0))
export function stockByItem(S) {
  return S.mItems.filter((i) => !i.deleted).map((i) => {
    const sum = (b) => r4(S.itemStock.filter((r) => r.itemId === i.id && bucketOf(r) === b).reduce((t, r) => t + r.qty, 0))
    const wh = sum('Warehouse'), q = sum('Quarantine'), rej = sum('Rejected')
    const expired = r4(S.itemStock.filter((r) => r.itemId === i.id && bucketOf(r) === 'Warehouse' && r.expiryDate && r.expiryDate < TODAY).reduce((t, r) => t + r.qty, 0))
    return { item: i, wh, q, rej, site: onSite(S, i.id), expired, usable: r4(wh - expired), low: i.status === 'Approved' && wh <= i.reorderLevel, value: Math.round(wh * (+i.purchasePrice || 0) / (toBase(S, i, i.purchaseUom || i.baseUom, 1) || 1)) }
  })
}
export const whDelta = (e, wh) => (e.to === 'Warehouse' && (!wh || e.whTo === wh) ? e.qty : 0) - (e.from === 'Warehouse' && (!wh || e.whFrom === wh) ? e.qty : 0)

/* ---------------- allocation of stock for issue / transfer ---------------- */
export function planIssueEx(S, it, baseQty, { warehouseId, stockId } = {}) {
  if (it.status !== 'Approved') return { err: [`${it.code} is "${it.status}": only approved items can be issued`] }
  let rows = rowsOf(S, it.id, 'Warehouse', warehouseId).filter((r) => !r.blocked)
  const expiredQty = rows.filter((r) => r.expiryDate && r.expiryDate < TODAY).reduce((t, r) => t + r.qty, 0)
  rows = rows.filter((r) => !(r.expiryDate && r.expiryDate < TODAY))
  if (stockId) rows = rows.filter((r) => r.id === stockId)
  else if (it.issueMethod === 'FEFO' || hasExpiry(it)) rows = [...rows].sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'))
  else rows = [...rows].sort((a, b) => (a.mfgDate || '').localeCompare(b.mfgDate || ''))
  let need = baseQty
  const allocs = []
  for (const r of rows) { if (need <= 0) break; const take = r4(Math.min(r.qty, need)); allocs.push({ row: r, take }); need = r4(need - take) }
  const err = []
  if (need > 0) {
    if (it.allowNegative) allocs.push({ row: null, take: need })
    else err.push(`${it.code}: short by ${need} ${it.baseUom} (usable ${r4(baseQty - need)} ${it.baseUom}${expiredQty ? `; ${r4(expiredQty)} ${it.baseUom} in expired batches is blocked` : ''})`)
  }
  return { err, allocs, base: baseQty }
}

function compatErrors(S, items) {
  const err = []
  const comps = items.filter((i) => i && i.componentType !== 'None')
  for (let a = 0; a < comps.length; a++) for (let b = a + 1; b < comps.length; b++) {
    const x = comps[a], y = comps[b]
    if (x.id === y.id) continue
    if (x.componentType === y.componentType) err.push(`Incompatible combination: ${x.code} and ${y.code} are both ${x.componentType}`)
    else if (x.compatibleItemId !== y.id && y.compatibleItemId !== x.id) err.push(`Incompatible combination: ${x.code} is not linked as compatible with ${y.code}`)
  }
  return err
}

/* ---------------- 1. Stock Inward (GRN) ---------------- */
export function postGrn(S, f, user) {
  const err = []
  if (!f.vendorId) err.push('Select a supplier')
  if (!f.billNo?.trim()) err.push('Supplier bill / challan number is required')
  if (!f.warehouseId) err.push('Select a warehouse')
  if (S.grns.some((g) => g.vendorId === f.vendorId && g.billNo.toLowerCase() === (f.billNo || '').trim().toLowerCase())) err.push('A GRN already exists for this supplier bill number')
  if (!f.lines.length) err.push('Add at least one item')
  const norm = f.lines.map((l, i) => {
    const it = findItem(S, l.itemId)
    if (!it) { err.push(`Line ${i + 1}: select an item`); return null }
    if (it.status !== 'Approved') err.push(`Line ${i + 1}: ${it.code} is "${it.status}". Only approved items can be received`)
    if (!(+l.qty > 0)) err.push(`Line ${i + 1}: quantity must be greater than zero`)
    const base = toBase(S, it, l.uom || it.baseUom, l.qty)
    if (base === null) err.push(`Line ${i + 1}: no conversion from ${l.uom} to ${it.baseUom}`)
    if (hasBatch(it) && !(l.batchNo || '').trim()) err.push(`Line ${i + 1}: batch number required for ${it.code}`)
    if (hasExpiry(it)) {
      if (!l.expiryDate) err.push(`Line ${i + 1}: expiry date required for ${it.code}`)
      else if (l.expiryDate <= TODAY) err.push(`Line ${i + 1}: expiry date must be in the future`)
      else if (l.mfgDate && l.expiryDate <= l.mfgDate) err.push(`Line ${i + 1}: expiry must be after manufacturing date`)
    }
    return { l, it, base }
  })
  if (err.length) return { err }
  const stock = [...S.itemStock], ledger = [...S.stockLedger], qcs = [...S.qcRecords], txns = [...S.itemTxns]
  const no = nextNo(S.grns, 'no', 'GRN')
  const grnId = uid('GRN')
  const lines = norm.map(({ l, it, base }, i) => {
    const qc = it.qcRequired
    const stockId = addStock(stock, { itemId: it.id, batchNo: (l.batchNo || '').trim(), mfgDate: l.mfgDate || '', expiryDate: l.expiryDate || '', qty: r4(base), warehouseId: f.warehouseId, source: `${no}`, bucket: qc ? 'Quarantine' : 'Warehouse', rate: +l.rate || 0 }, !qc)
    ledger.push(led({ type: 'Inward', date: f.date, doc: no, itemId: it.id, batchNo: (l.batchNo || '').trim(), qty: r4(base), to: qc ? 'Quarantine' : 'Warehouse', whTo: qc ? null : f.warehouseId, remarks: qc ? 'Sent for quality inspection' : 'QC not required: direct to warehouse' }, user))
    const lineId = `${grnId}-${i}`
    if (qc) qcs.push({ id: uid('QC'), no: nextNo(qcs, 'no', 'QC'), type: 'Inward', date: f.date, refDoc: no, refId: grnId, lineId, itemId: it.id, batchNo: (l.batchNo || '').trim(), stockId, warehouseId: f.warehouseId, receivedQty: r4(base), acceptedQty: 0, rejectedQty: 0, holdQty: r4(base), status: 'Pending', inspector: '', remarks: '', history: [] })
    txns.push({ ...txn(S, it.id, 'GRN', no), date: f.date })
    return { id: lineId, itemId: it.id, qty: +l.qty, uom: l.uom || it.baseUom, baseQty: r4(base), rate: +l.rate || 0, batchNo: (l.batchNo || '').trim(), mfgDate: l.mfgDate || '', expiryDate: l.expiryDate || '', qc: qc ? 'Pending' : 'Not required', stockId }
  })
  const doc = { id: grnId, no, date: f.date, vendorId: f.vendorId, billNo: f.billNo.trim(), warehouseId: f.warehouseId, remarks: f.remarks || '', lines, status: lines.some((l) => l.qc === 'Pending') ? 'Pending QC' : 'Completed', createdBy: user }
  return { err: [], doc, state: { grns: [...S.grns, doc], itemStock: stock, stockLedger: ledger, qcRecords: qcs, itemTxns: txns, audit: [...S.audit, audit(user, 'Stock Inward', 'Post GRN', no, `${lines.length} line(s)`, f.date)] } }
}

/* ---------------- 2. Quality inspection (inward & return) ---------------- */
export function inspect(S, qcId, f, user, date = TODAY) {
  const qc = S.qcRecords.find((q) => q.id === qcId)
  const acc = +f.accepted || 0, rej = +f.rejected || 0
  const err = []
  if (!qc) return { err: ['Inspection record not found'] }
  if (acc < 0 || rej < 0 || acc + rej <= 0) err.push('Enter accepted and/or rejected quantity')
  if (r4(acc + rej) > r4(qc.holdQty)) err.push(`Accepted + rejected (${r4(acc + rej)}) exceeds pending quantity (${qc.holdQty})`)
  if (!f.inspector?.trim()) err.push('Inspector name is required')
  if (rej > 0 && !f.remarks?.trim()) err.push('Remarks are required when rejecting material')
  if (err.length) return { err }
  const stock = [...S.itemStock], ledger = [...S.stockLedger]
  const i = stock.findIndex((r) => r.id === qc.stockId)
  const src = stock[i]
  stock[i] = { ...src, qty: r4(src.qty - acc - rej) }
  const base = { itemId: src.itemId, batchNo: src.batchNo, mfgDate: src.mfgDate, expiryDate: src.expiryDate, warehouseId: src.warehouseId, rate: src.rate }
  if (acc > 0) { addStock(stock, { ...base, qty: r4(acc), bucket: 'Warehouse', source: qc.no }); ledger.push(led({ type: 'QC Accept', date, doc: qc.no, itemId: src.itemId, batchNo: src.batchNo, qty: r4(acc), from: 'Quarantine', to: 'Warehouse', whTo: src.warehouseId, remarks: f.remarks }, user)) }
  if (rej > 0) { addStock(stock, { ...base, qty: r4(rej), bucket: 'Rejected', source: qc.no }); ledger.push(led({ type: 'QC Reject', date, doc: qc.no, itemId: src.itemId, batchNo: src.batchNo, qty: r4(rej), from: 'Quarantine', to: 'Rejected', remarks: f.remarks }, user)) }
  const hold = r4(qc.holdQty - acc - rej), A = r4(qc.acceptedQty + acc), R = r4(qc.rejectedQty + rej)
  const status = hold > 0 ? 'Partial (on hold)' : A > 0 && R > 0 ? 'Partially Accepted' : A > 0 ? 'Accepted' : 'Rejected'
  const qcs = S.qcRecords.map((q) => (q.id === qcId ? { ...q, acceptedQty: A, rejectedQty: R, holdQty: hold, status, inspector: f.inspector, remarks: f.remarks || q.remarks, history: [...q.history, { date, accepted: acc, rejected: rej, by: f.inspector }] } : q))
  const out = { itemStock: stock, stockLedger: ledger, qcRecords: qcs, audit: [...S.audit, audit(user, 'Quality', 'Inspection', qc.no, `Accepted ${acc}, rejected ${rej}`, date)] }
  if (qc.type === 'Inward') {
    const grns = S.grns.map((g) => (g.id !== qc.refId ? g : (() => {
      const lines = g.lines.map((l) => (l.id === qc.lineId ? { ...l, qc: status } : l))
      return { ...g, lines, status: lines.some((l) => l.qc === 'Pending' || l.qc === 'Partial (on hold)') ? 'Pending QC' : 'Completed' }
    })()))
    out.grns = grns
  } else {
    const done = qcs.filter((q) => q.refId === qc.refId).every((q) => q.holdQty === 0)
    out.matReturns = S.matReturns.map((r) => (r.id === qc.refId ? { ...r, status: done ? 'Inspected' : 'Pending Inspection' } : r))
  }
  return { err: [], state: out, status }
}

/* ---------------- 3. Material issue ---------------- */
function drawAlloc(line, qty) {
  let need = qty
  const allocations = line.allocations.map((a) => ({ ...a }))
  const parts = []
  for (const a of allocations) { if (need <= 0) break; const t = r4(Math.min(a.open, need)); if (t > 0) { a.open = r4(a.open - t); need = r4(need - t); parts.push({ a: { ...a }, take: t }) } }
  return { allocations, parts, short: need }
}

export function issueMaterial(S, f, user) {
  const err = []
  if (!f.costCentreId) err.push('Select a cost centre')
  if (!f.issuedTo) err.push('Select who the material is issued to')
  if (!f.authorisedBy?.trim()) err.push('Authorised name is required')
  if (!f.signature) err.push('Authorised signature is required')
  if (!f.warehouseId) err.push('Select the issuing warehouse')
  if (!f.lines.length) err.push('Add at least one item')
  const itemsInSlip = f.lines.map((l) => findItem(S, l.itemId))
  err.push(...compatErrors(S, itemsInSlip))
  const work = { ...S, itemStock: [...S.itemStock] }
  const ledger = [...S.stockLedger], txns = [...S.itemTxns]
  const no = nextNo(S.matIssues, 'no', 'MIS')
  const lines = []
  f.lines.forEach((l, n) => {
    const it = findItem(S, l.itemId)
    if (!it) return err.push(`Line ${n + 1}: select an item`)
    if (!(+l.qty > 0)) return err.push(`Line ${n + 1}: quantity must be greater than zero`)
    const base = toBase(S, it, l.uom || it.baseUom, l.qty)
    if (base === null) return err.push(`Line ${n + 1}: no conversion from ${l.uom} to ${it.baseUom}`)
    const p = planIssueEx(work, it, r4(base), { warehouseId: f.warehouseId, stockId: l.stockId || undefined })
    if (p.err.length) return err.push(`Line ${n + 1}: ${p.err[0]}`)
    const allocations = p.allocs.map((a) => ({ stockId: a.row?.id || null, batchNo: a.row?.batchNo || '(negative)', mfgDate: a.row?.mfgDate || '', expiryDate: a.row?.expiryDate || '', qty: a.take, open: a.take }))
    p.allocs.forEach((a) => {
      if (a.row) { const k = work.itemStock.findIndex((r) => r.id === a.row.id); work.itemStock[k] = { ...a.row, qty: r4(a.row.qty - a.take) } }
      ledger.push(led({ type: 'Issue', date: f.date, doc: no, itemId: it.id, batchNo: a.row?.batchNo || '(negative)', qty: a.take, from: 'Warehouse', to: 'Site', whFrom: f.warehouseId, remarks: S.costCentres.find((c) => c.id === f.costCentreId)?.name }, user))
    })
    txns.push({ ...txn(S, it.id, 'Material Issue', no), date: f.date })
    lines.push({ id: uid('IL'), itemId: it.id, uom: l.uom || it.baseUom, qty: +l.qty, baseQty: r4(base), allocations, consumed: 0, returned: 0, wasted: 0 })
  })
  if (err.length) return { err }
  const doc = { id: uid('MI'), no, date: f.date, warehouseId: f.warehouseId, costCentreId: f.costCentreId, issuedTo: f.issuedTo, serviceId: f.serviceId || '', purpose: f.purpose || '', authorisedBy: f.authorisedBy.trim(), signature: f.signature, lines, createdBy: user }
  return { err: [], doc, state: { matIssues: [...S.matIssues, doc], itemStock: work.itemStock, stockLedger: ledger, itemTxns: txns, audit: [...S.audit, audit(user, 'Material Issue', 'Issue', no, `${lines.length} line(s)`, f.date)] } }
}

/* ---------------- shared checks for actions against an issue line ---------------- */
function lineFor(S, f) {
  const slip = S.matIssues.find((s) => s.id === f.issueId)
  const line = slip?.lines.find((l) => l.id === f.lineId)
  if (!slip || !line) return { err: ['Select an issue slip and item line'] }
  const it = findItem(S, line.itemId)
  const base = toBase(S, it, f.uom || line.uom, f.qty)
  if (!(+f.qty > 0)) return { err: ['Quantity must be greater than zero'] }
  if (base === null) return { err: [`No conversion from ${f.uom} to ${it.baseUom}`] }
  if (r4(base) > lineOpen(line)) return { err: [`Quantity exceeds the outstanding balance (${lineOpen(line)} ${it.baseUom})`] }
  return { err: [], slip, line, it, base: r4(base) }
}
const patchLine = (S, slip, line, patch) => S.matIssues.map((s) => (s.id === slip.id ? { ...s, lines: s.lines.map((l) => (l.id === line.id ? { ...l, ...patch } : l)) } : s))

/* ---------------- 4. Material return -> return inspection ---------------- */
export function postReturn(S, f, user) {
  const c = lineFor(S, f)
  if (c.err.length) return c
  if (!f.reason?.trim()) return { err: ['Reason for return is required'] }
  const { slip, line, it, base } = c
  const { allocations, parts } = drawAlloc(line, base)
  const stock = [...S.itemStock], ledger = [...S.stockLedger], qcs = [...S.qcRecords]
  const no = nextNo(S.matReturns, 'no', 'RET')
  const id = uid('RT')
  parts.forEach(({ a, take }) => {
    const sid = addStock(stock, { itemId: it.id, batchNo: a.batchNo, mfgDate: a.mfgDate, expiryDate: a.expiryDate, qty: take, warehouseId: slip.warehouseId, source: no, bucket: 'Quarantine' }, false)
    ledger.push(led({ type: 'Return', date: f.date, doc: no, itemId: it.id, batchNo: a.batchNo, qty: take, from: 'Site', to: 'Quarantine', remarks: f.reason }, user))
    qcs.push({ id: uid('QC'), no: nextNo(qcs, 'no', 'QC'), type: 'Return', date: f.date, refDoc: no, refId: id, lineId: line.id, itemId: it.id, batchNo: a.batchNo, stockId: sid, warehouseId: slip.warehouseId, receivedQty: take, acceptedQty: 0, rejectedQty: 0, holdQty: take, status: 'Pending', inspector: '', remarks: '', history: [] })
  })
  const doc = { id, no, date: f.date, issueId: slip.id, issueNo: slip.no, lineId: line.id, itemId: it.id, baseQty: base, condition: f.condition || 'Good', reason: f.reason.trim(), status: 'Pending Inspection', createdBy: user }
  return { err: [], doc, state: { matReturns: [...S.matReturns, doc], matIssues: patchLine(S, slip, line, { allocations, returned: r4(line.returned + base) }), itemStock: stock, stockLedger: ledger, qcRecords: qcs, itemTxns: [...S.itemTxns, { ...txn(S, it.id, 'Material Return', no), date: f.date }], audit: [...S.audit, audit(user, 'Material Return', 'Return', no, `${base} ${it.baseUom} from ${slip.no}`, f.date)] } }
}

/* ---------------- 5. Material consumption ---------------- */
export function postConsumption(S, f, user) {
  const c = lineFor(S, f)
  if (c.err.length) return c
  const { slip, line, it, base } = c
  const { allocations, parts } = drawAlloc(line, base)
  const no = nextNo(S.consumptions, 'no', 'CON')
  const ledger = [...S.stockLedger]
  parts.forEach(({ a, take }) => ledger.push(led({ type: 'Consumption', date: f.date, doc: no, itemId: it.id, batchNo: a.batchNo, qty: take, from: 'Site', remarks: f.area ? `${f.area} sqm applied` : f.remarks }, user)))
  const doc = { id: uid('CS'), no, date: f.date, issueId: slip.id, issueNo: slip.no, lineId: line.id, itemId: it.id, baseQty: base, area: +f.area || 0, workRef: f.workRef || '', remarks: f.remarks || '', costCentreId: slip.costCentreId, createdBy: user }
  return { err: [], doc, state: { consumptions: [...S.consumptions, doc], matIssues: patchLine(S, slip, line, { allocations, consumed: r4(line.consumed + base) }), stockLedger: ledger, audit: [...S.audit, audit(user, 'Consumption', 'Consume', no, `${base} ${it.baseUom} from ${slip.no}`, f.date)] } }
}

/* ---------------- 6. Wastage / damage ---------------- */
export function postWastage(S, f, user) {
  if (!f.reason) return { err: ['Select a reason'] }
  const no = nextNo(S.wastages, 'no', 'WST')
  const ledger = [...S.stockLedger]
  if (f.source === 'Issued') {
    const c = lineFor(S, f)
    if (c.err.length) return c
    const { slip, line, it, base } = c
    const { allocations, parts } = drawAlloc(line, base)
    parts.forEach(({ a, take }) => ledger.push(led({ type: 'Wastage', date: f.date, doc: no, itemId: it.id, batchNo: a.batchNo, qty: take, from: 'Site', remarks: f.reason }, user)))
    const doc = { id: uid('WS'), no, date: f.date, source: 'Issued material', issueNo: slip.no, itemId: it.id, batchNo: parts.map((p) => p.a.batchNo).join(', '), baseQty: base, reason: f.reason, remarks: f.remarks || '', createdBy: user }
    return { err: [], doc, state: { wastages: [...S.wastages, doc], matIssues: patchLine(S, slip, line, { allocations, wasted: r4(line.wasted + base) }), stockLedger: ledger, itemTxns: [...S.itemTxns, { ...txn(S, it.id, 'Wastage', no), date: f.date }], audit: [...S.audit, audit(user, 'Wastage', 'Write-off', no, `${base} ${it.baseUom} (${f.reason})`, f.date)] } }
  }
  const row = S.itemStock.find((r) => r.id === f.stockId)
  if (!row || row.qty <= 0) return { err: ['Select a stock batch'] }
  const it = findItem(S, row.itemId)
  const base = toBase(S, it, f.uom || it.baseUom, f.qty)
  if (!(+f.qty > 0) || base === null) return { err: ['Enter a valid quantity'] }
  if (r4(base) > row.qty) return { err: [`Only ${row.qty} ${it.baseUom} available in this batch`] }
  const stock = S.itemStock.map((r) => (r.id === row.id ? { ...r, qty: r4(r.qty - base) } : r))
  const b = bucketOf(row)
  ledger.push(led({ type: 'Wastage', date: f.date, doc: no, itemId: it.id, batchNo: row.batchNo, qty: r4(base), from: b, whFrom: b === 'Warehouse' ? row.warehouseId : null, remarks: f.reason }, user))
  const doc = { id: uid('WS'), no, date: f.date, source: `${b} stock`, issueNo: '', itemId: it.id, batchNo: row.batchNo, baseQty: r4(base), reason: f.reason, remarks: f.remarks || '', createdBy: user }
  return { err: [], doc, state: { wastages: [...S.wastages, doc], itemStock: stock, stockLedger: ledger, itemTxns: [...S.itemTxns, { ...txn(S, it.id, 'Wastage', no), date: f.date }], audit: [...S.audit, audit(user, 'Wastage', 'Write-off', no, `${r4(base)} ${it.baseUom} (${f.reason})`, f.date)] } }
}

/* ---------------- 7. Stock transfer ---------------- */
export function postTransfer(S, f, user) {
  const err = []
  if (!f.fromWh || !f.toWh) err.push('Select source and destination warehouse')
  if (f.fromWh && f.fromWh === f.toWh) err.push('Source and destination warehouse must be different')
  if (!f.lines.length) err.push('Add at least one item')
  const work = { ...S, itemStock: [...S.itemStock] }
  const ledger = [...S.stockLedger], txns = [...S.itemTxns]
  const no = nextNo(S.transfers, 'no', 'TRF')
  const lines = []
  if (!err.length) f.lines.forEach((l, n) => {
    const it = findItem(S, l.itemId)
    if (!it) return err.push(`Line ${n + 1}: select an item`)
    const base = toBase(S, it, l.uom || it.baseUom, l.qty)
    if (!(+l.qty > 0) || base === null) return err.push(`Line ${n + 1}: enter a valid quantity / UOM`)
    const p = planIssueEx(work, it, r4(base), { warehouseId: f.fromWh })
    if (p.err.length) return err.push(`Line ${n + 1}: ${p.err[0]}`)
    p.allocs.forEach((a) => {
      if (!a.row) return
      const k = work.itemStock.findIndex((r) => r.id === a.row.id); work.itemStock[k] = { ...a.row, qty: r4(a.row.qty - a.take) }
      addStock(work.itemStock, { itemId: it.id, batchNo: a.row.batchNo, mfgDate: a.row.mfgDate, expiryDate: a.row.expiryDate, qty: a.take, warehouseId: f.toWh, source: no, bucket: 'Warehouse', rate: a.row.rate })
      ledger.push(led({ type: 'Transfer', date: f.date, doc: no, itemId: it.id, batchNo: a.row.batchNo, qty: a.take, from: 'Warehouse', to: 'Warehouse', whFrom: f.fromWh, whTo: f.toWh, remarks: f.remarks }, user))
    })
    txns.push({ ...txn(S, it.id, 'Stock Transfer', no), date: f.date })
    lines.push({ itemId: it.id, baseQty: r4(base), qty: +l.qty, uom: l.uom || it.baseUom })
  })
  if (err.length) return { err }
  const doc = { id: uid('TR'), no, date: f.date, fromWh: f.fromWh, toWh: f.toWh, remarks: f.remarks || '', lines, createdBy: user }
  return { err: [], doc, state: { transfers: [...S.transfers, doc], itemStock: work.itemStock, stockLedger: ledger, itemTxns: txns, audit: [...S.audit, audit(user, 'Stock Transfer', 'Transfer', no, `${lines.length} line(s)`, f.date)] } }
}

/* ---------------- 8. Stock adjustment (>10% variance needs approval) ---------------- */
export const ADJ_LIMIT = 0.1
function applyAdj(S, adj, user, date) {
  const row = S.itemStock.find((r) => r.id === adj.stockId)
  const stock = S.itemStock.map((r) => (r.id === row.id ? { ...r, qty: r4(adj.physicalQty) } : r))
  const d = r4(adj.physicalQty - row.qty)
  const e = led({ type: 'Adjustment', date, doc: adj.no, itemId: adj.itemId, batchNo: adj.batchNo, qty: Math.abs(d), from: d < 0 ? 'Warehouse' : null, to: d > 0 ? 'Warehouse' : null, whFrom: d < 0 ? adj.warehouseId : null, whTo: d > 0 ? adj.warehouseId : null, remarks: adj.reason }, user)
  return { itemStock: stock, stockLedger: [...S.stockLedger, e], itemTxns: [...S.itemTxns, { ...txn(S, adj.itemId, 'Stock Adjustment', adj.no), date }] }
}
export function postAdjustment(S, f, user) {
  const row = S.itemStock.find((r) => r.id === f.stockId)
  if (!row) return { err: ['Select a stock batch'] }
  const it = findItem(S, row.itemId)
  const physical = toBase(S, it, f.uom || it.baseUom, f.physical)
  if (f.physical === '' || f.physical == null || physical === null || physical < 0) return { err: ['Enter the physical quantity counted'] }
  if (!f.reason) return { err: ['Select a reason'] }
  const diff = r4(physical - row.qty)
  if (diff === 0) return { err: ['Physical quantity equals system quantity: no adjustment needed'] }
  const needs = Math.abs(diff) / Math.max(row.qty, 1) > ADJ_LIMIT
  const adj = { id: uid('AD'), no: nextNo(S.adjustments, 'no', 'ADJ'), date: f.date, stockId: row.id, itemId: it.id, batchNo: row.batchNo, warehouseId: row.warehouseId, systemQty: row.qty, physicalQty: r4(physical), diff, reason: f.reason, remarks: f.remarks || '', status: needs ? 'Pending Approval' : 'Applied', requestedBy: user }
  const base = { adjustments: [...S.adjustments, adj], audit: [...S.audit, audit(user, 'Stock Adjustment', needs ? 'Request' : 'Adjust', adj.no, `${diff > 0 ? '+' : ''}${diff} ${it.baseUom}`, f.date)] }
  return { err: [], doc: adj, state: needs ? base : { ...base, ...applyAdj(S, adj, user, f.date) } }
}
export function decideAdjustment(S, id, approve, user) {
  const adj = S.adjustments.find((a) => a.id === id)
  const row = S.itemStock.find((r) => r.id === adj.stockId)
  if (approve && row && r4(row.qty) !== r4(adj.systemQty)) return { err: ['Stock changed since the count; raise a new adjustment'] }
  const upd = S.adjustments.map((a) => (a.id === id ? { ...a, status: approve ? 'Applied' : 'Rejected', decidedBy: user } : a))
  const extra = approve ? applyAdj(S, adj, user, TODAY) : {}
  return { err: [], state: { adjustments: upd, ...extra, audit: [...S.audit, audit(user, 'Stock Adjustment', approve ? 'Approve' : 'Reject', adj.no, '')] } }
}

/* ---------------- 9. Rejected stock disposal & batch blocking ---------------- */
export function disposeRejected(S, stockId, action, user) {
  const row = S.itemStock.find((r) => r.id === stockId)
  if (!row || bucketOf(row) !== 'Rejected' || row.qty <= 0) return { err: ['Nothing to dispose'] }
  const no = nextNo(S.stockLedger.filter((e) => e.type === 'Disposal'), 'doc', 'DSP')
  const e = led({ type: 'Disposal', doc: no, itemId: row.itemId, batchNo: row.batchNo, qty: row.qty, from: 'Rejected', remarks: action }, user)
  return { err: [], state: { itemStock: S.itemStock.map((r) => (r.id === stockId ? { ...r, qty: 0 } : r)), stockLedger: [...S.stockLedger, e], audit: [...S.audit, audit(user, 'Rejected Stock', action, no, `${row.qty}`)] } }
}
export const toggleBlock = (S, stockId, user) => {
  const row = S.itemStock.find((r) => r.id === stockId)
  return { itemStock: S.itemStock.map((r) => (r.id === stockId ? { ...r, blocked: !r.blocked } : r)), audit: [...S.audit, audit(user, 'Batch Management', row.blocked ? 'Unblock' : 'Block', row.batchNo || row.id, '')] }
}
