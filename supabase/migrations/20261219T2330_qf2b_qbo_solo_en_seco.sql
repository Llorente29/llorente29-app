-- supabase/migrations/20261219T2330_qf2b_qbo_solo_en_seco.sql
--
-- QF2b · LAS LLAVES de la emisión sola de QBO y la vuelta diaria EN SECO (qbo_enero/QF2_diseno.md). SOLO AÑADE: una tabla, una función y
-- un cron. No cambia ninguna fila ni ninguna función que exista; nada en el camino del pedido. La vuelta no emite ni envía nada, ni siquiera
-- con las llaves encendidas (eso es QF2c): deja un parte interno a Julio.
--   conta_qbo_solo           una fila por empresa con dos llaves (emitir, enviar), APAGADAS de serie. Sin política de escritura: solo
--                            Julio las enciende, a mano, en SQL, tras ver 3-4 partes en seco iguales a GoCardless.
--   conta_qbo_solo_despertar cron 07:00 y 08:00 UTC; actúa solo a las 9:00 de Madrid (invierno y verano) y entre el 23/12/2026 y el
--                            28/02/2027: llama a la edge conta-qbo-emitir-solo (x-cron-secret del Vault) para QBO.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2330_qf2b_qbo_solo_en_seco.down.sql

create table if not exists public.conta_qbo_solo (
  company_id    uuid primary key references public.company(id),
  account_id    uuid not null references public.accounts(id),
  emitir        boolean not null default false,
  enviar        boolean not null default false,
  encendido_por text,
  at            timestamptz not null default now()
);
comment on table public.conta_qbo_solo is 'QF2b · Las dos llaves de la emisión sola de QBO (emitir, enviar). Apagadas de serie; las enciende Julio a mano.';
alter table public.conta_qbo_solo enable row level security;
drop policy if exists conta_qbo_solo_ver on public.conta_qbo_solo;
create policy conta_qbo_solo_ver on public.conta_qbo_solo for select to authenticated using (public.current_user_is_admin_or_manager_of(account_id));

-- QBO: las llaves, apagadas (solo si la empresa existe: en staging no).
insert into public.conta_qbo_solo (company_id, account_id, emitir, enviar, encendido_por)
select c.id, c.account_id, false, false, 'QF2b: apagadas de serie' from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
on conflict (company_id) do nothing;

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
comment on function public.conta_qbo_solo_despertar(timestamptz) is
  'QF2b · Cron de las 9:00 de Madrid (23/12/2026 a 28/02/2027): despierta a la edge conta-qbo-emitir-solo, que deja el parte interno en seco. No emite ni envía.';
revoke all on function public.conta_qbo_solo_despertar(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_qbo_solo_despertar(timestamptz) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo') then perform cron.unschedule('conta-qbo-emitir-solo'); end if;
    perform cron.schedule('conta-qbo-emitir-solo', '0 7,8 * * *', $cron$select public.conta_qbo_solo_despertar()$cron$);
  end if;
end $$;
