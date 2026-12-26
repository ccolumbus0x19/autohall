-- =============================================================================
-- Auto Hall CRM – Fonctions, Triggers et Configuration Storage
-- =============================================================================

-- Mise à jour automatique de updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'dealerships', 'dealership_members', 'customers',
    'vehicles', 'customer_notes', 'leads', 'appointments',
    'test_drives', 'quotations', 'orders', 'follow_ups',
    'customer_documents', 'sales_targets'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Normalisation automatique des numéros marocains (+212) et emails clients
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_moroccan_phone(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  digits TEXT;
BEGIN
  IF raw_phone IS NULL THEN
    RETURN '';
  END IF;
  digits := regexp_replace(raw_phone, '[^0-9]', '', 'g');
  IF digits LIKE '00212%' THEN
    digits := '212' || substr(digits, 6);
  ELSIF digits LIKE '0%' AND length(digits) = 10 THEN
    digits := '212' || substr(digits, 2);
  ELSIF length(digits) = 9 AND (digits LIKE '5%' OR digits LIKE '6%' OR digits LIKE '7%') THEN
    digits := '212' || digits;
  END IF;
  RETURN '+' || digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_customer_normalized_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.phone_normalized := public.normalize_moroccan_phone(NEW.phone);
  IF NEW.email IS NOT NULL AND btrim(NEW.email) <> '' THEN
    NEW.email_normalized := lower(btrim(NEW.email));
  ELSE
    NEW.email_normalized := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_customers_normalize
  BEFORE INSERT OR UPDATE OF phone, email ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_customer_normalized_fields();

-- -----------------------------------------------------------------------------
-- Création automatique du profil lors de l'inscription Supabase Auth
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone)
  VALUES (
    NEW.id,
    lower(NEW.email),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), '')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- Recalcul automatique du solde restant d'une commande lors d'un paiement
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalculate_order_payments()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
  v_paid NUMERIC(12,2);
  v_agreed NUMERIC(12,2);
BEGIN
  v_order_id := COALESCE(NEW.order_id, OLD.order_id);

  SELECT COALESCE(SUM(amount), 0)
    INTO v_paid
    FROM public.payments
   WHERE order_id = v_order_id
     AND status = 'confirmed';

  SELECT agreed_price
    INTO v_agreed
    FROM public.orders
   WHERE id = v_order_id;

  IF v_agreed IS NOT NULL THEN
    UPDATE public.orders
       SET paid_amount = v_paid,
           remaining_balance = GREATEST(v_agreed - v_paid, 0)
     WHERE id = v_order_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_payments_recalc_order
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.recalculate_order_payments();

-- -----------------------------------------------------------------------------
-- Validation de transition de livraison (delivered => delivered_at obligatoire)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_order_delivery_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'delivered' AND NEW.delivered_at IS NULL THEN
    NEW.delivered_at := now();
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status <> 'delivered' AND OLD.status = 'delivered' THEN
    -- Empêcher de perdre silencieusement la traçabilité
    NEW.delivered_at := OLD.delivered_at;
  END IF;
  -- Calcul cohérent du solde restant
  NEW.remaining_balance := GREATEST(NEW.agreed_price - NEW.paid_amount, 0);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_orders_delivery_rules
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_delivery_rules();

-- -----------------------------------------------------------------------------
-- Historique automatique des changements de statut des prospects
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_lead_closed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('won', 'lost') AND NEW.closed_at IS NULL THEN
    NEW.closed_at := now();
  ELSIF NEW.status NOT IN ('won', 'lost') AND TG_OP = 'UPDATE' AND OLD.status IN ('won', 'lost') THEN
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_leads_closed_at
  BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_lead_closed_at();

CREATE OR REPLACE FUNCTION public.log_lead_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_activities (
      dealership_id, lead_id, customer_id, activity_type, summary, to_status, created_by
    ) VALUES (
      NEW.dealership_id, NEW.id, NEW.customer_id, 'status_change',
      'Création du prospect', NEW.status::text, COALESCE(NEW.created_by, auth.uid())
    );
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.lead_activities (
      dealership_id, lead_id, customer_id, activity_type, summary, from_status, to_status, created_by
    ) VALUES (
      NEW.dealership_id, NEW.id, NEW.customer_id, 'status_change',
      format('Changement de statut : %s -> %s', OLD.status::text, NEW.status::text),
      OLD.status::text, NEW.status::text, auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_leads_status_log
  AFTER INSERT OR UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.log_lead_status_change();

-- -----------------------------------------------------------------------------
-- Prévention de conflit de réservation véhicule pour les essais routiers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_test_drive_conflict()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('cancelled', 'no_show') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.test_drives td
     WHERE td.dealership_id = NEW.dealership_id
       AND td.vehicle_id = NEW.vehicle_id
       AND td.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
       AND td.status NOT IN ('cancelled', 'no_show')
       AND tstzrange(td.starts_at, td.ends_at, '[)') && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'Conflit de réservation : ce véhicule est déjà réservé pour un essai sur ce créneau.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_test_drives_conflict
  BEFORE INSERT OR UPDATE ON public.test_drives
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_test_drive_conflict();

-- -----------------------------------------------------------------------------
-- Helpers RLS (SECURITY DEFINER pour éviter les récursions infinies)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_dealership_member(p_dealership_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.dealership_members dm
     WHERE dm.dealership_id = p_dealership_id
       AND dm.user_id = auth.uid()
       AND dm.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.get_user_dealership_role(p_dealership_id UUID)
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT dm.role
    FROM public.dealership_members dm
   WHERE dm.dealership_id = p_dealership_id
     AND dm.user_id = auth.uid()
     AND dm.is_active = true
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_dealership_admin_or_manager(p_dealership_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.dealership_members dm
     WHERE dm.dealership_id = p_dealership_id
       AND dm.user_id = auth.uid()
       AND dm.is_active = true
       AND dm.role IN ('admin', 'sales_manager')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_dealership_admin(p_dealership_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.dealership_members dm
     WHERE dm.dealership_id = p_dealership_id
       AND dm.user_id = auth.uid()
       AND dm.is_active = true
       AND dm.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_assigned_record(p_dealership_id UUID, p_owner_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.dealership_members dm
     WHERE dm.dealership_id = p_dealership_id
       AND dm.user_id = auth.uid()
       AND dm.is_active = true
       AND (
         dm.role = 'admin'
         OR dm.role = 'sales_manager'
         OR p_owner_id = auth.uid()
       )
  );
$$;

-- -----------------------------------------------------------------------------
-- Bucket privé Supabase Storage pour les documents clients
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'customer-documents',
  'customer-documents',
  false,
  10485760, -- 10 Mo
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Bucket privé ou contrôlé pour les photos véhicules
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vehicle-images',
  'vehicle-images',
  true,
  5242880, -- 5 Mo
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
