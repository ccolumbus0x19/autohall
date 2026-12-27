-- =============================================================================
-- Auto Hall CRM – Politiques DELETE admin pour réinitialisation complète
-- Migration 00007 : Autorise les administrateurs à purger notifications et audit_logs
-- =============================================================================

DROP POLICY IF EXISTS notifications_delete_admin ON public.notifications;
CREATE POLICY notifications_delete_admin ON public.notifications
  FOR DELETE USING (public.is_dealership_admin(dealership_id));

DROP POLICY IF EXISTS audit_logs_delete_admin ON public.audit_logs;
CREATE POLICY audit_logs_delete_admin ON public.audit_logs
  FOR DELETE USING (
    dealership_id IS NOT NULL AND public.is_dealership_admin(dealership_id)
  );

NOTIFY pgrst, 'reload schema';
