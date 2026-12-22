-- supabase/staging/sql/20261222_wcj5pf_compactar_semanal_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T0815 (wcj5pf), puesta delante en la misma sesión; en ROLLBACK. Nombra lo que cambia: cron.job
-- (historial-crons-compactar pasa a semanal). Si hay pg_cron y existe el cron, su horario es «47 13 * * 0».
begin;
do $$
declare v_s text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA wcj5pf3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('cron.job') is null then raise notice 'PRUEBA wcj5pf3: sin pg_cron.'; return; end if;
  select schedule into v_s from cron.job where jobname = 'historial-crons-compactar';
  if v_s is not null and v_s <> '47 13 * * 0' then raise exception 'PRUEBA wcj5pf3: horario %, y debía ser «47 13 * * 0».', v_s; end if;
  raise notice 'PRUEBA wcj5pf3 OK (%).', coalesce(v_s, 'sin el cron en esta base');
end $$;
rollback;
