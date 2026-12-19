-- Vuelta atrás de QF2c: quita la puerta de la vuelta sola y la columna de quién firma, y deja el despertar y el cron como en QF2b (solo 9:00).
-- sin prueba con datos: solo quita una función nueva y una columna vacía y repone el despertar y el cron de QF2b; ensayada en la ensayo-vuelta-atras del workflow.
drop function if exists public.conta_qbo_solo_como(uuid, text, jsonb);
alter table public.conta_qbo_solo drop column if exists actuar_como;

create or replace function public.conta_qbo_solo_despertar(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamp := (coalesce(p_ahora, now()) at time zone 'Europe/Madrid');
  v_empresa uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_secreto text;
begin
  if v_ahora::date < date '2026-12-23' or v_ahora::date > date '2027-02-28' then return jsonb_build_object('hace', false, 'motivo', 'fuera de la ventana'); end if;
  if extract(hour from v_ahora) <> 9 then return jsonb_build_object('hace', false, 'motivo', 'no son las 9:00 de Madrid'); end if;
  if not exists (select 1 from public.company where id = v_empresa) then return jsonb_build_object('hace', false, 'motivo', 'sin la empresa'); end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-qbo-emitir-solo.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-qbo-emitir-solo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('company_id', v_empresa, 'noche', true), timeout_milliseconds := 150000);
  return jsonb_build_object('hace', true, 'ahora', v_ahora);
end $$;
revoke all on function public.conta_qbo_solo_despertar(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_qbo_solo_despertar(timestamptz) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo') then perform cron.unschedule('conta-qbo-emitir-solo'); end if;
    perform cron.schedule('conta-qbo-emitir-solo', '0 7,8 * * *', $cron$select public.conta_qbo_solo_despertar()$cron$);
  end if;
end $$;
