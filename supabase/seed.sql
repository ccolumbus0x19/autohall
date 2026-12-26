-- =============================================================================
-- Auto Hall CRM – Données d'initialisation (Modèle configurable)
-- IMPORTANT : Les véhicules ci-dessous sont des EXEMPLES DE CONFIGURATION
-- marqués is_sample_data = true. Ils ne représentent PAS le stock ou les tarifs
-- réels en temps réel d'Auto Hall. Les administrateurs doivent les mettre à jour
-- ou les remplacer via le module Catalogue Véhicules.
-- =============================================================================

INSERT INTO public.dealerships (
  id, name, code, city, address, phone, email, currency, default_vat_rate, is_active
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  'Auto Hall – Concession Principale (Exemple)',
  'AH-CAS-01',
  'Casablanca',
  'Boulevard Lalla Yacout, Casablanca (à configurer)',
  '+212522000000',
  'contact@concession-exemple.ma',
  'MAD',
  20.00,
  true
)
ON CONFLICT (code) DO NOTHING;

-- Exemples de fiches véhicules configurables (à remplacer par le catalogue officiel)
INSERT INTO public.vehicles (
  dealership_id, brand, model, version, model_year, fuel_type, transmission,
  engine, horsepower, exterior_color, interior_color, selling_price,
  availability, stock_reference, is_sample_data, specs
) VALUES
  (
    '11111111-1111-1111-1111-111111111111',
    'Modèle Exemple A', 'Berline Compacte', 'Confort (à configurer)', 2026,
    'essence', 'manuelle', '1.2L Turbo', 110, 'Gris Métallisé', 'Tissu Anthracite',
    0, 'available', 'EX-001', true,
    '{"note": "Renseigner les caractéristiques et le tarif officiel dans le catalogue."}'::jsonb
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    'Modèle Exemple B', 'SUV Urbain', 'Premium (à configurer)', 2026,
    'hybride', 'automatique', '1.6L Hybride', 145, 'Bleu Nuit', 'Cuir Noir',
    0, 'available', 'EX-002', true,
    '{"note": "Renseigner les caractéristiques et le tarif officiel dans le catalogue."}'::jsonb
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    'Modèle Exemple C', 'Utilitaire Léger', 'Pro Fourgon (à configurer)', 2026,
    'diesel', 'manuelle', '1.5L Diesel', 100, 'Blanc Glacier', 'Tissu Renforcé',
    0, 'available', 'EX-003', true,
    '{"note": "Renseigner les caractéristiques et le tarif officiel dans le catalogue."}'::jsonb
  )
ON CONFLICT DO NOTHING;

-- Objectif mensuel initial configurable (à ajuster par l'administrateur)
INSERT INTO public.sales_targets (
  dealership_id, user_id, period_month, target_units, target_revenue
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  NULL,
  date_trunc('month', CURRENT_DATE)::date,
  15,
  3500000
)
ON CONFLICT DO NOTHING;

-- =============================================================================
-- Pour attribuer le rôle ADMINISTRATEUR après la création de votre premier
-- compte utilisateur via l'interface /register ou Supabase Auth, exécutez :
--
-- INSERT INTO public.dealership_members (dealership_id, user_id, role, is_active)
-- SELECT
--   '11111111-1111-1111-1111-111111111111',
--   id,
--   'admin',
--   true
-- FROM public.profiles
-- WHERE email = 'admin@votre-concession.ma'
-- ON CONFLICT (dealership_id, user_id) DO UPDATE SET role = 'admin', is_active = true;
-- =============================================================================
