import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE user_role AS ENUM ('owner','manager','pharmacist','cashier');
      CREATE TYPE product_type AS ENUM ('medicine','supplement','medical_device','general');
      CREATE TYPE purchase_status AS ENUM ('draft','pending','partially_received','received','cancelled');
      CREATE TYPE opening_stock_status AS ENUM ('draft','posted','cancelled','reversed');
      CREATE TYPE sales_status AS ENUM ('completed','voided','refunded');
      CREATE TYPE stock_movement_type AS ENUM (
        'opening_stock','purchase_receipt','sale','sale_return','purchase_return',
        'adjustment_in','adjustment_out','damage','expired'
      );
      CREATE TYPE payment_method AS ENUM ('cash','card','mobile_wallet','other');

      CREATE SEQUENCE sale_number_seq START 1;
      CREATE SEQUENCE purchase_number_seq START 1;
      CREATE SEQUENCE receipt_number_seq START 1;
      CREATE SEQUENCE opening_stock_number_seq START 1;

      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(150) NOT NULL,
        email varchar(255) NOT NULL,
        password varchar NOT NULL,
        role user_role NOT NULL DEFAULT 'cashier',
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_users_email UNIQUE (email)
      );

      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        description text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_categories_name UNIQUE (name)
      );

      CREATE TABLE brands (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_brands_name UNIQUE (name)
      );

      CREATE TABLE products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        category_id uuid NOT NULL,
        brand_id uuid,
        name varchar(255) NOT NULL,
        product_type product_type NOT NULL DEFAULT 'general',
        manufacturer varchar(255),
        description text,
        reorder_level numeric(14,3) NOT NULL DEFAULT 0,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
        CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT,
        CONSTRAINT chk_products_reorder_level CHECK (reorder_level >= 0)
      );
      CREATE INDEX idx_products_name ON products (name);
      CREATE INDEX idx_products_category ON products (category_id);
      CREATE INDEX idx_products_brand ON products (brand_id);

      CREATE TABLE medicine_details (
        product_id uuid PRIMARY KEY,
        generic_name varchar(255),
        strength varchar(100),
        strength_unit varchar(50),
        dosage_form varchar(100),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_medicine_details_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );

      CREATE TABLE product_units (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL,
        name varchar(100) NOT NULL,
        factor_to_base numeric(14,4) NOT NULL,
        is_base_unit boolean NOT NULL DEFAULT false,
        barcode varchar(100),
        selling_price numeric(14,2) NOT NULL DEFAULT 0,
        is_purchase_unit boolean NOT NULL DEFAULT true,
        is_sale_unit boolean NOT NULL DEFAULT true,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_product_units_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT uq_product_units_product_name UNIQUE (product_id, name),
        CONSTRAINT uq_product_units_barcode UNIQUE (barcode),
        CONSTRAINT chk_product_units_factor CHECK (factor_to_base > 0),
        CONSTRAINT chk_product_units_base_factor CHECK (NOT is_base_unit OR factor_to_base = 1),
        CONSTRAINT chk_product_units_selling_price CHECK (selling_price >= 0),
        CONSTRAINT chk_product_units_barcode CHECK (barcode IS NULL OR btrim(barcode) <> '')
      );
      CREATE UNIQUE INDEX uq_product_units_one_active_base
        ON product_units (product_id) WHERE is_base_unit AND is_active;
      CREATE INDEX idx_product_units_product ON product_units (product_id);

      CREATE TABLE suppliers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(255) NOT NULL,
        phone varchar(50),
        address text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE batches (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL,
        batch_number varchar(100),
        expiry_date date,
        quantity numeric(14,3) NOT NULL DEFAULT 0,
        cost_per_base_unit numeric(14,4),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_batches_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT chk_batches_quantity CHECK (quantity >= 0),
        CONSTRAINT chk_batches_cost CHECK (cost_per_base_unit IS NULL OR cost_per_base_unit >= 0),
        CONSTRAINT chk_batches_number CHECK (batch_number IS NULL OR btrim(batch_number) <> '')
      );
      CREATE UNIQUE INDEX uq_batches_identity
        ON batches (product_id, COALESCE(batch_number, ''), COALESCE(expiry_date, DATE '0001-01-01'));
      CREATE INDEX idx_batches_product_expiry ON batches (product_id, expiry_date);
      CREATE INDEX idx_batches_expiry ON batches (expiry_date) WHERE quantity > 0;

      CREATE TABLE opening_stock_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reference_number varchar(50) NOT NULL,
        status opening_stock_status NOT NULL DEFAULT 'draft',
        stock_date date NOT NULL,
        notes text,
        created_by uuid NOT NULL,
        posted_by uuid,
        posted_at timestamptz,
        reversed_by uuid,
        reversed_at timestamptz,
        reversal_reason text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_opening_stock_reference UNIQUE (reference_number),
        CONSTRAINT fk_opening_stock_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_opening_stock_poster FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_opening_stock_reverser FOREIGN KEY (reversed_by) REFERENCES users(id) ON DELETE RESTRICT
      );

      CREATE TABLE opening_stock_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        opening_stock_session_id uuid NOT NULL,
        product_id uuid NOT NULL,
        batch_id uuid NOT NULL,
        unit_id uuid NOT NULL,
        quantity numeric(14,3) NOT NULL,
        factor_to_base_snapshot numeric(14,4) NOT NULL,
        base_quantity numeric(14,3) NOT NULL,
        cost_per_base_unit numeric(14,4),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_opening_items_session FOREIGN KEY (opening_stock_session_id) REFERENCES opening_stock_sessions(id) ON DELETE CASCADE,
        CONSTRAINT fk_opening_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT fk_opening_items_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
        CONSTRAINT fk_opening_items_unit FOREIGN KEY (unit_id) REFERENCES product_units(id) ON DELETE RESTRICT,
        CONSTRAINT chk_opening_items_quantity CHECK (quantity > 0),
        CONSTRAINT chk_opening_items_factor CHECK (factor_to_base_snapshot > 0),
        CONSTRAINT chk_opening_items_base CHECK (base_quantity > 0),
        CONSTRAINT chk_opening_items_cost CHECK (cost_per_base_unit IS NULL OR cost_per_base_unit >= 0)
      );
      CREATE INDEX idx_opening_stock_items_session ON opening_stock_items (opening_stock_session_id);
      CREATE UNIQUE INDEX uq_opening_stock_item_batch ON opening_stock_items (opening_stock_session_id, batch_id);

      CREATE TABLE purchases (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        supplier_id uuid NOT NULL,
        purchase_number varchar(50) NOT NULL,
        status purchase_status NOT NULL DEFAULT 'draft',
        purchase_date date NOT NULL,
        created_by uuid NOT NULL,
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_purchases_number UNIQUE (purchase_number),
        CONSTRAINT fk_purchases_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
        CONSTRAINT fk_purchases_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE INDEX idx_purchases_status_date ON purchases (status, purchase_date);
      CREATE INDEX idx_purchases_supplier ON purchases (supplier_id);

      CREATE TABLE purchase_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        purchase_id uuid NOT NULL,
        product_id uuid NOT NULL,
        unit_id uuid NOT NULL,
        quantity_ordered numeric(14,3) NOT NULL,
        quantity_received numeric(14,3) NOT NULL DEFAULT 0,
        factor_to_base_snapshot numeric(14,4) NOT NULL,
        cost_price numeric(14,4) NOT NULL,
        selling_price numeric(14,2),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_purchase_items_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
        CONSTRAINT fk_purchase_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT fk_purchase_items_unit FOREIGN KEY (unit_id) REFERENCES product_units(id) ON DELETE RESTRICT,
        CONSTRAINT chk_purchase_items_ordered CHECK (quantity_ordered > 0),
        CONSTRAINT chk_purchase_items_received CHECK (quantity_received >= 0 AND quantity_received <= quantity_ordered),
        CONSTRAINT chk_purchase_items_factor CHECK (factor_to_base_snapshot > 0),
        CONSTRAINT chk_purchase_items_cost CHECK (cost_price >= 0),
        CONSTRAINT chk_purchase_items_selling CHECK (selling_price IS NULL OR selling_price >= 0)
      );
      CREATE INDEX idx_purchase_items_purchase ON purchase_items (purchase_id);
      CREATE INDEX idx_purchase_items_product ON purchase_items (product_id);

      CREATE TABLE goods_receipts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        purchase_id uuid NOT NULL,
        receipt_number varchar(50) NOT NULL,
        received_at timestamptz NOT NULL,
        received_by uuid NOT NULL,
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_goods_receipts_number UNIQUE (receipt_number),
        CONSTRAINT fk_goods_receipts_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE RESTRICT,
        CONSTRAINT fk_goods_receipts_receiver FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE INDEX idx_goods_receipts_purchase ON goods_receipts (purchase_id);

      CREATE TABLE goods_receipt_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        goods_receipt_id uuid NOT NULL,
        purchase_item_id uuid NOT NULL,
        batch_id uuid NOT NULL,
        quantity_received numeric(14,3) NOT NULL,
        factor_to_base_snapshot numeric(14,4) NOT NULL,
        base_quantity numeric(14,3) NOT NULL,
        cost_per_base_unit numeric(14,4) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_receipt_items_receipt FOREIGN KEY (goods_receipt_id) REFERENCES goods_receipts(id) ON DELETE CASCADE,
        CONSTRAINT fk_receipt_items_purchase_item FOREIGN KEY (purchase_item_id) REFERENCES purchase_items(id) ON DELETE RESTRICT,
        CONSTRAINT fk_receipt_items_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
        CONSTRAINT chk_receipt_items_quantity CHECK (quantity_received > 0),
        CONSTRAINT chk_receipt_items_factor CHECK (factor_to_base_snapshot > 0),
        CONSTRAINT chk_receipt_items_base CHECK (base_quantity > 0),
        CONSTRAINT chk_receipt_items_cost CHECK (cost_per_base_unit >= 0)
      );
      CREATE INDEX idx_receipt_items_receipt ON goods_receipt_items (goods_receipt_id);
      CREATE INDEX idx_receipt_items_purchase_item ON goods_receipt_items (purchase_item_id);

      CREATE TABLE stock_movements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL,
        batch_id uuid NOT NULL,
        movement_type stock_movement_type NOT NULL,
        quantity_change numeric(14,3) NOT NULL,
        reference_type varchar(50) NOT NULL,
        reference_id uuid NOT NULL,
        created_by uuid NOT NULL,
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_movements_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT fk_movements_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
        CONSTRAINT fk_movements_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT chk_movements_quantity CHECK (quantity_change <> 0)
      );
      CREATE INDEX idx_movements_product_created ON stock_movements (product_id, created_at);
      CREATE INDEX idx_movements_batch_created ON stock_movements (batch_id, created_at);
      CREATE INDEX idx_movements_reference ON stock_movements (reference_type, reference_id);
      CREATE INDEX idx_movements_type_created ON stock_movements (movement_type, created_at);
      CREATE INDEX idx_movements_created_at ON stock_movements (created_at);

      CREATE TABLE customers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(255),
        phone varchar(50),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_customers_phone ON customers (phone);

      CREATE TABLE sales (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id uuid,
        sale_number varchar(50) NOT NULL,
        status sales_status NOT NULL DEFAULT 'completed',
        subtotal numeric(14,2) NOT NULL,
        discount_amount numeric(14,2) NOT NULL DEFAULT 0,
        tax_amount numeric(14,2) NOT NULL DEFAULT 0,
        total_amount numeric(14,2) NOT NULL,
        created_by uuid NOT NULL,
        voided_by uuid,
        voided_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_sales_number UNIQUE (sale_number),
        CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
        CONSTRAINT fk_sales_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_sales_voider FOREIGN KEY (voided_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT chk_sales_subtotal CHECK (subtotal >= 0),
        CONSTRAINT chk_sales_discount CHECK (discount_amount >= 0),
        CONSTRAINT chk_sales_tax CHECK (tax_amount >= 0),
        CONSTRAINT chk_sales_total CHECK (total_amount >= 0 AND total_amount = subtotal - discount_amount + tax_amount)
      );
      CREATE INDEX idx_sales_created_at ON sales (created_at);
      CREATE INDEX idx_sales_status ON sales (status);
      CREATE INDEX idx_sales_customer ON sales (customer_id);
      CREATE INDEX idx_sales_creator ON sales (created_by);

      CREATE TABLE sale_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sale_id uuid NOT NULL,
        product_id uuid NOT NULL,
        unit_id uuid NOT NULL,
        quantity numeric(14,3) NOT NULL,
        factor_to_base_snapshot numeric(14,4) NOT NULL,
        base_quantity numeric(14,3) NOT NULL,
        unit_price numeric(14,2) NOT NULL,
        cost_per_base_unit_snapshot numeric(14,4),
        discount_amount numeric(14,2) NOT NULL DEFAULT 0,
        line_total numeric(14,2) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        CONSTRAINT fk_sale_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
        CONSTRAINT fk_sale_items_unit FOREIGN KEY (unit_id) REFERENCES product_units(id) ON DELETE RESTRICT,
        CONSTRAINT chk_sale_items_quantity CHECK (quantity > 0),
        CONSTRAINT chk_sale_items_factor CHECK (factor_to_base_snapshot > 0),
        CONSTRAINT chk_sale_items_base CHECK (base_quantity > 0),
        CONSTRAINT chk_sale_items_price CHECK (unit_price >= 0),
        CONSTRAINT chk_sale_items_cost CHECK (cost_per_base_unit_snapshot IS NULL OR cost_per_base_unit_snapshot >= 0),
        CONSTRAINT chk_sale_items_discount CHECK (discount_amount >= 0),
        CONSTRAINT chk_sale_items_total CHECK (line_total >= 0)
      );
      CREATE INDEX idx_sale_items_sale ON sale_items (sale_id);
      CREATE INDEX idx_sale_items_product ON sale_items (product_id);

      CREATE TABLE sale_item_batches (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sale_item_id uuid NOT NULL,
        batch_id uuid NOT NULL,
        base_quantity numeric(14,3) NOT NULL,
        CONSTRAINT fk_sale_item_batches_item FOREIGN KEY (sale_item_id) REFERENCES sale_items(id) ON DELETE CASCADE,
        CONSTRAINT fk_sale_item_batches_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
        CONSTRAINT chk_sale_item_batches_quantity CHECK (base_quantity > 0),
        CONSTRAINT uq_sale_item_batches UNIQUE (sale_item_id, batch_id)
      );
      CREATE INDEX idx_sale_item_batches_batch ON sale_item_batches (batch_id);

      CREATE TABLE payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sale_id uuid NOT NULL,
        payment_method payment_method NOT NULL,
        amount numeric(14,2) NOT NULL,
        reference_number varchar(255),
        paid_at timestamptz NOT NULL,
        CONSTRAINT fk_payments_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        CONSTRAINT chk_payments_amount CHECK (amount > 0)
      );
      CREATE INDEX idx_payments_sale ON payments (sale_id);
      CREATE INDEX idx_payments_paid_at ON payments (paid_at);

      CREATE TABLE audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL,
        action varchar(100) NOT NULL,
        table_name varchar(100) NOT NULL,
        record_id uuid NOT NULL,
        old_values jsonb,
        new_values jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_audit_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE INDEX idx_audit_logs_table_record ON audit_logs (table_name, record_id);
      CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at);
      CREATE INDEX idx_audit_logs_user ON audit_logs (user_id);

      CREATE TABLE settings (
        key varchar(100) PRIMARY KEY,
        value jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE OR REPLACE FUNCTION reject_mutation() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'Table % is append-only; use an auditable reversal or adjustment', TG_TABLE_NAME;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER trg_stock_movements_immutable
        BEFORE UPDATE OR DELETE ON stock_movements
        FOR EACH ROW EXECUTE FUNCTION reject_mutation();

      CREATE OR REPLACE FUNCTION assert_product_base_unit(p_product_id uuid) RETURNS void AS $$
      DECLARE base_count integer;
      BEGIN
        SELECT count(*) INTO base_count
        FROM product_units
        WHERE product_id = p_product_id AND is_base_unit AND is_active;
        IF base_count <> 1 THEN
          RAISE EXCEPTION 'Product % must have exactly one active base unit (found %)', p_product_id, base_count;
        END IF;
      END;
      $$ LANGUAGE plpgsql;

      CREATE OR REPLACE FUNCTION check_product_units_trigger() RETURNS trigger AS $$
      BEGIN
        PERFORM assert_product_base_unit(COALESCE(NEW.product_id, OLD.product_id));
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql;

      CREATE CONSTRAINT TRIGGER trg_product_units_single_base
        AFTER INSERT OR UPDATE OR DELETE ON product_units
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION check_product_units_trigger();

      CREATE OR REPLACE FUNCTION check_product_insert_trigger() RETURNS trigger AS $$
      BEGIN
        PERFORM assert_product_base_unit(NEW.id);
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql;

      CREATE CONSTRAINT TRIGGER trg_products_require_base_unit
        AFTER INSERT ON products
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION check_product_insert_trigger();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_products_require_base_unit ON products;
      DROP TRIGGER IF EXISTS trg_product_units_single_base ON product_units;
      DROP TRIGGER IF EXISTS trg_stock_movements_immutable ON stock_movements;
      DROP FUNCTION IF EXISTS check_product_insert_trigger();
      DROP FUNCTION IF EXISTS check_product_units_trigger();
      DROP FUNCTION IF EXISTS assert_product_base_unit(uuid);
      DROP FUNCTION IF EXISTS reject_mutation();
      DROP TABLE IF EXISTS settings;
      DROP TABLE IF EXISTS audit_logs;
      DROP TABLE IF EXISTS payments;
      DROP TABLE IF EXISTS sale_item_batches;
      DROP TABLE IF EXISTS sale_items;
      DROP TABLE IF EXISTS sales;
      DROP TABLE IF EXISTS customers;
      DROP TABLE IF EXISTS stock_movements;
      DROP TABLE IF EXISTS goods_receipt_items;
      DROP TABLE IF EXISTS goods_receipts;
      DROP TABLE IF EXISTS purchase_items;
      DROP TABLE IF EXISTS purchases;
      DROP TABLE IF EXISTS opening_stock_items;
      DROP TABLE IF EXISTS opening_stock_sessions;
      DROP TABLE IF EXISTS batches;
      DROP TABLE IF EXISTS suppliers;
      DROP TABLE IF EXISTS product_units;
      DROP TABLE IF EXISTS medicine_details;
      DROP TABLE IF EXISTS products;
      DROP TABLE IF EXISTS brands;
      DROP TABLE IF EXISTS categories;
      DROP TABLE IF EXISTS users;
      DROP SEQUENCE IF EXISTS opening_stock_number_seq;
      DROP SEQUENCE IF EXISTS receipt_number_seq;
      DROP SEQUENCE IF EXISTS purchase_number_seq;
      DROP SEQUENCE IF EXISTS sale_number_seq;
      DROP TYPE IF EXISTS payment_method;
      DROP TYPE IF EXISTS stock_movement_type;
      DROP TYPE IF EXISTS sales_status;
      DROP TYPE IF EXISTS opening_stock_status;
      DROP TYPE IF EXISTS purchase_status;
      DROP TYPE IF EXISTS product_type;
      DROP TYPE IF EXISTS user_role;
    `);
  }
}
