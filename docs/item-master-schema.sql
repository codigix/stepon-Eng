-- Item Master Management: relational schema (PostgreSQL) -- migration 001
-- The demo stores the same tables as JSON files (src/data/im_*.json) and persists edits in localStorage.
-- Table names map 1:1: itemTypes -> item_types, mItems -> items, itemServices -> item_service_mapping, etc.
-- When a real backend is added, run this migration and replace the store.commit() calls with API calls;
-- every multi-table write in src/im/logic.js (buildSave, statusChange, postOpening, applyIssue) is already
-- shaped as one transaction.

BEGIN;

CREATE TABLE item_types (
  id            VARCHAR(8)  PRIMARY KEY,            -- RM, SFG, FG, CON, TOOL, SP, PM
  name          VARCHAR(80) NOT NULL UNIQUE,
  prefix        VARCHAR(8)  NOT NULL UNIQUE,
  description   TEXT,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE item_categories (
  id               SERIAL PRIMARY KEY,
  name             VARCHAR(80) NOT NULL UNIQUE,
  expiry_required  BOOLEAN NOT NULL DEFAULT FALSE,   -- chemicals: batch & expiry tracking mandatory
  description      TEXT,
  active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE item_subcategories (
  id           SERIAL PRIMARY KEY,
  category_id  INT NOT NULL REFERENCES item_categories(id),
  name         VARCHAR(80) NOT NULL,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (category_id, name)
);

CREATE TABLE services (
  id           SERIAL PRIMARY KEY,
  code         VARCHAR(8)  NOT NULL UNIQUE,
  name         VARCHAR(100) NOT NULL UNIQUE,
  description  TEXT,
  active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE uom_master (
  code       VARCHAR(8) PRIMARY KEY,                 -- KG, GM, LTR, ML, NOS, PCS, SET, BOX, BAG, DRUM, MTR, SQM, CUM, TON, ROLL
  name       VARCHAR(60) NOT NULL,
  uom_group  VARCHAR(20),
  active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE brands        (id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE manufacturers (id SERIAL PRIMARY KEY, name VARCHAR(150) NOT NULL UNIQUE, country VARCHAR(60), contact VARCHAR(150), active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE warehouses    (id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE);

-- one counter per type prefix; never decremented, so deleted codes are never reused
CREATE TABLE item_code_sequences (
  item_type_id  VARCHAR(8) PRIMARY KEY REFERENCES item_types(id),
  last_number   INT NOT NULL DEFAULT 0
);

CREATE TYPE item_status AS ENUM ('Draft','Pending Approval','Approved','Rejected','Inactive');
CREATE TYPE tracking_method AS ENUM ('No Tracking','Batch Tracking','Batch & Expiry Tracking','Serial Number Tracking','Batch & Serial Tracking');

CREATE TABLE items (
  id                    BIGSERIAL PRIMARY KEY,
  code                  VARCHAR(20) NOT NULL UNIQUE,               -- RM-0001 ...
  name                  VARCHAR(200) NOT NULL,
  short_name            VARCHAR(60),
  description           TEXT,
  item_type_id          VARCHAR(8) NOT NULL REFERENCES item_types(id),
  status                item_status NOT NULL DEFAULT 'Draft',
  part_no               VARCHAR(60) UNIQUE,
  mfr_part_no           VARCHAR(60),
  brand_id              INT REFERENCES brands(id),
  manufacturer_id       INT REFERENCES manufacturers(id),
  barcode               VARCHAR(60) UNIQUE,
  image_url             TEXT,
  primary_service_id    INT REFERENCES services(id),
  industries            TEXT, application_area TEXT, intended_usage TEXT, spec_ref VARCHAR(100),
  category_id           INT REFERENCES item_categories(id),
  subcategory_id        INT REFERENCES item_subcategories(id),
  material_grade VARCHAR(60), product_group VARCHAR(60), quality_grade VARCHAR(30), composition TEXT, origin VARCHAR(60),
  base_uom              VARCHAR(8) NOT NULL REFERENCES uom_master(code),
  purchase_uom          VARCHAR(8) REFERENCES uom_master(code),
  sales_uom             VARCHAR(8) REFERENCES uom_master(code),
  issue_uom             VARCHAR(8) REFERENCES uom_master(code),
  hsn_code              VARCHAR(8) CHECK (hsn_code ~ '^[0-9]{4,8}$'),
  gst_rate              NUMERIC(5,2) CHECK (gst_rate IN (0,5,12,18,28)),
  tax_category          VARCHAR(20), tax_inclusive VARCHAR(10),
  purchase_price NUMERIC(14,2), currency CHAR(3) DEFAULT 'INR', moq NUMERIC(14,3), lead_days INT, tolerance_pct NUMERIC(5,2),
  last_purchase_price NUMERIC(14,2), mfr_reference VARCHAR(100), purchase_spec TEXT, purchase_notes TEXT,
  tracking              tracking_method NOT NULL DEFAULT 'No Tracking',
  qc_required           BOOLEAN NOT NULL DEFAULT FALSE,
  shelf_life_days       INT,
  allow_negative_stock  BOOLEAN NOT NULL DEFAULT FALSE,
  issue_method          VARCHAR(10) NOT NULL DEFAULT 'FIFO' CHECK (issue_method IN ('FIFO','FEFO','Manual')),
  component_type        VARCHAR(12) NOT NULL DEFAULT 'None' CHECK (component_type IN ('None','Component A','Component B')),
  compatible_item_id    BIGINT REFERENCES items(id),
  mix_ratio VARCHAR(40), sds_ref VARCHAR(60), hazard TEXT, storage_temp VARCHAR(40), storage_conditions TEXT,
  revision              INT NOT NULL DEFAULT 0,
  rejection_remarks     TEXT,
  created_by VARCHAR(80), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by VARCHAR(80), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by VARCHAR(80), approved_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,                                           -- soft delete
  CHECK (compatible_item_id IS NULL OR compatible_item_id <> id)
);
CREATE INDEX ix_items_type ON items(item_type_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_items_category ON items(category_id, subcategory_id);
CREATE INDEX ix_items_status ON items(status);
CREATE UNIQUE INDEX ux_items_spec ON items (lower(name), item_type_id, coalesce(brand_id,0), coalesce(lower(mfr_part_no),'')) WHERE deleted_at IS NULL;  -- duplicate specification guard

CREATE TABLE item_service_mapping (                      -- one item -> many services, no duplicated items
  item_id BIGINT NOT NULL REFERENCES items(id), service_id INT NOT NULL REFERENCES services(id),
  PRIMARY KEY (item_id, service_id)
);

CREATE TABLE item_uom (                                  -- which UOMs an item may be transacted in
  item_id BIGINT NOT NULL REFERENCES items(id), uom VARCHAR(8) NOT NULL REFERENCES uom_master(code),
  role VARCHAR(10) NOT NULL CHECK (role IN ('base','purchase','sales','issue')),
  PRIMARY KEY (item_id, role)
);
CREATE TABLE item_uom_conversions (                      -- 1 <uom> = factor x base UOM
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), uom VARCHAR(8) NOT NULL REFERENCES uom_master(code),
  factor NUMERIC(18,6) NOT NULL CHECK (factor > 0), UNIQUE (item_id, uom)
);

CREATE TABLE item_suppliers (
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), supplier_id BIGINT NOT NULL,  -- FK to suppliers/vendors
  preferred BOOLEAN NOT NULL DEFAULT FALSE, price NUMERIC(14,2), moq NUMERIC(14,3), lead_days INT, last_price NUMERIC(14,2),
  UNIQUE (item_id, supplier_id)
);
CREATE UNIQUE INDEX ux_item_preferred_supplier ON item_suppliers(item_id) WHERE preferred;

CREATE TABLE item_attributes (                           -- configurable attribute definitions
  id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL, service_id INT REFERENCES services(id),   -- NULL = common attribute
  data_type VARCHAR(10) NOT NULL CHECK (data_type IN ('text','number','select')), unit VARCHAR(20), options JSONB, active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (name, service_id)
);
CREATE TABLE item_technical_specs (                      -- values stored apart from the item row
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), attribute_id INT NOT NULL REFERENCES item_attributes(id), value TEXT NOT NULL,
  UNIQUE (item_id, attribute_id)
);

CREATE TABLE item_batch_settings (
  item_id BIGINT PRIMARY KEY REFERENCES items(id),
  batch_tracking BOOLEAN NOT NULL, expiry_tracking BOOLEAN NOT NULL, serial_tracking BOOLEAN NOT NULL DEFAULT FALSE,
  component_type VARCHAR(12), compatible_item_id BIGINT REFERENCES items(id), mix_ratio VARCHAR(40), sds_ref VARCHAR(60), hazard TEXT, storage_temp VARCHAR(40)
);
CREATE TABLE item_warehouse_settings (
  item_id BIGINT NOT NULL REFERENCES items(id), warehouse_id INT NOT NULL REFERENCES warehouses(id),
  location VARCHAR(60), bin VARCHAR(30), min_stock NUMERIC(14,3), reorder_level NUMERIC(14,3), max_stock NUMERIC(14,3), safety_stock NUMERIC(14,3),
  is_default BOOLEAN NOT NULL DEFAULT FALSE, PRIMARY KEY (item_id, warehouse_id),
  CHECK (min_stock <= reorder_level AND (max_stock = 0 OR reorder_level <= max_stock))
);
CREATE TABLE item_documents (
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), doc_type VARCHAR(60) NOT NULL, file_name VARCHAR(200) NOT NULL,
  storage_key TEXT, revision VARCHAR(10) NOT NULL DEFAULT 'R1', uploaded_by VARCHAR(80), uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE item_approval_history (                     -- full change / approval trail
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), action VARCHAR(30) NOT NULL, revision INT NOT NULL,
  user_name VARCHAR(80) NOT NULL, remarks TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- stock & audit (consumed by GRN, issue and ledger modules)
CREATE TABLE stock_batches (
  id BIGSERIAL PRIMARY KEY, item_id BIGINT NOT NULL REFERENCES items(id), batch_no VARCHAR(40), mfg_date DATE, expiry_date DATE,
  qty_base NUMERIC(18,4) NOT NULL CHECK (qty_base >= 0), warehouse_id INT REFERENCES warehouses(id)   -- always base UOM
);
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), user_name VARCHAR(80), module VARCHAR(40), action VARCHAR(40), ref VARCHAR(60), detail TEXT
);

-- Approval gate: inventory transactions must reference APPROVED items only
CREATE FUNCTION assert_item_approved(p_item BIGINT) RETURNS VOID AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM items WHERE id = p_item AND status = 'Approved' AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Item % is not approved for inventory transactions', p_item;
  END IF;
END $$ LANGUAGE plpgsql;

-- Deletion guard: block if stock or transaction history exists
CREATE FUNCTION items_block_delete() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM stock_batches WHERE item_id = OLD.id AND qty_base > 0) THEN
    RAISE EXCEPTION 'Item % has stock; deactivate instead of deleting', OLD.code;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_items_block_delete BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION items_block_delete();

COMMIT;
