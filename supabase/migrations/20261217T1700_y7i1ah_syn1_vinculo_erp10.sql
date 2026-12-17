-- supabase/migrations/20261217T1700_y7i1ah_syn1_vinculo_erp10.sql
--
-- SYN1 (Autónomos, sincronización Sumied ↔ ERP10; Julio 17/12) · Cada documento de un autónomo en estimación queda unido a UNA
-- sola clave de ERP10 (ejercicio, actividad, tipo y número), con la huella de su contenido a cada lado y el origen (dónde
-- nació: manda ese sistema; la diferencia del otro lado irá como aviso, en SYN4). Es la base de SYN2–SYN5.
--
-- Solo AÑADE (nada de lo que existe cambia; nada en el camino del pedido):
--   1. conta_erp10_vinculo (RLS por cuenta; se escribe solo con las funciones).
--   2. conta_erp10_vinculo_apuntar: upsert idempotente de un vínculo (lo llama conta-erp10-libro-api al mandar).
--   3. conta_erp10_vinculo_rellenar: rellena con lo que ya existe, y se ejecuta aquí al final:
--        · todas las filas de conta_estimacion_erp10 (lo traído de ERP10), origen erp10, vinculado;
--        · todas las de conta_erp10_libro_salida_factura en estado «salida» (lo que Sumied mandó), origen sumied, sin_numero
--          (ERP10 no se guardó su Numero hasta hoy; se rellena leyendo ERP10, solo GET).
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T1700_y7i1ah_syn1_vinculo_erp10.down.sql

create table if not exists public.conta_erp10_vinculo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  tipo text not null check (tipo in ('emitida', 'recibida', 'otro_gasto', 'otro_ingreso')),
  -- customer_invoice.id, supplier_invoice.id o conta_otro_movimiento.id (según el tipo).
  documento_id uuid not null,
  ejercicio integer check (ejercicio is null or ejercicio between 2000 and 2100),
  actividad integer check (actividad is null or actividad between 0 and 9999),
  -- El Numero de ERP10; nulo mientras no se conozca.
  numero integer check (numero is null or numero > 0),
  origen text not null check (origen in ('sumied', 'erp10')),
  huella_sumied text check (huella_sumied is null or btrim(huella_sumied) <> ''),
  huella_erp10 text check (huella_erp10 is null or btrim(huella_erp10) <> ''),
  visto_sumied_en timestamptz,
  visto_erp10_en timestamptz,
  estado text not null default 'sin_numero' check (estado in ('vinculado', 'sin_numero', 'desaparecido_erp10')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (estado <> 'vinculado' or (numero is not null and ejercicio is not null and actividad is not null))
);
create unique index if not exists conta_erp10_vinculo_documento_uq on public.conta_erp10_vinculo (company_id, tipo, documento_id);
create unique index if not exists conta_erp10_vinculo_clave_uq on public.conta_erp10_vinculo (company_id, tipo, ejercicio, actividad, numero) where numero is not null;
create index if not exists conta_erp10_vinculo_cuenta_idx on public.conta_erp10_vinculo (account_id, company_id, estado);
comment on table public.conta_erp10_vinculo is
  'SYN1 · Une cada documento de un autónomo en estimación (emitida, recibida, otro gasto/ingreso) con su clave única de ERP10 (ejercicio, actividad, número), con la huella de su contenido a cada lado y el origen (manda el sistema donde nació). La escriben conta_erp10_vinculo_apuntar y conta_erp10_vinculo_rellenar.';

alter table public.conta_erp10_vinculo enable row level security;
drop policy if exists conta_erp10_vinculo_leer on public.conta_erp10_vinculo;
create policy conta_erp10_vinculo_leer on public.conta_erp10_vinculo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_vinculo from public, anon, authenticated;
grant select on table public.conta_erp10_vinculo to authenticated;
grant all on table public.conta_erp10_vinculo to service_role;

