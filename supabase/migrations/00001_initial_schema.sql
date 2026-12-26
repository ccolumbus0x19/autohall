-- =============================================================================
-- Auto Hall CRM – Schéma PostgreSQL initial
-- Phase 1 : Tables normalisées, énumérations, contraintes et index
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- -----------------------------------------------------------------------------
-- ÉNUMÉRATIONS MÉTIER
-- -----------------------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('admin', 'sales_manager', 'salesperson');

CREATE TYPE customer_type AS ENUM ('individual', 'company');

CREATE TYPE communication_channel AS ENUM ('phone', 'whatsapp', 'email', 'sms', 'in_person');

CREATE TYPE lead_source AS ENUM (
  'walk_in',
  'phone',
  'whatsapp',
  'facebook',
  'instagram',
  'website',
  'referral',
  'advertising',
  'other'
);

CREATE TYPE lead_status AS ENUM (
  'new',
  'contacted',
  'qualified',
  'interested',
  'negotiation',
  'won',
  'lost'
);

CREATE TYPE priority_level AS ENUM ('low', 'medium', 'high', 'urgent');

CREATE TYPE vehicle_availability AS ENUM (
  'available',
  'in_stock',
  'in_transit',
  'reserved',
  'sold',
  'unavailable'
);

CREATE TYPE fuel_type AS ENUM ('essence', 'diesel', 'hybride', 'hybride_rechargeable', 'electrique');

CREATE TYPE transmission_type AS ENUM ('manuelle', 'automatique');

CREATE TYPE appointment_type AS ENUM (
  'first_meeting',
  'vehicle_presentation',
  'test_drive',
  'negotiation',
  'document_collection',
  'vehicle_delivery',
  'follow_up'
);

CREATE TYPE appointment_status AS ENUM ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show');

CREATE TYPE license_verification_status AS ENUM ('pending', 'verified', 'rejected');

CREATE TYPE test_drive_status AS ENUM ('scheduled', 'in_progress', 'completed', 'cancelled', 'no_show');

CREATE TYPE quotation_status AS ENUM ('draft', 'sent', 'accepted', 'rejected', 'expired');

CREATE TYPE payment_method AS ENUM ('cash', 'bank_transfer', 'check', 'financing', 'leasing', 'mixed');

CREATE TYPE order_status AS ENUM (
  'pending',
  'documents_required',
  'financing_pending',
  'confirmed',
  'vehicle_allocated',
  'ready_for_delivery',
  'delivered',
  'cancelled'
);

CREATE TYPE financing_status AS ENUM ('not_applicable', 'pending', 'submitted', 'approved', 'rejected');

CREATE TYPE payment_status AS ENUM ('pending', 'confirmed', 'rejected', 'refunded');

CREATE TYPE follow_up_status AS ENUM ('pending', 'completed', 'postponed', 'cancelled');

CREATE TYPE document_category AS ENUM (
  'cin',
  'driving_license',
  'quotation',
  'purchase_order',
  'financing',
  'payment_receipt',
  'delivery_note',
  'other'
);

