// Document I/O: read Excel / CSV / PDF into structured data, and write Excel / CSV / PDF.
import * as XLSX from 'xlsx'

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const matchKey = (label, fields) => {
  const n = norm(label)
  if (!n) return null
  return fields.find((f) => [f.key, f.label, ...(f.aliases || [])].some((a) => norm(a) === n))?.key || null
}

/* ---------- reading ---------- */
async function pdfToAoa(buf) {
  let pdfjs
  if (typeof window === 'undefined') pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') // node (tests): worker supplied via globalThis.pdfjsWorker
  else { pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
  const aoa = []
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items.filter((i) => i.str.trim())
    const rows = []
    items.forEach((i) => { const y = Math.round(i.transform[5]); const r = rows.find((x) => Math.abs(x.y - y) <= 3); r ? r.it.push(i) : rows.push({ y, it: [i] }) })
    rows.sort((a, b) => b.y - a.y).forEach((r) => {
      const cells = []; let end = null
      r.it.sort((a, b) => a.transform[4] - b.transform[4]).forEach((i) => {
        const x = i.transform[4]
        if (end !== null && x - end < 6 && cells.length) cells[cells.length - 1] += (x - end > 1 ? ' ' : '') + i.str.trim()
        else cells.push(i.str.trim())
        end = x + i.width
      })
      aoa.push(cells)
    })
  }
  return aoa
}

export async function fileToAoa(file) {
  const buf = await file.arrayBuffer()
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return pdfToAoa(buf)
  const wb = /\.csv$/i.test(file.name) ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string' }) : XLSX.read(buf, { cellDates: false })
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false })
}

/** Turn a grid of cells into { header:{key:value}, lines:[{key:value}] } using the spec's field aliases. */
export function extract(aoa, spec) {
  const H = spec.header || [], Ls = spec.lines || []
  const need = Math.min(2, Ls.length)
  let hi = -1, map = null
  if (need) for (let i = 0; i < aoa.length; i++) {
    const m = aoa[i].map((c) => matchKey(c, Ls))
    if (m.filter(Boolean).length >= need) { hi = i; map = m; break }
  }
  const header = {}
  const top = hi < 0 ? aoa : aoa.slice(0, hi)
  top.forEach((row) => row.forEach((cell, j) => {
    const c = String(cell).trim(); if (!c) return
    let k = matchKey(c, H)
    if (k && !header[k]) { const nxt = row.slice(j + 1).find((x) => String(x).trim()); if (nxt !== undefined) header[k] = String(nxt).trim(); return }
    const ix = c.indexOf(':')
    if (ix > 0) { k = matchKey(c.slice(0, ix), H); const v = c.slice(ix + 1).trim(); if (k && v && !header[k]) header[k] = v }
  }))
  const lines = []
  if (hi >= 0) for (let i = hi + 1; i < aoa.length; i++) {
    const o = {}
    aoa[i].forEach((c, j) => { if (map[j] && String(c).trim() !== '') o[map[j]] = String(c).trim() })
    if (Object.keys(o).length) lines.push(o)
  }
  return { header, lines }
}

/** normalise common value shapes */
export const toNum = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0 }
export function toDate(v) {
  const s = String(v ?? '').trim(); if (!s) return ''
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = new Date(s); return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10)
}

/* ---------- writing ---------- */
let logoCache
async function logoData() {
  if (logoCache !== undefined) return logoCache
  try { const b = await (await fetch('/logo.png')).blob(); logoCache = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b) }) } catch { logoCache = null }
  return logoCache
}
const pt = (x) => String(x ?? '').replace(/₹/g, 'Rs. ')
const LOGO_W = 120, LOGO_H = 32 // 300x79 source, keeps aspect
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) }

