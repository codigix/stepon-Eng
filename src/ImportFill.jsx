import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, FileText, UploadCloud } from 'lucide-react'
import { Badge, Modal } from './ui'
import { downloadTemplate, extract, fileToAoa } from './docio'

/**
 * Upload an Excel / CSV / PDF and pull its details into a form.
 * spec: { title, file, header:[{key,label,aliases}], lines:[{key,label,aliases}], sample, review(parsed) -> { header, lines, notes } }
 * `review` resolves names to ids (vendor, item…) and attaches `err` arrays to rows. onApply receives the reviewed data.
 */
export default function ImportFill({ spec, onApply, onClose, applyLabel = 'Fill form' }) {
  const ref = useRef()
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const read = async (f) => {
    if (!f) return
    setBusy(true); setMsg(''); setRes(null)
    try {
      const parsed = extract(await fileToAoa(f), spec)
      if (!Object.keys(parsed.header).length && !parsed.lines.length) setMsg('No recognisable details found. Use the template (or a file with the same column names).')
      else setRes({ name: f.name, ...(spec.review ? spec.review(parsed) : { ...parsed, notes: [] }) })
    } catch (e) { setMsg(`Could not read this file: ${e.message}`) }
    setBusy(false)
  }
  const good = res?.lines?.filter((l) => !l.err?.length) || []
  const cols = spec.lines || []
  return (
    <Modal title={spec.title} size="xl" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!res || (!good.length && !Object.keys(res.header || {}).length)} onClick={() => { onApply(res); onClose() }}>{applyLabel}{res && cols.length ? ` (${good.length} line${good.length === 1 ? '' : 's'})` : ''}</button></>}>
      <div className="upload" style={{ padding: 22 }} onClick={() => ref.current.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); read(e.dataTransfer.files[0]) }}>
        <UploadCloud size={26} /><br /><b>{busy ? 'Reading…' : 'Drop a file here or click to browse'}</b><br />
        <span className="hint"><FileSpreadsheet size={13} /> Excel (.xlsx / .xls) · CSV · <FileText size={13} /> PDF (text-based)</span>
        <input ref={ref} type="file" hidden accept=".xlsx,.xls,.csv,.pdf" onChange={(e) => { read(e.target.files[0]); e.target.value = '' }} />
      </div>
      <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn sm" onClick={() => downloadTemplate(spec)}><Download size={13} /> Download Excel template</button>
        <small className="hint">Columns are matched by name, so supplier PO / bill layouts with the same headings work as they are.</small>
      </div>
      {msg && <div className="note warn" style={{ marginTop: 12 }}>{msg}</div>}
      {res && (
        <div style={{ marginTop: 14 }}>
          <p className="hint">Read <b>{res.name}</b></p>
          {Object.keys(res.header || {}).length > 0 && <dl className="kv">{(spec.header || []).filter((f) => res.header[f.key]).map((f) => <><dt key={f.key + 't'}>{f.label}</dt><dd key={f.key}>{res.shown?.[f.key] ?? res.header[f.key]}</dd></>)}</dl>}
          {(res.notes || []).map((n, i) => <div key={i} className="note warn" style={{ marginTop: 6 }}>{n}</div>)}
          {res.lines?.length > 0 && (
            <div className="tbl-wrap" style={{ marginTop: 10, maxHeight: 280, overflow: 'auto' }}>
              <table className="sub-tbl"><thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}<th>Check</th></tr></thead>
                <tbody>{res.lines.map((l, i) => <tr key={i}>{cols.map((c) => <td key={c.key}>{l[c.key] ?? ''}</td>)}<td>{l.err?.length ? <Badge t="bad">{l.err[0]}</Badge> : <Badge t="ok">OK</Badge>}</td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
