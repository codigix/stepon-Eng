import { useState } from 'react'
import { Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { Badge, Card, Confirm, DataTable, Field, Modal, PageHead, SelectBox, Tabs, toOpts } from '../../ui'
import { useIM, Denied } from '../../im/hooks'
import { uid } from '../../utils'

const UOM_GROUPS = ['Weight', 'Volume', 'Count', 'Packing', 'Length', 'Area']

/* generic master table: list + add/edit modal + activate/deactivate + guarded delete */
function MasterTable({ coll, noun, fields, columns, usedBy, mkId, extraSave }) {
  const { S, commit, toast, can, user } = useIM()
  const [form, setForm] = useState(null)
  const [del, setDel] = useState(null)
  const canEdit = can('master')
  const rows = S[coll]
  const blank = Object.fromEntries(fields.map((f) => [f.k, f.type === 'bool' ? true : f.def ?? '']))

  const save = () => {
    const e = []
    fields.forEach((f) => { if (f.req && !String(form[f.k] ?? '').trim()) e.push(`${f.label} is required`) })
    const same = (x) => (fields.find((f) => f.scope) ? x[fields.find((f) => f.scope).k] === form[fields.find((f) => f.scope).k] : true)
    if (rows.some((x) => x.id !== form.id && String(x.name || x.code).toLowerCase().trim() === String(form.name || form.code).toLowerCase().trim() && same(x))) e.push(`${noun} already exists`)
    fields.filter((f) => f.unique).forEach((f) => { if (rows.some((x) => x.id !== form.id && String(x[f.k]).toLowerCase() === String(form[f.k]).toLowerCase())) e.push(`${f.label} must be unique`) })
    if (e.length) return toast(e[0], 'err')
    const clean = { ...form }
    fields.forEach((f) => { if (f.upper) clean[f.k] = String(clean[f.k]).toUpperCase().trim() })
    commit((s) => {
      const id = clean.id || mkId(clean)
      const row = { ...clean, id }
      return {
        [coll]: clean.id ? s[coll].map((x) => (x.id === id ? row : x)) : [...s[coll], row],
        audit: [...s.audit, { id: uid('AU'), ts: '2026-12-19', user, module: 'Masters', action: clean.id ? 'Update' : 'Create', ref: row.name || row.code, detail: noun }],
        ...(extraSave ? extraSave(s, row) : {}),
      }
    })
    toast(`${noun} saved`); setForm(null)
  }
  const toggle = (r) => { commit((s) => ({ [coll]: s[coll].map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)) })); toast(r.active ? `${noun} deactivated` : `${noun} activated`) }
  const cols = [
    ...columns,
    { h: 'Status', v: (r) => (r.active ? 'Active' : 'Inactive'), r: (r) => <Badge t={r.active ? 'ok' : ''}>{r.active ? 'Active' : 'Inactive'}</Badge> },
    { h: 'Used by', num: true, v: (r) => usedBy(S, r), r: (r) => <Badge t="info">{usedBy(S, r)} item(s)</Badge> },
    ...(canEdit ? [{ h: 'Actions', r: (r) => (
      <span style={{ whiteSpace: 'nowrap' }}>
        <button className="btn sm ghost" title="Edit" onClick={() => setForm({ ...r })}><Pencil size={15} /></button>
        <button className="btn sm ghost" title={r.active ? 'Deactivate' : 'Activate'} onClick={() => toggle(r)}><Power size={15} color={r.active ? 'var(--ok)' : 'var(--muted)'} /></button>
        <button className="btn sm ghost" title="Delete" onClick={() => (usedBy(S, r) ? toast(`Cannot delete: used by ${usedBy(S, r)} record(s). Deactivate instead.`, 'err') : setDel(r))}><Trash2 size={15} color="var(--bad)" /></button>
      </span>) }] : []),
  ]
  return (
    <>
      <Card pad={false} title={`${noun} list`} action={canEdit ? <button className="btn primary" onClick={() => setForm({ ...blank })}><Plus size={15} /> Add {noun}</button> : <Badge>Read only</Badge>}>
        <DataTable rows={rows} columns={cols} pageSize={10} />
      </Card>
      {form && (
        <Modal title={`${form.id ? 'Edit' : 'Add'} ${noun}`} onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
          <div className="form-grid">
            {fields.map((f) => (
              <Field key={f.k} label={`${f.label}${f.req ? ' *' : ''}`} full={f.full || f.type === 'textarea'}>
                {f.type === 'bool' ? <SelectBox value={form[f.k] ? 'Yes' : 'No'} onChange={(v) => setForm({ ...form, [f.k]: v === 'Yes' })} options={toOpts(['Yes', 'No'])} />
                  : f.type === 'select' ? <SelectBox value={form[f.k]} onChange={(v) => setForm({ ...form, [f.k]: v })} noun={f.label.toLowerCase()} options={f.options(S)} />
                  : f.type === 'textarea' ? <textarea value={form[f.k] || ''} onChange={(e) => setForm({ ...form, [f.k]: e.target.value })} />
                  : <input value={form[f.k] ?? ''} disabled={f.lockEdit && form.id} onChange={(e) => setForm({ ...form, [f.k]: f.upper ? e.target.value.toUpperCase() : e.target.value })} />}
              </Field>))}
          </div>
        </Modal>
      )}
      {del && <Confirm danger title={`Delete ${noun}`} confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={() => { commit((s) => ({ [coll]: s[coll].filter((x) => x.id !== del.id) })); toast(`${noun} deleted`) }}>Delete <b>{del.name || del.code}</b>? It is not used by any item.</Confirm>}
    </>
  )
}

