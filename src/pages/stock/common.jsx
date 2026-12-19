import { SelectBox } from '../../ui'
import { useIM } from '../../im/hooks'
import { r4, bucketOf } from '../../im/stock'
import { fmtDate } from '../../utils'

export const nowDate = '2026-12-19'

/** searchable approved-item picker (inventory transactions use approved items only) */
export function ItemSelect({ value, onChange, filter, placeholder = 'Select item' }) {
  const { S } = useIM()
  const list = S.mItems.filter((i) => !i.deleted && i.status === 'Approved' && (!filter || filter(i)))
  return <SelectBox value={value} onChange={onChange} noun="item" placeholder={placeholder} options={list.map((i) => ({ value: i.id, label: i.name, sub: `${i.code} · base ${i.baseUom}`, group: S.itemTypes.find((t) => t.id === i.typeId)?.name }))} />
}

export const uomsOf = (S, item) => (item ? [...new Set([item.baseUom, ...S.itemUomConv.filter((c) => c.itemId === item.id).map((c) => c.uom)])] : [])

export const whName = (S, id) => S.warehouses.find((w) => w.id === id)?.name || '—'
export const itemOf = (S, id) => S.mItems.find((i) => i.id === id)
export const itemLabel = (S, id) => { const i = itemOf(S, id); return i ? `${i.code} · ${i.name}` : '—' }
export const qtyFmt = (S, id, q) => `${r4(q)} ${itemOf(S, id)?.baseUom || ''}`
export const expiryTag = (d, today = nowDate) => (d ? (d < today ? 'expired' : (new Date(d) - new Date(today)) / 864e5 <= 60 ? 'expiring' : 'ok') : 'none')
export { r4, bucketOf, fmtDate }

export function useStockHelpers() {
  const im = useIM()
  const run = (res, okMsg, after) => {
    if (res.err?.length) { res.err.slice(0, 1).forEach((e) => im.toast(e, 'err')); return false }
    im.commit(() => res.state)
    im.toast(typeof okMsg === 'function' ? okMsg(res) : okMsg)
    after && after(res)
    return true
  }
  return { ...im, run }
}
