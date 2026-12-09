-- supabase/migrations/20261217T0900_e7b_lista_erp10.sql
--
-- E7b · «Leer la lista de ERP10 ahora» (maqueta E7, estados 1 a 3). SOLO AÑADE: una fila al catálogo de conectores
-- (insert … on conflict do nothing), tres columnas que admiten nulos en conta_despacho_empresa, una tabla nueva y una
-- función nueva. No cambia ninguna fila que exista ni ninguna función. Nada en el camino del pedido.
--
--   1. El conector «erp10_empresas» (ERP10 del despacho · lista de empresas): la API DiezERP (apierp.diezsoftware.com),
--      aparte de la de contabilidad («erp10», apicon) y de la de facturación («diezrec»). UNA conexión por despacho
--      (account_connector, scope account, en la cuenta del despacho), con las cuatro claves en el Vault
--      (connector-credentials → connector_secret_save). Las mete el administrador del despacho en Despacho › Empresas.
--   2. conta_despacho_empresa, tres columnas nuevas (nulas hasta la primera lectura):
--        · erp10            lo que dice ERP10 de la empresa, en corto: nif, nombre, comercial, poblacion, provincia, alta,
--                           baja, laboral, contabilidad (general/directa/modulos), obligaciones, renta, facturacion,
--                           facturacion_servicios. Sin dirección, teléfonos, correos, contacto ni representante (lo justo).
--        · erp10_leida_en   la última lectura en que salió.
--        · erp10_falta_desde  estaba en ERP10 y la última lectura ya no la trae (se marca; nunca se borra).
--   3. conta_despacho_erp10_lectura: la última lectura de cada despacho (cuándo, quién y qué pasó), para «Lista del
--      despacho al día con ERP10 · hace N min».
--   4. conta_despacho_erp10_casar(despacho, empresas, quien): casa la lista leída con la del despacho. SOLO la llama el
--      servidor (conta-erp10-empresas, con la clave de servicio, después de comprobar que quien pulsa es administrador
--      del despacho). Por cada empresa de ERP10, en este orden:
--        a) la fila del despacho con su mismo NIF (si hay varias, la de su mismo código);
--        b) si no, una empresa de la PROPIA cuenta del despacho con ese NIF y sin fila: se le crea la fila;
--        c) si no, la fila con su mismo código cuyo NIF no se sabe;
--        d) si no, una fila nueva con origen 'erp10' y sin empresa de Sumied («Solo en ERP10»).
--      A la casada: su código de ERP10 (si otra fila del despacho ya lo tiene, no se toca y se dice), origen 'erp10' (así
--      se corrigen las que hoy dicen 'sumied' y están en ERP10) y lo de ERP10. Las de origen 'erp10' que ERP10 ya no trae:
--      erp10_falta_desde. Nunca borra. Con la lista vacía, para (una lectura vacía no marca todo como que falta).
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T0900_e7b_lista_erp10.down.sql
-- Prueba (rollback): supabase/staging/sql/20261217_e7b_lista_erp10_prueba.sql

-- 1 · El conector ───────────────────────────────────────────────────────────────────────────────────────────────────────
insert into public.connector (code, name, category, connection_type, managed_by, direction, description, config_schema, features, is_available, status, sort_order)
values ('erp10_empresas', 'ERP10 del despacho · lista de empresas', 'other', 'credentials', 'client', 'inbound',
        'Lee de ERP10 (Cegid) la lista de empresas del despacho para «Selección de empresa». Solo lee. Una conexión por despacho.',
        jsonb_build_object('fields', jsonb_build_array(
          jsonb_build_object('key', 'client_id', 'label', 'Identificador de cliente (del correo de Cegid)', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'client_secret', 'label', 'Clave de cliente (del correo de Cegid)', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'username', 'label', 'Usuario de ERP10 del despacho', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'password', 'label', 'Contraseña de ese usuario', 'type', 'secret', 'required', true))),
        '[]'::jsonb, true, 'active', 92)
on conflict (code) do nothing;

-- 2 · Lo de ERP10, en cada empresa del despacho ──────────────────────────────────────────────────────────────────────────
alter table public.conta_despacho_empresa add column if not exists erp10 jsonb;
alter table public.conta_despacho_empresa add column if not exists erp10_leida_en timestamptz;
alter table public.conta_despacho_empresa add column if not exists erp10_falta_desde timestamptz;
comment on column public.conta_despacho_empresa.erp10 is
  'E7b · Lo que dice ERP10 de la empresa (la última lectura en que salió), en corto: nif, nombre, comercial, poblacion, provincia, alta, baja, laboral, contabilidad, obligaciones, renta, facturacion, facturacion_servicios. Lo escribe solo conta_despacho_erp10_casar.';
