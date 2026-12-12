-- supabase/staging/sql/20261212_f3e_clientes_erp10_cada_noche_prueba.sql
--
-- SOLO STAGING. Prueba del F3e (20261212T1749_f3e_clientes_erp10_cada_noche), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo:
-- public.conta_cegid_clientes_despertar() y el trabajo de pg_cron conta-cegid-clientes-noche.
--   1. La función existe, es SECURITY DEFINER y nadie de fuera (anon, authenticated) la puede llamar.
--   2. El trabajo de cron existe, una sola vez, a los 40 de cada hora, y llama a la función.
--   3. Fuera de las 04 de Madrid no hace nada (devuelve 0) y no encola ninguna llamada (net.http_request_queue no crece).
begin;
do $$
declare v_def boolean; v_n integer; v_cola_antes bigint; v_cola_despues bigint; v_hora integer;
begin
  select p.prosecdef into v_def from pg_proc p where p.oid = 'public.conta_cegid_clientes_despertar()'::regprocedure;
  if v_def is not true then raise exception 'F3e: conta_cegid_clientes_despertar no es SECURITY DEFINER'; end if;
  if has_function_privilege('anon', 'public.conta_cegid_clientes_despertar()', 'execute')
     or has_function_privilege('authenticated', 'public.conta_cegid_clientes_despertar()', 'execute') then
    raise exception 'F3e: conta_cegid_clientes_despertar la puede llamar alguien de fuera';
  end if;
  if to_regclass('cron.job') is not null then
    select count(*) into v_n from cron.job where jobname = 'conta-cegid-clientes-noche' and schedule = '40 * * * *'
      and command like '%conta_cegid_clientes_despertar%';
    if v_n <> 1 then raise exception 'F3e: el trabajo conta-cegid-clientes-noche no está una vez a los 40 (hay %)', v_n; end if;
  end if;
  v_hora := extract(hour from (now() at time zone 'Europe/Madrid'))::int;
  if v_hora <> 4 then
    select count(*) into v_cola_antes from net.http_request_queue;
    if public.conta_cegid_clientes_despertar() <> 0 then raise exception 'F3e: fuera de las 04 de Madrid ha despertado alguna lectura'; end if;
    select count(*) into v_cola_despues from net.http_request_queue;
    if v_cola_despues <> v_cola_antes then raise exception 'F3e: fuera de las 04 de Madrid ha encolado llamadas'; end if;
  end if;
  raise notice 'F3e · prueba de staging en verde (hora de Madrid: %)', v_hora;
end $$;
rollback;
