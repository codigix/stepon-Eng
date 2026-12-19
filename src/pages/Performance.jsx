import { useState } from 'react'
import { Download, Plus, Star, UploadCloud, Award, ClipboardCheck, Users, ShieldAlert, Wand2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../store'
import { SelectBox, DataTable, Badge, Card, Field, Modal, PageHead, Person, Rating, Stat, Tabs } from '../ui'
import { TODAY, uid } from '../utils'
import { isoWeek, recentWeeks, suggestPunctuality, weekAttendance, weekLabel, weekRange } from '../hrm'
import ImportFill from '../ImportFill'
import { toNum } from '../docio'

const avgOf = (r) => (r ? Object.values(r).reduce((a, b) => a + b, 0) / Object.values(r).length : 0)
const verdict = (s, blocked) => (s >= 4.5 && !blocked ? { t: 'Promotion candidate', c: 'violet', bonus: '15%' } : s >= 4 ? { t: 'Bonus eligible', c: 'ok', bonus: '10%' } : s >= 3 ? { t: 'Meets expectations', c: 'info', bonus: '5%' } : { t: 'Improvement plan', c: 'bad', bonus: '0%' })
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
const F = (key, label, aliases = []) => ({ key, label, aliases })

export default function Performance() {
  const { S, set, toast, emp } = useStore()
  const CUR = isoWeek(TODAY)
  const WEEKS = [...new Set([...recentWeeks(8), ...S.performance.map((p) => p.week)])].sort()
  const [tab, setTab] = useState('Weekly review')
  const [week, setWeek] = useState(CUR)
  const [rate, setRate] = useState(null)
  const [trend, setTrend] = useState(null)
  const [imp, setImp] = useState(false)
  const staff = S.employees.filter((e) => e.role === 'Employee' && e.status === 'Active')
  const sups = S.employees.filter((e) => e.status === 'Active' && staff.some((x) => x.supervisorId === e.id))
  const [sup, setSup] = useState(sups[0]?.id)
  const [sheet, setSheet] = useState(null)
  const weekRows = S.performance.filter((p) => p.week === week)
  const missing = staff.filter((e) => !weekRows.some((p) => p.empId === e.id))

  const summary = staff.map((e) => {
    const rows = S.performance.filter((p) => p.empId === e.id && p.ratings)
    const score = rows.length ? rows.reduce((s, p) => s + avgOf(p.ratings), 0) / rows.length : 0
    const all = S.performance.filter((p) => p.empId === e.id)
    const comp = all.reduce((s, p) => s + p.tasksCompleted, 0) / Math.max(1, all.reduce((s, p) => s + p.tasksAssigned, 0))
    const incidents = all.filter((p) => p.week >= (recentWeeks(4)[0] || '')).reduce((s, p) => s + (+p.safetyIncidents || 0), 0)
    const rework = all.reduce((s, p) => s + (+p.rework || 0), 0)
    const att = recentWeeks(4).map((w) => weekAttendance(S, e.id, w)); const attPct = pct(att.reduce((s, a) => s + a.present, 0), att.reduce((s, a) => s + a.working, 0))
    return { e, score, comp, incidents, rework, attPct, v: verdict(score, incidents > 0), weeks: rows.length }
  }).sort((a, b) => b.score - a.score)

  /* ---- supervisor sheet ---- */
  const team = staff.filter((e) => e.supervisorId === sup)
  const openSheet = () => setSheet(Object.fromEntries(team.map((e) => { const p = S.performance.find((x) => x.empId === e.id && x.week === week); return [e.id, { tasksAssigned: p?.tasksAssigned ?? '', tasksCompleted: p?.tasksCompleted ?? '', outputTarget: p?.outputTarget ?? '', outputAchieved: p?.outputAchieved ?? '', rework: p?.rework ?? 0, safetyIncidents: p?.safetyIncidents ?? 0, remarks: p?.remarks ?? '' }] })))
  const validateRow = (r, name) => {
    if (r.tasksAssigned === '' && r.tasksCompleted === '') return null
    if (!(+r.tasksAssigned >= 0) || r.tasksAssigned === '') return `${name}: enter tasks assigned`
    if (r.tasksCompleted === '' || +r.tasksCompleted < 0) return `${name}: enter tasks completed`
    if (+r.tasksCompleted > +r.tasksAssigned) return `${name}: completed cannot exceed assigned`
    if (r.outputTarget !== '' && r.outputAchieved === '') return `${name}: enter output achieved`
    if (+r.safetyIncidents > 0 && !r.remarks.trim()) return `${name}: describe the safety incident in remarks`
    return null
  }
  const saveSheet = () => {
    if (week > CUR) return toast('Cannot submit data for a future week', 'err')
    for (const e of team) { const m = validateRow(sheet[e.id], e.name); if (m) return toast(m, 'err') }
    const rows = team.filter((e) => sheet[e.id].tasksAssigned !== '')
    if (!rows.length) return toast('Enter data for at least one employee', 'err')
    set('performance', (a) => [...a.filter((p) => !rows.some((e) => e.id === p.empId && p.week === week)), ...rows.map((e) => { const r = sheet[e.id]; const old = a.find((p) => p.empId === e.id && p.week === week); return { ...old, id: old?.id || uid('P'), empId: e.id, week, supervisorId: sup, tasksAssigned: +r.tasksAssigned, tasksCompleted: +r.tasksCompleted, outputTarget: r.outputTarget === '' ? null : +r.outputTarget, outputAchieved: r.outputAchieved === '' ? null : +r.outputAchieved, rework: +r.rework || 0, safetyIncidents: +r.safetyIncidents || 0, remarks: r.remarks, ratings: old?.ratings || null, status: old?.ratings ? 'Rated' : 'Submitted', submittedOn: TODAY } })])
    toast(`${rows.length} employee(s) submitted for ${week}`); setSheet(null)
  }

  const saveRating = () => {
    set('performance', (a) => a.map((p) => (p.id === rate.id ? { ...p, ratings: rate.ratings, status: 'Rated', mgmtRemarks: rate.mgmtRemarks, ratedOn: TODAY } : p))); toast('Rating saved'); setRate(null)
  }

  /* ---- import: Excel / CSV / PDF ---- */
  const spec = {
    title: 'Import weekly performance data', file: 'weekly-performance',
    header: [F('week', 'Week', ['Week No', 'ISO Week'])],
    lines: [F('emp', 'Employee Code', ['Employee', 'Emp Code', 'Code', 'Employee Name', 'Name']), F('assigned', 'Tasks Assigned', ['Assigned']), F('completed', 'Tasks Completed', ['Completed']), F('target', 'Output Target', ['Target']), F('achieved', 'Output Achieved', ['Achieved']), F('rework', 'Rework', ['Rework Count']), F('safety', 'Safety Incidents', ['Incidents']), F('remarks', 'Remarks')],
    sample: { header: { week: CUR }, lines: staff.slice(0, 3).map((e) => ({ emp: e.code, assigned: 10, completed: 8, target: 100, achieved: 92, rework: 1, safety: 0, remarks: 'Sample remark' })) },
    review: ({ header, lines }) => {
      const w = String(header.week || '').toUpperCase().replace(/\s/g, '')
      const notes = []; if (!/^\d{4}-W\d{2}$/.test(w)) notes.push(`Week "${header.week || ''}" not recognised: use the format ${CUR}. The selected week (${week}) will be used.`)
      return { header: { week: /^\d{4}-W\d{2}$/.test(w) ? w : week }, notes, lines: lines.map((l) => {
        const e = S.employees.find((x) => x.code === l.emp || x.name.toLowerCase() === String(l.emp).toLowerCase()); const err = []
        if (!e) err.push('Employee not found'); else if (e.role !== 'Employee') err.push('Not a rated employee')
        if (toNum(l.completed) > toNum(l.assigned)) err.push('Completed > assigned')
        return { ...l, empId: e?.id || '', err }
      }) }
    },
  }
  const applyImport = (res) => {
    const w = res.header.week; const ok = res.lines.filter((l) => !l.err.length)
    set('performance', (a) => [...a.filter((p) => !ok.some((l) => l.empId === p.empId && p.week === w)), ...ok.map((l) => { const e = emp(l.empId); const old = a.find((p) => p.empId === l.empId && p.week === w); return { ...old, id: old?.id || uid('P'), empId: l.empId, week: w, supervisorId: e.supervisorId, tasksAssigned: toNum(l.assigned), tasksCompleted: toNum(l.completed), outputTarget: l.target ? toNum(l.target) : null, outputAchieved: l.achieved ? toNum(l.achieved) : null, rework: toNum(l.rework), safetyIncidents: toNum(l.safety), remarks: l.remarks || '', ratings: old?.ratings || null, status: old?.ratings ? 'Rated' : 'Submitted', submittedOn: TODAY } })])
    setWeek(w); toast(`${ok.length} row(s) imported for ${w}`)
  }
  const exportReport = () => {
    const wsA = XLSX.utils.json_to_sheet(summary.map((s) => ({ Code: s.e.code, Employee: s.e.name, Designation: s.e.designation, 'Weeks rated': s.weeks, 'Avg rating': +s.score.toFixed(2), 'Task completion %': Math.round(s.comp * 100), 'Attendance % (4 wks)': s.attPct, 'Rework (total)': s.rework, 'Safety incidents (4 wks)': s.incidents, Recommendation: s.v.t, 'Bonus slab': s.v.bonus })))
    const wsB = XLSX.utils.json_to_sheet(S.performance.map((p) => ({ Employee: emp(p.empId)?.name, Week: p.week, Assigned: p.tasksAssigned, Completed: p.tasksCompleted, 'Output target': p.outputTarget ?? '', 'Output achieved': p.outputAchieved ?? '', Rework: p.rework ?? '', 'Safety incidents': p.safetyIncidents ?? '', Remarks: p.remarks, Rating: p.ratings ? +avgOf(p.ratings).toFixed(2) : '', Status: p.status, ...(p.ratings || {}) })))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, wsA, 'Summary'); XLSX.utils.book_append_sheet(wb, wsB, 'Weekly data'); XLSX.writeFile(wb, 'performance-report.xlsx'); toast('Report exported')
  }

  const trendData = trend ? WEEKS.map((w) => { const p = S.performance.find((x) => x.empId === trend && x.week === w); return p ? { week: w.slice(5), Rating: p.ratings ? +avgOf(p.ratings).toFixed(2) : null, 'Completion %': pct(p.tasksCompleted, p.tasksAssigned) } : null }).filter(Boolean) : []
  const att = (id, w) => weekAttendance(S, id, w)

  return (
    <div className="page">
      <PageHead title="Employee Performance" sub="Weekly flow: supervisor submits data → attendance is cross-checked → management rates → bonus & promotion report">
        <button className="btn" onClick={() => setImp(true)}><UploadCloud size={15} /> Import (Excel / CSV / PDF)</button>
        <button className="btn" onClick={exportReport}><Download size={15} /> Export report</button>
        <button className="btn primary" onClick={() => { setTab('Supervisor sheet'); setSheet(null) }}><Plus size={15} /> Supervisor entry</button>
      </PageHead>

      <div className="grid g4">
        <Stat icon={Users} color="c-blue" value={staff.length} label="Employees under review" sub={`${missing.length} without data for ${week.slice(5)}`} subColor={missing.length ? 'var(--warn)' : 'var(--ok)'} />
        <Stat icon={ClipboardCheck} color="c-amber" value={weekRows.filter((p) => !p.ratings).length} label={`Awaiting rating · ${week.slice(5)}`} />
        <Stat icon={Star} color="c-orange" value={(summary.reduce((s, x) => s + x.score, 0) / Math.max(1, summary.length)).toFixed(2)} label="Average rating (all weeks)" />
        <Stat icon={ShieldAlert} color="c-red" value={summary.reduce((s, x) => s + x.incidents, 0)} label="Safety incidents (4 wks)" sub={`${summary.filter((s) => s.score >= 4).length} bonus / promotion eligible`} />
      </div>

      <div className="mt"><Tabs tabs={['Weekly review', 'Supervisor sheet', 'Bonus & promotion report', 'Checklist']} value={tab} onChange={setTab} /></div>

      {['Weekly review', 'Supervisor sheet'].includes(tab) && (
        <div className="chips" style={{ margin: '14px 0 0' }}>{WEEKS.map((w) => <button key={w} className={`chip ${week === w ? 'on' : ''}`} title={`${weekRange(w).from} to ${weekRange(w).to}`} onClick={() => { setWeek(w); setSheet(null) }}>{weekLabel(w)}</button>)}</div>
      )}

      {tab === 'Weekly review' && (
        <>
          {missing.length > 0 && <div className="note warn mt">Supervisor data missing for: {missing.map((e) => e.name).join(', ')}. Use the Supervisor sheet or import a file.</div>}
          <Card className="mt" title={`Week ${weekLabel(week)}`} pad={false}>
            <DataTable rows={weekRows} columns={[
              { h: 'Employee', v: (p) => emp(p.empId)?.name, r: (p) => <a style={{ cursor: 'pointer' }} onClick={() => setTrend(p.empId)}><Person e={emp(p.empId)} /></a> },
              { h: 'Supervisor', v: (p) => emp(p.supervisorId)?.name || '', cls: 'hide-sm' },
              { h: 'Attendance', v: (p) => att(p.empId, week).pct, r: (p) => { const a = att(p.empId, week); return <span>{a.present}/{a.working} d{a.late ? <Badge t="warn">{a.late} late</Badge> : null}</span> } },
              { h: 'Tasks done', v: (p) => pct(p.tasksCompleted, p.tasksAssigned), r: (p) => <div style={{ minWidth: 120 }}>{p.tasksCompleted}/{p.tasksAssigned}<div className="bar green" style={{ marginTop: 4 }}><i style={{ width: `${pct(p.tasksCompleted, p.tasksAssigned)}%` }} /></div></div> },
              { h: 'Output', v: (p) => (p.outputTarget ? pct(p.outputAchieved, p.outputTarget) : 0), r: (p) => (p.outputTarget ? `${p.outputAchieved}/${p.outputTarget} (${pct(p.outputAchieved, p.outputTarget)}%)` : '—') },
              { h: 'Rework', num: true, v: (p) => p.rework || 0 },
              { h: 'Safety', num: true, v: (p) => p.safetyIncidents || 0, r: (p) => (p.safetyIncidents ? <Badge t="bad">{p.safetyIncidents}</Badge> : '—') },
              { h: 'Mgmt rating', v: (p) => (p.ratings ? avgOf(p.ratings) : 0), r: (p) => (p.ratings ? <><Rating value={Math.round(avgOf(p.ratings))} size={14} /> <b>{avgOf(p.ratings).toFixed(1)}</b></> : '—') },
              { h: 'Status', v: (p) => p.status, r: (p) => <Badge>{p.status}</Badge> },
              { h: 'Action', nosort: true, r: (p) => <button className={`btn sm ${p.ratings ? '' : 'primary'}`} onClick={() => setRate({ ...p, ratings: p.ratings || Object.fromEntries(S.checklist.map((c) => [c, 3])) })}>{p.ratings ? 'Edit' : 'Rate'}</button> },
            ]} />
          </Card>
        </>
      )}

      {tab === 'Supervisor sheet' && (
        <Card className="mt" title="Supervisor weekly sheet" sub="One screen for the whole team. Attendance columns are filled automatically." pad={false}
          action={<div className="toolbar" style={{ margin: 0 }}><SelectBox style={{ minWidth: 210 }} value={sup} noun="supervisor" onChange={(v) => { setSup(v); setSheet(null) }} options={sups.map((e) => ({ value: e.id, label: e.name, sub: `${staff.filter((x) => x.supervisorId === e.id).length} team members` }))} />
            {!sheet ? <button className="btn primary sm" onClick={openSheet}>Open sheet for {week.slice(5)}</button> : <button className="btn primary sm" onClick={saveSheet}>Submit week</button>}</div>}>
          {!sheet && <div className="empty">Choose the supervisor and week, then open the sheet.</div>}
          {sheet && <div className="tbl-wrap"><table>
            <thead><tr><th>Employee</th><th>Attendance</th><th>Tasks assigned</th><th>Completed</th><th>Output target</th><th>Achieved</th><th>Rework</th><th>Safety incidents</th><th>Remarks</th></tr></thead>
            <tbody>{team.map((e) => { const a = att(e.id, week); const r = sheet[e.id]; const u = (p) => setSheet({ ...sheet, [e.id]: { ...r, ...p } }); const num = (k, w = 80) => <input className="input" type="number" min="0" style={{ width: w }} value={r[k]} onChange={(ev) => u({ [k]: ev.target.value })} />
              return <tr key={e.id}><td><Person e={e} /></td><td style={{ whiteSpace: 'nowrap' }}>{a.present}/{a.working} d · <Badge t={a.late ? 'warn' : 'ok'}>{a.late} late</Badge>{a.leave > 0 && <small style={{ display: 'block', color: 'var(--muted)' }}>{a.leave} leave · OT {a.ot} h</small>}</td>
                <td>{num('tasksAssigned')}</td><td>{num('tasksCompleted')}</td><td>{num('outputTarget', 90)}</td><td>{num('outputAchieved', 90)}</td><td>{num('rework', 70)}</td><td>{num('safetyIncidents', 70)}</td>
                <td><input className="input" style={{ minWidth: 190 }} value={r.remarks} onChange={(ev) => u({ remarks: ev.target.value })} /></td></tr> })}
              {!team.length && <tr><td colSpan={9} className="hint">No team members.</td></tr>}</tbody></table></div>}
        </Card>
      )}

      {tab === 'Bonus & promotion report' && (
        <div className="grid g-main mt">
          <Card title="Average rating by employee" sub="Out of 5">
            <ResponsiveContainer width="100%" height={340}>
              <BarChart data={summary.map((s) => ({ name: s.e.name.split(' ')[0], score: +s.score.toFixed(2) }))} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid horizontal={false} stroke="#eef0f5" /><XAxis type="number" domain={[0, 5]} tick={{ fontSize: 11 }} /><YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={70} tickLine={false} axisLine={false} /><Tooltip />
                <Bar dataKey="score" radius={[0, 6, 6, 0]}>{summary.map((s, i) => <Cell key={i} fill={s.v.c === 'violet' ? '#f672a7' : s.score >= 4 ? '#1abc9c' : s.score >= 3 ? '#6658dd' : '#f1556c'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card title="Recommendation rules">
            {[['≥ 4.5', 'Promotion candidate', 'violet', '15% bonus'], ['4.0 – 4.49', 'Bonus eligible', 'ok', '10% bonus'], ['3.0 – 3.99', 'Meets expectations', 'info', '5% bonus'], ['< 3.0', 'Improvement plan', 'bad', 'No bonus']].map((r) => (
              <div className="list-row" key={r[0]}><b style={{ width: 80 }}>{r[0]}</b><div className="grow"><Badge t={r[2]}>{r[1]}</Badge></div><span>{r[3]}</span></div>))}
            <div className="note warn" style={{ marginTop: 10 }}>A safety incident in the last 4 weeks blocks promotion even with a high rating.</div>
          </Card>
          <Card title="Bonus & promotion report" pad={false} className="span-all">
            <DataTable rows={summary} columns={[
              { h: 'Rank', v: (s) => summary.indexOf(s) + 1, r: (s) => <b>#{summary.indexOf(s) + 1}</b> },
              { h: 'Employee', v: (s) => s.e.name, r: (s) => <a style={{ cursor: 'pointer' }} onClick={() => setTrend(s.e.id)}><Person e={s.e} /></a> },
              { h: 'Weeks rated', num: true, v: (s) => s.weeks },
              { h: 'Attendance (4 wk)', num: true, v: (s) => s.attPct, r: (s) => `${s.attPct}%` },
              { h: 'Task completion', num: true, v: (s) => s.comp, r: (s) => `${Math.round(s.comp * 100)}%` },
              { h: 'Rework', num: true, v: (s) => s.rework },
              { h: 'Safety (4 wk)', num: true, v: (s) => s.incidents, r: (s) => (s.incidents ? <Badge t="bad">{s.incidents}</Badge> : '0') },
              { h: 'Avg rating', v: (s) => s.score, r: (s) => <><Rating value={Math.round(s.score)} size={14} /> <b>{s.score.toFixed(2)}</b></> },
              { h: 'Recommendation', v: (s) => s.v.t, r: (s) => <Badge t={s.v.c}>{s.v.t}</Badge> },
              { h: 'Bonus slab', v: (s) => s.v.bonus, r: (s) => <b>{s.v.bonus}</b> },
            ]} />
          </Card>
        </div>
      )}

      {tab === 'Checklist' && (
        <Card className="mt" title="Weekly performance checklist" sub="Management rates each item from 1 (poor) to 5 (excellent)">
          {S.checklist.map((c, i) => <div className="list-row" key={c}><span className="badge info">{i + 1}</span><div className="grow"><b>{c}</b></div><Rating value={5} /></div>)}
          <div className="note mt">Supervisors submit tasks, output, rework and safety data every week (sheet or file import). Attendance is pulled automatically. Management then rates the checklist.</div>
        </Card>
      )}

      {imp && <ImportFill spec={spec} applyLabel="Import" onClose={() => setImp(false)} onApply={applyImport} />}

      {rate && (() => { const a = att(rate.empId, rate.week); const sg = suggestPunctuality(a); return (
        <Modal title={`Rate — ${emp(rate.empId)?.name} · ${rate.week}`} size="lg" onClose={() => setRate(null)}
          footer={<><button className="btn" onClick={() => setRate(null)}>Cancel</button><button className="btn primary" onClick={saveRating}>Save rating</button></>}>
          <div className="grid g3" style={{ marginBottom: 12 }}>
            <div className="note">Tasks <b>{rate.tasksCompleted}/{rate.tasksAssigned}</b> ({pct(rate.tasksCompleted, rate.tasksAssigned)}%)</div>
            <div className="note">Output <b>{rate.outputTarget ? `${rate.outputAchieved}/${rate.outputTarget}` : '—'}</b> · Rework <b>{rate.rework || 0}</b></div>
            <div className={`note ${rate.safetyIncidents ? 'warn' : ''}`}>Safety incidents <b>{rate.safetyIncidents || 0}</b></div>
          </div>
          <div className="note" style={{ marginBottom: 14 }}>Supervisor: “{rate.remarks}” · Attendance {a.present}/{a.working} days, {a.late} late, {a.leave} leave. <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setRate({ ...rate, ratings: { ...rate.ratings, 'Punctuality & Attendance': sg } })}><Wand2 size={12} /> Suggest punctuality: {sg}</button></div>
          {S.checklist.map((c) => (
            <div className="list-row" key={c}><div className="grow"><b>{c}</b></div><Rating size={22} value={rate.ratings[c]} onChange={(n) => setRate({ ...rate, ratings: { ...rate.ratings, [c]: n } })} /></div>))}
          <div className="list-row"><div className="grow"><b>Overall</b></div><b style={{ fontSize: 18 }}>{avgOf(rate.ratings).toFixed(2)} / 5</b></div>
          <Field label="Management remarks" full><textarea value={rate.mgmtRemarks || ''} onChange={(e) => setRate({ ...rate, mgmtRemarks: e.target.value })} /></Field>
        </Modal>) })()}

      {trend && (
        <Modal title={`${emp(trend)?.name} · weekly trend`} size="lg" onClose={() => setTrend(null)}>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={trendData}><CartesianGrid stroke="#eef0f5" /><XAxis dataKey="week" tick={{ fontSize: 11 }} /><YAxis yAxisId="l" domain={[0, 5]} tick={{ fontSize: 11 }} width={28} /><YAxis yAxisId="r" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} width={34} /><Tooltip /><Legend />
              <Line yAxisId="l" type="monotone" dataKey="Rating" stroke="#6658dd" strokeWidth={2.5} connectNulls /><Line yAxisId="r" type="monotone" dataKey="Completion %" stroke="#1abc9c" strokeWidth={2.5} /></LineChart>
          </ResponsiveContainer>
          <table className="sub-tbl" style={{ marginTop: 12 }}><thead><tr><th>Week</th><th>Tasks</th><th>Output</th><th>Rework</th><th>Safety</th><th>Rating</th><th>Remarks</th></tr></thead>
            <tbody>{S.performance.filter((p) => p.empId === trend).sort((a, b) => b.week.localeCompare(a.week)).map((p) => <tr key={p.id}><td>{p.week}</td><td>{p.tasksCompleted}/{p.tasksAssigned}</td><td>{p.outputTarget ? `${p.outputAchieved}/${p.outputTarget}` : '—'}</td><td>{p.rework || 0}</td><td>{p.safetyIncidents || 0}</td><td>{p.ratings ? avgOf(p.ratings).toFixed(1) : '—'}</td><td>{p.remarks}</td></tr>)}</tbody></table>
        </Modal>
      )}
    </div>
  )
}
