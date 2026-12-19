# Item Master Management — implementation notes

## 1. Architecture analysis (what existed, what was added)

| Aspect | Existing project | Item Master module |
|---|---|---|
| Framework | Vite + React 19, React Router | Reused; routes added under `/im/*` |
| Backend / DB | None — JSON seed files + localStorage | Same: normalized JSON "tables" in `src/data/im_*.json`, atomic `commit()` in `src/store.jsx` |
| UI system | Ubold-style design (`index.css`), `DataTable`, `SelectBox`, `Modal` | Reused; added column visibility + `Confirm` |
| Navigation | Sidebar groups | New group **Inventory Management** (12 links); old stock pages moved to **Stock Operations** |
| Auth | None | Role switcher in the top bar (6 roles) + permission matrix in `src/im/perm.js` |

There is no server in this project, so "APIs" are the service functions in `src/im/logic.js`
(`buildSave`, `statusChange`, `softDelete`, `postOpening`, `planIssue/applyIssue`, `validateItem`, …).
Each returns a partial state applied in **one** `commit()` — the equivalent of a DB transaction.
`docs/item-master-schema.sql` is the matching PostgreSQL migration for when a backend is added.

## 2. Pages

| Route | Page |
|---|---|
| `/im` | Inventory dashboard (charts, low stock, expiry watch, audit feed) |
| `/im/items` | Item Master listing: 8 summary cards (click to filter), 11 filters, sorting, column visibility, pagination, import / export Excel / PDF, view / edit / duplicate / activate / delete |
| `/im/items/new`, `/im/items/:id/edit` | 10-section form (A–J) with stepper, inline validation, draft / submit / submit & approve |
| `/im/items/:id` | Detail view: overview, services & UOM, suppliers, specs, batch/chemical, documents, **stock** (opening stock + issue test), history |
| `/im/categories`, `/types`, `/services`, `/uom`, `/brands`, `/manufacturers` | Master CRUD (delete blocked when in use; activate/deactivate) |
| `/im/suppliers` | Supplier mapping by item / by supplier |
| `/im/specs` | Item spec completeness + attribute configuration (add/edit attributes per service) |
| `/im/documents` | Cross-item document register with upload / download |
| `/im/approval` | Pending approvals (approve / reject with remarks) + audit trail |

## 3. Business rules and where they live

| Rule | Implementation |
|---|---|
| Unique item code, never reused | `nextCode` + `itemSeq` counter, never decremented; soft delete keeps the row |
| No duplicate specification | `findDuplicate` (name + type + brand + part no.) |
| One item → many services | `itemServices` mapping table, `serviceIds` in form |
| Many suppliers per item; one preferred | `itemSuppliers`, validated in `validateItem` |
| Technical attributes configurable & separate | `attrDefs` + `itemSpecs` tables; Section G renders from definitions |
| Expiry mandatory for chemicals | Category flag `expiryRequired` → tracking must include expiry |
| QC configurable per item | `qcRequired` |
| Negative stock off by default | `allowNegative=false`; `planIssue` blocks shortfalls |
| Expired batches not issued | `planIssue` skips and reports expired quantity |
| Only approved items transact | `planIssue`, `postOpening` check `status === 'Approved'` |
| Delete blocked if stock/history | `usedByTxn` |
| Critical changes need approval | `diffCritical`; editing an approved item moves it to *Pending Approval* with `revision+1` |
| Stock stored in base UOM | `toBase`, opening stock & issue convert before storing |
| Full change history | `itemHistory` + `audit` written on every save/status change |
| Opening stock not in item form | Separate authorised *Opening Stock* transaction (Stock tab) |
| Resin ↔ hardener compatibility | `validateItem` (opposite component, linked) + `planIssue` combination check; reciprocal link set on save |

## 4. Roles

