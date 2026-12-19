// Import specs: which columns / labels each form can read from an uploaded Excel / CSV / PDF.
import { toDate, toNum } from './docio'

const n = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const same = (a, b) => n(a) && n(a) === n(b)
const F = (key, label, aliases = []) => ({ key, label, aliases })
const findName = (arr, v, extra = []) => { if (!v) return null; const t = (x) => [x.name, x.code, ...extra.map((k) => x[k])]; return arr.find((x) => t(x).some((a) => same(a, v))) || (n(v).length > 3 ? arr.find((x) => t(x).some((a) => n(a).includes(n(v)) || n(v).includes(n(a)) && n(a).length > 3)) : null) || null }

export const ITEM_COLS = [F('item', 'Item', ['Item Code', 'Item Name', 'Code', 'Description', 'Material', 'Particulars', 'Product', 'Item Description']), F('qty', 'Quantity', ['Qty', 'Quantity Received', 'Order Qty', 'Ordered Qty']), F('uom', 'UOM', ['Unit', 'Unit of Measure'])]
const itemOf = (S, v) => { const q = n(v); if (!q) return null; return S.mItems.find((i) => !i.deleted && (n(i.code) === q || n(i.name) === q)) || S.mItems.find((i) => !i.deleted && n(i.name).includes(q) && q.length > 4) }
const uomOk = (S, it, u) => { const x = String(u || '').trim(); if (!x) return it.baseUom; const all = [it.baseUom, ...S.itemUomConv.filter((c) => c.itemId === it.id).map((c) => c.uom)]; return all.find((a) => same(a, x)) || null }

/* ---- Goods receipt: PO / supplier bill ---- */
export const grnSpec = (S) => ({
  title: 'Import from PO / supplier bill', file: 'grn',
  header: [F('vendor', 'Supplier', ['Vendor', 'Vendor Name', 'Supplier Name', 'Party', 'Bill From']), F('gst', 'GSTIN', ['GST', 'GST No', 'GSTIN/UIN']), F('billNo', 'Bill No', ['Invoice No', 'Bill Number', 'Invoice Number', 'Challan No', 'PO No', 'PO Number', 'Invoice #']), F('date', 'Date', ['Bill Date', 'Invoice Date', 'PO Date', 'Receipt Date']), F('warehouse', 'Warehouse', ['Store', 'Deliver To', 'Ship To']), F('remarks', 'Remarks', ['Notes'])],
  lines: [F('item', 'Item', ['Item Code', 'Item Name', 'Code', 'Description', 'Material', 'Particulars', 'Item Description']), F('qty', 'Qty', ['Quantity', 'Quantity Received', 'Order Qty']), F('uom', 'UOM', ['Unit']), F('batchNo', 'Batch No', ['Batch', 'Lot No', 'Batch Number']), F('mfgDate', 'Mfg Date', ['Manufacturing Date', 'MFG']), F('expiryDate', 'Expiry Date', ['Expiry', 'Exp Date', 'EXP']), F('rate', 'Rate', ['Unit Price', 'Price', 'Unit Rate'])],
  sample: { header: { vendor: 'Sika India Pvt Ltd', billNo: 'INV-2045', date: '2026-12-19', warehouse: 'Chakan Main Store' }, lines: [{ item: 'Epoxy Primer', qty: 20, uom: 'LTR', batchNo: 'B-101', mfgDate: '2026-11-01', expiryDate: '2027-11-01', rate: 450 }] },
  review: ({ header, lines }) => {
    const v = findName(S.vendors, header.vendor, ['gst']) || (header.gst && S.vendors.find((x) => same(x.gst, header.gst)))
    const w = findName(S.warehouses, header.warehouse)
    const notes = []
    if (header.vendor && !v) notes.push(`Supplier "${header.vendor}" is not in the vendor list. It will be added automatically when you fill the form.`)
    const out = lines.map((l) => {
      const it = itemOf(S, l.item); const err = []
      if (!it) err.push('Item not found in Item Master')
      else { if (it.status !== 'Approved') err.push(`Item is ${it.status}`); if (!uomOk(S, it, l.uom)) err.push('UOM has no conversion') }
      if (!(toNum(l.qty) > 0)) err.push('Quantity missing')
      return { ...l, itemId: it?.id || '', itemLabel: it ? it.name : '', uomR: it ? uomOk(S, it, l.uom) : '', err }
    })
    return { header: { ...header, vendorId: v?.id || '', warehouseId: w?.id || '' }, shown: { vendor: v ? v.name : `${header.vendor} (new)`, warehouse: w?.name || header.warehouse }, lines: out, notes, newVendor: !v && header.vendor ? { name: header.vendor, gst: header.gst || '' } : null }
  },
  toForm: (res) => ({ billNo: res.header.billNo || '', date: toDate(res.header.date) || undefined, remarks: res.header.remarks || '', ...(res.header.warehouseId ? { warehouseId: res.header.warehouseId } : {}),
    lines: res.lines.filter((l) => !l.err.length).map((l) => ({ itemId: l.itemId, qty: toNum(l.qty), uom: l.uomR, batchNo: l.batchNo || '', mfgDate: toDate(l.mfgDate), expiryDate: toDate(l.expiryDate), rate: l.rate ? toNum(l.rate) : (S.mItems.find((i) => i.id === l.itemId)?.purchasePrice || '') })) }),
})

