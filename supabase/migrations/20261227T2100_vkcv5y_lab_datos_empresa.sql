-- LABORAL · los datos laborales de la empresa y de sus centros (maqueta de Equipo aprobada por Julio el 27/12;
-- /mnt/project-files/laboral/aspecto_laboral/cegid_comparado.md).
--
--   · SOLO AÑADE: lab_empresa, lab_cuenta_cotizacion y lab_centro, y sus funciones. No cambia ninguna tabla ni función que ya exista.
--   · No duplica: NIF, dirección, teléfonos, correo, tipo de empresa, código de Hacienda y logotipo siguen en company; nombre y dirección del centro, en locations;
--     con qué actividad cotiza cada cuenta, en lab_actividad (NOM2c).
--   · Quién: el administrador o quien tiene Laboral; quien solo lleva unas empresas, solo ve esas. Se escribe por funciones.
--   · Aquí no se guardan claves ni certificados. No toca cuotas, nóminas calculadas, contabilidad ni modelos.
-- Vuelta atrás: supabase/vuelta-atras/20261227T2100_vkcv5y_lab_datos_empresa.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_actividad') is null or to_regprocedure('public._lab_puede(uuid,uuid,integer)') is null
     or to_regprocedure('public._nom_cuenta(text)') is null then
    raise exception 'Los datos de empresa necesitan antes LSE1p y NOM2c.';
  end if;
end $$;

-- ═════════════════════════ 1 · Las tablas ═════════════════════════
create table if not exists public.lab_empresa (
  company_id            uuid primary key references public.company(id) on delete cascade,
  account_id            uuid not null references public.accounts(id) on delete cascade,
  regimen_ss            text check (regimen_ss in ('general', 'agrario', 'hogar', 'mar', 'carbon')),
  mutua                 text,
  oficina_empleo        text,
  convenio_codigo       text,
  calendario            text,
  pagas_anuales         smallint check (pagas_anuales between 12 and 18),
  pagas_prorrateadas    boolean,
  pagas_conceptos       text,
  municipio_codigo      text check (municipio_codigo ~ '^[0-9]{5}$'),
  representante_nombre  text,
  representante_cargo   text,
  representante_nif     text,
  regimen_fiscal        text check (regimen_fiscal in ('comun', 'pais_vasco', 'navarra', 'canarias', 'ceuta_melilla')),
  irpf_regulariza       text check (irpf_regulariza in ('cada_mes', 'cada_trimestre', 'cada_semestre', 'cuando_cambie')),
  sello_path            text,
  inactiva              boolean not null default false,
  guardado_por          uuid,
  guardado_at           timestamptz not null default now()
);
comment on table public.lab_empresa is 'Datos laborales de una empresa (27/12/2026). Solo lo que company no tiene. Se escribe con lab_empresa_guardar.';

create table if not exists public.lab_cuenta_cotizacion (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.accounts(id) on delete cascade,
  company_id   uuid not null references public.company(id) on delete cascade,
  cuenta       text not null check (cuenta ~ '^([0-9]{11}|[0-9]{15})$'),
  nota         text,
  principal    boolean not null default false,
  guardado_por uuid,
  guardado_at  timestamptz not null default now(),
  unique (company_id, cuenta)
);
create unique index if not exists lab_cuenta_cotizacion_principal on public.lab_cuenta_cotizacion (company_id) where principal;
comment on table public.lab_cuenta_cotizacion is 'Las cuentas de cotización de una empresa (27/12/2026). La actividad de cada una está en lab_actividad.';

create table if not exists public.lab_centro (
  location_id       uuid primary key references public.locations(id) on delete cascade,
  account_id        uuid not null references public.accounts(id) on delete cascade,
  company_id        uuid not null references public.company(id) on delete cascade,
  numero            int check (numero between 1 and 9999),
  codigo_postal     text check (codigo_postal ~ '^[0-9]{5}$'),
  municipio_codigo  text check (municipio_codigo ~ '^[0-9]{5}$'),
  poblacion         text,
  provincia         text,
  telefono          text,
  responsable       text,
  convenio_codigo   text,
  calendario        text,
  cnae              text check (cnae ~ '^[0-9]{4}$'),
  cuenta_cotizacion text check (cuenta_cotizacion ~ '^([0-9]{11}|[0-9]{15})$'),
  guardado_por      uuid,
  guardado_at       timestamptz not null default now()
);
comment on table public.lab_centro is 'Lo que un centro de trabajo tiene además de su local (27/12/2026). Convenio, calendario, CNAE y cuenta: solo si no son los de la empresa.';

