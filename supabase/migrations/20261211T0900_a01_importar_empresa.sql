-- supabase/migrations/20261211T0900_a01_importar_empresa.sql
--
-- A01 · Administración › «Importación empresa», como en ERP10 (Julio, 05/12, 19:40: los ~200 clientes de
-- QBO, de ERP10 a Sumied, inactivos y listos para activarse). La lectura del fichero de ERP10 (.zip con
-- su .SDM y su .SDB en SQLite) la hace la función conta-importar-empresa (_shared/erp10Exportacion.ts);
-- aquí, lo que escribe, en pasos cortos que la función encadena:
--   1. conta_importar_empresa_erp10_alta: la empresa INACTIVA en la cuenta del despacho, su perfil
--      (plan PYMES, los dígitos de ERP10) y su lectura (import_run de ERP10, «historico», en curso).
--      Para si en el despacho ya hay una empresa con ese N.I.F. o si ese código de ERP10 ya se importó.
--   2. Los ejercicios, las subcuentas y los asientos, con las funciones de la traída de Diez que ya hay
--      (conta_diez_ejercicio, conta_diez_subcuentas, conta_diez_importar): las mismas reglas.
--   3. conta_importar_empresa_erp10_terceros: los bancos (treasury_account) y la ficha de ERP10 de cada
--      tercero (su N.I.F. y dirección), apartada en conta_erp10_tercero_importado. Como en ERP10, el
--      tercero es su subcuenta: no se dan de alta proveedores en la lista común de la cuenta del despacho
--      (sería mezclar los de 200 empresas en una).
--   4. conta_importar_empresa_erp10_fin: cierra la lectura y deja el resultado de esa empresa.
-- Solo AÑADE: una tabla de registro, una de terceros y cuatro funciones. No cambia nada de lo que hay.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0900_a01_importar_empresa.down.sql

create table if not exists public.conta_erp10_empresa_importada (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid references public.company(id) on delete set null,
  import_run_id uuid references public.import_run(id) on delete set null,
  codigo integer not null check (codigo > 0),
  aplicacion text not null check (aplicacion in ('contabilidad', 'estimacion')),
  nombre text not null,
  nif text,
  fichero text,
  version text,
  exportada date,
  estado text not null default 'importando' check (estado in ('importando', 'importada', 'fallida')),
  texto text,
  resultado jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  creado_por_nombre text,
  terminado_en timestamptz
);
create unique index if not exists conta_erp10_empresa_importada_una
  on public.conta_erp10_empresa_importada (account_id, codigo) where estado <> 'fallida';
alter table public.conta_erp10_empresa_importada enable row level security;
drop policy if exists conta_erp10_empresa_importada_leer on public.conta_erp10_empresa_importada;
create policy conta_erp10_empresa_importada_leer on public.conta_erp10_empresa_importada for select to authenticated
  using (public.belongs_to_account(account_id));
comment on table public.conta_erp10_empresa_importada is
  'A01: cada empresa traída con «Importación empresa» (el fichero de ERP10): de qué código, cómo fue y qué trajo.';

create table if not exists public.conta_erp10_tercero_importado (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null,
  nombre text,
  nif text,
  direccion text,
  codigo_postal text,
  poblacion text,
  provincia text,
  telefono text,
  import_run_id uuid references public.import_run(id) on delete set null,
  primary key (company_id, codigo)
);
alter table public.conta_erp10_tercero_importado enable row level security;
drop policy if exists conta_erp10_tercero_importado_leer on public.conta_erp10_tercero_importado;
create policy conta_erp10_tercero_importado_leer on public.conta_erp10_tercero_importado for select to authenticated
  using (public.belongs_to_account(account_id));
comment on table public.conta_erp10_tercero_importado is
  'A01: la ficha de ERP10 (N.I.F., dirección) de cada subcuenta de tercero de una empresa importada, para cuando se active.';

