\set ON_ERROR_STOP on
SELECT current_database() ~ '^f0b_security_[a-z0-9]+$' AS fixture_database \gset
\if :fixture_database
\else
  \echo 'Execute apenas em um banco local descartável f0b_security_*.'
  \quit
\endif

CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email varchar, last_sign_in_at timestamptz);
CREATE TABLE public.clientes (user_id uuid);
CREATE TABLE public.servicos_prestados (user_id uuid, qtd_horas numeric, valor_total numeric);

INSERT INTO auth.users VALUES
  ('00000000-0000-4000-8000-000000000001', 'autor@example.test', '2026-08-01T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', 'outro@example.test', '2026-08-02T12:00:00Z');
INSERT INTO public.clientes VALUES ('00000000-0000-4000-8000-000000000001');
INSERT INTO public.servicos_prestados VALUES
  ('00000000-0000-4000-8000-000000000001', 8, 800),
  ('00000000-0000-4000-8000-000000000002', 17, 1700);

ALTER TABLE public.servicos_prestados ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.servicos_prestados TO authenticated;
CREATE POLICY fixture_read_own_services ON public.servicos_prestados
  FOR SELECT TO authenticated USING (user_id = '00000000-0000-4000-8000-000000000001');

CREATE FUNCTION public.get_admin_stats()
RETURNS TABLE (
  email varchar, last_sign_in_at timestamptz, total_clientes bigint, total_servicos bigint, total_horas numeric
)
LANGUAGE sql AS $function$
  SELECT NULL::varchar, NULL::timestamptz, 0::bigint, 0::bigint, 0::numeric WHERE false;
$function$;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO PUBLIC, anon, authenticated, service_role;

CREATE VIEW public.relatorio_mensal AS
  SELECT sum(qtd_horas) AS horas, sum(valor_total) AS valor FROM public.servicos_prestados;
GRANT SELECT ON public.relatorio_mensal TO PUBLIC, anon, authenticated, service_role;

\ir ../supabase/migrations/20261205131234_restringir_get_admin_stats.sql
\ir ../supabase/migrations/20261205131241_restringir_relatorio_mensal.sql

DO $test$
DECLARE
  role_name name;
  own_report record;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']::name[] LOOP
    IF has_function_privilege(role_name, 'public.get_admin_stats()', 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected execute permission for %', role_name;
    END IF;
    IF has_table_privilege(role_name, 'public.relatorio_mensal', 'SELECT') THEN
      RAISE EXCEPTION 'Unexpected select permission for %', role_name;
    END IF;
  END LOOP;

  IF (SELECT prosecdef FROM pg_proc WHERE oid = 'public.get_admin_stats()'::regprocedure) THEN
    RAISE EXCEPTION 'Expected SECURITY INVOKER for the function';
  END IF;

  SELECT * INTO STRICT own_report FROM public.get_admin_stats()
    WHERE email = 'autor@example.test';
  IF (own_report.total_clientes, own_report.total_servicos, own_report.total_horas)
      IS DISTINCT FROM (1::bigint, 1::bigint, 8::numeric) THEN
    RAISE EXCEPTION 'Administrative output changed';
  END IF;
END
$test$;

BEGIN;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;
GRANT SELECT ON public.relatorio_mensal TO authenticated;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  report_row record;
BEGIN
  BEGIN
    PERFORM public.get_admin_stats();
    RAISE EXCEPTION 'Unexpected access after an explicit grant';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  SELECT * INTO STRICT report_row FROM public.relatorio_mensal;
  IF (report_row.horas, report_row.valor) IS DISTINCT FROM (8::numeric, 800::numeric) THEN
    RAISE EXCEPTION 'Monthly report did not respect caller RLS';
  END IF;
END
$test$;
ROLLBACK;

SELECT 'Contenções SQL validadas no banco fictício.' AS result;