comment on column public.conta_despacho_empresa.erp10_leida_en is 'E7b · La última lectura de la lista de ERP10 en que salió esta empresa.';
comment on column public.conta_despacho_empresa.erp10_falta_desde is 'E7b · Estaba en ERP10 y la lista ya no la trae desde entonces (se marca, no se borra). Nula: está, o nunca estuvo.';

-- 3 · La última lectura de cada despacho ────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_despacho_erp10_lectura (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  leida_en timestamptz not null default now(),
  -- Sin clave ajena a auth.users (como en conta_despacho_empresa).
  leida_por uuid,
  total integer not null default 0,
  nuevas integer not null default 0,
  cambiadas integer not null default 0,
  bajas integer not null default 0,
  faltan integer not null default 0,
  codigo_repetido text[] not null default '{}'
);
comment on table public.conta_despacho_erp10_lectura is
  'E7b · La última lectura de la lista de empresas de ERP10 de cada despacho: cuándo, quién y qué pasó (total, nuevas, cambiadas, de baja, las que ya no trae y los códigos que no se pudieron poner porque otra fila del despacho ya los tenía). La escribe solo conta_despacho_erp10_casar.';
alter table public.conta_despacho_erp10_lectura enable row level security;
drop policy if exists conta_despacho_erp10_lectura_leer on public.conta_despacho_erp10_lectura;
create policy conta_despacho_erp10_lectura_leer on public.conta_despacho_erp10_lectura for select to authenticated
  using (public._conta_es_de_la_cuenta(account_id));
revoke all on public.conta_despacho_erp10_lectura from anon;
grant select on public.conta_despacho_erp10_lectura to authenticated;

