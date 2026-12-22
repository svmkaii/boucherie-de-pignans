// Types métier de l'application — alignés avec le schéma Supabase

export type UserRole = "owner" | "cashier";
export type OrderStatus = "draft" | "awaiting_payment" | "paid" | "cancelled" | "failed" | "refunded";
export type ProductUnit = "piece" | "kg" | "g" | "l" | "ml";
export type PaymentMethod = "sumup" | "cash" | "other";
export type VatRate = 0 | 2.1 | 5.5 | 10 | 20;

export interface Tenant {
  id: string;
  raison_sociale: string;
  forme_juridique: string | null;
  adresse_ligne1: string | null;
  adresse_ligne2: string | null;
  code_postal: string | null;
  ville: string | null;
  pays: string;
  siret: string | null;
  tva_intra: string | null;
  ape_naf: string | null;
  email: string | null;
  telephone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  tenant_id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  can_manage_products: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  tenant_id: string;
  name: string;
  icon: string;
  color: string;
  sort_order: number;
}

export interface Product {
  id: string;
  tenant_id: string;
  name: string;
  barcode: string | null;
  price_ttc: number;
  vat_rate: VatRate;
  category_id: string | null;
  stock: number;
  unit: ProductUnit;
  image_url: string | null;
  icon: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  product_barcode_snapshot: string | null;
  qty: number;
  unit: ProductUnit;
  unit_price_ttc: number;
  vat_rate: VatRate;
  line_total_ttc: number;
  line_total_ht: number;
  line_vat_amount: number;
}

export interface Order {
  id: string;
  tenant_id: string;
  code: string;
  status: OrderStatus;
  total_ht: number;
  total_ttc: number;
  total_vat: number;
  vat_breakdown: Record<string, number>; // { "5.5": 2.06, "20": 1.50 }
  payment_method: PaymentMethod | null;
  sumup_tx_code: string | null;
  sumup_foreign_tx_id: string | null;
  cashier_id: string;
  notes: string | null;
  created_at: string;
  paid_at: string | null;
  // Chaînage NF525 (renseignés à la transition vers paid)
  sequence_no: number | null;
  prev_hash: string | null;
  row_hash: string | null;
  signature: string | null;
  signed_at: string | null;
  // Traçabilité d'annulation (renseignés à la transition vers cancelled)
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
}

export interface TechEvent {
  id: string;
  tenant_id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_role: string | null;
  kind: string;
  payload: Record<string, unknown>;
  prev_hash: string | null;
  row_hash: string;
  sequence_no: number;
}

export interface BackupArchive {
  id: string;
  tenant_id: string;
  file_name: string;
  file_size_bytes: number;
  sha256: string;
  content_summary: {
    counts?: Record<string, number>;
    orders_chain?: { total_signed: number; total_broken: number };
    jet_chain?: { total_signed: number; total_broken: number };
    generated_at?: string;
  };
  requested_by: string | null;
  requested_at: string;
}

export interface PDFArchive {
  id: string;
  tenant_id: string;
  order_id: string;
  storage_path: string;
  sha256: string;
  file_size_bytes: number;
  archived_at: string;
  archived_by: string | null;
}

export interface FECExport {
  id: string;
  tenant_id: string;
  period_start: string; // YYYY-MM-DD
  period_end: string;   // YYYY-MM-DD
  file_name: string;
  file_size_bytes: number;
  line_count: number;
  sha256: string;
  total_orders_count: number;
  total_ttc: number;
  requested_by: string | null;
  requested_at: string;
}

export type ClosureKind = "daily" | "monthly" | "annual";

export interface Closure {
  id: string;
  tenant_id: string;
  kind: ClosureKind;
  period_start: string; // YYYY-MM-DD
  period_end: string;   // YYYY-MM-DD
  total_orders_count: number;
  total_ttc: number;
  total_ht: number;
  total_vat: number;
  vat_breakdown: Record<string, number>;
  payment_breakdown: Record<string, number>;
  grand_total_orders_count: number;
  grand_total_ttc: number;
  grand_total_ht: number;
  grand_total_vat: number;
  first_order_sequence_no: number | null;
  last_order_sequence_no: number | null;
  chain_intact: boolean;
  sequence_no: number;
  prev_hash: string;
  row_hash: string;
  signature: string;
  signed_at: string;
  created_by: string | null;
  created_at: string;
}

export interface CartLine {
  product: Product;
  qty: number;
}
