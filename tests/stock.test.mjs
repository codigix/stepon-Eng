// Run: node tests/stock.test.mjs  — stock flow engine (src/im/stock.js) on the JSON seed
import fs from 'fs'
import assert from 'assert/strict'
import * as K from '../src/im/stock.js'

const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/data/${n}.json`, import.meta.url)))
const m = { itemTypes: 'im_itemTypes', categories: 'im_categories', warehouses: 'im_warehouses', mItems: 'im_items', itemUomConv: 'im_itemUomConv', itemStock: 'im_itemStock', itemTxns: 'im_itemTxns', audit: 'im_audit', vendors: 'vendors', grns: 'st_grns', qcRecords: 'st_qcRecords', matIssues: 'st_matIssues', matReturns: 'st_matReturns', consumptions: 'st_consumptions', wastages: 'st_wastages', transfers: 'st_transfers', adjustments: 'st_adjustments', stockLedger: 'st_stockLedger', costCentres: 'costCentres' }
let S = Object.fromEntries(Object.entries(m).map(([k, f]) => [k, load(f)]))
const ok = (r) => { assert.deepEqual(r.err, [], JSON.stringify(r.err)); S = { ...S, ...r.state }; return r }
let n = 0
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name) } catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1 } }
const sum = (id, b) => K.r4(S.itemStock.filter((r) => r.itemId === id && K.bucketOf(r) === b).reduce((t, r) => t + r.qty, 0))
const total = (id) => K.r4(['Warehouse', 'Quarantine', 'Rejected'].reduce((t, b) => t + sum(id, b), 0) + K.onSite(S, id))
const qcItem = S.mItems.find((i) => i.status === 'Approved' && i.qcRequired && i.baseUom)
const plain = S.mItems.find((i) => i.status === 'Approved' && !i.qcRequired && S.itemStock.some((r) => r.itemId === i.id && K.bucketOf(r) === 'Warehouse' && r.qty > 20 && !(r.expiryDate && r.expiryDate < '2026-12-19')))
const grn = (it, extra = {}) => ({ date: '2026-12-19', vendorId: S.vendors[0].id, billNo: 'T-' + Math.random().toString(36).slice(2, 7), warehouseId: 'W1', lines: [{ itemId: it.id, qty: 10, uom: it.baseUom, batchNo: 'TB1', mfgDate: '2026-11-01', expiryDate: '2028-01-01', rate: 5, ...extra }] })

console.log('Inward -> QC')
t('QC-required item goes to Quarantine with pending inspection', () => {
  const before = sum(qcItem.id, 'Quarantine')
  const r = ok(K.postGrn(S, grn(qcItem), 'T'))
  assert.equal(sum(qcItem.id, 'Quarantine'), before + 10)
  assert.equal(S.qcRecords.at(-1).holdQty, 10); assert.equal(r.doc.status, 'Pending QC')
})
t('duplicate supplier bill is rejected', () => {
  const g = S.grns[0]; assert.ok(K.postGrn(S, { ...grn(qcItem), vendorId: g.vendorId, billNo: g.billNo }, 'T').err.length)
})
t('partial inspection: accept 6, reject 2, 2 stay on hold', () => {
  const q = S.qcRecords.at(-1)
  assert.ok(K.inspect(S, q.id, { accepted: 3, rejected: 1, inspector: '', remarks: 'x' }, 'T').err.length, 'inspector needed')
  assert.ok(K.inspect(S, q.id, { accepted: 3, rejected: 1, inspector: 'Q', remarks: '' }, 'T').err.length, 'remarks needed on reject')
  const w = sum(qcItem.id, 'Warehouse'), rj = sum(qcItem.id, 'Rejected')
  ok(K.inspect(S, q.id, { accepted: 6, rejected: 2, inspector: 'Q', remarks: 'damaged' }, 'T'))
  assert.equal(sum(qcItem.id, 'Warehouse'), w + 6); assert.equal(sum(qcItem.id, 'Rejected'), rj + 2)
  assert.equal(S.qcRecords.find((x) => x.id === q.id).holdQty, 2)
  assert.ok(K.inspect(S, q.id, { accepted: 3, rejected: 0, inspector: 'Q' }, 'T').err.length, 'cannot exceed hold')
})
console.log('Issue / return / consumption / wastage')
let slip
t('issue deducts warehouse stock and ledger records it', () => {
  const w = sum(plain.id, 'Warehouse'), L0 = S.stockLedger.length
  const r = ok(K.issueMaterial(S, { date: '2026-12-19', warehouseId: S.itemStock.find((x) => x.itemId === plain.id && x.qty > 20).warehouseId, costCentreId: S.costCentres[0].id, issuedTo: 'E01', authorisedBy: 'A', signature: 'sig', lines: [{ itemId: plain.id, qty: 10, uom: plain.baseUom }] }, 'T'))
  slip = r.doc
  assert.equal(sum(plain.id, 'Warehouse'), K.r4(w - 10)); assert.ok(S.stockLedger.length > L0); assert.equal(K.onSite(S, plain.id) >= 10, true)
})
t('issue needs signature and authorised name', () => {
  assert.ok(K.issueMaterial(S, { date: 'd', warehouseId: 'W1', costCentreId: 'x', issuedTo: 'E01', authorisedBy: '', signature: null, lines: [{ itemId: plain.id, qty: 1, uom: plain.baseUom }] }, 'T').err.length >= 2)
})
t('stock is conserved: consume 4, waste 1, return 3 -> return goes to Quarantine first', () => {
  const T0 = total(plain.id), line = slip.lines[0]
  const f = (q) => ({ date: '2026-12-19', issueId: slip.id, lineId: line.id, qty: q, uom: plain.baseUom })
  ok(K.postConsumption(S, f(4), 'T'))
  ok(K.postWastage(S, { ...f(1), source: 'Issued', reason: 'Spillage' }, 'T'))
  const q0 = sum(plain.id, 'Quarantine')
  ok(K.postReturn(S, { ...f(3), reason: 'Not needed', condition: 'Good' }, 'T'))
  assert.equal(sum(plain.id, 'Quarantine'), K.r4(q0 + 3))
  assert.equal(K.lineOpen(S.matIssues.find((s) => s.id === slip.id).lines[0]), 2)
  assert.equal(total(plain.id), K.r4(T0 - 5), 'consumed + wasted left the system, return stayed')
  assert.ok(K.postConsumption(S, f(3), 'T').err.length, 'cannot consume more than outstanding')
})
t('return inspection moves accepted qty back to warehouse', () => {
  const q = S.qcRecords.at(-1); const w = sum(plain.id, 'Warehouse')
  ok(K.inspect(S, q.id, { accepted: 3, rejected: 0, inspector: 'Q' }, 'T'))
  assert.equal(sum(plain.id, 'Warehouse'), K.r4(w + 3)); assert.equal(S.matReturns.at(-1).status, 'Inspected')
})
console.log('Transfer / adjustment / ledger')
t('transfer moves stock between warehouses; same-warehouse blocked', () => {
  const row = S.itemStock.find((r) => r.itemId === plain.id && K.bucketOf(r) === 'Warehouse' && r.qty > 5 && !(r.expiryDate && r.expiryDate < '2026-12-19'))
  const to = S.warehouses.find((w) => w.id !== row.warehouseId).id
  assert.ok(K.postTransfer(S, { date: 'd', fromWh: row.warehouseId, toWh: row.warehouseId, lines: [{ itemId: plain.id, qty: 1, uom: plain.baseUom }] }, 'T').err.length)
  const tot = sum(plain.id, 'Warehouse')
  ok(K.postTransfer(S, { date: '2026-12-19', fromWh: row.warehouseId, toWh: to, lines: [{ itemId: plain.id, qty: 5, uom: plain.baseUom }] }, 'T'))
  assert.equal(sum(plain.id, 'Warehouse'), tot)
  assert.ok(S.itemStock.some((r) => r.itemId === plain.id && r.warehouseId === to && K.bucketOf(r) === 'Warehouse'))
})
t('adjustment: small applies directly, >10% waits for approval', () => {
  const row = S.itemStock.find((r) => r.itemId === plain.id && K.bucketOf(r) === 'Warehouse' && r.qty >= 20)
  const a = ok(K.postAdjustment(S, { date: '2026-12-19', stockId: row.id, physical: K.r4(row.qty - row.qty * 0.05), uom: plain.baseUom, reason: 'Counting error' }, 'T'))
  assert.equal(a.doc.status, 'Applied')
  const row2 = S.itemStock.find((r) => r.id === row.id)
  const b = ok(K.postAdjustment(S, { date: '2026-12-19', stockId: row.id, physical: K.r4(row2.qty / 2), uom: plain.baseUom, reason: 'Physical count difference' }, 'T'))
  assert.equal(b.doc.status, 'Pending Approval'); assert.equal(S.itemStock.find((r) => r.id === row.id).qty, row2.qty)
  ok(K.decideAdjustment(S, b.doc.id, true, 'M')); assert.equal(S.itemStock.find((r) => r.id === row.id).qty, K.r4(row2.qty / 2))
})
t('ledger: every posted document has an entry; running balance helper works', () => {
  for (const type of ['Inward', 'QC Accept', 'QC Reject', 'Issue', 'Return', 'Consumption', 'Wastage', 'Transfer', 'Adjustment']) assert.ok(S.stockLedger.some((e) => e.type === type), type)
  assert.equal(K.whDelta({ to: 'Warehouse', whTo: 'W1', qty: 5 }, 'W1'), 5); assert.equal(K.whDelta({ from: 'Warehouse', whFrom: 'W1', qty: 5 }, 'W2'), 0)
})
t('rejected stock disposal clears it and logs', () => {
  const r = S.itemStock.find((x) => K.bucketOf(x) === 'Rejected' && x.qty > 0)
  ok({ err: [], state: K.disposeRejected(S, r.id, 'Scrap', 'T').state }); assert.equal(S.itemStock.find((x) => x.id === r.id).qty, 0)
  assert.equal(S.stockLedger.at(-1).type, 'Disposal')
})
console.log(`\n${n} checks passed`)