-- -----------------------------------------------------------------------------
-- 1. PROFILES (liés à auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  job_title TEXT DEFAULT 'Conseiller commercial',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. DEALERSHIPS (Concessions)
-- -----------------------------------------------------------------------------
CREATE TABLE public.dealerships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  email TEXT,
  tax_id TEXT, -- ICE / IF
  rc_number TEXT, -- Registre de Commerce
  logo_url TEXT,
  currency TEXT NOT NULL DEFAULT 'MAD',
  default_vat_rate NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 3. DEALERSHIP_MEMBERS (Appartenance & rôles par concession)
-- -----------------------------------------------------------------------------
CREATE TABLE public.dealership_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role user_role NOT NULL DEFAULT 'salesperson',
  manager_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (dealership_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 4. CUSTOMERS (Clients)
-- -----------------------------------------------------------------------------
CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_normalized TEXT NOT NULL,
  secondary_phone TEXT,
  email TEXT,
  email_normalized TEXT,
  cin TEXT,
  city TEXT NOT NULL DEFAULT 'Casablanca',
  address TEXT,
  profession TEXT,
  company_name TEXT,
  customer_type customer_type NOT NULL DEFAULT 'individual',
  preferred_channel communication_channel NOT NULL DEFAULT 'whatsapp',
  source lead_source NOT NULL DEFAULT 'walk_in',
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_customers_dealership ON public.customers(dealership_id);
CREATE INDEX idx_customers_assigned ON public.customers(assigned_to);
CREATE INDEX idx_customers_phone_norm ON public.customers(dealership_id, phone_normalized);
CREATE INDEX idx_customers_email_norm ON public.customers(dealership_id, email_normalized) WHERE email_normalized IS NOT NULL;
CREATE INDEX idx_customers_name_trgm ON public.customers USING gin (full_name gin_trgm_ops);
CREATE UNIQUE INDEX uq_customers_dealership_phone ON public.customers(dealership_id, phone_normalized) WHERE is_archived = false;
CREATE UNIQUE INDEX uq_customers_dealership_email ON public.customers(dealership_id, email_normalized) WHERE is_archived = false AND email_normalized IS NOT NULL AND email_normalized <> '';

-- -----------------------------------------------------------------------------
-- 5. VEHICLES (Catalogue automobile configurable)
-- -----------------------------------------------------------------------------
CREATE TABLE public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  version TEXT NOT NULL,
  model_year INTEGER NOT NULL CHECK (model_year >= 2000 AND model_year <= 2035),
  fuel_type fuel_type NOT NULL DEFAULT 'diesel',
  transmission transmission_type NOT NULL DEFAULT 'manuelle',
  engine TEXT,
  horsepower INTEGER CHECK (horsepower IS NULL OR horsepower > 0),
  exterior_color TEXT,
  interior_color TEXT,
  selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  image_url TEXT,
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  availability vehicle_availability NOT NULL DEFAULT 'available',
  stock_reference TEXT,
  is_sample_data BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_vehicles_dealership ON public.vehicles(dealership_id);
CREATE INDEX idx_vehicles_availability ON public.vehicles(dealership_id, availability);
CREATE INDEX idx_vehicles_brand_model ON public.vehicles(dealership_id, brand, model);

-- -----------------------------------------------------------------------------
-- 5b. CUSTOMER_VEHICLE_INTERESTS (Plusieurs véhicules par client)
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_vehicle_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  interest_level priority_level NOT NULL DEFAULT 'medium',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (customer_id, vehicle_id)
);

-- -----------------------------------------------------------------------------
-- 5c. CUSTOMER_NOTES (Notes internes horodatées)
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 6. LEADS (Prospects / Opportunités)
-- -----------------------------------------------------------------------------
CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  title TEXT,
  status lead_status NOT NULL DEFAULT 'new',
  source lead_source NOT NULL DEFAULT 'walk_in',
  priority priority_level NOT NULL DEFAULT 'medium',
  estimated_budget NUMERIC(12,2) CHECK (estimated_budget IS NULL OR estimated_budget >= 0),
  purchase_timeline TEXT,
  financing_preference payment_method,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  next_follow_up_at TIMESTAMPTZ,
  lost_reason TEXT,
  closed_at TIMESTAMPTZ,
  position INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_leads_dealership_status ON public.leads(dealership_id, status);
CREATE INDEX idx_leads_assigned ON public.leads(assigned_to);
CREATE INDEX idx_leads_customer ON public.leads(customer_id);
CREATE INDEX idx_leads_next_followup ON public.leads(next_follow_up_at) WHERE status NOT IN ('won', 'lost');

-- -----------------------------------------------------------------------------
-- 7. LEAD_ACTIVITIES (Historique complet des statuts & interactions)
-- -----------------------------------------------------------------------------
CREATE TABLE public.lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL, -- status_change, call, whatsapp, email, note, quotation, appointment, test_drive, order
  summary TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_lead_activities_lead ON public.lead_activities(lead_id, created_at DESC);
CREATE INDEX idx_lead_activities_customer ON public.lead_activities(customer_id, created_at DESC);
CREATE INDEX idx_lead_activities_dealership ON public.lead_activities(dealership_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 8. APPOINTMENTS (Rendez-vous)
-- -----------------------------------------------------------------------------
CREATE TABLE public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  type appointment_type NOT NULL DEFAULT 'first_meeting',
  status appointment_status NOT NULL DEFAULT 'scheduled',
  title TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  location TEXT,
  reminder_sent BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (ends_at > starts_at)
);

CREATE INDEX idx_appointments_dealership_date ON public.appointments(dealership_id, starts_at);
CREATE INDEX idx_appointments_vehicle_time ON public.appointments(vehicle_id, starts_at, ends_at) WHERE status NOT IN ('cancelled', 'no_show');
CREATE INDEX idx_appointments_assigned ON public.appointments(assigned_to, starts_at);

-- -----------------------------------------------------------------------------
-- 9. TEST_DRIVES (Essais routiers)
-- -----------------------------------------------------------------------------
CREATE TABLE public.test_drives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  driving_license_status license_verification_status NOT NULL DEFAULT 'pending',
  driving_license_number TEXT,
  status test_drive_status NOT NULL DEFAULT 'scheduled',
  customer_feedback TEXT,
  rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (ends_at > starts_at)
);

CREATE INDEX idx_test_drives_vehicle_time ON public.test_drives(vehicle_id, starts_at, ends_at) WHERE status NOT IN ('cancelled', 'no_show');
CREATE INDEX idx_test_drives_dealership_date ON public.test_drives(dealership_id, starts_at);

-- -----------------------------------------------------------------------------
-- 10. QUOTATIONS (Offres commerciales & Devis)
-- -----------------------------------------------------------------------------
CREATE TABLE public.quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  reference TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  salesperson_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status quotation_status NOT NULL DEFAULT 'draft',
  vehicle_price NUMERIC(12,2) NOT NULL CHECK (vehicle_price >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  fees_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (fees_amount >= 0),
  accessories_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (accessories_total >= 0),
  total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0),
  payment_method payment_method NOT NULL DEFAULT 'cash',
  financing_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  valid_until DATE NOT NULL,
  notes TEXT,
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (dealership_id, reference)
);

