-- 002_rls_and_storage.sql
-- Row Level Security policies and private Supabase Storage bucket configuration

-- Private schema for SECURITY DEFINER helper so it is never exposed via Data API
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Helper: Verify caller is an authenticated Supabase user with an active evaluator profile
CREATE OR REPLACE FUNCTION private.is_active_evaluator()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.auth_user_id = (SELECT auth.uid())
          AND u.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION private.is_active_evaluator() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.is_active_evaluator() FROM anon;
GRANT EXECUTE ON FUNCTION private.is_active_evaluator() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM anon, authenticated;

-- Explicit schema & table grants for Supabase Data API
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Enable RLS across all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.functionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distinct_name_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quarterly_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.indicator_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_indicator_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exclusion_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quarterly_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quarterly_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nominations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_history ENABLE ROW LEVEL SECURITY;

-- Users policies
DROP POLICY IF EXISTS "evaluators_read_users" ON public.users;
CREATE POLICY "evaluators_read_users" ON public.users
    FOR SELECT TO authenticated
    USING (private.is_active_evaluator() OR auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "evaluators_update_self" ON public.users;
CREATE POLICY "evaluators_update_self" ON public.users
    FOR UPDATE TO authenticated
    USING (auth_user_id = (SELECT auth.uid()))
    WITH CHECK (auth_user_id = (SELECT auth.uid()));

-- Shared evaluator CRUD policies for operational tables
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'system_settings',
        'departments',
        'functionals',
        'members',
        'member_aliases',
        'distinct_name_pairs',
        'quarterly_evaluations',
        'monthly_reports',
        'monthly_scores',
        'indicator_mappings',
        'manual_indicator_values',
        'exclusion_records',
        'quarterly_scores',
        'quarterly_results',
        'nominations',
        'nomination_notes',
        'evaluation_history'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('DROP POLICY IF EXISTS "evaluators_all_%s" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "evaluators_all_%s" ON public.%I FOR ALL TO authenticated USING (private.is_active_evaluator()) WITH CHECK (private.is_active_evaluator());',
            tbl, tbl
        );
    END LOOP;
END $$;

-- Private Supabase Storage Bucket for Monthly R&R spreadsheets and exclusion imports
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'rnr-uploads',
    'rnr-uploads',
    FALSE,
    52428800,
    ARRAY[
        'text/csv',
        'application/csv',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/octet-stream'
    ]
)
ON CONFLICT (id) DO UPDATE SET
    public = FALSE,
    file_size_limit = 52428800;

DROP POLICY IF EXISTS "evaluators_storage_select" ON storage.objects;
CREATE POLICY "evaluators_storage_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'rnr-uploads' AND private.is_active_evaluator());

DROP POLICY IF EXISTS "evaluators_storage_insert" ON storage.objects;
CREATE POLICY "evaluators_storage_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'rnr-uploads' AND private.is_active_evaluator());

DROP POLICY IF EXISTS "evaluators_storage_update" ON storage.objects;
CREATE POLICY "evaluators_storage_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'rnr-uploads' AND private.is_active_evaluator())
    WITH CHECK (bucket_id = 'rnr-uploads' AND private.is_active_evaluator());

DROP POLICY IF EXISTS "evaluators_storage_delete" ON storage.objects;
CREATE POLICY "evaluators_storage_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'rnr-uploads' AND private.is_active_evaluator());
