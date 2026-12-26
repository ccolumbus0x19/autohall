-- =============================================================================
-- Auto Hall CRM – Politiques Row Level Security (RLS)
-- Isolation stricte par concession + contrôle d'accès basé sur les rôles (RBAC)
-- =============================================================================

-- Activer RLS sur toutes les tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealerships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealership_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_vehicle_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_drives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- PROFILES
-- -----------------------------------------------------------------------------
CREATE POLICY profiles_select_same_dealership ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.dealership_members m1
      JOIN public.dealership_members m2 ON m1.dealership_id = m2.dealership_id
      WHERE m1.user_id = auth.uid() AND m1.is_active = true
        AND m2.user_id = profiles.id
    )
  );

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- -----------------------------------------------------------------------------
-- DEALERSHIPS
-- -----------------------------------------------------------------------------
CREATE POLICY dealerships_select_member ON public.dealerships
  FOR SELECT USING (public.is_dealership_member(id));

CREATE POLICY dealerships_update_admin ON public.dealerships
  FOR UPDATE USING (public.is_dealership_admin(id))
  WITH CHECK (public.is_dealership_admin(id));

-- -----------------------------------------------------------------------------
-- DEALERSHIP_MEMBERS
-- -----------------------------------------------------------------------------
CREATE POLICY members_select_same_dealership ON public.dealership_members
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY members_manage_admin ON public.dealership_members
  FOR ALL USING (public.is_dealership_admin(dealership_id))
  WITH CHECK (public.is_dealership_admin(dealership_id));

-- -----------------------------------------------------------------------------
-- CUSTOMERS (isolation concession + vendeur voit ses clients, manager/admin voient tout)
-- -----------------------------------------------------------------------------
CREATE POLICY customers_select ON public.customers
  FOR SELECT USING (
    public.can_access_assigned_record(dealership_id, assigned_to)
    OR created_by = auth.uid()
  );

CREATE POLICY customers_insert ON public.customers
  FOR INSERT WITH CHECK (
    public.is_dealership_member(dealership_id)
    AND (public.is_dealership_admin_or_manager(dealership_id) OR assigned_to = auth.uid() OR assigned_to IS NULL)
  );

CREATE POLICY customers_update ON public.customers
  FOR UPDATE USING (
    public.can_access_assigned_record(dealership_id, assigned_to)
  ) WITH CHECK (
    public.can_access_assigned_record(dealership_id, assigned_to)
  );

CREATE POLICY customers_delete_admin ON public.customers
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

-- -----------------------------------------------------------------------------
-- VEHICLES (visible par tous les membres de la concession, géré par admin/manager)
-- -----------------------------------------------------------------------------
CREATE POLICY vehicles_select ON public.vehicles
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY vehicles_insert ON public.vehicles
  FOR INSERT WITH CHECK (public.is_dealership_admin_or_manager(dealership_id));

CREATE POLICY vehicles_update ON public.vehicles
  FOR UPDATE USING (public.is_dealership_admin_or_manager(dealership_id))
  WITH CHECK (public.is_dealership_admin_or_manager(dealership_id));

CREATE POLICY vehicles_delete ON public.vehicles
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

-- -----------------------------------------------------------------------------
-- CUSTOMER_VEHICLE_INTERESTS & CUSTOMER_NOTES
-- -----------------------------------------------------------------------------
CREATE POLICY interests_all ON public.customer_vehicle_interests
  FOR ALL USING (public.is_dealership_member(dealership_id))
  WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY notes_select ON public.customer_notes
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY notes_insert ON public.customer_notes
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id) AND created_by = auth.uid());

CREATE POLICY notes_update_own_or_admin ON public.customer_notes
  FOR UPDATE USING (created_by = auth.uid() OR public.is_dealership_admin(dealership_id));

CREATE POLICY notes_delete_own_or_admin ON public.customer_notes
  FOR DELETE USING (created_by = auth.uid() OR public.is_dealership_admin(dealership_id));