const Page = ({ title, sub, children }) => <div className="page"><PageHead title={title} sub={sub} />{children}</div>
const cnt = (S, k, id) => S.mItems.filter((i) => i[k] === id).length

export function ItemTypes() {
  return (
    <Page title="Item Types" sub="Item types control code prefixes (RM-0001, FG-0001 …). Codes are never reused.">
      <MasterTable coll="itemTypes" noun="Item type" mkId={(r) => r.prefix.toUpperCase()}
        fields={[{ k: 'name', label: 'Type name', req: 1 }, { k: 'prefix', label: 'Code prefix', req: 1, upper: 1, unique: 1, lockEdit: 1 }, { k: 'description', label: 'Description', type: 'textarea' }, { k: 'active', label: 'Active', type: 'bool' }]}
        columns={[{ h: 'Prefix', v: (r) => r.prefix, r: (r) => <b>{r.prefix}-0001</b> }, { h: 'Type name', v: (r) => r.name }, { h: 'Description', v: (r) => r.description, cls: 'hide-sm' }]}
        usedBy={(S, r) => cnt(S, 'typeId', r.id)} />
    </Page>
  )
}

export function ItemCategories() {
  const [tab, setTab] = useState('Categories')
  return (
    <Page title="Item Categories" sub="Categories and subcategories used to classify items. Expiry-controlled categories force batch & expiry tracking.">
      <Tabs tabs={['Categories', 'Subcategories']} value={tab} onChange={setTab} />
      <div className="mt">
        {tab === 'Categories' ? (
          <MasterTable key="c" coll="categories" noun="Category" mkId={() => uid('C')}
            fields={[{ k: 'name', label: 'Category name', req: 1 }, { k: 'expiryRequired', label: 'Expiry-controlled (batch & expiry mandatory)', type: 'bool' }, { k: 'description', label: 'Description', type: 'textarea' }, { k: 'active', label: 'Active', type: 'bool' }]}
            columns={[{ h: 'Category', v: (r) => r.name, r: (r) => <b>{r.name}</b> }, { h: 'Subcategories', num: true, v: (r) => 0, r: (r) => <SubCount id={r.id} /> }, { h: 'Expiry-controlled', v: (r) => (r.expiryRequired ? 'Yes' : 'No'), r: (r) => <Badge t={r.expiryRequired ? 'warn' : ''}>{r.expiryRequired ? 'Yes' : 'No'}</Badge> }]}
            usedBy={(S, r) => cnt(S, 'categoryId', r.id) + S.subcategories.filter((s) => s.categoryId === r.id).length} />
        ) : (
          <MasterTable key="s" coll="subcategories" noun="Subcategory" mkId={() => uid('SC')}
            fields={[{ k: 'categoryId', label: 'Category', req: 1, type: 'select', scope: 1, options: (S) => S.categories.map((c) => ({ value: c.id, label: c.name })) }, { k: 'name', label: 'Subcategory name', req: 1 }, { k: 'active', label: 'Active', type: 'bool' }]}
            columns={[{ h: 'Category', v: (r) => r.categoryId, r: (r) => <CatName id={r.categoryId} /> }, { h: 'Subcategory', v: (r) => r.name, r: (r) => <b>{r.name}</b> }]}
            usedBy={(S, r) => cnt(S, 'subcategoryId', r.id)} />
        )}
      </div>
    </Page>
  )
}
const SubCount = ({ id }) => { const { S } = useIM(); return S.subcategories.filter((s) => s.categoryId === id).length }
const CatName = ({ id }) => { const { catName } = useIM(); return catName(id) }

