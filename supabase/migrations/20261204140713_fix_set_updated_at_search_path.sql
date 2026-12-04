/*
# Pin search_path on set_updated_at trigger function

1. Purpose
   Fixes the security advisor warning "Function search path mutable" for
   `public.set_updated_at()`. The function previously ran with a
   caller-controlled search path; pinning it to an empty search path with
   fully qualified names prevents search-path hijacking.

2. Changes
   - Alters `public.set_updated_at()` to `SET search_path = ''` (body already
     references columns implicitly on NEW, no unqualified relations used).
   - No tables, columns, policies, or grants are modified.

3. Security
   - EXECUTE remains revoked from PUBLIC/anon; only table owners (and the
     trigger mechanism) need it.
*/

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;