export async function exportTable(fmt, name, headers, rows, title) {
  const file = String(name || 'export').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'export'
  if (fmt === 'pdf') {
    const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default
    const d = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
    const lg = await logoData(); if (lg) d.addImage(lg, 'PNG', 40, 22, LOGO_W, LOGO_H)
    d.setFontSize(13); d.text(title || file, 40, 72); d.setFontSize(8); d.text(`StepOn Engineers Pvt. Ltd. · generated ${new Date().toLocaleString()}`, 40, 85)
    autoTable(d, { startY: 96, head: [headers], body: rows.map((r) => r.map(pt)), styles: { fontSize: 8 }, headStyles: { fillColor: [102, 88, 221] } })
    d.save(`${file}.pdf`); return
  }
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
  ws['!cols'] = headers.map((h, i) => ({ wch: Math.min(40, Math.max(String(h).length, ...rows.slice(0, 50).map((r) => String(r[i] ?? '').length)) + 2) }))
  if (fmt === 'csv') return save(new Blob([XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv' }), `${file}.csv`)
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Data'); XLSX.writeFile(wb, `${file}.xlsx`)
}

/** printable single document (GRN, issue slip, PO …): meta = [[label, value]], table = { headers, rows } */
export async function documentPdf(title, meta, headers, rows, filename, footer = []) {
  const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: headers.length > 6 ? 'landscape' : 'portrait' })
  const lg = await logoData(); if (lg) d.addImage(lg, 'PNG', 40, 24, LOGO_W + 20, Math.round((LOGO_W + 20) * 79 / 300)); else { d.setFontSize(16); d.text('StepOn Engineers Pvt. Ltd.', 40, 42) }
  d.setFontSize(12); d.text(title, 40, 78)
  d.setFontSize(9); let y = 100
  meta.forEach(([k, v], i) => { d.text(pt(`${k}: ${v ?? ''}`), 40 + (i % 2) * 260, y + Math.floor(i / 2) * 14) })
  y += Math.ceil(meta.length / 2) * 14 + 8
  autoTable(d, { startY: y, head: [headers], body: rows.map((r) => r.map(pt)), styles: { fontSize: 8.5 }, headStyles: { fillColor: [102, 88, 221] } })
  let fy = d.lastAutoTable.finalY + 24
  footer.forEach((t) => { if (t.img) { try { d.addImage(t.img, 'PNG', 40, fy, 110, 40) } catch { /* ignore bad image */ } fy += 46 } else { d.text(t, 40, fy); fy += 14 } })
  d.save(`${filename}.pdf`)
}

/** Excel template for an import spec: header block (key/value), a blank row, then the table header + sample rows */
export function downloadTemplate(spec) {
  const aoa = []
  ;(spec.header || []).forEach((f) => aoa.push([f.label, spec.sample?.header?.[f.key] ?? '']))
  if (aoa.length) aoa.push([])
  aoa.push((spec.lines || []).map((f) => f.label))
  ;(spec.sample?.lines || []).forEach((l) => aoa.push((spec.lines || []).map((f) => l[f.key] ?? '')))
  const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Template')
  XLSX.writeFile(wb, `${spec.file || 'import'}-template.xlsx`)
}

/** Payslip PDF in the company payslip layout: letterhead, employee block, attendance summary, earnings/deductions, net pay */
export async function payslipPdf(x) {
  const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default
  const d = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = d.internal.pageSize.getWidth(), M = 40
  const lg = await logoData()
  if (lg) d.addImage(lg, 'PNG', M, 30, 150, Math.round(150 * 79 / 300))
  d.setFontSize(9); d.setTextColor(85)
  d.text(pt(x.company.address), W - M, 44, { align: 'right', maxWidth: 260 }); d.text(pt(x.company.phone), W - M, 58, { align: 'right' })
  d.setFontSize(10); d.text(`${x.company.name} · Payslip for ${x.monthLabel}`, M, 104)
  d.setDrawColor(102, 88, 221); d.setLineWidth(3); d.line(M, 114, W - M, 114)
  const grid = { theme: 'grid', styles: { fontSize: 9, cellPadding: 6, lineColor: [221, 227, 239], lineWidth: 0.6, textColor: 30 }, headStyles: { fillColor: [241, 243, 250], textColor: 30, fontStyle: 'bold' }, margin: { left: M, right: M } }
  autoTable(d, { ...grid, startY: 128, body: x.employee.map((r) => r.map(pt)), columnStyles: { 0: { fontStyle: 'bold', cellWidth: 95 }, 2: { fontStyle: 'bold', cellWidth: 70 } } })
  autoTable(d, { ...grid, startY: d.lastAutoTable.finalY + 12, head: [['Attendance summary', 'Days', 'Other', 'Value']], body: x.attendance.map((r) => r.map(pt)), didParseCell: (h) => { if (h.section === 'body' && h.row.index === x.attendance.length - 1 && [2, 3].includes(h.column.index)) h.cell.styles.fontStyle = 'bold' } })
  autoTable(d, { ...grid, startY: d.lastAutoTable.finalY + 12, head: [['Earnings', 'Amount', 'Deductions', 'Amount']], body: x.money.map((r) => r.map(pt)), columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } }, headStyles: { ...grid.headStyles, halign: 'left' }, didParseCell: (h) => { if (h.section === 'head' && [1, 3].includes(h.column.index)) h.cell.styles.halign = 'right'; if (h.section === 'body' && h.row.index === x.money.length - 1) h.cell.styles.fontStyle = 'bold' } })
  const y = d.lastAutoTable.finalY + 18
  d.setFillColor(27, 42, 74); d.roundedRect(M, y, W - 2 * M, 38, 6, 6, 'F')
  d.setTextColor(255); d.setFontSize(12); d.text('Net pay', M + 16, y + 24); d.setFontSize(14); d.text(pt(x.net), W - M - 16, y + 25, { align: 'right' })
  d.setTextColor(120); d.setFontSize(8); d.text(`This is a system-generated payslip.${x.partial ? ' Month in progress, figures are provisional.' : ''}`, M, y + 60)
  d.save(`${x.file}.pdf`)
}