-- 4 · Casar la lista leída ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_despacho_erp10_casar(p_despacho uuid, p_empresas jsonb, p_quien uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_nif text;
  v_id uuid;
  v_company uuid;
  v_antes record;
  v_dato jsonb;
  v_codigo text;
  v_vistos uuid[] := '{}';
  v_nuevas int := 0;
  v_cambiadas int := 0;
  v_bajas int := 0;
  v_faltan int := 0;
  v_total int := 0;
  v_repetidos text[] := '{}';
  v_ahora timestamptz := now();
begin
  if not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    raise exception 'Esa cuenta no es un despacho.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_empresas) is distinct from 'array' or jsonb_array_length(p_empresas) = 0 then
    raise exception 'ERP10 no ha dado ninguna empresa: no se cambia nada.' using errcode = '22023';
  end if;

  for e in
    select * from jsonb_to_recordset(p_empresas) as x(codigo text, nif text, nombre text, comercial text, poblacion text, provincia text,
      alta date, baja date, laboral boolean, contabilidad text, obligaciones boolean, renta boolean, facturacion boolean, facturacion_servicios boolean)
  loop
    if e.codigo is null or e.codigo !~ '^[0-9A-Za-z]{1,10}$' then continue; end if;
    v_total := v_total + 1;
    v_nif := nullif(upper(regexp_replace(coalesce(e.nif, ''), '[\s.\-]', '', 'g')), '');
    v_dato := jsonb_strip_nulls(jsonb_build_object(
      'nif', v_nif, 'nombre', nullif(btrim(e.nombre), ''), 'comercial', nullif(btrim(e.comercial), ''),
      'poblacion', nullif(btrim(e.poblacion), ''), 'provincia', nullif(btrim(e.provincia), ''), 'alta', e.alta, 'baja', e.baja,
      'laboral', coalesce(e.laboral, false),
      'contabilidad', case when e.contabilidad in ('general', 'directa', 'modulos') then e.contabilidad end,
      'obligaciones', coalesce(e.obligaciones, false), 'renta', coalesce(e.renta, false),
      'facturacion', coalesce(e.facturacion, false), 'facturacion_servicios', coalesce(e.facturacion_servicios, false)));
    if e.baja is not null and e.baja <= current_date then v_bajas := v_bajas + 1; end if;

    -- a) por NIF (si hay varias, la de su mismo código; después la que no tiene código; después la más antigua)
    v_id := null;
    if v_nif is not null then
      select d.id into v_id
        from public.conta_despacho_empresa d
        left join public.company c on c.id = d.company_id
        left join public.party p on p.id = d.party_id
       where d.account_id = p_despacho and not (d.id = any(v_vistos))
         and upper(regexp_replace(coalesce(d.erp10 ->> 'nif', c.tax_id, p.tax_id, ''), '[\s.\-]', '', 'g')) = v_nif
       order by (d.codigo is not distinct from e.codigo) desc, (d.codigo is null) desc, d.creado_en, d.id
       limit 1;
    end if;
    -- b) una empresa de la propia cuenta del despacho, sin fila, con ese NIF
    if v_id is null and v_nif is not null then
      select c.id into v_company
        from public.company c
       where c.account_id = p_despacho
         and upper(regexp_replace(coalesce(c.tax_id, ''), '[\s.\-]', '', 'g')) = v_nif
         and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = c.id)
       order by c.created_at, c.id limit 1;
      if v_company is not null then
        insert into public.conta_despacho_empresa (account_id, origen, company_id, creado_por, cambiado_por)
        values (p_despacho, 'erp10', v_company, p_quien, p_quien) returning id into v_id;
        v_company := null;
      end if;
    end if;
    -- c) por código, cuando no se sabe su NIF
    if v_id is null then
      select d.id into v_id
        from public.conta_despacho_empresa d
        left join public.company c on c.id = d.company_id
        left join public.party p on p.id = d.party_id
       where d.account_id = p_despacho and not (d.id = any(v_vistos)) and d.codigo = e.codigo
         and nullif(btrim(coalesce(d.erp10 ->> 'nif', c.tax_id, p.tax_id, '')), '') is null
       limit 1;
    end if;

    -- El código de ERP10, si ninguna otra fila del despacho lo tiene.
    v_codigo := e.codigo;
    if exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo = e.codigo and d.id is distinct from v_id) then
      v_repetidos := v_repetidos || e.codigo;
      v_codigo := null;
    end if;

    if v_id is null then
      -- d) Solo en ERP10
      insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10, erp10_leida_en, creado_por, cambiado_por)
      values (p_despacho, v_codigo, 'erp10', v_dato, v_ahora, p_quien, p_quien) returning id into v_id;
      v_nuevas := v_nuevas + 1;
    else
      select d.codigo, d.origen, d.erp10, d.erp10_falta_desde into v_antes from public.conta_despacho_empresa d where d.id = v_id;
      update public.conta_despacho_empresa d
         set codigo = coalesce(v_codigo, d.codigo), origen = 'erp10', erp10 = v_dato, erp10_leida_en = v_ahora, erp10_falta_desde = null,
             cambiado_en = case when (d.codigo, d.origen, d.erp10, d.erp10_falta_desde) is distinct from (coalesce(v_codigo, d.codigo), 'erp10', v_dato, null::timestamptz)
                                then v_ahora else d.cambiado_en end,
             cambiado_por = case when (d.codigo, d.origen, d.erp10, d.erp10_falta_desde) is distinct from (coalesce(v_codigo, d.codigo), 'erp10', v_dato, null::timestamptz)
                                 then p_quien else d.cambiado_por end
       where d.id = v_id;
      if (v_antes.codigo, v_antes.origen, v_antes.erp10, v_antes.erp10_falta_desde) is distinct from (coalesce(v_codigo, v_antes.codigo), 'erp10', v_dato, null::timestamptz) then
        v_cambiadas := v_cambiadas + 1;
      end if;
    end if;
    v_vistos := v_vistos || v_id;
  end loop;

  if v_total = 0 then raise exception 'ERP10 no ha dado ninguna empresa con código: no se cambia nada.' using errcode = '22023'; end if;

  -- Las que estaban en ERP10 y ya no salen: se marcan (nunca se borran).
  update public.conta_despacho_empresa d
     set erp10_falta_desde = v_ahora, cambiado_en = v_ahora, cambiado_por = p_quien
   where d.account_id = p_despacho and d.origen = 'erp10' and not (d.id = any(v_vistos)) and d.erp10_falta_desde is null;
  select count(*) into v_faltan from public.conta_despacho_empresa d
   where d.account_id = p_despacho and d.origen = 'erp10' and not (d.id = any(v_vistos)) and d.erp10_falta_desde is not null;

  insert into public.conta_despacho_erp10_lectura (account_id, leida_en, leida_por, total, nuevas, cambiadas, bajas, faltan, codigo_repetido)
  values (p_despacho, v_ahora, p_quien, v_total, v_nuevas, v_cambiadas, v_bajas, v_faltan, v_repetidos)
  on conflict (account_id) do update set leida_en = excluded.leida_en, leida_por = excluded.leida_por, total = excluded.total,
    nuevas = excluded.nuevas, cambiadas = excluded.cambiadas, bajas = excluded.bajas, faltan = excluded.faltan,
    codigo_repetido = excluded.codigo_repetido;

  return jsonb_build_object('leida_en', v_ahora, 'total', v_total, 'nuevas', v_nuevas, 'cambiadas', v_cambiadas, 'bajas', v_bajas,
                            'faltan', v_faltan, 'codigo_repetido', to_jsonb(v_repetidos));
end $$;
comment on function public.conta_despacho_erp10_casar(uuid, jsonb, uuid) is
  'E7b · Casa la lista de empresas leída de ERP10 con la del despacho (por NIF; después por código): actualiza código, origen y lo de ERP10, crea las que faltan («Solo en ERP10»), marca las que ya no salen y nunca borra. Solo la llama el servidor (conta-erp10-empresas), después de comprobar que quien pulsa es administrador del despacho.';
revoke all on function public.conta_despacho_erp10_casar(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.conta_despacho_erp10_casar(uuid, jsonb, uuid) to service_role;