-- 1 · El alta ------------------------------------------------------------------------------------
create or replace function public.conta_importar_empresa_erp10_alta(p_account uuid, p_datos jsonb, p_quien uuid default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nif text := upper(regexp_replace(coalesce(p_datos ->> 'nif', ''), '[^A-Za-z0-9]', '', 'g'));
  v_codigo int := (p_datos ->> 'codigo')::int;
  v_app text := p_datos ->> 'aplicacion';
  v_nombre text := nullif(trim(coalesce(p_datos ->> 'nombre', '')), '');
  v_dig int := coalesce((p_datos ->> 'digitos')::int, 8);
  v_cp text := nullif(trim(coalesce(p_datos ->> 'cp', '')), '');
  v_ya record; v_emp uuid; v_run uuid; v_reg uuid; v_quien text;
begin
  if auth.uid() is not null and not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'No tienes permiso para dar de alta empresas en este despacho.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.accounts where id = p_account) then raise exception 'Ese despacho no existe.' using errcode = 'P0002'; end if;
  if v_codigo is null or v_codigo <= 0 then raise exception 'La exportación no trae el código de la empresa en ERP10.' using errcode = '22023'; end if;
  if v_app not in ('contabilidad', 'estimacion') then raise exception 'Sumied importa empresas de Contabilidad y de Estimación de ERP10.' using errcode = '22023'; end if;
  if v_nombre is null then raise exception 'La exportación no trae el nombre de la empresa.' using errcode = '22023'; end if;
  if v_dig not between 6 and 12 then v_dig := 8; end if;
  if v_cp is not null and v_cp !~ '^[0-9]{5}$' then v_cp := null; end if;

  select r.creado_en, r.nombre into v_ya from public.conta_erp10_empresa_importada r
   where r.account_id = p_account and r.codigo = v_codigo and r.estado <> 'fallida' limit 1;
  if found then
    raise exception 'No se importa: la empresa % de ERP10 (%) ya se importó el %.', v_codigo, v_ya.nombre, to_char(v_ya.creado_en at time zone 'Europe/Madrid', 'DD/MM/YYYY') using errcode = '23505';
  end if;
  -- Un intento que falló deja su empresa inactiva a medias: el siguiente la reutiliza (todo lo de abajo
  -- no duplica: ejercicios, subcuentas y asientos ya traídos se saltan).
  select r.company_id into v_emp from public.conta_erp10_empresa_importada r
   where r.account_id = p_account and r.codigo = v_codigo and r.estado = 'fallida' and r.company_id is not null
   order by r.creado_en desc limit 1;
  if v_nif <> '' then
    select c.legal_name, c.is_active into v_ya from public.company c
     where c.account_id = p_account and upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = v_nif
       and c.id is distinct from v_emp limit 1;
    if found then
      raise exception 'No se importa: ya existe en el despacho una empresa con el N.I.F. % (%).', v_nif, coalesce(v_ya.legal_name, 'sin nombre') using errcode = '23505';
    end if;
  end if;

  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), 'Importación empresa');
  if v_emp is null then
  insert into public.company (account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind,
      fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, fiscal_province, fiscal_country,
      phone, is_active, created_by)
  values (p_account, v_nombre, null, nullif(v_nif, ''), case when v_nif <> '' then 'nif_es' end,
      case v_app when 'estimacion' then 'self_employed' else 'company' end,
      nullif(trim(p_datos ->> 'via'), ''), nullif(trim(p_datos ->> 'calle'), ''), nullif(trim(p_datos ->> 'numero'), ''), nullif(trim(p_datos ->> 'extra'), ''),
      v_cp, nullif(trim(p_datos ->> 'poblacion'), ''), nullif(trim(p_datos ->> 'provincia'), ''), 'ES',
      nullif(trim(p_datos ->> 'telefono'), ''), false, p_quien)
  returning id into v_emp;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, tax_forms)
  values (v_emp, p_account, 'pymes', v_dig, '{}');
  end if;
  insert into public.import_run (account_id, company_id, program, kind, status, created_by, created_by_name, detail)
  values (p_account, v_emp, 'erp10', 'historico', 'en_curso', p_quien, v_quien,
          jsonb_build_object('origen', 'importacion_empresa', 'codigo', v_codigo, 'aplicacion', v_app, 'fichero', p_datos ->> 'fichero'))
  returning id into v_run;
  insert into public.conta_erp10_empresa_importada (account_id, company_id, import_run_id, codigo, aplicacion, nombre, nif, fichero, version, exportada, creado_por, creado_por_nombre)
  values (p_account, v_emp, v_run, v_codigo, v_app, v_nombre, nullif(v_nif, ''), p_datos ->> 'fichero', p_datos ->> 'version',
          nullif(p_datos ->> 'exportada', '')::date, p_quien, v_quien)
  returning id into v_reg;
  return jsonb_build_object('company_id', v_emp, 'run_id', v_run, 'registro_id', v_reg);