| Role | Rights |
|---|---|
| Inventory Admin | Everything, incl. delete |
| Inventory Manager | Create, edit any, approve, masters, stock, import/export (no delete) |
| Inventory Executive | Create / edit **draft & rejected** items, submit, import, docs |
| Purchase Manager | View items, supplier & purchase details, export |
| QC Manager | View specs & QC requirements (purchasing hidden), export |
| Management | Read-only incl. reports |

## 5. Testing documentation

Automated:

```
node tests/im-logic.test.mjs     # 26 business-rule checks against the seed data
node tests/render-smoke.mjs      # server-renders 17 routes x 6 roles
npm run build
```

`im-logic.test.mjs` covers: code generation per prefix and uniqueness, non-reuse after delete, duplicate detection,
draft vs full validation, expiry-controlled categories, stock-level ordering, HSN format, UOM conversion
requirements, component compatibility, single preferred supplier, multi-service mapping, spec table separation,
critical-change detection, approval history/audit, approved-only issue, expired-batch block, FEFO order,
negative-stock block, UOM→base conversion on issue, A/A vs A/B compatibility, opening-stock validation,
delete guard and the permission matrix.

Manual checklist (browser):

1. **CRUD** — add an item (RM, Aggregate, base KG, HSN 25051000, one service) → *Save draft* → edit → *Submit & approve*; duplicate it; deactivate/activate; delete a draft (allowed) and `RM-0001` (blocked).
2. **Duplicate** — add another item with the same name/type/brand/part no. → error on Name.
3. **Multi-service** — tick 3 services, change the primary → list shows `first +2`.
4. **UOM** — set purchase UOM `DRUM` without conversion → error; add `1 DRUM = 200 KG`; on the Stock tab post opening stock in DRUM and verify base quantity.
5. **Dynamic specs** — pick *ESD Flooring* in Section B → ESD attributes appear in Section G.
6. **Approval** — as Executive create + submit; switch to Manager → approve / reject with remarks; edit an approved item's HSN → confirmation → back to *Pending Approval*, revision +1.
7. **Transactions** — Stock tab → *Test material issue*: draft item blocked; Floor Marking Paint blocked for expired batch; epoxy resin with PU hardener flagged incompatible.
8. **Roles** — switch the top-bar role and confirm buttons/tabs appear or disappear as in the table above.
9. **Import/export** — download the template, add rows (one invalid), import, export Excel, Export PDF → print preview.

Limitations: this is a front-end demo — data lives in the browser (localStorage), there is no real authentication,
and "server-side" filtering/pagination is performed in the client. Uploaded files over ~900 KB store metadata only.

---

## Stock flow (Inventory operations)

Implements the standard flow: **Item Master → Stock Inward → Quality Inspection → (Rejected / Quarantine / Warehouse stock) → Batch Management → Stock Overview → Transfer / Adjustment / Material Issue → Return (→ Return Inspection → Warehouse) / Consumption / Wastage → Stock Ledger.**

- Engine: `src/im/stock.js` (pure functions, applied atomically with `store.commit`). Screens: `src/pages/stock/*` under `/stock/*`; `/stock` is the clickable flow diagram with live counts.
- Stock buckets: `Warehouse` (usable), `Quarantine` (awaiting QC), `Rejected`, plus virtual `Site` (issued, not yet consumed/returned/wasted).
- QC-required items enter Quarantine on GRN; inspection moves quantity to Warehouse or Rejected (partial inspection keeps the rest on hold). Items without QC go straight to Warehouse.
- Issue: approved items only, cost centre + issued-to + authorised name + signature, FEFO/FIFO or manual batch, expired/blocked batches excluded, negative stock blocked, resin/hardener compatibility enforced.
- Return goes to Quarantine and must pass Return Inspection. Consumption and wastage settle the outstanding balance of the issue line.
- Adjustments over 10% variance wait for approval (`approve` permission). Every movement writes a Stock Ledger entry.
- Data: `src/data/st_*.json` (+ localStorage key `stepon-demo-db-v3`; use the Reset button to reseed).
- Tests: `node tests/stock.test.mjs`, `node tests/im-logic.test.mjs`, `node tests/render-smoke.mjs`.