/* ---- plain item lines (issue / transfer) ---- */
export const linesSpec = (S, title, file, header = [], mapHeader = () => ({})) => ({
  title, file, header, lines: ITEM_COLS,
  sample: { header: {}, lines: [{ item: 'Epoxy Primer', qty: 5, uom: 'LTR' }] },
  review: ({ header: h, lines }) => ({
    header: { ...h, ...mapHeader(h) },
    lines: lines.map((l) => { const it = itemOf(S, l.item); const err = []; if (!it) err.push('Item not found'); else if (it.status !== 'Approved') err.push(`Item is ${it.status}`); else if (!uomOk(S, it, l.uom)) err.push('UOM has no conversion'); if (!(toNum(l.qty) > 0)) err.push('Quantity missing'); return { ...l, itemId: it?.id || '', uomR: it ? uomOk(S, it, l.uom) : '', err } }), notes: [],
  }),
  toLines: (res) => res.lines.filter((l) => !l.err.length).map((l) => ({ itemId: l.itemId, qty: toNum(l.qty), uom: l.uomR, stockId: '' })),
})

/* ---- vendors ---- */
export const vendorSpec = (S) => ({
  title: 'Import vendors', file: 'vendors', header: [],
  lines: [F('name', 'Vendor Name', ['Supplier', 'Supplier Name', 'Name', 'Party']), F('gst', 'GSTIN', ['GST', 'GST No']), F('phone', 'Phone', ['Mobile', 'Contact No']), F('email', 'Email', ['E-mail']), F('contact', 'Contact Person', ['Contact']), F('address', 'Address', ['City'])],
  sample: { header: {}, lines: [{ name: 'Fosroc Chemicals', gst: '27AAACF1234A1Z5', phone: '9822000000', email: 'sales@fosroc.example', contact: 'A. Kulkarni', address: 'Pune' }] },
  review: ({ lines }) => {
    const seen = new Set()
    return { header: {}, notes: [], lines: lines.map((l) => { const err = []; if (!l.name) err.push('Name missing'); const k = n(l.name); if (S.vendors.some((v) => n(v.name) === k || (l.gst && same(v.gst, l.gst))) || seen.has(k)) err.push('Already exists'); seen.add(k); return { ...l, err } }) }
  },
})