-- -----------------------------------------------------------------------------
-- LEADS & LEAD_ACTIVITIES
-- -----------------------------------------------------------------------------
CREATE POLICY leads_select ON public.leads
  FOR SELECT USING (
    public.can_access_assigned_record(dealership_id, assigned_to)
    OR created_by = auth.uid()
  );

CREATE POLICY leads_insert ON public.leads
  FOR INSERT WITH CHECK (
    public.is_dealership_member(dealership_id)
    AND (public.is_dealership_admin_or_manager(dealership_id) OR assigned_to = auth.uid() OR assigned_to IS NULL)
  );

CREATE POLICY leads_update ON public.leads
  FOR UPDATE USING (
    public.can_access_assigned_record(dealership_id, assigned_to)
  ) WITH CHECK (
    public.can_access_assigned_record(dealership_id, assigned_to)
  );

CREATE POLICY leads_delete_admin ON public.leads
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

CREATE POLICY lead_activities_select ON public.lead_activities
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY lead_activities_insert ON public.lead_activities
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

-- -----------------------------------------------------------------------------
-- APPOINTMENTS & TEST_DRIVES
-- -----------------------------------------------------------------------------
CREATE POLICY appointments_select ON public.appointments
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY appointments_insert ON public.appointments
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY appointments_update ON public.appointments
  FOR UPDATE USING (public.can_access_assigned_record(dealership_id, assigned_to))
  WITH CHECK (public.can_access_assigned_record(dealership_id, assigned_to));

CREATE POLICY appointments_delete ON public.appointments
  FOR DELETE USING (
    public.is_dealership_admin_or_manager(dealership_id) OR assigned_to = auth.uid()
  );

CREATE POLICY test_drives_select ON public.test_drives
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY test_drives_insert ON public.test_drives
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY test_drives_update ON public.test_drives
  FOR UPDATE USING (public.can_access_assigned_record(dealership_id, assigned_to))
  WITH CHECK (public.can_access_assigned_record(dealership_id, assigned_to));

CREATE POLICY test_drives_delete ON public.test_drives
  FOR DELETE USING (public.is_dealership_admin_or_manager(dealership_id));

-- -----------------------------------------------------------------------------
-- QUOTATIONS, QUOTATION_ITEMS, QUOTATION_REVISIONS
-- -----------------------------------------------------------------------------
CREATE POLICY quotations_select ON public.quotations
  FOR SELECT USING (
    public.can_access_assigned_record(dealership_id, salesperson_id)
    OR created_by = auth.uid()
  );

CREATE POLICY quotations_insert ON public.quotations
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY quotations_update ON public.quotations
  FOR UPDATE USING (public.can_access_assigned_record(dealership_id, salesperson_id))
  WITH CHECK (public.can_access_assigned_record(dealership_id, salesperson_id));

CREATE POLICY quotations_delete_admin ON public.quotations
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

CREATE POLICY quotation_items_all ON public.quotation_items
  FOR ALL USING (public.is_dealership_member(dealership_id))
  WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY quotation_revisions_select ON public.quotation_revisions
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY quotation_revisions_insert ON public.quotation_revisions
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

-- -----------------------------------------------------------------------------
-- ORDERS & PAYMENTS
-- -----------------------------------------------------------------------------
CREATE POLICY orders_select ON public.orders
  FOR SELECT USING (
    public.can_access_assigned_record(dealership_id, salesperson_id)
    OR created_by = auth.uid()
  );

CREATE POLICY orders_insert ON public.orders
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY orders_update ON public.orders
  FOR UPDATE USING (public.can_access_assigned_record(dealership_id, salesperson_id))
  WITH CHECK (public.can_access_assigned_record(dealership_id, salesperson_id));

CREATE POLICY orders_delete_admin ON public.orders
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