end $$;
revoke all on function public.conta_importar_empresa_erp10_alta(uuid, jsonb, uuid, text) from public, anon, authenticated;
comment on function public.conta_importar_empresa_erp10_alta(uuid, jsonb, uuid, text) is
  'A01: da de alta INACTIVA una empresa traída del fichero de ERP10, con su perfil y su lectura. Para con N.I.F. o código ya en el despacho.';

-- 3 · Bancos y terceros ----------------------------------------------------------------------
create or replace function public.conta_importar_empresa_erp10_terceros(p_company uuid, p_run uuid, p_bancos jsonb, p_terceros jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; x jsonb; v_iban text; n_bancos int := 0; n_sin_iban int := 0; n_terceros int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no existe.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.import_run r where r.id = p_run and r.company_id = p_company and r.status = 'en_curso') then
    raise exception 'Esa lectura no es de esta empresa o ya terminó.' using errcode = '23514';
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_bancos, '[]'::jsonb)) loop
    v_iban := upper(regexp_replace(coalesce(x ->> 'iban', ''), '\s', '', 'g'));
    if v_iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then n_sin_iban := n_sin_iban + 1; continue; end if;
    if exists (select 1 from public.treasury_account t where t.company_id = p_company and t.iban = v_iban) then continue; end if;
    insert into public.treasury_account (account_id, company_id, kind, name, iban, pgc_hint, is_active)
    values (v_cuenta, p_company, 'bank', coalesce(nullif(trim(x ->> 'nombre'), ''), 'Banco'), v_iban, '572', true);
    n_bancos := n_bancos + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_terceros, '[]'::jsonb)) loop
    insert into public.conta_erp10_tercero_importado (company_id, account_id, codigo, nombre, nif, direccion, codigo_postal, poblacion, provincia, telefono, import_run_id)
    values (p_company, v_cuenta, x ->> 'codigo', nullif(x ->> 'nombre', ''), nullif(upper(x ->> 'nif'), ''), nullif(x ->> 'direccion', ''),
            nullif(x ->> 'codigoPostal', ''), nullif(x ->> 'poblacion', ''), nullif(x ->> 'provincia', ''), nullif(x ->> 'telefono', ''), p_run)
    on conflict (company_id, codigo) do nothing;
    n_terceros := n_terceros + 1;
  end loop;
  return jsonb_build_object('bancos', n_bancos, 'bancosSinIban', n_sin_iban, 'terceros', n_terceros);
end $$;
revoke all on function public.conta_importar_empresa_erp10_terceros(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

-- 4 · El final -------------------------------------------------------------------------------
create or replace function public.conta_importar_empresa_erp10_fin(p_registro uuid, p_ok boolean, p_texto text, p_resultado jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_r public.conta_erp10_empresa_importada;
begin
  select * into v_r from public.conta_erp10_empresa_importada where id = p_registro for update;
  if v_r.id is null then raise exception 'Ese registro de importación no está.' using errcode = 'P0002'; end if;
  update public.import_run set status = case when p_ok then 'hecho' else 'fallido' end, finished_at = now(),
         counts = coalesce(p_resultado, '{}'::jsonb), error = case when p_ok then null else p_texto end
   where id = v_r.import_run_id and status = 'en_curso';
  update public.conta_erp10_empresa_importada
     set estado = case when p_ok then 'importada' else 'fallida' end, texto = p_texto, resultado = coalesce(p_resultado, '{}'::jsonb), terminado_en = now()
   where id = p_registro;
end $$;
revoke all on function public.conta_importar_empresa_erp10_fin(uuid, boolean, text, jsonb) from public, anon, authenticated;