/* ---- employees ---- */
export const employeeSpec = (S) => ({
  title: 'Import employees', file: 'employees', header: [],
  lines: [F('name', 'Name', ['Employee Name', 'Full Name']), F('designation', 'Designation', ['Position', 'Title']), F('role', 'Role', ['Access Role']), F('site', 'Site', ['Work Site', 'Location']), F('phone', 'Phone', ['Mobile']), F('email', 'Email'), F('doj', 'Date of Joining', ['DOJ', 'Joining Date']), F('basic', 'Basic Salary', ['Basic']), F('hra', 'HRA'), F('allowance', 'Allowance'), F('pan', 'PAN'), F('aadhar', 'Aadhar', ['Aadhaar', 'Aadhar No']), F('bank', 'Bank Name', ['Bank']), F('account', 'Account No', ['Account Number', 'A/C No']), F('ifsc', 'IFSC')],
  sample: { header: {}, lines: [{ name: 'Sunil Jadhav', designation: 'Welder', role: 'Employee', site: 'Chakan Plant', phone: '9822011111', email: 'sunil@example.com', doj: '2026-12-01', basic: 18000, hra: 7200, allowance: 1500, pan: 'ABCDE1234F', aadhar: '123412341234', bank: 'State Bank of India', account: '12345678901', ifsc: 'SBIN0001234' }] },
  review: ({ lines }) => {
    const roles = [...new Set(['Employee', 'Supervisor', 'Management', ...S.employees.map((e) => e.role)])]
    return { header: {}, notes: [], lines: lines.map((l) => {
      const err = []; if (!l.name) err.push('Name missing'); if (!l.designation) err.push('Designation missing'); if (!(toNum(l.basic) > 0)) err.push('Basic salary missing')
      if (l.role && !roles.find((r) => same(r, l.role))) err.push(`Unknown role "${l.role}"`)
      if (S.employees.some((e) => (l.email && same(e.email, l.email)) || (l.pan && same(e.pan, l.pan)) || same(e.name, l.name))) err.push('Already exists')
      return { ...l, err }
    }) }
  },
  toEmployee: (S2, l) => ({ name: l.name, designation: l.designation, role: [...new Set(['Employee', 'Supervisor', 'Management', ...S2.employees.map((e) => e.role)])].find((r) => same(r, l.role)) || 'Employee', siteId: findName(S2.sites, l.site)?.id || S2.sites[0]?.id, phone: l.phone || '', email: l.email || '', address: '', dateOfJoining: toDate(l.doj) || '2026-12-19', status: 'Active', basic: toNum(l.basic), hra: toNum(l.hra), allowance: toNum(l.allowance), pan: l.pan || '', aadhar: l.aadhar || '', panDoc: null, aadharDoc: null, supervisorId: '', bank: { name: l.bank || '', account: l.account || '', ifsc: l.ifsc || '', holder: l.name } }),
})

/* ---- expenses ---- */
export const expenseSpec = (S) => ({
  title: 'Import expenses / bills', file: 'expenses',
  header: [],
  lines: [F('date', 'Date', ['Bill Date', 'Expense Date']), F('emp', 'Employee', ['Spent By', 'Employee Name']), F('category', 'Category', ['Expense Type', 'Head']), F('amount', 'Amount', ['Total', 'Bill Amount', 'Amount (INR)']), F('cc', 'Cost Centre', ['Cost Center', 'Project']), F('description', 'Description', ['Particulars', 'Details', 'Narration'])],
  sample: { header: {}, lines: [{ date: '2026-12-18', emp: 'Amit Shinde', category: 'Travel', amount: 1200, cc: 'Chakan Plant', description: 'Tempo hire' }] },
  review: ({ lines }) => ({ header: {}, notes: [], lines: lines.map((l) => {
    const err = []; const e = findName(S.employees, l.emp); const c = findName(S.costCentres, l.cc)
    if (!(toNum(l.amount) > 0)) err.push('Amount missing'); if (!e) err.push('Employee not found'); if (!l.description) err.push('Description missing'); if (l.cc && !c) err.push('Cost centre not found')
    return { ...l, empId: e?.id || '', ccId: c?.id || S.costCentres[0]?.id, err }
  }) }),
})
