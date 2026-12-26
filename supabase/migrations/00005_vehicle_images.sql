-- =============================================================================
-- Auto Hall CRM – Galerie d'images véhicules optimisées WebP
-- Migration 00005 : Table vehicle_images, bucket privé, RLS et RPC atomiques
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper sécurisé de conversion UUID (évite les erreurs RLS sur chemins invalides)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.try_cast_uuid(p_value TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN p_value::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Table public.vehicle_images (stocke le chemin Storage, jamais de binaire ni d'URL signée)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicle_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES public.dealerships(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  optimized_size BIGINT NOT NULL CHECK (optimized_size > 0 AND optimized_size <= 1048576),
  original_size BIGINT NOT NULL CHECK (original_size > 0),
  mime_type TEXT NOT NULL DEFAULT 'image/webp' CHECK (mime_type = 'image/webp'),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_vehicle_images_webp_path CHECK (
    storage_path ~ '^vehicles/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[a-zA-Z0-9._-]+\.webp$'
  )
);

CREATE INDEX IF NOT EXISTS idx_vehicle_images_vehicle_order
  ON public.vehicle_images(vehicle_id, display_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_vehicle_images_dealership
  ON public.vehicle_images(dealership_id);

-- Garantit au plus une seule image principale par véhicule
CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicle_images_single_primary
  ON public.vehicle_images(vehicle_id)
  WHERE is_primary = true;

DROP TRIGGER IF EXISTS trg_vehicle_images_updated_at ON public.vehicle_images;
CREATE TRIGGER trg_vehicle_images_updated_at
  BEFORE UPDATE ON public.vehicle_images
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Limite maximale d'images par véhicule (15 photos) et cohérence concession
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_vehicle_image_constraints()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dealership_id UUID;
  v_count INTEGER;
  v_max_images CONSTANT INTEGER := 15;
BEGIN
  SELECT v.dealership_id
    INTO v_dealership_id
    FROM public.vehicles v
   WHERE v.id = NEW.vehicle_id;

  IF v_dealership_id IS NULL THEN
    RAISE EXCEPTION 'Véhicule introuvable.';
  END IF;

  IF NEW.dealership_id <> v_dealership_id THEN
    RAISE EXCEPTION 'Incohérence entre la concession et le véhicule.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT COUNT(*)
      INTO v_count
      FROM public.vehicle_images vi
     WHERE vi.vehicle_id = NEW.vehicle_id;

    IF v_count >= v_max_images THEN
      RAISE EXCEPTION 'Limite atteinte : maximum % photos par véhicule.', v_max_images;
    END IF;
  END IF;

  -- Vérifie que le préfixe storage_path correspond exactement à la concession et au véhicule
  IF split_part(NEW.storage_path, '/', 2) <> NEW.dealership_id::text
     OR split_part(NEW.storage_path, '/', 3) <> NEW.vehicle_id::text THEN
    RAISE EXCEPTION 'Chemin Storage invalide pour ce véhicule.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vehicle_images_constraints ON public.vehicle_images;
CREATE TRIGGER trg_vehicle_images_constraints
  BEFORE INSERT OR UPDATE OF vehicle_id, dealership_id, storage_path ON public.vehicle_images
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_vehicle_image_constraints();

-- -----------------------------------------------------------------------------
-- 4. RPC atomiques pour définir l'image principale et réordonner la galerie
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_primary_vehicle_image(
  p_vehicle_id UUID,
  p_image_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dealership_id UUID;
BEGIN
  SELECT v.dealership_id
    INTO v_dealership_id
    FROM public.vehicles v
   WHERE v.id = p_vehicle_id;

  IF v_dealership_id IS NULL THEN
    RAISE EXCEPTION 'Véhicule introuvable.';
  END IF;

  IF NOT public.is_dealership_admin_or_manager(v_dealership_id) THEN
    RAISE EXCEPTION 'Permission insuffisante pour modifier les photos de ce véhicule.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.vehicle_images
     WHERE id = p_image_id
       AND vehicle_id = p_vehicle_id
       AND dealership_id = v_dealership_id
  ) THEN
    RAISE EXCEPTION 'Image introuvable pour ce véhicule.';
  END IF;

  UPDATE public.vehicle_images
     SET is_primary = false
   WHERE vehicle_id = p_vehicle_id
     AND dealership_id = v_dealership_id
     AND is_primary = true
     AND id <> p_image_id;

  UPDATE public.vehicle_images
     SET is_primary = true
   WHERE id = p_image_id
     AND vehicle_id = p_vehicle_id
     AND dealership_id = v_dealership_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_vehicle_images(
  p_vehicle_id UUID,
  p_image_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dealership_id UUID;
  v_idx INTEGER;
  v_id UUID;
BEGIN
  SELECT v.dealership_id
    INTO v_dealership_id
    FROM public.vehicles v
   WHERE v.id = p_vehicle_id;

  IF v_dealership_id IS NULL THEN
    RAISE EXCEPTION 'Véhicule introuvable.';
  END IF;

  IF NOT public.is_dealership_admin_or_manager(v_dealership_id) THEN
    RAISE EXCEPTION 'Permission insuffisante pour réordonner les photos.';
  END IF;

  IF p_image_ids IS NULL OR array_length(p_image_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  FOR v_idx IN 1..array_length(p_image_ids, 1) LOOP
    v_id := p_image_ids[v_idx];
    UPDATE public.vehicle_images
       SET display_order = v_idx - 1
     WHERE id = v_id
       AND vehicle_id = p_vehicle_id
       AND dealership_id = v_dealership_id;
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) sur public.vehicle_images
-- -----------------------------------------------------------------------------
ALTER TABLE public.vehicle_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vehicle_images_select ON public.vehicle_images;
CREATE POLICY vehicle_images_select ON public.vehicle_images
  FOR SELECT USING (public.is_dealership_member(dealership_id));

DROP POLICY IF EXISTS vehicle_images_insert ON public.vehicle_images;
CREATE POLICY vehicle_images_insert ON public.vehicle_images
  FOR INSERT WITH CHECK (
    public.is_dealership_admin_or_manager(dealership_id)
    AND mime_type = 'image/webp'
    AND optimized_size > 0
    AND optimized_size <= 1048576
  );

DROP POLICY IF EXISTS vehicle_images_update ON public.vehicle_images;
CREATE POLICY vehicle_images_update ON public.vehicle_images
  FOR UPDATE USING (public.is_dealership_admin_or_manager(dealership_id))
  WITH CHECK (
    public.is_dealership_admin_or_manager(dealership_id)
    AND mime_type = 'image/webp'
    AND optimized_size > 0
    AND optimized_size <= 1048576
  );

DROP POLICY IF EXISTS vehicle_images_delete ON public.vehicle_images;
CREATE POLICY vehicle_images_delete ON public.vehicle_images
  FOR DELETE USING (public.is_dealership_admin_or_manager(dealership_id));

-- -----------------------------------------------------------------------------
-- 6. Privilèges explicites (cohérent avec 00004_grants.sql)
-- -----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_images TO authenticated;
GRANT ALL PRIVILEGES ON public.vehicle_images TO service_role;
GRANT EXECUTE ON FUNCTION public.try_cast_uuid(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_primary_vehicle_image(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reorder_vehicle_images(UUID, UUID[]) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Bucket privé vehicle-images : WebP uniquement, 1 Mo max après optimisation
-- Structure des chemins : vehicles/{dealership_id}/{vehicle_id}/{filename}.webp
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vehicle-images',
  'vehicle-images',
  false,
  1048576, -- 1 Mo max après optimisation
  ARRAY['image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/webp'];

DROP POLICY IF EXISTS storage_vehicle_images_select ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_images_manage ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_images_insert ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_images_update ON storage.objects;
DROP POLICY IF EXISTS storage_vehicle_images_delete ON storage.objects;

CREATE POLICY storage_vehicle_images_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'vehicle-images'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND public.is_dealership_member(public.try_cast_uuid((storage.foldername(name))[2]))
  );

CREATE POLICY storage_vehicle_images_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'vehicle-images'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND lower(name) LIKE '%.webp'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
    AND public.try_cast_uuid((storage.foldername(name))[3]) IS NOT NULL
  );

CREATE POLICY storage_vehicle_images_update ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'vehicle-images'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  ) WITH CHECK (
    bucket_id = 'vehicle-images'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND lower(name) LIKE '%.webp'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  );

CREATE POLICY storage_vehicle_images_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'vehicle-images'
    AND (storage.foldername(name))[1] = 'vehicles'
    AND public.is_dealership_admin_or_manager(public.try_cast_uuid((storage.foldername(name))[2]))
  );

NOTIFY pgrst, 'reload schema';
