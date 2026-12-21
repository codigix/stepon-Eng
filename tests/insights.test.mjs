// Run: node tests/insights.test.mjs — decision analytics sanity checks on the seed data
import fs from 'fs'
import assert from 'assert/strict'
import { hrmInsights, invInsights, execInsights } from '../src/insights.js'
const L = (n) => JSON.parse(fs.readFileSync(new URL(`../src/data/${n}.json`, import.meta.url)))
const map = { company: 'company', sites: 'sites', costCentres: 'costCentres', employees: 'employees', attendance: 'attendance', leaves: 'leaves', overtime: 'overtime', holidays: 'holidays', performance: 'performance', expenses: 'expenses', vendors: 'vendors', regularisations: 'regularisations', lateRequests: 'lateRequests', itemTypes: 'im_itemTypes', warehouses: 'im_warehouses', mItems: 'im_items', itemUomConv: 'im_itemUomConv', itemStock: 'im_itemStock', itemSuppliers: 'im_itemSuppliers', grns: 'st_grns', qcRecords: 'st_qcRecords', matIssues: 'st_matIssues', wastages: 'st_wastages', adjustments: 'st_adjustments', stockLedger: 'st_stockLedger' }
const S = Object.fromEntries(Object.entries(map).map(([k, f]) => [k, L(f)]))
let n = 0
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name) } catch (e) { console.error('  FAIL', name, '\n      ', e.stack.split('\n').slice(0, 3).join('\n')); process.exitCode = 1 } }
const h = hrmInsights(S), i = invInsights(S), e = execInsights(S)
t('HRM: KPIs are finite numbers', () => { for (const k of ['attNow', 'attPrev', 'netPrev', 'projNet', 'otPct', 'bonusPool', 'avgRating', 'eLiability']) assert.ok(Number.isFinite(h[k]), k); assert.ok(h.projNet > 0 && h.trend.length > 5) })
t('HRM: decisions ranked high to low severity, each with an action link', () => { const w = { high: 3, med: 2, low: 1 }; for (let k = 1; k < h.decisions.length; k++) assert.ok(w[h.decisions[k - 1].sev] >= w[h.decisions[k].sev]); h.decisions.forEach((d) => assert.ok(d.to && d.title && d.action)) })
t('Inventory: stock value uses price per base UOM', () => { const r = i.rows.find((x) => x.item.id === 'MI001'); assert.equal(r.value, Math.round(r.wh * r.item.purchasePrice)); assert.ok(i.stockValue > 0) })
t('Inventory: reorder list only has low approved items with positive purchase qty', () => { i.reorder.forEach((x) => assert.ok(x.r.low && x.qty > 0 && x.value > 0)) })
t('Inventory: expired batches are really expired', () => { assert.ok(i.expiredValue >= 0); assert.ok(i.expired.every((r) => r.expiryDate < '2026-12-19')) })
t('Inventory: ABC classes cover all valued items and sum to stock value', () => { assert.equal(i.abcSum.reduce((s, x) => s + x.items, 0), i.abc.length); assert.ok(Math.abs(i.abcSum.reduce((s, x) => s + x.value, 0) - i.stockValue) < 1) })
t('Executive: merges both decision lists; cost-centre totals add up', () => { assert.equal(e.decisions.length, h.decisions.length + i.decisions.length); e.costCentres.forEach((c) => assert.equal(c.total, c.material + c.expenses + c.ot)); assert.equal(e.outlook.length, 6) })
console.log(`\n${n} checks passed`)
console.log('top decisions:', e.decisions.slice(0, 5).map((d) => `[${d.sev}] ${d.title}`).join('\n  '))
