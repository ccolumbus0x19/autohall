-- =============================================================================
-- Auto Hall CRM – Fiche technique PDF par véhicule + partage client public
-- Migration 00006 : Colonnes spec_sheet_* + token de partage + bucket PDF
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Colonnes de métadonnées sur public.vehicles (chemin Storage uniquement)
-- -----------------------------------------------------------------------------
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS spec_sheet_path TEXT,
  ADD COLUMN IF NOT EXISTS spec_sheet_filename TEXT,
  ADD COLUMN IF NOT EXISTS spec_sheet_size BIGINT,
  ADD COLUMN IF NOT EXISTS spec_sheet_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS spec_sheet_share_token UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicles_spec_sheet_share_token
  ON public.vehicles(spec_sheet_share_token);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicles_spec_sheet_size'
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT chk_vehicles_spec_sheet_size
      CHECK (spec_sheet_size IS NULL OR (spec_sheet_size > 0 AND spec_sheet_size <= 15728640));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicles_spec_sheet_path'
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT chk_vehicles_spec_sheet_path
      CHECK (
        spec_sheet_path IS NULL
        OR spec_sheet_path ~ '^vehicles/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/spec_[a-zA-Z0-9._-]+\.pdf$'
      );
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. RPC publique sécurisée (retourne uniquement les infos brochure autorisées)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_vehicle_spec_sheet(p_token UUID)
RETURNS TABLE (
  id UUID,
  brand TEXT,
  model TEXT,
  version TEXT,
  model_year INTEGER,
  fuel_type fuel_type,
  transmission transmission_type,
  engine TEXT,
  horsepower INTEGER,
  exterior_color TEXT,
  selling_price NUMERIC,
  availability vehicle_availability,
  spec_sheet_path TEXT,
  spec_sheet_filename TEXT,
  spec_sheet_size BIGINT,
  dealership_name TEXT,
  dealership_city TEXT,
  dealership_phone TEXT,
  dealership_email TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    v.id,
    v.brand,
    v.model,
    v.version,
    v.model_year,
    v.fuel_type,
    v.transmission,
    v.engine,
    v.horsepower,
    v.exterior_color,
    v.selling_price,
    v.availability,
    v.spec_sheet_path,
    v.spec_sheet_filename,
    v.spec_sheet_size,
    d.name AS dealership_name,
    d.city AS dealership_city,
    d.phone AS dealership_phone,
    d.email AS dealership_email
  FROM public.vehicles v
  JOIN public.dealerships d ON d.id = v.dealership_id
  WHERE v.spec_sheet_share_token = p_token
    AND v.is_archived = false
    AND v.spec_sheet_path IS NOT NULL
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_vehicle_spec_sheet(UUID) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Bucket vehicle-spec-sheets : lecture publique par chemin aléatoire unique,
--    écriture/suppression strictement réservées aux admin / directeurs commerciaux
-- Structure : vehicles/{dealership_id}/{vehicle_id}/spec_{ts}_{rand}.pdf
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vehicle-spec-sheets',
  'vehicle-spec-sheets',
  true,
  15728640, -- 15 Mo max
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 15728640,
  allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS storage_vehicle_spec_sheets_select ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_spec_sheets_insert ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_spec_sheets_update ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_spec_sheets_delete ON storage.objects;

CREATE POLICY storage_vehicle_spec_sheets_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'vehicle-spec-sheets'
    AND (storage.foldername(name))[1] = 'vehicles'
  );

CREATE POLICY storage_vehicle_spec_sheets_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'vehicle-spec-sheets'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND lower(name) LIKE '%.pdf'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
    AND public.try_cast_uuid((storage.foldername(name))[3]) IS NOT NULL
  );

CREATE POLICY storage_vehicle_spec_sheets_update ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'vehicle-spec-sheets'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  ) WITH CHECK (
    bucket_id = 'vehicle-spec-sheets'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND lower(name) LIKE '%.pdf'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  );

CREATE POLICY storage_vehicle_spec_sheets_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'vehicle-spec-sheets'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  );

NOTIFY pgrst, 'reload schema';