-- ═════════════════════════ 2 · Quién puede ═════════════════════════
create or replace function public._lab_empresa_puede(p_account uuid, p_company uuid, p_nivel int) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(p_account = public._cuenta_activa()
     and ((public._acc_libre() and (public.current_user_is_admin_of(p_account) or (p_nivel <= 1 and public.current_user_ve_laboral(p_account))))
          or public._lab_puede(p_account, p_company, p_nivel)), false)
$$;

-- El sello sirve para firmar: tiene su sitio privado y solo lo ve y lo cambia quien lleva esa empresa. Ruta: <cuenta>/<empresa>/<fichero>.
create or replace function public._lab_sello_puede(p_ruta text, p_nivel int) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_company uuid;
begin
  begin
    v_acc := split_part(p_ruta, '/', 1)::uuid; v_company := split_part(p_ruta, '/', 2)::uuid;
  exception when invalid_text_representation then return false;
  end;
  return exists (select 1 from public.company c where c.id = v_company and c.account_id = v_acc) and public._lab_empresa_puede(v_acc, v_company, p_nivel);
end $$;
revoke all on function public._lab_sello_puede(text, int) from public, anon;
grant execute on function public._lab_sello_puede(text, int) to authenticated, service_role;

do $$
begin
  if to_regclass('storage.objects') is null then return; end if;   -- la base local de pruebas no tiene Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lab-sellos', 'lab-sellos', false, 1048576, array['image/png', 'image/jpeg', 'image/webp']) on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'lab_sellos_select') then
    create policy lab_sellos_select on storage.objects for select to authenticated using (bucket_id = 'lab-sellos' and public._lab_sello_puede(name, 1));
    create policy lab_sellos_insert on storage.objects for insert to authenticated with check (bucket_id = 'lab-sellos' and public._lab_sello_puede(name, 2));
    create policy lab_sellos_delete on storage.objects for delete to authenticated using (bucket_id = 'lab-sellos' and public._lab_sello_puede(name, 2));
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['lab_empresa', 'lab_cuenta_cotizacion', 'lab_centro'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (public._lab_empresa_puede(account_id, company_id, 1))', t || '_leer', t);
  end loop;
end $$;

-- ═════════════════════════ 3 · Leer ═════════════════════════
create or replace function public.lab_empresa_ver(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.company%rowtype;
begin
  select * into e from public.company c where c.id = p_company;
  if e.id is null or not public._lab_empresa_puede(e.account_id, e.id, 1) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede_cambiar', public._lab_empresa_puede(e.account_id, e.id, 2),
    'con_marca', exists (select 1 from public.accounts a where a.id = e.account_id and a.product_brand is not null),
    'empresa', jsonb_build_object(
      'cuenta', e.account_id, 'nif', e.tax_id,
      'tipo', coalesce((select f.name from public.legal_form f where f.code = e.legal_form_code), e.legal_form_code),
      'direccion', nullif(concat_ws(', ', nullif(concat_ws(' ', e.fiscal_street_type, e.fiscal_street, e.fiscal_number, e.fiscal_extra), ''),
                                    nullif(concat_ws(' ', e.fiscal_postal_code, e.fiscal_city), ''), e.fiscal_province), ''),
      'telefono', e.phone, 'correo', e.email, 'hacienda', e.tax_office_code, 'logo', e.logo_path),
    'datos', coalesce((select to_jsonb(d) - 'account_id' - 'company_id' - 'guardado_por' - 'guardado_at' from public.lab_empresa d where d.company_id = e.id), '{}'::jsonb),
    -- El que ya tenga la empresa en «Socios y cargos»: solo lo ve el administrador, como allí.
    'representante_ficha', case when public.current_user_is_admin_of(e.account_id) then
      (select jsonb_build_object('nombre', p.full_name, 'nif', p.tax_id, 'cargo', case when 'administrator' = any (p.roles) then 'Administración' else 'Representante' end)
         from public.company_person p where p.company_id = e.id and p.ended_on is null and p.roles && array['representative', 'administrator']::text[]
        order by ('representative' = any (p.roles)) desc, p.started_on nulls last, p.full_name limit 1) end,
    'hay_representante', exists (select 1 from public.company_person p where p.company_id = e.id and p.ended_on is null and p.roles && array['representative', 'administrator']::text[]),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('cuenta', c.cuenta, 'nota', c.nota, 'principal', c.principal,
        'actividad', (select jsonb_build_object('codigo', a.codigo, 'version', a.version, 'desde', a.desde) from public.lab_actividad a
                       where a.company_id = e.id and a.cuenta_cotizacion = c.cuenta and a.desde <= current_date
                       order by a.version desc, a.desde desc limit 1)) order by c.principal desc, c.cuenta)
      from public.lab_cuenta_cotizacion c where c.company_id = e.id), '[]'::jsonb),
    'cuentas_en_contratos', coalesce((select jsonb_agg(distinct x.cuenta) from (
        select public._nom_cuenta(cc.cuenta_cotizacion) as cuenta from public.lab_contrato_condicion cc
          join public.lab_contrato k on k.id = cc.contrato_id join public.employees em on em.id = k.employee_id
         where em.company_id = e.id and cc.vigente_hasta is null and k.fecha_baja is null) x
      where x.cuenta is not null and not exists (select 1 from public.lab_cuenta_cotizacion c where c.company_id = e.id and c.cuenta = x.cuenta)), '[]'::jsonb),
    'convenios', coalesce((select jsonb_agg(jsonb_build_object('codigo', v.codigo, 'nombre', v.nombre) order by v.nombre, v.codigo)
      from public.lab_convenio v where v.account_id = e.account_id), '[]'::jsonb),
    'centros', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nombre', l.name, 'direccion', l.address, 'telefono_local', l.phone,
        'datos', coalesce((select to_jsonb(d) - 'account_id' - 'company_id' - 'location_id' - 'guardado_por' - 'guardado_at' from public.lab_centro d
                            where d.location_id = l.id and d.company_id = e.id), '{}'::jsonb)) order by l.name)
      from public.locations l where l.account_id = e.account_id and l.company_id = e.id and l.active is not false), '[]'::jsonb));