export function ServiceMaster() {
  return (
    <Page title="Service Master" sub="Business services offered by StepOn. Items are mapped to services — never duplicated.">
      <MasterTable coll="services" noun="Service" mkId={() => uid('SV')}
        fields={[{ k: 'name', label: 'Service name', req: 1 }, { k: 'code', label: 'Short code', req: 1, upper: 1, unique: 1 }, { k: 'description', label: 'Description', type: 'textarea' }, { k: 'active', label: 'Active', type: 'bool' }]}
        columns={[{ h: 'Code', v: (r) => r.code, r: (r) => <Badge t="info">{r.code}</Badge> }, { h: 'Service', v: (r) => r.name, r: (r) => <b>{r.name}</b> }, { h: 'Attributes', num: true, v: (r) => 0, r: (r) => <ServiceAttr id={r.id} /> }]}
        usedBy={(S, r) => S.itemServices.filter((x) => x.serviceId === r.id).length + S.attrDefs.filter((a) => a.scope === r.id).length} />
    </Page>
  )
}
const ServiceAttr = ({ id }) => { const { S } = useIM(); return S.attrDefs.filter((a) => a.scope === id).length }

export function UomMaster() {
  return (
    <Page title="UOM Master" sub="Units of measurement. Stock is always stored in each item's base UOM.">
      <MasterTable coll="uoms" noun="UOM" mkId={(r) => r.code.toUpperCase()}
        fields={[{ k: 'code', label: 'UOM code', req: 1, upper: 1, unique: 1, lockEdit: 1 }, { k: 'name', label: 'Description', req: 1 }, { k: 'group', label: 'Group', type: 'select', options: () => toOpts(UOM_GROUPS) }, { k: 'active', label: 'Active', type: 'bool' }]}
        columns={[{ h: 'Code', v: (r) => r.code, r: (r) => <b>{r.code}</b> }, { h: 'Description', v: (r) => r.name }, { h: 'Group', v: (r) => r.group }]}
        usedBy={(S, r) => S.mItems.filter((i) => [i.baseUom, i.purchaseUom, i.salesUom, i.issueUom].includes(r.code)).length + S.itemUomConv.filter((c) => c.uom === r.code).length} />
    </Page>
  )
}

export function BrandMaster() {
  return (
    <Page title="Brand Master" sub="Product brands used on item records.">
      <MasterTable coll="brands" noun="Brand" mkId={() => uid('B')}
        fields={[{ k: 'name', label: 'Brand name', req: 1 }, { k: 'active', label: 'Active', type: 'bool' }]}
        columns={[{ h: 'Brand', v: (r) => r.name, r: (r) => <b>{r.name}</b> }]} usedBy={(S, r) => cnt(S, 'brandId', r.id)} />
    </Page>
  )
}

export function ManufacturerMaster() {
  return (
    <Page title="Manufacturer Master" sub="Manufacturers of items, with country of origin.">
      <MasterTable coll="manufacturers" noun="Manufacturer" mkId={() => uid('M')}
        fields={[{ k: 'name', label: 'Manufacturer name', req: 1 }, { k: 'country', label: 'Country', def: 'India' }, { k: 'contact', label: 'Contact / email' }, { k: 'active', label: 'Active', type: 'bool' }]}
        columns={[{ h: 'Manufacturer', v: (r) => r.name, r: (r) => <b>{r.name}</b> }, { h: 'Country', v: (r) => r.country }, { h: 'Contact', v: (r) => r.contact, cls: 'hide-sm' }]} usedBy={(S, r) => cnt(S, 'manufacturerId', r.id)} />
    </Page>
  )
}
export { Denied }
