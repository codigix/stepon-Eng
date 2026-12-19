import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Star, UploadCloud, X, CheckCircle2, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, ChevronsUpDown, Columns3, Search, Check, Plus, Download } from 'lucide-react'
import { fileToDataUrl, initials } from './utils'
import { exportTable } from './docio'

export function Modal({ title, onClose, children, footer, size = '' }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${size}`}>
        <div className="modal-h">
          <h3>{title}</h3>
          <button className="x-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export const PageHead = ({ title, sub, children }) => (
  <div className="page-head">
    <div><div className="crumb">StepOn <ChevronRight size={13} /> <i>{title}</i></div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    <div className="actions">{children}</div>
  </div>
)

export const Stat = ({ icon: Icon, color, value, label, sub, subColor }) => (
  <div className="card stat">
    <div className={`ico ${color}`}><Icon size={22} /></div>
    <div>
      <div className="val">{value}</div>
      <div className="lbl">{label}</div>
      {sub && <div className="sub" style={{ color: subColor || 'var(--muted)' }}>{sub}</div>}
    </div>
  </div>
)

export const Card = ({ title, sub, action, children, pad = true, className = '' }) => (
  <div className={`card ${className}`}>
    {(title || action) && (
      <div className="card-h">
        <div><h3>{title}</h3>{sub && <small>{sub}</small>}</div>
        {action}
      </div>
    )}
    <div className={pad ? 'card-b' : ''} style={!pad && title ? { marginTop: 14 } : undefined}>{children}</div>
  </div>
)

const tone = { Approved: 'ok', Active: 'ok', Rated: 'ok', Present: 'ok', Pending: 'warn', Submitted: 'info', Rejected: 'bad', Resigned: 'bad', Absent: 'bad', Late: 'warn' }
export const Badge = ({ children, t }) => <span className={`badge ${t || tone[children] || ''}`}>{children}</span>

export const Avatar = ({ name, size = '' }) => <div className={`avatar ${size}`}>{initials(name)}</div>
export const Person = ({ e, sub }) =>
  e ? (
    <div className="person">
      <Avatar name={e.name} size="sm" />
      <div><b>{e.name}</b><small>{sub ?? e.designation}</small></div>
    </div>
  ) : '—'

export const Field = ({ label, children, full }) => (
  <div className={`field ${full ? 'full' : ''}`}><label>{label}</label>{children}</div>
)

export function Upload({ label, value, onChange, accept = 'image/*,.pdf', capture }) {
  const ref = useRef()
  return (
    <div>
      <div className={`upload ${value ? 'has' : ''}`} onClick={() => ref.current.click()}>
        {value ? <><CheckCircle2 size={18} /> {label} uploaded<br />{value.startsWith('data:image') && <img src={value} alt="" />}</> : <><UploadCloud size={20} /><br />{label}<br /><span className="hint">Click to upload</span></>}
      </div>
      <input ref={ref} type="file" accept={accept} capture={capture} hidden onChange={async (e) => e.target.files[0] && onChange(await fileToDataUrl(e.target.files[0]))} />
    </div>
  )
}

export const Rating = ({ value = 0, onChange, size = 16 }) => (
  <span className="rating">
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" className={n <= value ? 'on' : ''} onClick={() => onChange && onChange(n)} style={{ cursor: onChange ? 'pointer' : 'default' }}>
        <Star size={size} fill={n <= value ? 'currentColor' : 'none'} />
      </button>
    ))}
  </span>
)

export const Tabs = ({ tabs, value, onChange }) => (
  <div className="tabs">{tabs.map((t) => <button key={t} className={`tab ${value === t ? 'on' : ''}`} onClick={() => onChange(t)}>{t}</button>)}</div>
)

export const Empty = ({ children = 'Nothing to show yet' }) => <div className="empty">{children}</div>

export function SignaturePad({ value, onChange }) {
  const ref = useRef()
  const drawing = useRef(false)
  useEffect(() => {
    const c = ref.current
    c.width = c.offsetWidth * 2; c.height = 240
    const ctx = c.getContext('2d')
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#0b1b34'
    if (value) { const i = new Image(); i.onload = () => ctx.drawImage(i, 0, 0); i.src = value }
    // eslint-disable-next-line
  }, [])
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2] }
  const down = (e) => { drawing.current = true; const ctx = ref.current.getContext('2d'); ctx.beginPath(); ctx.moveTo(...pos(e)); ref.current.setPointerCapture(e.pointerId) }
  const move = (e) => { if (!drawing.current) return; const ctx = ref.current.getContext('2d'); ctx.lineTo(...pos(e)); ctx.stroke() }
  const up = () => { if (drawing.current) { drawing.current = false; onChange(ref.current.toDataURL()) } }
  return (
    <div>
      <canvas ref={ref} className="sig-pad" onPointerDown={down} onPointerMove={move} onPointerUp={up} />
      <button type="button" className="btn sm ghost" onClick={() => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); onChange(null) }}>Clear signature</button>
    </div>
  )
}

export function useModal() {
  const [m, setM] = useState(null)
  return [m, setM]
}

/**
 * DataTable — search, sortable columns, page size and pagination.
 * columns: [{ h: 'Header', v: row => sortable/searchable value, r: row => JSX (optional), num, cls, nosort }]
 */
export function DataTable({ columns: allCols, rows, pageSize = 10, foot, empty = 'No records found', search = true, onRow, colVis = false, exportName, exportable = true }) {
  const [hidden, setHidden] = useState([])
  const [colMenu, setColMenu] = useState(false)
  const columns = useMemo(() => allCols.filter((c) => !hidden.includes(c.h)), [allCols, hidden])
  const [q, setQ] = useState('')
  const [size, setSize] = useState(pageSize)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState(null)

  const data = useMemo(() => {
    let r = rows
    if (q) {
      const t = q.toLowerCase()
      r = r.filter((row) => columns.some((c) => c.v && String(c.v(row) ?? '').toLowerCase().includes(t)))
    }
    if (sort) {
      const c = columns[sort.i]
      r = [...r].sort((a, b) => {
        const x = c.v(a), y = c.v(b)
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })
        return sort.dir === 'asc' ? cmp : -cmp
      })
    }
    return r
  }, [rows, q, sort, columns])

  const pages = Math.max(1, Math.ceil(data.length / size))
  const cur = Math.min(page, pages)
  const slice = data.slice((cur - 1) * size, cur * size)
  const from = data.length ? (cur - 1) * size + 1 : 0
  const nums = []
  for (let i = Math.max(1, cur - 2); i <= Math.min(pages, cur + 2); i++) nums.push(i)

  const doExport = (fmt) => {
    const cs = allCols.filter((c) => c.h && c.v)
    exportTable(fmt, exportName || document.title + '-' + window.location.pathname.split('/').filter(Boolean).join('-'), cs.map((c) => c.h), data.map((r) => cs.map((c) => c.v(r))), exportName || document.querySelector('.page-head h1')?.textContent)
  }
  const toggle = (i) => setSort((s) => (s && s.i === i ? (s.dir === 'asc' ? { i, dir: 'desc' } : null) : { i, dir: 'asc' }))

  return (
    <div>
      <div className="dt-top">
        <label>Show <select value={size} onChange={(e) => { setSize(+e.target.value); setPage(1) }}>{[5, 10, 25, 50].map((n) => <option key={n}>{n}</option>)}</select> entries</label>
        {colVis && (
          <div className="sb" style={{ marginLeft: 'auto' }}>
            <button type="button" className="btn sm" onClick={() => setColMenu(!colMenu)}><Columns3 size={14} /> Columns</button>
            {colMenu && <div className="sb-panel" style={{ left: 'auto', right: 0, minWidth: 210, padding: 8 }}>
              {allCols.filter((c) => c.h).map((c) => (
                <label key={c.h} style={{ display: 'flex', gap: 8, padding: '5px 6px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!hidden.includes(c.h)} onChange={() => setHidden((h) => (h.includes(c.h) ? h.filter((x) => x !== c.h) : [...h, c.h]))} /> {c.h}
                </label>
              ))}
              <button type="button" className="btn sm ghost" onClick={() => { setHidden([]); setColMenu(false) }}>Show all</button>
            </div>}
          </div>
        )}
        {exportable && rows.length > 0 && <div className="dt-export" style={colVis ? undefined : { marginLeft: 'auto' }}><Download size={14} />{[['xlsx', 'Excel'], ['csv', 'CSV'], ['pdf', 'PDF']].map(([f, l]) => <button key={f} type="button" className="btn sm" onClick={() => doExport(f)}>{l}</button>)}</div>}
        {search && <label>Search: <input value={q} placeholder="Type to filter…" onChange={(e) => { setQ(e.target.value); setPage(1) }} /></label>}
      </div>
      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>{columns.map((c, i) => {
              const can = c.v && !c.nosort
              return (
                <th key={i} className={`${c.num ? 'num' : ''} ${can ? 'sortable' : ''} ${c.cls || ''}`} onClick={() => can && toggle(i)}>
                  {c.h}{can && <span className={`sort ${sort?.i === i ? 'on' : ''}`}>{sort?.i === i ? (sort.dir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />) : <ChevronsUpDown size={13} />}</span>}
                </th>
              )
            })}</tr>
          </thead>
          <tbody>
            {slice.map((row, ri) => (
              <tr key={row.id ?? ri} onClick={onRow && (() => onRow(row))} style={onRow ? { cursor: 'pointer' } : undefined}>
                {columns.map((c, i) => <td key={i} className={`${c.num ? 'num' : ''} ${c.cls || ''}`}>{c.r ? c.r(row, (cur - 1) * size + ri) : c.v(row)}</td>)}
              </tr>
            ))}
            {slice.length === 0 && <tr><td colSpan={columns.length} className="empty">{empty}</td></tr>}
          </tbody>
          {foot}
        </table>
      </div>
      <div className="dt-bottom">
        <span>Showing {from} to {Math.min(cur * size, data.length)} of {data.length} entries{q && ` (filtered from ${rows.length})`}</span>
        <div className="pager">
          <button disabled={cur === 1} onClick={() => setPage(cur - 1)}><ChevronLeft size={15} /></button>
          {nums[0] > 1 && <button onClick={() => setPage(1)}>1</button>}
          {nums.map((n) => <button key={n} className={n === cur ? 'on' : ''} onClick={() => setPage(n)}>{n}</button>)}
          {nums[nums.length - 1] < pages && <button onClick={() => setPage(pages)}>{pages}</button>}
          <button disabled={cur === pages} onClick={() => setPage(cur + 1)}><ChevronRight size={15} /></button>
        </div>
      </div>
    </div>
  )
}

/**
 * SelectBox — searchable select. Pass onCreate(text) to allow adding a new option;
 * the "Add" row is pinned at the bottom of the list when nothing matches exactly.
 * options: [{ value, label, sub?, group? }]
 */
export function SelectBox({ value, onChange, options, placeholder = 'Select…', onCreate, noun = 'option', dark, style, disabled }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef()
  const inp = useRef()

  useEffect(() => {
    if (!open) return
    const h = (e) => box.current && !box.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  useEffect(() => { if (open) setTimeout(() => inp.current?.focus(), 0) }, [open])

  const sel = options.find((o) => String(o.value) === String(value))
  const t = q.trim().toLowerCase()
  const list = options.filter((o) => !t || `${o.label} ${o.sub || ''} ${o.group || ''}`.toLowerCase().includes(t))
  const exact = options.some((o) => o.label.toLowerCase() === t)
  const canAdd = onCreate && t && !exact
  const total = list.length + (canAdd ? 1 : 0)

  const close = () => { setOpen(false); setQ(''); setHi(0) }
  const pick = (o) => { onChange(o.value); close() }
  const add = () => { const v = onCreate(q.trim()); if (v !== undefined) onChange(v); close() }
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(total - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (hi < list.length) list[hi] && pick(list[hi]); else if (canAdd) add() }
    else if (e.key === 'Escape') { e.stopPropagation(); close() }
  }
  let lastGroup = null

  return (
    <div className="sb" ref={box} style={style}>
      <button type="button" className={`sb-ctl ${dark ? 'dark' : ''} ${open ? 'open' : ''} ${disabled ? 'disabled' : ''}`} onClick={() => !disabled && setOpen(!open)}>
        <span className={sel ? '' : 'ph'}>{sel ? sel.label : placeholder}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="sb-panel">
          <div className="sb-search"><Search size={14} /><input ref={inp} value={q} placeholder={`Search ${noun}…`} onChange={(e) => { setQ(e.target.value); setHi(0) }} onKeyDown={key} /></div>
          <div className="sb-list">
            {list.map((o, i) => {
              const head = o.group && o.group !== lastGroup ? <div className="sb-group">{o.group}</div> : null
              lastGroup = o.group
              return (
                <div key={String(o.value) + i}>
                  {head}
                  <div className={`sb-opt ${i === hi ? 'hi' : ''} ${String(o.value) === String(value) ? 'sel' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}>
                    <span>{o.label}{o.sub && <small>{o.sub}</small>}</span>
                    {String(o.value) === String(value) && <Check size={14} />}
                  </div>
                </div>
              )
            })}
            {list.length === 0 && !canAdd && <div className="sb-none">No matching {noun}</div>}
          </div>
          {onCreate && (
            <div className={`sb-add ${canAdd ? '' : 'off'} ${canAdd && hi === list.length ? 'hi' : ''}`} onMouseEnter={() => canAdd && setHi(list.length)} onClick={() => canAdd && add()}>
              <Plus size={14} /> {canAdd ? <>Add “<b>{q.trim()}</b>” as new {noun}</> : `Type a name to add a new ${noun}`}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
export const toOpts = (arr) => arr.map((x) => ({ value: x, label: x }))

export function Confirm({ title = 'Please confirm', children, confirmLabel = 'Confirm', danger, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className={`btn ${danger ? 'bad' : 'primary'}`} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</button></>}>
      <div style={{ lineHeight: 1.6 }}>{children}</div>
    </Modal>
  )
}
