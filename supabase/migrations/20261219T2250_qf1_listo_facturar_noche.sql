-- supabase/migrations/20261219T2250_qf1_listo_facturar_noche.sql
--
-- QF1 · EL CONTROL «LISTO PARA FACTURAR» de QBO, la noche (qbo_enero/QF_especificacion.md). SOLO AÑADE: una función y un cron. No cambia
-- ninguna fila ni ninguna función que exista; nada en el camino del pedido; no escribe en ninguna tabla de cobro ni de facturas.
--   conta_qbo_listo_despertar(p_noche)  cron diario 07:30 UTC (08:30/09:30 Madrid, tras la lectura nocturna de GoCardless): entre el 22/12/2026
--                                       y el 04/01/2027 (hora de Madrid) llama a la edge conta-qbo-listo-facturar (x-cron-secret del Vault)
--                                       para QBO y enero de 2027; la edge deja UN aviso interno a Julio. Fuera de la ventana no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2250_qf1_listo_facturar_noche.down.sql

create or replace function public.conta_qbo_listo_despertar(p_noche date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_empresa uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_secreto text;
begin
  if v_noche < date '2026-12-22' or v_noche > date '2027-01-04' then return jsonb_build_object('hace', false, 'motivo', 'fuera de la ventana'); end if;
  if not exists (select 1 from public.company where id = v_empresa) then return jsonb_build_object('hace', false, 'motivo', 'sin la empresa'); end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-qbo-listo-facturar.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-qbo-listo-facturar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('company_id', v_empresa, 'mes', '2027-01', 'noche', true), timeout_milliseconds := 150000);
  return jsonb_build_object('hace', true, 'noche', v_noche);
end $$;
comment on function public.conta_qbo_listo_despertar(date) is
  'QF1 · Cron diario del 22/12/2026 al 04/01/2027: despierta a la edge conta-qbo-listo-facturar (QBO, enero de 2027), que deja un aviso interno. Solo lee.';
revoke all on function public.conta_qbo_listo_despertar(date) from public, anon, authenticated;
grant execute on function public.conta_qbo_listo_despertar(date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-listo-facturar') then perform cron.unschedule('conta-qbo-listo-facturar'); end if;
    perform cron.schedule('conta-qbo-listo-facturar', '30 7 * * *', $cron$select public.conta_qbo_listo_despertar()$cron$);
  end if;
end $$;