CREATE POLICY payments_select ON public.payments
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY payments_insert ON public.payments
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY payments_update_manager ON public.payments
  FOR UPDATE USING (public.is_dealership_admin_or_manager(dealership_id))
  WITH CHECK (public.is_dealership_admin_or_manager(dealership_id));

CREATE POLICY payments_delete_admin ON public.payments
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

-- -----------------------------------------------------------------------------
-- FOLLOW_UPS
-- -----------------------------------------------------------------------------
CREATE POLICY follow_ups_select ON public.follow_ups
  FOR SELECT USING (
    public.can_access_assigned_record(dealership_id, assigned_to)
    OR created_by = auth.uid()
  );

CREATE POLICY follow_ups_insert ON public.follow_ups
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY follow_ups_update ON public.follow_ups
  FOR UPDATE USING (public.can_access_assigned_record(dealership_id, assigned_to))
  WITH CHECK (public.can_access_assigned_record(dealership_id, assigned_to));

CREATE POLICY follow_ups_delete ON public.follow_ups
  FOR DELETE USING (
    public.is_dealership_admin_or_manager(dealership_id) OR assigned_to = auth.uid()
  );

-- -----------------------------------------------------------------------------
-- CUSTOMER_DOCUMENTS
-- -----------------------------------------------------------------------------
CREATE POLICY documents_select ON public.customer_documents
  FOR SELECT USING (public.is_dealership_member(dealership_id));

CREATE POLICY documents_insert ON public.customer_documents
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

CREATE POLICY documents_delete ON public.customer_documents
  FOR DELETE USING (
    public.is_dealership_admin_or_manager(dealership_id) OR uploaded_by = auth.uid()
  );

-- -----------------------------------------------------------------------------
-- SALES_TARGETS
-- -----------------------------------------------------------------------------
CREATE POLICY targets_select ON public.sales_targets
  FOR SELECT USING (
    public.is_dealership_admin_or_manager(dealership_id)
    OR (public.is_dealership_member(dealership_id) AND (user_id = auth.uid() OR user_id IS NULL))
  );

CREATE POLICY targets_manage_admin_manager ON public.sales_targets
  FOR ALL USING (public.is_dealership_admin_or_manager(dealership_id))
  WITH CHECK (public.is_dealership_admin_or_manager(dealership_id));

-- -----------------------------------------------------------------------------
-- NOTIFICATIONS
-- -----------------------------------------------------------------------------
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_insert_member ON public.notifications
  FOR INSERT WITH CHECK (public.is_dealership_member(dealership_id));

-- -----------------------------------------------------------------------------
-- AUDIT_LOGS (lecture réservée admin/manager, insertion par membres authentifiés)
-- -----------------------------------------------------------------------------
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT USING (
    dealership_id IS NOT NULL AND public.is_dealership_admin_or_manager(dealership_id)
  );

CREATE POLICY audit_logs_insert ON public.audit_logs
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (dealership_id IS NULL OR public.is_dealership_member(dealership_id))
  );

-- -----------------------------------------------------------------------------
-- STORAGE POLICIES – Bucket privé customer-documents
-- Format du chemin : {dealership_id}/{customer_id}/{uuid}-{filename}
-- -----------------------------------------------------------------------------
CREATE POLICY storage_customer_docs_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'customer-documents'
    AND public.is_dealership_member((storage.foldername(name))[1]::uuid)
  );

CREATE POLICY storage_customer_docs_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'customer-documents'
    AND public.is_dealership_member((storage.foldername(name))[1]::uuid)
  );

CREATE POLICY storage_customer_docs_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'customer-documents'
    AND public.is_dealership_admin_or_manager((storage.foldername(name))[1]::uuid)
  );

CREATE POLICY storage_vehicle_images_select ON storage.objects
  FOR SELECT USING (bucket_id = 'vehicle-images');

CREATE POLICY storage_vehicle_images_manage ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'vehicle-images'
    AND public.is_dealership_admin_or_manager((storage.foldername(name))[1]::uuid)
  );
