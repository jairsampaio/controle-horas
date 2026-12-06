BEGIN;

REVOKE ALL PRIVILEGES ON TABLE public.relatorio_mensal
    FROM PUBLIC, anon, authenticated, service_role;

ALTER VIEW public.relatorio_mensal SET (security_invoker = true);

COMMIT;
