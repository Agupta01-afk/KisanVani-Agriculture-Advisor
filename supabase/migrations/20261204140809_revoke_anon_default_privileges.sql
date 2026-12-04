/*
# Revoke default table privileges from anon (least privilege)

1. Purpose
   Supabase grants ALL table privileges to `anon` and `authenticated` by
   default on new tables. Row Level Security already prevents unauthorized
   row access (verified: an anon-key read of a private table returns zero
   rows), but table-level grants should still match exactly what the app
   needs. This migration removes privileges the app never uses.

2. Changes
   - Revoke ALL from `anon` on the fully private tables (profiles, crops,
     health records, recommendations, scans, notifications, chat history).
     Anon users have no policies there and never touch these tables.
   - Revoke write privileges (INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/
     TRIGGER) from `anon` on the public-read tables (weather_data,
     mandi_prices, community_posts, community_likes, community_comments),
     keeping only SELECT, which their public-read policies allow.
   - `authenticated` keeps its grants: per-verb owner-scoped RLS policies
     added in the schema migration decide which rows it can touch.

3. Security
   - Defense in depth: even if a policy were ever miswritten, the anon
     role would still lack the table privilege for private data.
   - No data is read, changed, or deleted.
*/

REVOKE ALL ON public.users_profiles FROM anon;
REVOKE ALL ON public.crops FROM anon;
REVOKE ALL ON public.crop_health_records FROM anon;
REVOKE ALL ON public.farming_recommendations FROM anon;
REVOKE ALL ON public.crop_scans FROM anon;
REVOKE ALL ON public.notifications FROM anon;
REVOKE ALL ON public.chat_history FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.weather_data FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.mandi_prices FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.community_posts FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.community_likes FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.community_comments FROM anon;