-- 2 · Apuntar un vínculo (upsert idempotente) ---------------------------------------------------------------------------
create or replace function public.conta_erp10_vinculo_apuntar(
  p_company uuid, p_tipo text, p_documento uuid, p_origen text,
  p_ejercicio integer default null, p_actividad integer default null, p_numero integer default null,
  p_huella_sumied text default null, p_huella_erp10 text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_id uuid;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  -- Quien llama con sesión debe ser de la cuenta y administrador; el servicio (sin sesión) pasa.
  if auth.uid() is not null and not (public.belongs_to_account(v_c.account_id) and public.current_user_is_admin_of(v_c.account_id)) then
    raise exception 'Solo un administrador de la cuenta apunta vínculos con ERP10.' using errcode = '42501';
  end if;
  if coalesce(p_tipo, '') not in ('emitida', 'recibida', 'otro_gasto', 'otro_ingreso') then raise exception 'Tipo de documento no válido.' using errcode = '22023'; end if;
  if coalesce(p_origen, '') not in ('sumied', 'erp10') then raise exception 'El origen es sumied o erp10.' using errcode = '22023'; end if;
  if p_documento is null then raise exception 'Falta el documento.' using errcode = '22023'; end if;

  insert into public.conta_erp10_vinculo as v (account_id, company_id, tipo, documento_id, ejercicio, actividad, numero, origen,
      huella_sumied, huella_erp10, visto_sumied_en, visto_erp10_en, estado)
  values (v_c.account_id, v_c.id, p_tipo, p_documento, p_ejercicio, p_actividad, p_numero, p_origen,
      nullif(btrim(p_huella_sumied), ''), nullif(btrim(p_huella_erp10), ''),
      case when nullif(btrim(p_huella_sumied), '') is not null then now() end,
      case when nullif(btrim(p_huella_erp10), '') is not null then now() end,
      case when p_numero is not null and p_ejercicio is not null and p_actividad is not null then 'vinculado' else 'sin_numero' end)
  on conflict (company_id, tipo, documento_id) do update set
      -- El origen no cambia nunca: nació donde nació.
      ejercicio = coalesce(excluded.ejercicio, v.ejercicio),
      actividad = coalesce(excluded.actividad, v.actividad),
      numero = coalesce(excluded.numero, v.numero),
      huella_sumied = coalesce(excluded.huella_sumied, v.huella_sumied),
      huella_erp10 = coalesce(excluded.huella_erp10, v.huella_erp10),
      visto_sumied_en = coalesce(excluded.visto_sumied_en, v.visto_sumied_en),
      visto_erp10_en = coalesce(excluded.visto_erp10_en, v.visto_erp10_en),
      estado = case when coalesce(excluded.numero, v.numero) is not null and coalesce(excluded.ejercicio, v.ejercicio) is not null
                      and coalesce(excluded.actividad, v.actividad) is not null then 'vinculado' else 'sin_numero' end,
      actualizado_en = now()
  returning v.id into v_id;
  return v_id;
end;
$$;
comment on function public.conta_erp10_vinculo_apuntar(uuid, text, uuid, text, integer, integer, integer, text, text) is
  'SYN1 · Upsert idempotente del vínculo de un documento con su clave de ERP10. Lo ya sabido no se pierde (coalesce) y el origen no cambia. Con sesión, solo un administrador; el servicio, sin sesión, pasa.';
revoke all on function public.conta_erp10_vinculo_apuntar(uuid, text, uuid, text, integer, integer, integer, text, text) from public, anon;
grant execute on function public.conta_erp10_vinculo_apuntar(uuid, text, uuid, text, integer, integer, integer, text, text) to authenticated, service_role;

-- 3 · Rellenar con lo que ya existe (idempotente) ----------------------------------------------------------------------------
create or replace function public.conta_erp10_vinculo_rellenar(p_company uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_traidas int;
  v_salidas int;
begin
  if auth.uid() is not null and not exists (select 1 from public.company c where (p_company is null or c.id = p_company)
       and public.belongs_to_account(c.account_id) and public.current_user_is_admin_of(c.account_id)) then
    raise exception 'Solo un administrador de la cuenta rellena los vínculos con ERP10.' using errcode = '42501';
  end if;

  -- Lo traído de ERP10: ya tiene su clave. Nació en ERP10.
  with ins as (
    insert into public.conta_erp10_vinculo (account_id, company_id, tipo, documento_id, ejercicio, actividad, numero, origen, estado)
    select k.account_id, k.company_id, k.tipo, k.documento_id, k.ejercicio, k.actividad, k.numero, 'erp10', 'vinculado'
      from public.conta_estimacion_erp10 k
     where (p_company is null or k.company_id = p_company)
    on conflict do nothing
    returning 1)
  select count(*) into v_traidas from ins;

  -- Lo que Sumied mandó: sin el Numero de ERP10 hasta que se lea (solo GET). Nació en Sumied.
  with ins as (
    insert into public.conta_erp10_vinculo (account_id, company_id, tipo, documento_id, ejercicio, actividad, numero, origen, estado)
    select f.account_id, f.company_id, 'emitida', f.invoice_id, extract(year from ci.issue_date)::int, nullif(li.actividad, '')::int, null, 'sumied', 'sin_numero'
      from public.conta_erp10_libro_salida_factura f
      join public.customer_invoice ci on ci.id = f.invoice_id
      left join public.conta_erp10_libro_ingresos li on li.company_id = f.company_id
     where f.estado = 'salida' and (p_company is null or f.company_id = p_company)
    on conflict do nothing
    returning 1)
  select count(*) into v_salidas from ins;

  return jsonb_build_object('traidas', v_traidas, 'salidas', v_salidas);
end;
$$;
comment on function public.conta_erp10_vinculo_rellenar(uuid) is
  'SYN1 · Rellena conta_erp10_vinculo con lo ya traído de ERP10 (origen erp10) y lo ya salido de Sumied (origen sumied, sin número). Idempotente.';
revoke all on function public.conta_erp10_vinculo_rellenar(uuid) from public, anon;
grant execute on function public.conta_erp10_vinculo_rellenar(uuid) to authenticated, service_role;

select public.conta_erp10_vinculo_rellenar(null);
