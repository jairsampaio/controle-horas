BEGIN;

REVOKE ALL PRIVILEGES ON FUNCTION public.get_admin_stats()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_stats()
RETURNS TABLE (
    email character varying,
    last_sign_in_at timestamp with time zone,
    total_clientes bigint,
    total_servicos bigint,
    total_horas numeric
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF current_user IS DISTINCT FROM 'postgres' THEN
        RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        au.email::character varying,
        au.last_sign_in_at,
        (SELECT count(*) FROM public.clientes c WHERE c.user_id = au.id),
        (SELECT count(*) FROM public.servicos_prestados s WHERE s.user_id = au.id),
        (SELECT coalesce(sum(s.qtd_horas), 0) FROM public.servicos_prestados s WHERE s.user_id = au.id)
    FROM auth.users au
    ORDER BY au.last_sign_in_at DESC;
END;
$function$;

COMMIT;
