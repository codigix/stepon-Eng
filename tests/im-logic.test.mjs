// Run:  node tests/im-logic.test.mjs
// Exercises the Item Master business rules (src/im/logic.js, src/im/perm.js) against the JSON seed data.
import fs from 'fs'
import assert from 'assert/strict'
import * as L from '../src/im/logic.js'
import { can, canEditItem } from '../src/im/perm.js'

const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/data/${n}.json`, import.meta.url)))
const keys = { itemTypes: 'im_itemTypes', categories: 'im_categories', subcategories: 'im_subcategories', services: 'im_services', uoms: 'im_uoms', brands: 'im_brands', manufacturers: 'im_manufacturers', warehouses: 'im_warehouses', attrDefs: 'im_attrDefs', mItems: 'im_items', itemServices: 'im_itemServices', itemUomConv: 'im_itemUomConv', itemSuppliers: 'im_itemSuppliers', itemSpecs: 'im_itemSpecs', itemDocs: 'im_itemDocs', itemHistory: 'im_itemHistory', itemStock: 'im_itemStock', itemTxns: 'im_itemTxns', itemSeq: 'im_itemSeq', audit: 'im_audit', vendors: 'vendors' }
let S = Object.fromEntries(Object.entries(keys).map(([k, f]) => [k, load(f)]))
const apply = (p) => { S = { ...S, ...p } }
let pass = 0
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ', name) } catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1 } }
const base = () => ({ ...L.emptyBundle(S), name: 'Test Primer X', typeId: 'RM', categoryId: S.categories.find((c) => c.name === 'Aggregate').id, baseUom: 'KG', purchaseUom: 'KG', salesUom: 'KG', issueUom: 'KG', hsn: '25051000', serviceIds: ['SV01', 'SV10'], primaryServiceId: 'SV01' })

console.log('Item codes')
t('codes are generated per type prefix and are unique', () => {
  const a = L.buildSave(S, base(), { user: 'T', action: 'Created', status: 'Draft' }); apply(a.partial)
  const b = L.buildSave(S, { ...base(), name: 'Test Primer Y' }, { user: 'T', action: 'Created', status: 'Draft' }); apply(b.partial)
  assert.match(a.code, /^RM-\d{4}$/); assert.notEqual(a.code, b.code)
  assert.equal(new Set(S.mItems.map((i) => i.code)).size, S.mItems.length)
})
t('deleted item codes are never reused', () => {
  const last = S.mItems.at(-1)
  apply(L.softDelete(S, last.id, 'T'))
  const c = L.buildSave(S, { ...base(), name: 'Test Primer Z' }, { user: 'T', action: 'Created', status: 'Draft' })
  assert.notEqual(c.code, last.code); apply(c.partial)
})
t('CON / FG / TOOL / SP / PM prefixes', () => {
  for (const [ty, p] of [['CON', 'CON-'], ['FG', 'FG-'], ['TOOL', 'TOOL-'], ['SP', 'SP-'], ['PM', 'PM-'], ['SFG', 'SFG-']]) assert.ok(L.nextCode(S, ty).startsWith(p))
})

console.log('Duplicates & validation')
t('same name + type + brand + part no is rejected', () => {
  const ex = S.mItems[0]
  const d = { ...base(), name: ex.name.toUpperCase(), typeId: ex.typeId, brandId: ex.brandId, mfrPartNo: ex.mfrPartNo }
  assert.ok(L.validateItem(S, d, true).some((e) => /Duplicate/.test(e.msg)))
})
t('draft needs only name + type', () => assert.equal(L.validateItem(S, { ...L.emptyBundle(S), name: 'Only Draft', typeId: 'RM' }, true).length, 0))
t('submission needs category, base UOM, HSN, service', () => {
  const k = L.validateItem(S, { ...L.emptyBundle(S), name: 'Bare', typeId: 'RM' }, false).map((e) => e.k)
  for (const x of ['categoryId', 'baseUom', 'hsn', 'serviceIds']) assert.ok(k.includes(x), x)
})
t('expiry-controlled category forces batch & expiry tracking', () => {
  const resin = S.categories.find((c) => c.name === 'Resin').id
  assert.ok(L.validateItem(S, { ...base(), categoryId: resin, tracking: 'Batch Tracking' }, false).some((e) => e.k === 'tracking'))
  assert.ok(!L.validateItem(S, { ...base(), categoryId: resin, tracking: 'Batch & Expiry Tracking', shelfLifeDays: 365 }, false).some((e) => e.k === 'tracking'))
})
t('stock level order: min <= reorder <= max', () => assert.ok(L.validateItem(S, { ...base(), minStock: 50, reorderLevel: 10, maxStock: 100 }, false).some((e) => e.k === 'reorderLevel')))
t('HSN must be 4-8 digits', () => assert.ok(L.validateItem(S, { ...base(), hsn: '12' }, false).some((e) => e.k === 'hsn')))
t('purchase UOM needs a conversion factor', () => assert.ok(L.validateItem(S, { ...base(), purchaseUom: 'DRUM' }, false).some((e) => e.k === 'purchaseUom')))
t('component A cannot be linked to component A', () => {
  const a = S.mItems.find((i) => i.componentType === 'Component A')
  assert.ok(L.validateItem(S, { ...base(), componentType: 'Component A', compatibleItemId: a.id, mixRatio: '1:1' }, false).some((e) => e.k === 'compatibleItemId'))
})
t('only one preferred supplier', () => assert.ok(L.validateItem(S, { ...base(), suppliers: [{ vendorId: 'V1', preferred: true }, { vendorId: 'V2', preferred: true }] }, false).some((e) => e.k === 'suppliers')))

console.log('Service mapping, UOM and specs')
t('one item maps to many services (no duplicate item)', () => {
  const r = L.buildSave(S, { ...base(), name: 'Multi Service Item', serviceIds: ['SV01', 'SV03', 'SV14'], primaryServiceId: 'SV03' }, { user: 'T', action: 'Created', status: 'Draft' }); apply(r.partial)
  assert.equal(S.itemServices.filter((x) => x.itemId === r.id).length, 3)
  assert.equal(S.mItems.filter((i) => i.name === 'Multi Service Item').length, 1)
})
t('UOM conversion to base (1 DRUM = 200 KG)', () => {
  const it = S.mItems.find((i) => i.code === 'RM-0001')
  assert.equal(L.toBase(S, it, 'DRUM', 2), 400); assert.equal(L.toBase(S, it, 'KG', 5), 5); assert.equal(L.toBase(S, it, 'BOX', 1), null)
})
t('technical specs stored in a separate table', () => {
  const b = { ...base(), name: 'Spec Item', specs: { AT001: 'Industrial', AT003: '1.2' } }
  const r = L.buildSave(S, b, { user: 'T', action: 'Created', status: 'Draft' }); apply(r.partial)
  assert.equal(S.itemSpecs.filter((x) => x.itemId === r.id).length, 2); assert.ok(!('specs' in S.mItems.find((i) => i.id === r.id)))
})

console.log('Approval workflow')
t('critical changes are detected, non-critical are not', () => {
  const a = L.bundleOf(S, S.mItems.find((i) => i.status === 'Approved').id)
  assert.deepEqual(L.diffCritical(S, a, { ...a, description: 'x', location: 'Rack Z' }), [])
  const c = L.diffCritical(S, a, { ...a, hsn: '99999999', baseUom: 'LTR' }); assert.ok(c.includes('HSN code') && c.includes('Base UOM'))
  assert.ok(L.diffCritical(S, a, { ...a, serviceIds: [...a.serviceIds, 'SV12'] }).includes('Service mapping'))
})
t('status change writes item history + audit', () => {
  const it = S.mItems.find((i) => i.status === 'Pending Approval'); const h = S.itemHistory.length, au = S.audit.length
  apply(L.statusChange(S, it.id, { status: 'Approved', user: 'T', action: 'Approved' }))
  assert.equal(S.mItems.find((i) => i.id === it.id).status, 'Approved'); assert.equal(S.itemHistory.length, h + 1); assert.equal(S.audit.length, au + 1)
})

console.log('Inventory transaction rules')
const item = (code) => S.mItems.find((i) => i.code === code)
t('only approved items can be issued', () => {
  const draft = S.mItems.find((i) => i.status === 'Draft'); assert.ok(L.planIssue(S, draft, 1, draft.baseUom).err[0].includes('only approved'))
})
t('expired batches cannot be issued', () => {
  const paint = S.mItems.find((i) => i.name.startsWith('Floor Marking Paint'))
  const sum = L.stockSummary(S, paint); assert.ok(sum.expiredQty > 0)
  const r = L.planIssue(S, paint, sum.qty, paint.baseUom)
  assert.ok(r.err.length && r.err[0].includes('expired'))
  assert.ok(!r.plan.some((p) => p.batch.expiryDate < '2026-12-19'))
})
t('FEFO picks the earliest non-expired expiry first', () => {
  const sealant = S.mItems.find((i) => i.name.startsWith('PU Joint Sealant'))
  const r = L.planIssue(S, sealant, 100, 'PCS'); assert.equal(r.err.length, 0); assert.equal(r.plan[0].batch.batchNo, 'PS-2603')
})
t('negative stock is blocked by default', () => {
  const q = S.mItems.find((i) => i.name.startsWith('Quartz')); assert.ok(L.planIssue(S, q, 999999, 'KG').err.length)
})
t('issue converts UOM and reduces stock in base UOM', () => {
  const q = S.mItems.find((i) => i.name.startsWith('Quartz')); const before = L.stockSummary(S, q).qty
  const r = L.planIssue(S, q, 2, 'BAG'); assert.equal(r.base, 50); apply(L.applyIssue(S, q, r.plan, r.base, 'T'))
  assert.equal(L.stockSummary(S, q).qty, before - 50)
})
t('Component A + Component A is incompatible; A + linked B is allowed', () => {
  const epA = item('RM-0001'), epB = item('RM-0002'), puA = item('RM-0003')
  assert.ok(L.planIssue(S, epA, 1, 'KG', puA.id).err.some((e) => e.includes('Incompatible')))
  assert.ok(L.planIssue(S, epA, 1, 'KG', epB.id).err.length === 0)
})
t('opening stock: batch + expiry required, converted to base', () => {
  const it = item('RM-0001')
  assert.ok(L.postOpening(S, it, { batchNo: '', mfgDate: '', expiryDate: '', qty: 1, uom: 'KG' }, 'T').err.length)
  const ok = L.postOpening(S, it, { batchNo: 'NEW-1', mfgDate: '2026-12-01', expiryDate: '2027-12-01', qty: 1, uom: 'DRUM' }, 'T'); assert.equal(ok.base, 200)
})
t('items with stock/transactions cannot be deleted', () => { assert.ok(L.usedByTxn(S, item('RM-0001').id)) })

console.log('Permissions')
t('role matrix', () => {
  assert.ok(can('Inventory Admin', 'delete')); assert.ok(!can('Inventory Manager', 'delete')); assert.ok(can('Inventory Manager', 'approve'))
  assert.ok(!can('Inventory Executive', 'approve')); assert.ok(!can('Management', 'create')); assert.ok(!can('QC Manager', 'purchase')); assert.ok(can('Purchase Manager', 'purchase'))
  assert.ok(canEditItem('Inventory Executive', { status: 'Draft' })); assert.ok(!canEditItem('Inventory Executive', { status: 'Approved' })); assert.ok(canEditItem('Inventory Manager', { status: 'Approved' }))
})
console.log(`\n${pass} checks passed`)