end $$;

-- ═════════════════════════ 4 · Guardar ═════════════════════════
-- p_datos trae solo lo que cambia; una cadena vacía lo quita. {ok:true} o {ok:false, faltan:[{campo, mensaje}]}.
create or replace function public.lab_empresa_guardar(p_company uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.company%rowtype;
  v_antes public.lab_empresa%rowtype;
  v_nueva public.lab_empresa%rowtype;
  v jsonb;
  k text;
  v_faltan jsonb := '[]';
  v_hacienda text;
  c_columnas constant text[] := array['regimen_ss', 'mutua', 'oficina_empleo', 'convenio_codigo', 'calendario', 'pagas_anuales', 'pagas_prorrateadas', 'pagas_conceptos',
    'municipio_codigo', 'representante_nombre', 'representante_cargo', 'representante_nif', 'regimen_fiscal', 'irpf_regulariza', 'sello_path', 'inactiva'];
begin
  select * into e from public.company c where c.id = p_company;
  if e.id is null or not public._lab_empresa_puede(e.account_id, e.id, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  -- Las cadenas vacías, nulas.
  select coalesce(jsonb_object_agg(x.key, case when jsonb_typeof(x.value) = 'string' then to_jsonb(nullif(btrim(x.value #>> '{}'), '')) else x.value end), '{}')
    into v from jsonb_each(coalesce(p_datos, '{}')) x;
  for k in select jsonb_object_keys(v) loop
    if k <> 'hacienda' and not k = any (c_columnas) then raise exception 'CAMPO_DESCONOCIDO %', k; end if;
  end loop;
  if v ->> 'municipio_codigo' !~ '^[0-9]{5}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'municipio_codigo', 'mensaje', 'El código de municipio tiene cinco cifras.'); end if;
  if v ->> 'hacienda' !~ '^[0-9]{5}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'hacienda', 'mensaje', 'El código de administración de Hacienda tiene cinco cifras.'); end if;
  if v ->> 'pagas_anuales' is not null and (v ->> 'pagas_anuales' !~ '^[0-9]{2}$' or (v ->> 'pagas_anuales')::int not between 12 and 18) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'pagas_anuales', 'mensaje', 'Las pagas al año van de 12 a 18.');
  end if;
  if v ->> 'sello_path' is not null and v ->> 'sello_path' not like e.account_id || '/' || e.id || '/%' then
    v_faltan := v_faltan || jsonb_build_object('campo', 'sello_path', 'mensaje', 'Ese sello no es de esta empresa.');
  end if;
  if v ? 'inactiva' and jsonb_typeof(v -> 'inactiva') <> 'boolean' then v := v || jsonb_build_object('inactiva', coalesce(v ->> 'inactiva' = 'si', false)); end if;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;

  insert into public.lab_empresa (company_id, account_id) values (e.id, e.account_id) on conflict (company_id) do nothing;
  select * into v_antes from public.lab_empresa d where d.company_id = e.id for update;
  v_nueva := jsonb_populate_record(v_antes, v - 'hacienda');
  update public.lab_empresa d set
    regimen_ss = v_nueva.regimen_ss, mutua = v_nueva.mutua, oficina_empleo = v_nueva.oficina_empleo, convenio_codigo = v_nueva.convenio_codigo,
    calendario = v_nueva.calendario, pagas_anuales = v_nueva.pagas_anuales, pagas_prorrateadas = v_nueva.pagas_prorrateadas, pagas_conceptos = v_nueva.pagas_conceptos,
    municipio_codigo = v_nueva.municipio_codigo, representante_nombre = v_nueva.representante_nombre, representante_cargo = v_nueva.representante_cargo,
    representante_nif = upper(v_nueva.representante_nif), regimen_fiscal = v_nueva.regimen_fiscal, irpf_regulariza = v_nueva.irpf_regulariza,
    sello_path = v_nueva.sello_path, inactiva = v_nueva.inactiva, guardado_por = auth.uid(), guardado_at = now()
  where d.company_id = e.id
  returning * into v_nueva;
  insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  select e.account_id, 'lab_empresa', e.id, x.key, to_jsonb(v_antes) -> x.key, x.value, current_date, 'Datos laborales de la empresa', auth.uid()
    from jsonb_each(to_jsonb(v_nueva)) x where x.key = any (c_columnas) and x.value is distinct from to_jsonb(v_antes) -> x.key;
  -- El código de Hacienda es de la empresa, no de Laboral: se guarda donde ya estaba.
  if v ? 'hacienda' and e.tax_office_code is distinct from v ->> 'hacienda' then
    v_hacienda := v ->> 'hacienda';
    update public.company c set tax_office_code = v_hacienda, updated_at = now(), updated_by = auth.uid() where c.id = e.id;
    insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
    values (e.account_id, 'company', e.id, 'tax_office_code', to_jsonb(e.tax_office_code), to_jsonb(v_hacienda), current_date, 'Datos laborales de la empresa', auth.uid());
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Añadir, anotar, poner como principal o quitar una cuenta de cotización. Siempre queda una principal si hay alguna.
create or replace function public.lab_empresa_cuenta_guardar(p_company uuid, p_cuenta text, p_nota text default null, p_principal boolean default false, p_quitar boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.company%rowtype;
  v_cuenta text := public._nom_cuenta(p_cuenta);
  v_antes jsonb; v_despues jsonb;
  v_primera boolean;
begin
  select * into e from public.company c where c.id = p_company for no key update;
  if e.id is null or not public._lab_empresa_puede(e.account_id, e.id, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if v_cuenta is null then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'cuenta', 'mensaje', 'La cuenta de cotización tiene 11 cifras, o 15 con el régimen delante.')));
  end if;
  select to_jsonb(c) into v_antes from public.lab_cuenta_cotizacion c where c.company_id = e.id and c.cuenta = v_cuenta;
  if p_quitar then
    delete from public.lab_cuenta_cotizacion c where c.company_id = e.id and c.cuenta = v_cuenta;
    update public.lab_cuenta_cotizacion c set principal = true
     where c.id = (select x.id from public.lab_cuenta_cotizacion x where x.company_id = e.id order by x.cuenta limit 1)
       and not exists (select 1 from public.lab_cuenta_cotizacion y where y.company_id = e.id and y.principal);
  else
    v_primera := not exists (select 1 from public.lab_cuenta_cotizacion c where c.company_id = e.id and c.principal);
    if p_principal then update public.lab_cuenta_cotizacion c set principal = false where c.company_id = e.id and c.principal and c.cuenta <> v_cuenta; end if;
    insert into public.lab_cuenta_cotizacion as c (account_id, company_id, cuenta, nota, principal, guardado_por)
    values (e.account_id, e.id, v_cuenta, nullif(btrim(p_nota), ''), p_principal or v_primera, auth.uid())
    on conflict (company_id, cuenta) do update set nota = case when p_nota is null then c.nota else excluded.nota end,
      principal = c.principal or excluded.principal, guardado_por = excluded.guardado_por, guardado_at = now()
    returning to_jsonb(c) into v_despues;
  end if;
  if v_antes is distinct from v_despues then
    insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
    values (e.account_id, 'lab_cuenta_cotizacion', (coalesce(v_despues, v_antes) ->> 'id')::uuid, 'cuenta', v_antes, v_despues, current_date, 'Cuentas de cotización', auth.uid());
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lab_centro_guardar(p_location uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.locations%rowtype;
  v_antes public.lab_centro%rowtype;
  v_nueva public.lab_centro%rowtype;
  v jsonb;
  k text;
  v_faltan jsonb := '[]';
  c_columnas constant text[] := array['numero', 'codigo_postal', 'municipio_codigo', 'poblacion', 'provincia', 'telefono', 'responsable',
    'convenio_codigo', 'calendario', 'cnae', 'cuenta_cotizacion'];
begin
  select * into l from public.locations x where x.id = p_location;
  if l.id is null or l.company_id is null or not public._lab_empresa_puede(l.account_id, l.company_id, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select coalesce(jsonb_object_agg(x.key, case when jsonb_typeof(x.value) = 'string' then to_jsonb(nullif(btrim(x.value #>> '{}'), '')) else x.value end), '{}')
    into v from jsonb_each(coalesce(p_datos, '{}')) x;
  for k in select jsonb_object_keys(v) loop
    if not k = any (c_columnas) then raise exception 'CAMPO_DESCONOCIDO %', k; end if;
  end loop;
  if v ->> 'numero' is not null and v ->> 'numero' !~ '^[1-9][0-9]{0,3}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'numero', 'mensaje', 'El número del centro va de 1 a 9999.'); end if;
  if v ->> 'codigo_postal' !~ '^[0-9]{5}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'codigo_postal', 'mensaje', 'El código postal tiene cinco cifras.'); end if;
  if v ->> 'municipio_codigo' !~ '^[0-9]{5}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'municipio_codigo', 'mensaje', 'El código de municipio tiene cinco cifras.'); end if;
  if v ->> 'cnae' !~ '^[0-9]{4}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'cnae', 'mensaje', 'El CNAE tiene cuatro cifras.'); end if;
  if v ->> 'cuenta_cotizacion' is not null then
    if public._nom_cuenta(v ->> 'cuenta_cotizacion') is null then
      v_faltan := v_faltan || jsonb_build_object('campo', 'cuenta_cotizacion', 'mensaje', 'La cuenta de cotización tiene 11 cifras, o 15 con el régimen delante.');
    else v := v || jsonb_build_object('cuenta_cotizacion', public._nom_cuenta(v ->> 'cuenta_cotizacion')); end if;
  end if;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;

  -- Si el local cambió de empresa, lo de la anterior no se hereda.
  insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  select l.account_id, 'lab_centro', l.id, 'empresa', to_jsonb(d), null, current_date, 'El centro cambió de empresa', auth.uid()
    from public.lab_centro d where d.location_id = l.id and d.company_id <> l.company_id;
  delete from public.lab_centro d where d.location_id = l.id and d.company_id <> l.company_id;
  insert into public.lab_centro (location_id, account_id, company_id) values (l.id, l.account_id, l.company_id) on conflict (location_id) do nothing;
  select * into v_antes from public.lab_centro d where d.location_id = l.id for update;
  v_nueva := jsonb_populate_record(v_antes, v);
  update public.lab_centro d set
    numero = v_nueva.numero, codigo_postal = v_nueva.codigo_postal, municipio_codigo = v_nueva.municipio_codigo, poblacion = v_nueva.poblacion,
    provincia = v_nueva.provincia, telefono = v_nueva.telefono, responsable = v_nueva.responsable, convenio_codigo = v_nueva.convenio_codigo,
    calendario = v_nueva.calendario, cnae = v_nueva.cnae, cuenta_cotizacion = v_nueva.cuenta_cotizacion, guardado_por = auth.uid(), guardado_at = now()
  where d.location_id = l.id
  returning * into v_nueva;
  insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  select l.account_id, 'lab_centro', l.id, x.key, to_jsonb(v_antes) -> x.key, x.value, current_date, 'Datos del centro de trabajo', auth.uid()
    from jsonb_each(to_jsonb(v_nueva)) x where x.key = any (c_columnas) and x.value is distinct from to_jsonb(v_antes) -> x.key;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._lab_empresa_puede(uuid, uuid, int), public.lab_empresa_ver(uuid), public.lab_empresa_guardar(uuid, jsonb),
  public.lab_empresa_cuenta_guardar(uuid, text, text, boolean, boolean), public.lab_centro_guardar(uuid, jsonb) from public, anon;
grant execute on function public._lab_empresa_puede(uuid, uuid, int), public.lab_empresa_ver(uuid), public.lab_empresa_guardar(uuid, jsonb),
  public.lab_empresa_cuenta_guardar(uuid, text, text, boolean, boolean), public.lab_centro_guardar(uuid, jsonb) to authenticated, service_role;

do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('lab_empresa', 'lab_cuenta_cotizacion', 'lab_centro') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
