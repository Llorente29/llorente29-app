-- supabase/migrations/20261217T1800_0phr6m_syn2_salida_sola_autonomos.sql
--
-- SYN2 (Autónomos; Julio 17/12: «lo quiero automático, no manual») · Las facturas EMITIDAS de un autónomo en estimación salen
-- SOLAS a ERP10, sin pulsar nada, con la misma pieza que el botón (API1: conta-erp10-libro-api / mandarUna) y una cola por cron
-- como la X10f de sociedades. Recibidas y otros: NO entran (van en SYN2b, cuando se midan en la 99999).
-- SOLO AÑADE: una columna con valor por defecto apagado, una tabla y cuatro funciones nuevas y un cron.
--
--   conta_erp10_salida_empresa.libro_sola   Interruptor por empresa, APAGADO de serie. Solo se enciende en una empresa real con el
--                                           OK de Julio (conta_erp10_libro_sola_poner, solo un administrador).
--   conta_erp10_libro_cola                  Estado de lo que la cola ha tocado: enviando | fallo | parada, con intentos y motivo.
--   conta_erp10_libro_pendientes(limite)    Lo que le toca salir solo ahora. Solo el servidor.
--   conta_erp10_libro_cola_marcar(...)      Apunta enviando / fallo (a la tercera, parada) / parada / hecha. Solo el servidor.
--   conta_erp10_libro_apuntar_sola(...)     Lo mismo que conta_erp10_libro_apuntar (vía api) pero sin sesión de persona. Solo el servidor.
--   conta_erp10_libro_despertar()           Cada minuto: si hay algo, llama a conta-erp10-libro-cola. Además, cada 15 minutos, si quedan
--                                           vínculos de estimación «sin_numero», para que la función los rellene (SOLO LECTURA en ERP10).
--
-- Lo que sale (y lo que NO): factura emitida no borrador, de una empresa con la salida a ERP10 encendida, con su código, el interruptor
-- «sola» encendido, llevada por ERP10 con el libro de ingresos (con actividad), conectada, desde «desde»; que no ha salido ya (ni por el
-- Excel ni por la API), que ERP10 no tiene ya (última lectura) y NUNCA de un mes bloqueado (conta_mes_cerrado: el corte con Diez y los
-- presentados). Lo traído de otro programa, fuera. Los reintentos: a los 5 minutos, hasta tres; después, parada con su motivo.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1800_0phr6m_syn2_salida_sola_autonomos.down.sql

alter table public.conta_erp10_salida_empresa add column if not exists libro_sola boolean not null default false;
comment on column public.conta_erp10_salida_empresa.libro_sola is
  'SYN2 · Si las facturas emitidas del libro de ingresos (autónomo en estimación) salen SOLAS a ERP10. Apagado de serie; solo se enciende en una empresa real con el OK de Julio. Exige encendida y el código de empresa.';

