// Run: node tests/import.test.mjs — reads Excel / CSV / PDF into the GRN & vendor import specs.
import fs from 'fs'
import assert from 'assert/strict'
import * as XLSX from 'xlsx'
import { createServer } from 'vite'
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
globalThis.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
const io = await vite.ssrLoadModule('/src/docio.js')
const sp = await vite.ssrLoadModule('/src/importSpecs.js')
const load = (n) => JSON.parse(fs.readFileSync(`src/data/${n}.json`))
const S = { vendors: load('vendors'), warehouses: load('im_warehouses'), mItems: load('im_items'), itemUomConv: load('im_itemUomConv'), employees: load('employees'), costCentres: load('costCentres'), sites: load('sites') }
const item = S.mItems.find((i) => i.status === 'Approved')
const spec = sp.grnSpec(S)
let n = 0
const t = async (name, fn) => { try { await fn(); n++; console.log('  ok  ', name) } catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1 } }
const aoa = [['Vendor', S.vendors[0].name], ['Invoice No', 'INV-77'], ['Bill Date', '19/12/2026'], [], ['Item Code', 'Qty', 'Unit', 'Batch', 'Unit Price'], [item.code, '12', item.baseUom, 'B9', '₹1,250.50'], ['NOPE-1', '3', 'KG', '', '']]
const check = (r) => { assert.equal(r.header.vendorId, S.vendors[0].id); assert.equal(r.header.billNo, 'INV-77'); assert.equal(r.lines.length, 2); assert.equal(r.lines[0].err.length, 0); assert.equal(r.lines[0].itemId, item.id); assert.ok(r.lines[1].err.length); assert.equal(io.toNum(r.lines[0].rate), 1250.5); assert.equal(io.toDate(r.header.date), '2026-12-19') }
await t('Excel PO/bill layout: header block + item table with unmatched row flagged', async () => {
  const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S')
  const f = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'po.xlsx')
  check(spec.review(io.extract(await io.fileToAoa(f), spec)))
})
await t('CSV works the same', async () => {
  const f = new File([XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(aoa))], 'po.csv')
  check(spec.review(io.extract(await io.fileToAoa(f), spec)))
})
await t('PDF (text) is read into header + lines', async () => {
  const { jsPDF } = await import('jspdf'); const d = new jsPDF()
  d.text(`Vendor: ${S.vendors[0].name}`, 20, 20); d.text('Invoice No: INV-77', 20, 28); d.text('Bill Date: 19/12/2026', 20, 36)
  const xs = [20, 60, 80, 100, 130]
  aoa[4].forEach((c, i) => d.text(String(c), xs[i], 55)); aoa[5].forEach((c, i) => d.text(String(c).replace('₹', ''), xs[i], 63)); aoa[6].forEach((c, i) => c && d.text(String(c), xs[i], 71))
  const f = new File([d.output('arraybuffer')], 'po.pdf', { type: 'application/pdf' })
  const r = spec.review(io.extract(await io.fileToAoa(f), spec))
  assert.equal(r.header.billNo, 'INV-77'); assert.equal(r.lines[0].itemId, item.id); assert.equal(io.toNum(r.lines[0].rate), 1250.5)
})
await t('vendor + employee + expense specs validate rows', () => {
  const v = sp.vendorSpec(S).review({ lines: [{ name: S.vendors[0].name }, { name: 'Brand New Co' }, { gst: 'x' }] }).lines
  assert.ok(v[0].err.includes('Already exists')); assert.equal(v[1].err.length, 0); assert.ok(v[2].err.includes('Name missing'))
  const e = sp.employeeSpec(S).review({ lines: [{ name: 'New Person', designation: 'Fitter', basic: '15000' }, { name: 'X' }] }).lines
  assert.equal(e[0].err.length, 0); assert.ok(e[1].err.length)
  const x = sp.expenseSpec(S).review({ lines: [{ emp: S.employees[1].name, amount: '500', description: 'd' }, { amount: '5' }] }).lines
  assert.equal(x[0].err.length, 0); assert.ok(x[1].err.length)
})
console.log(`\n${n} checks passed`); await vite.close()