CREATE INDEX idx_quotations_dealership ON public.quotations(dealership_id, created_at DESC);
CREATE INDEX idx_quotations_customer ON public.quotations(customer_id);
CREATE INDEX idx_quotations_status ON public.quotations(dealership_id, status);

-- -----------------------------------------------------------------------------
-- 11. QUOTATION_ITEMS (Accessoires, frais additionnels, options)
-- -----------------------------------------------------------------------------
CREATE TABLE public.quotation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  quotation_id UUID NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL DEFAULT 'accessory' CHECK (item_type IN ('accessory', 'fee', 'option', 'insurance', 'registration')),
  label TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_quotation_items_quotation ON public.quotation_items(quotation_id);

-- -----------------------------------------------------------------------------
-- 11b. QUOTATION_REVISIONS (Historique des révisions de devis)
-- -----------------------------------------------------------------------------
CREATE TABLE public.quotation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  quotation_id UUID NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  change_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 12. ORDERS (Commandes & Ventes)
-- -----------------------------------------------------------------------------
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  reference TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES public.quotations(id) ON DELETE SET NULL,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  salesperson_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status order_status NOT NULL DEFAULT 'pending',
  agreed_price NUMERIC(12,2) NOT NULL CHECK (agreed_price >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  deposit_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_balance NUMERIC(12,2) NOT NULL CHECK (remaining_balance >= 0),
  payment_method payment_method NOT NULL DEFAULT 'cash',
  financing_status financing_status NOT NULL DEFAULT 'not_applicable',
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  estimated_delivery_date DATE,
  delivered_at TIMESTAMPTZ,
  chassis_number TEXT,
  document_checklist JSONB NOT NULL DEFAULT '{
    "cin": false,
    "driving_license": false,
    "purchase_order": false,
    "financing_agreement": false,
    "payment_receipt": false,
    "delivery_note": false
  }'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (dealership_id, reference)
);

CREATE INDEX idx_orders_dealership ON public.orders(dealership_id, created_at DESC);
CREATE INDEX idx_orders_status ON public.orders(dealership_id, status);
CREATE INDEX idx_orders_customer ON public.orders(customer_id);
CREATE INDEX idx_orders_delivered ON public.orders(dealership_id, delivered_at) WHERE status = 'delivered';

-- -----------------------------------------------------------------------------
-- 13. PAYMENTS (Traçabilité des règlements)
-- -----------------------------------------------------------------------------
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method payment_method NOT NULL DEFAULT 'bank_transfer',
  status payment_status NOT NULL DEFAULT 'confirmed',
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reference TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_payments_order ON public.payments(order_id);
CREATE INDEX idx_payments_dealership_date ON public.payments(dealership_id, payment_date DESC);

-- -----------------------------------------------------------------------------
-- 14. FOLLOW_UPS (Relances clients)
-- -----------------------------------------------------------------------------
CREATE TABLE public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  channel communication_channel NOT NULL DEFAULT 'phone',
  priority priority_level NOT NULL DEFAULT 'medium',
  status follow_up_status NOT NULL DEFAULT 'pending',
  due_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  call_result TEXT,
  next_contact_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX idx_follow_ups_dealership_due ON public.follow_ups(dealership_id, due_at) WHERE status = 'pending';
CREATE INDEX idx_follow_ups_assigned ON public.follow_ups(assigned_to, status, due_at);

-- -----------------------------------------------------------------------------
-- 15. CUSTOMER_DOCUMENTS (Métadonnées fichiers Supabase Storage privé)
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  category document_category NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'customer-documents',
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size BIGINT CHECK (file_size IS NULL OR file_size >= 0),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_customer_documents_customer ON public.customer_documents(customer_id);
CREATE INDEX idx_customer_documents_dealership ON public.customer_documents(dealership_id);

-- -----------------------------------------------------------------------------
-- 16. SALES_TARGETS (Objectifs mensuels)
-- -----------------------------------------------------------------------------
CREATE TABLE public.sales_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE, -- NULL = objectif concession
  period_month DATE NOT NULL, -- Premier jour du mois (ex: 2026-12-01)
  target_units INTEGER NOT NULL DEFAULT 1 CHECK (target_units >= 0),
  target_revenue NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (target_revenue >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_sales_targets_dealership_user_month
  ON public.sales_targets(dealership_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_month);

-- -----------------------------------------------------------------------------
-- 17. NOTIFICATIONS
-- -----------------------------------------------------------------------------
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL, -- follow_up_overdue, appointment_reminder, quotation_accepted, order_status, system
  title TEXT NOT NULL,
  body TEXT,
  href TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 18. AUDIT_LOGS (Journal d'audit des actions sensibles)
-- -----------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID REFERENCES public.dealerships(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_values JSONB,
  new_values JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_dealership ON public.audit_logs(dealership_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
