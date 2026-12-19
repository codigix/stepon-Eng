import { useStore } from '../store'
import { can as canRole, userOf } from './perm'
import { Badge } from '../ui'
import { statusTone } from './logic'

export function useIM() {
  const st = useStore()
  const { S } = st
  const role = S.role
  const by = (arr) => (id) => S[arr].find((x) => x.id === id)
  const name = (arr) => (id) => S[arr].find((x) => x.id === id)?.name || '—'
  return {
    ...st, role, user: userOf(role), can: (a) => canRole(role, a),
    typeName: name('itemTypes'), catName: name('categories'), subName: name('subcategories'), brandName: name('brands'), mfrName: name('manufacturers'),
    svcName: name('services'), whName: name('warehouses'), vendorName: (id) => S.vendors.find((v) => v.id === id)?.name || '—',
    svcOf: (itemId) => S.itemServices.filter((x) => x.itemId === itemId).map((x) => S.services.find((s) => s.id === x.serviceId)).filter(Boolean),
    by,
  }
}
export const StatusBadge = ({ s }) => <Badge t={statusTone[s]}>{s}</Badge>
export const Denied = ({ what = 'this section' }) => <div className="note warn" style={{ margin: 10 }}>Your role does not have access to {what}.</div>