create table if not exists public.conta_erp10_libro_cola (
  invoice_id uuid primary key references public.customer_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  estado text not null check (estado in ('enviando', 'fallo', 'parada')),
  intentos integer not null default 0 check (intentos >= 0),
  ultimo_error text,
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_erp10_libro_cola_empresa_idx on public.conta_erp10_libro_cola (company_id, estado);
comment on table public.conta_erp10_libro_cola is
  'SYN2 · Lo que la salida sola a ERP10 de autónomos ha tocado y no ha salido aún: enviando (10 min), fallo (se reintenta a los 5 min, hasta 3) o parada (con su motivo). Lo que sale, se borra de aquí.';
alter table public.conta_erp10_libro_cola enable row level security;
drop policy if exists conta_erp10_libro_cola_leer on public.conta_erp10_libro_cola;
create policy conta_erp10_libro_cola_leer on public.conta_erp10_libro_cola for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_libro_cola from public, anon, authenticated;
grant select on table public.conta_erp10_libro_cola to authenticated;
grant all on table public.conta_erp10_libro_cola to service_role;

-- 1 · El interruptor (solo un administrador) ----------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_sola_poner(p_company uuid, p_encendida boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_c public.company; v_z public.conta_erp10_salida_empresa;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia la salida sola a ERP10.' using errcode = '42501'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_c.id;
  if v_z.company_id is null then raise exception 'Esta empresa no tiene configurada la salida a ERP10 (Ajustes).' using errcode = '23514'; end if;
  if coalesce(p_encendida, false) and not v_z.encendida then raise exception 'Primero enciende la salida a ERP10 de la empresa.' using errcode = '23514'; end if;
  update public.conta_erp10_salida_empresa set libro_sola = coalesce(p_encendida, false), cambiado_por = auth.uid(), cambiado_por_nombre = public.conta_nombre_actor(), cambiado_en = now()
   where company_id = v_c.id;
  return jsonb_build_object('libro_sola', coalesce(p_encendida, false));
end $$;
revoke all on function public.conta_erp10_libro_sola_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_erp10_libro_sola_poner(uuid, boolean) to authenticated, service_role;

-- 2 · Lo que le toca salir ---------------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_pendientes(p_limite integer default 10)
returns table (invoice_id uuid, account_id uuid, company_id uuid, mes date)
language sql stable security definer set search_path = public as $$
  select ci.id, ci.account_id, ci.company_id, date_trunc('month', ci.issue_date)::date
    from public.customer_invoice ci
    join public.conta_erp10_salida_empresa z on z.company_id = ci.company_id and z.account_id = ci.account_id and z.encendida and z.libro_sola
    join public.conta_erp10_libro_ingresos m on m.company_id = ci.company_id and m.account_id = ci.account_id and m.modo = 'libro_ingresos' and m.actividad is not null
   where ci.status <> 'borrador' and ci.import_run_id is null and coalesce(ci.origin, '') <> 'traida'
     and ci.issue_date >= z.desde
     and not public.conta_mes_cerrado(ci.company_id, ci.issue_date)
     and not exists (select 1 from public.conta_erp10_libro_salida_factura f where f.invoice_id = ci.id and f.estado = 'salida')
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = ci.id and k.tipo = 'emitida' and k.company_id = ci.company_id)
     and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                  where k.code = 'erp10' and ac.account_id = ci.account_id and ac.scope = 'company' and ac.company_id = ci.company_id
                    and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
     and not exists (select 1 from public.conta_erp10_libro_cola q where q.invoice_id = ci.id and (
            q.estado = 'parada'
         or (q.estado = 'enviando' and q.cambiado_en > now() - interval '10 minutes')
         or (q.estado = 'fallo' and q.cambiado_en > now() - interval '5 minutes')))
   order by ci.issue_date, ci.number nulls last, ci.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$$;
revoke all on function public.conta_erp10_libro_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_erp10_libro_pendientes(integer) to service_role;

-- 3 · Apuntar el estado de la cola ---------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_cola_marcar(p_invoice uuid, p_estado text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_ci public.customer_invoice;
begin
  if p_estado not in ('enviando', 'fallo', 'parada', 'hecha') then raise exception 'Estado de la cola desconocido: %', p_estado using errcode = '22023'; end if;
  select * into v_ci from public.customer_invoice where id = p_invoice;
  if v_ci.id is null then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if p_estado = 'hecha' then delete from public.conta_erp10_libro_cola where invoice_id = p_invoice; return; end if;
  insert into public.conta_erp10_libro_cola (invoice_id, account_id, company_id, estado, intentos, ultimo_error)
  values (p_invoice, v_ci.account_id, v_ci.company_id, p_estado, case when p_estado = 'fallo' then 1 else 0 end, left(p_error, 500))
  on conflict (invoice_id) do update set
    intentos = case when p_estado = 'fallo' then public.conta_erp10_libro_cola.intentos + 1 else public.conta_erp10_libro_cola.intentos end,
    estado = case when p_estado = 'fallo' and public.conta_erp10_libro_cola.intentos + 1 >= 3 then 'parada' else p_estado end,
    ultimo_error = coalesce(left(p_error, 500), public.conta_erp10_libro_cola.ultimo_error),
    cambiado_en = now();
end $$;
revoke all on function public.conta_erp10_libro_cola_marcar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_erp10_libro_cola_marcar(uuid, text, text) to service_role;

-- 4 · Apuntar lo que ha salido (sin sesión de persona) ------------------------------------------------------------------
create or replace function public.conta_erp10_libro_apuntar_sola(p_company uuid, p_mes date, p_facturas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company; v_ini date := date_trunc('month', p_mes)::date; v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_salida uuid; v_total numeric(14, 2) := 0; v_n int := 0; v_ci public.customer_invoice; x jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_facturas is null or jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay nada que apuntar.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_erp10_libro:' || v_c.id, 0));
  for x in select * from jsonb_array_elements(p_facturas) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'invoice_id', '') !~ '^[0-9a-fA-F-]{36}$' or coalesce(btrim(x ->> 'huella'), '') = '' then
      raise exception 'Cada factura lleva su id y su huella.' using errcode = '22023'; end if;
    select * into v_ci from public.customer_invoice ci where ci.id = (x ->> 'invoice_id')::uuid and ci.company_id = v_c.id and ci.account_id = v_c.account_id;
    if v_ci.id is null then raise exception 'Una factura no es de esta empresa: no se apunta nada.' using errcode = '23514'; end if;
    if v_ci.status = 'borrador' or v_ci.issue_date < v_ini or v_ci.issue_date > v_fin then raise exception 'Una factura es un borrador o no es de este mes: no se apunta nada.' using errcode = '23514'; end if;
    if exists (select 1 from public.conta_erp10_libro_salida_factura f where f.invoice_id = v_ci.id and f.estado = 'salida') then raise exception 'Una factura ya salió: no se apunta nada.' using errcode = '23505'; end if;
    v_total := v_total + v_ci.total; v_n := v_n + 1;
  end loop;
  insert into public.conta_erp10_libro_salida (account_id, company_id, mes, via, facturas, total, creado_por_nombre)
  values (v_c.account_id, v_c.id, v_ini, 'api', v_n, v_total, 'Salida sola a ERP10') returning id into v_salida;
  insert into public.conta_erp10_libro_salida_factura (account_id, company_id, salida_id, invoice_id, numero, total, huella)
  select v_c.account_id, v_c.id, v_salida, ci.id, coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.fiscal_year, ci.series_code, ci.number)), ci.total, btrim(j.value ->> 'huella')
    from jsonb_array_elements(p_facturas) j join public.customer_invoice ci on ci.id = (j.value ->> 'invoice_id')::uuid;
  return jsonb_build_object('salida', v_salida, 'facturas', v_n);
end $$;
revoke all on function public.conta_erp10_libro_apuntar_sola(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.conta_erp10_libro_apuntar_sola(uuid, date, jsonb) to service_role;

-- 5 · Despertar y cron --------------------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_libro_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_erp10_libro_pendientes(1))
     and not exists (select 1 from public.conta_erp10_vinculo v where v.modo = 'estimacion' and v.clase = 'emitida' and v.estado = 'sin_numero' and extract(minute from now())::int % 15 = 0) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-libro-cola.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-libro-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_erp10_libro_despertar() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-libro-despertar') then perform cron.unschedule('conta-erp10-libro-despertar'); end if;
      perform cron.schedule('conta-erp10-libro-despertar', '* * * * *', $cron$select public.conta_erp10_libro_despertar()$cron$);
    end if;
  end if;
end $$;
