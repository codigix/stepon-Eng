// Role based permissions for the Inventory Management module
const ALL = ['stockPost', 'qc', 'view', 'create', 'edit', 'editAny', 'submit', 'approve', 'delete', 'master', 'purchase', 'specs', 'export', 'import', 'stock', 'docs']
export const ROLES = {
  'Inventory Admin': { user: 'Rajesh Patil', can: ALL },
  'Inventory Manager': { user: 'Sunil Jadhav', can: ALL.filter((a) => a !== 'delete') },
  'Inventory Executive': { user: 'Ganesh Pawar', can: ['stockPost', 'view', 'create', 'edit', 'submit', 'import', 'export', 'specs', 'docs', 'purchase'] },
  'Purchase Manager': { user: 'Neha Kulkarni', can: ['view', 'purchase', 'export'] },
  'QC Manager': { user: 'Rohit Sawant', can: ['qc', 'view', 'specs', 'export'] },
  Management: { user: 'Amit Deshmukh', can: ['view', 'purchase', 'specs', 'export'] },
}
export const roleNames = Object.keys(ROLES)
export const can = (role, a) => !!ROLES[role]?.can.includes(a)
export const userOf = (role) => ROLES[role]?.user || 'User'
// Executives may only touch draft / rejected items
export const canEditItem = (role, item) => {
  if (!can(role, 'edit')) return false
  if (can(role, 'editAny')) return item.status !== 'Pending Approval'
  return item.status === 'Draft' || item.status === 'Rejected'
}
