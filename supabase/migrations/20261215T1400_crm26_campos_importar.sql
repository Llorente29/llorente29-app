-- supabase/migrations/20261215T1400_crm26_campos_importar.sql
--
-- CRM26 · Módulo 3 del mapa del CRM (Fichas), PR 5: CAMPOS PROPIOS DEL CLIENTE, POR SECTOR, e IMPORTAR clientes de un
-- Excel o CSV con mapeo y vista previa. Mapa aprobado por Julio el 12/12 («campos propios desde pantalla», «importar
-- Excel/CSV con mapeo», «Importar un Excel de 500 filas con mapeo y vista previa»; sector: «asesoría: NIF, régimen,
-- tipo de cliente, fecha de alta; agencia de viajes: pasaporte, preferencias, viajes»). Maqueta de la ficha aprobada el
-- 14/12 («Añadir campo / Ordenar y ocultar / Campos del sector»).
--
-- Qué hace:
--   1. Los campos del cliente usan el motor de siempre (CRM01): un tipo de ficha «cliente» por cuenta (conta_crm_objeto,
--      módulo «crm») con sus campos en conta_crm_atributo. Su «plantilla» es el sector de la cuenta.
--   2. conta_crm_plantilla_cliente: catálogo GLOBAL (como conta_crm_plantilla, sin account_id) con los campos de cliente
--      de cada sector de serie (asesoría y gestoría, agencia de viajes, inmobiliaria). Aplicar un sector AÑADE los que
--      falten; nunca pisa ni borra los de la cuenta. Correo, teléfono, dirección y origen van en todos.
--   3. conta_crm_cliente_dato: el valor de esos campos de cada cliente (party), en «datos» (jsonb, por clave). Se lee y se
--      escribe SOLO con funciones: los campos sensibles (IBAN, pasaporte…) salen tapados a quien no administra la cuenta
--      o el CRM. Cada cambio deja una nota de sistema en la ficha (sin el valor, si es sensible).
--   4. Importar: conta_crm_clientes_importar(cuenta, filas, fichero, probar). La MISMA función hace la vista previa
--      (probar = true: lo hace todo dentro de un bloque que se deshace y devuelve lo que pasaría) y la importación. Por
--      fila: si hay un cliente con su NIF válido, o con su correo o su teléfono (en sus datos o en sus fichas de
--      Bitrix24), lo COMPLETA (solo los campos vacíos; nunca pisa y avisa si el fichero dice otra cosa); si no, lo crea
--      (party, origen «crm», con su NIF si es válido o extranjero), con su estado estimado y una nota de sistema. Avisa
--      si ya hay otro cliente con el mismo nombre. Un valor que no casa con su campo (fecha, número, opción de una
--      lista) no para la fila: se deja fuera y se avisa. Queda constancia en conta_crm_importacion (quién, cuándo, qué).
--      Nunca escribe en Bitrix24. No toca las columnas de un cliente que ya existe.
--
-- Permisos: ver y editar los valores, quien tenga «Cambiar» en su rol del CRM (_conta_crm_ficha_puedo, CRM24); ver los
-- sensibles, el administrador o encargado de la cuenta o el administrador del CRM. Crear, ordenar u ocultar campos,
-- aplicar un sector e importar: el administrador o encargado de la cuenta o el administrador del CRM.
--
-- Solo AÑADE: tres tablas y funciones nuevas (y las filas del catálogo nuevo). No cambia ninguna fila ni ninguna función
-- que exista. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261215T1400_crm26_campos_importar.down.sql

-- ── 1 · Catálogo de campos de cliente por sector ─────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_plantilla_cliente (
  plantilla text primary key references public.conta_crm_plantilla(clave) on delete cascade,
  -- [{"clave","nombre","tipo","opciones"?: {"opciones": [{"clave","nombre"}]},"sensible"?}, …]
  atributos jsonb not null check (jsonb_typeof(atributos) = 'array'),
  actualizado_at timestamptz not null default now()
);
comment on table public.conta_crm_plantilla_cliente is
  'CRM26 · Catálogo global: los campos del cliente de cada sector (plantilla). Aplicarlo añade a la cuenta los que falten (conta_crm_cliente_sector).';
alter table public.conta_crm_plantilla_cliente enable row level security;
drop policy if exists conta_crm_plantilla_cliente_leer on public.conta_crm_plantilla_cliente;
create policy conta_crm_plantilla_cliente_leer on public.conta_crm_plantilla_cliente for select to authenticated using (true);
revoke all on public.conta_crm_plantilla_cliente from anon;
revoke insert, update, delete on public.conta_crm_plantilla_cliente from authenticated;
grant select on public.conta_crm_plantilla_cliente to authenticated;

insert into public.conta_crm_plantilla_cliente (plantilla, atributos)
select x.plantilla, x.atributos::jsonb from (values
('asesoria', $j$[
  {"clave": "tipo_cliente", "nombre": "Tipo de cliente", "tipo": "lista", "opciones": {"opciones": [
    {"clave": "autonomo", "nombre": "Autónomo"}, {"clave": "sociedad", "nombre": "Sociedad"}, {"clave": "particular", "nombre": "Particular"},
    {"clave": "comunidad_bienes", "nombre": "Comunidad de bienes"}, {"clave": "asociacion", "nombre": "Asociación o fundación"}]}},
  {"clave": "fecha_alta", "nombre": "Fecha de alta en el despacho", "tipo": "fecha"},
  {"clave": "regimen_iva", "nombre": "Régimen de IVA", "tipo": "lista", "opciones": {"opciones": [
    {"clave": "general", "nombre": "General"}, {"clave": "simplificado", "nombre": "Simplificado (módulos)"},
    {"clave": "recargo", "nombre": "Recargo de equivalencia"}, {"clave": "rebu", "nombre": "Bienes usados (REBU)"},
    {"clave": "exento", "nombre": "Exento"}, {"clave": "no_aplica", "nombre": "No aplica"}]}},
  {"clave": "regimen_irpf", "nombre": "Estimación del IRPF", "tipo": "lista", "opciones": {"opciones": [
    {"clave": "directa_simplificada", "nombre": "Directa simplificada"}, {"clave": "directa_normal", "nombre": "Directa normal"},
    {"clave": "objetiva", "nombre": "Objetiva (módulos)"}, {"clave": "no_aplica", "nombre": "No aplica"}]}},
  {"clave": "epigrafe_iae", "nombre": "Epígrafe del IAE", "tipo": "texto"},
  {"clave": "cnae", "nombre": "CNAE", "tipo": "texto"},
  {"clave": "periodo", "nombre": "Presenta", "tipo": "lista", "opciones": {"opciones": [
    {"clave": "trimestral", "nombre": "Trimestral"}, {"clave": "mensual", "nombre": "Mensual"}]}},
  {"clave": "trabajadores", "nombre": "Trabajadores", "tipo": "numero"},
  {"clave": "certificado_caduca", "nombre": "Caduca su certificado digital", "tipo": "fecha"},
  {"clave": "iban", "nombre": "IBAN", "tipo": "texto", "sensible": true}
]$j$),
('viajes', $j$[
  {"clave": "fecha_nacimiento", "nombre": "Fecha de nacimiento", "tipo": "fecha", "sensible": true},
  {"clave": "nacionalidad", "nombre": "Nacionalidad", "tipo": "texto"},
  {"clave": "pasaporte", "nombre": "Pasaporte", "tipo": "texto", "sensible": true},
  {"clave": "pasaporte_caduca", "nombre": "Caduca el pasaporte", "tipo": "fecha"},
  {"clave": "preferencias", "nombre": "Preferencias", "tipo": "texto_largo"},
  {"clave": "destinos", "nombre": "Destinos que le interesan", "tipo": "texto"},
  {"clave": "viajes_hechos", "nombre": "Viajes con nosotros", "tipo": "numero"},
  {"clave": "fidelidad", "nombre": "Programa de fidelidad", "tipo": "texto"}
]$j$),
('inmobiliaria', $j$[
  {"clave": "busca", "nombre": "Qué busca", "tipo": "lista", "opciones": {"opciones": [
    {"clave": "comprar", "nombre": "Comprar"}, {"clave": "alquilar", "nombre": "Alquilar"},
    {"clave": "vender", "nombre": "Vender"}, {"clave": "poner_alquiler", "nombre": "Poner en alquiler"}]}},
  {"clave": "presupuesto", "nombre": "Presupuesto", "tipo": "importe"},
  {"clave": "zona", "nombre": "Zona", "tipo": "texto"},
  {"clave": "habitaciones", "nombre": "Habitaciones", "tipo": "numero"},
  {"clave": "hipoteca_aprobada", "nombre": "Hipoteca aprobada", "tipo": "si_no"}
]$j$)) x(plantilla, atributos)
where exists (select 1 from public.conta_crm_plantilla p where p.clave = x.plantilla)
on conflict (plantilla) do nothing;

-- ── 2 · Los valores de cada cliente y el rastro de las importaciones ─────────────────────────────────────────────

create table if not exists public.conta_crm_cliente_dato (
  party_id uuid primary key references public.party(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  actualizado_at timestamptz not null default now(),
  actualizado_por uuid
);
create index if not exists conta_crm_cliente_dato_cuenta_idx on public.conta_crm_cliente_dato (account_id);
create index if not exists conta_crm_cliente_dato_correo_idx on public.conta_crm_cliente_dato (account_id, (datos ->> 'correo')) where datos ? 'correo';
create index if not exists conta_crm_cliente_dato_tel_idx on public.conta_crm_cliente_dato (account_id, (datos ->> 'telefono')) where datos ? 'telefono';
comment on table public.conta_crm_cliente_dato is
  'CRM26 · El valor de los campos propios de cada cliente (party), por la clave de su campo (conta_crm_atributo del tipo «cliente»). Solo con funciones: conta_crm_cliente_datos (tapa los sensibles), conta_crm_cliente_dato_guardar y conta_crm_clientes_importar.';
alter table public.conta_crm_cliente_dato enable row level security;
-- Sin política: nadie lo lee ni lo escribe a mano (los sensibles se tapan en conta_crm_cliente_datos).
revoke all on public.conta_crm_cliente_dato from anon, authenticated;

create table if not exists public.conta_crm_importacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  fichero text,
  por uuid,
  por_nombre text,
  filas int not null default 0,
  nuevos int not null default 0,
  completados int not null default 0,
  errores int not null default 0,
  avisos int not null default 0,
  -- [{"n","accion","party_id","nombre"}, …]: qué fue de cada fila.
  detalle jsonb not null default '[]'::jsonb,
  creado_at timestamptz not null default now()
);
create index if not exists conta_crm_importacion_cuenta_idx on public.conta_crm_importacion (account_id, creado_at desc);
comment on table public.conta_crm_importacion is 'CRM26 · Cada importación de clientes hecha de verdad: quién, cuándo, el fichero y qué fue de cada fila.';
alter table public.conta_crm_importacion enable row level security;
drop policy if exists conta_crm_importacion_ver on public.conta_crm_importacion;
create policy conta_crm_importacion_ver on public.conta_crm_importacion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_importacion from anon;
revoke insert, update, delete on public.conta_crm_importacion from authenticated;
grant select on public.conta_crm_importacion to authenticated;

-- ── 3 · Las funciones ────────────────────────────────────────────────────────────────────────────────────────────

-- Quien llama configura los campos e importa: administrador o encargado de la cuenta, o administrador del CRM.
create or replace function public._conta_crm_campos_admin(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null then raise exception 'CRM26: falta la cuenta.' using errcode = '22023'; end if;
  if auth.uid() is null then return; end if;
  if not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM26: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if not (coalesce(public.current_user_is_admin_or_manager_of(p_cuenta), false) or coalesce(public._conta_crm_admin_de(p_cuenta), false)) then
    raise exception 'Los campos del cliente y las importaciones son del administrador o encargado de la cuenta.' using errcode = '42501';
  end if;
end $$;
revoke all on function public._conta_crm_campos_admin(uuid) from public, anon;
grant execute on function public._conta_crm_campos_admin(uuid) to authenticated, service_role;

-- ¿Ve los campos sensibles? El administrador o encargado de la cuenta o el administrador del CRM (y el servicio).
create or replace function public._conta_crm_ve_sensibles(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or coalesce(public.current_user_is_admin_or_manager_of(p_cuenta), false) or coalesce(public._conta_crm_admin_de(p_cuenta), false)
$$;
revoke all on function public._conta_crm_ve_sensibles(uuid) from public, anon;
grant execute on function public._conta_crm_ve_sensibles(uuid) to authenticated, service_role;

-- El tipo de ficha «cliente» de la cuenta; si no existe, lo crea con los campos que van en todos los sectores.
create or replace function public._conta_crm_cliente_objeto(p_cuenta uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cliente';
  if v_id is not null then return v_id; end if;
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, icono, modulo, orden)
  values (p_cuenta, 'cliente', 'Cliente', 'Clientes', 'building-2', 'crm', -10)
  on conflict (account_id, clave) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cliente'; end if;
  insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones, orden)
  values (p_cuenta, v_id, 'correo', 'Correo', 'correo', '{}', 10),
         (p_cuenta, v_id, 'telefono', 'Teléfono', 'telefono', '{}', 20),
         (p_cuenta, v_id, 'direccion', 'Dirección', 'texto_largo', '{}', 30),
         (p_cuenta, v_id, 'origen', 'Cómo nos conoció', 'lista', jsonb_build_object('opciones', jsonb_build_array(
            jsonb_build_object('clave', 'recomendacion', 'nombre', 'Recomendación'), jsonb_build_object('clave', 'web', 'nombre', 'Web'),
            jsonb_build_object('clave', 'whatsapp', 'nombre', 'WhatsApp'), jsonb_build_object('clave', 'llamada', 'nombre', 'Llamada'),
            jsonb_build_object('clave', 'redes', 'nombre', 'Redes sociales'), jsonb_build_object('clave', 'otro', 'nombre', 'Otro'))), 40)
  on conflict (objeto_id, clave) do nothing;
  return v_id;
end $$;
revoke all on function public._conta_crm_cliente_objeto(uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_cliente_objeto(uuid) to service_role;

-- Una clave a partir de un nombre («Régimen de IVA» → regimen_de_iva), única en el objeto.
create or replace function public._conta_crm_clave_de(p_objeto uuid, p_nombre text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_base text; v text; i int := 1;
begin
  v_base := left(trim(both '_' from regexp_replace(lower(translate(coalesce(p_nombre, ''), 'áéíóúüñÁÉÍÓÚÜÑçÇ', 'aeiouunaeiouuncc')), '[^a-z0-9]+', '_', 'g')), 34);
  if v_base = '' or v_base !~ '^[a-z]' then v_base := 'campo_' || v_base; end if;
  v_base := trim(both '_' from v_base);
  v := v_base;
  while exists (select 1 from public.conta_crm_atributo where objeto_id = p_objeto and clave = v) loop
    i := i + 1; v := v_base || '_' || i;
  end loop;
  return v;
end $$;
revoke all on function public._conta_crm_clave_de(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_crm_clave_de(uuid, text) to service_role;

-- Un valor escrito por una persona (o leído de un Excel) pasado al tipo de su campo. Null = vacío. Si no casa, error 22023
-- con una frase para la pantalla.
create or replace function public._conta_crm_campo_valor(p_tipo text, p_opciones jsonb, p_nombre text, p_valor jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare t text; v numeric; d date; o jsonb; r jsonb := '[]'::jsonb; x text;
begin
  if p_valor is null or p_valor = 'null'::jsonb then return null; end if;
  if jsonb_typeof(p_valor) = 'array' then
    if p_tipo <> 'lista_multiple' then raise exception '«%» admite un solo valor.', p_nombre using errcode = '22023'; end if;
    for x in select jsonb_array_elements_text(p_valor) loop
      r := r || coalesce(public._conta_crm_campo_valor('lista', p_opciones, p_nombre, to_jsonb(x)), '[]'::jsonb);
    end loop;
    return case when jsonb_array_length(r) = 0 then null else r end;
  end if;
  t := btrim(case when jsonb_typeof(p_valor) = 'string' then p_valor #>> '{}' else p_valor::text end);
  if t = '' then return null; end if;
  case p_tipo
    when 'texto', 'texto_largo' then return to_jsonb(left(t, case p_tipo when 'texto' then 300 else 5000 end));
    when 'correo' then
      t := public._conta_crm_correo(t);
      if t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception '«%» no es un correo.', t using errcode = '22023'; end if;
      return to_jsonb(t);
    when 'telefono' then
      t := public._conta_crm_tel(t);
      if t is null or length(regexp_replace(t, '[^0-9]', '', 'g')) < 6 then raise exception 'El teléfono de «%» no es válido.', p_nombre using errcode = '22023'; end if;
      return to_jsonb(t);
    when 'numero', 'importe' then
      t := replace(replace(t, '€', ''), ' ', '');
      if t ~ ',' then t := replace(replace(t, '.', ''), ',', '.'); end if;
      begin v := t::numeric; exception when others then
        raise exception '«%» no es un número para «%».', t, p_nombre using errcode = '22023';
      end;
      return to_jsonb(case p_tipo when 'importe' then round(v, 2) else v end);
    when 'fecha' then
      begin
        d := case when t ~ '^\d{4}-\d{1,2}-\d{1,2}' then left(t, 10)::date
                  when t ~ '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$' then to_date(regexp_replace(t, '[.-]', '/', 'g'), 'DD/MM/YYYY')
                  when t ~ '^\d{1,2}[/.-]\d{1,2}[/.-]\d{2}$' then to_date(regexp_replace(t, '[.-]', '/', 'g'), 'DD/MM/YY') end;
      exception when others then d := null; end;
      if d is null or d < date '1900-01-01' or d > date '2200-01-01' then raise exception '«%» no es una fecha para «%» (día/mes/año).', t, p_nombre using errcode = '22023'; end if;
      return to_jsonb(to_char(d, 'YYYY-MM-DD'));
    when 'si_no' then
      if lower(t) in ('si', 'sí', 's', 'true', '1', 'x', 'yes') then return 'true'::jsonb; end if;
      if lower(t) in ('no', 'n', 'false', '0') then return 'false'::jsonb; end if;
      raise exception '«%» no es «sí» ni «no» para «%».', t, p_nombre using errcode = '22023';
    when 'lista', 'lista_multiple' then
      if p_tipo = 'lista_multiple' then
        return public._conta_crm_campo_valor('lista_multiple', p_opciones, p_nombre, to_jsonb(regexp_split_to_array(t, '\s*[;,|]\s*')));
      end if;
      select e into o from jsonb_array_elements(coalesce(p_opciones -> 'opciones', '[]'::jsonb)) e
       where lower(e ->> 'clave') = lower(t) or lower(e ->> 'nombre') = lower(t)
          or public._f01_normalizar(e ->> 'nombre') = public._f01_normalizar(t) limit 1;
      if o is null then raise exception '«%» no es una de las opciones de «%».', t, p_nombre using errcode = '22023'; end if;
      return to_jsonb(o ->> 'clave');
    else raise exception 'El campo «%» no se rellena desde aquí.', p_nombre using errcode = '22023';
  end case;
end $$;
revoke all on function public._conta_crm_campo_valor(text, jsonb, text, jsonb) from public, anon;
grant execute on function public._conta_crm_campo_valor(text, jsonb, text, jsonb) to authenticated, service_role;

-- La configuración: el sector de la cuenta, los sectores de serie y TODOS los campos del cliente (los ocultos también).
create or replace function public.conta_crm_cliente_campos(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o record;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM26: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  select id, plantilla into o from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cliente';
  return jsonb_build_object(
    'sector', o.plantilla,
    'administra', coalesce(public._conta_crm_ve_sensibles(p_cuenta), false),
    'sectores', coalesce((select jsonb_agg(jsonb_build_object('clave', p.clave, 'nombre', p.nombre, 'campos', jsonb_array_length(c.atributos),
                                                              'nombres', (select jsonb_agg(a ->> 'nombre') from jsonb_array_elements(c.atributos) a)) order by p.orden)
                            from public.conta_crm_plantilla p join public.conta_crm_plantilla_cliente c on c.plantilla = p.clave), '[]'::jsonb),
    'campos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'clave', a.clave, 'nombre', a.nombre, 'tipo', a.tipo,
                                                            'opciones', coalesce(a.opciones -> 'opciones', '[]'::jsonb), 'sensible', a.sensible,
                                                            'oculto', a.archivado_at is not null, 'orden', a.orden) order by a.orden, a.creado_at)
                          from public.conta_crm_atributo a where a.objeto_id = o.id), '[]'::jsonb));
end $$;
revoke all on function public.conta_crm_cliente_campos(uuid) from public, anon;
grant execute on function public.conta_crm_cliente_campos(uuid) to authenticated, service_role;

-- Aplicar un sector: añade los campos de cliente de ese sector que falten (por su clave) y lo deja como sector de la
-- cuenta. Se puede pasar dos veces. Devuelve cuántos ha añadido.
create or replace function public.conta_crm_cliente_sector(p_cuenta uuid, p_sector text) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_obj uuid; v_atr jsonb; v_max int; n int;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  select atributos into v_atr from public.conta_crm_plantilla_cliente where plantilla = p_sector;
  if v_atr is null then raise exception 'No hay un sector «%».', p_sector using errcode = 'P0002'; end if;
  v_obj := public._conta_crm_cliente_objeto(p_cuenta);
  update public.conta_crm_objeto set plantilla = p_sector where id = v_obj;
  select coalesce(max(orden), 0) into v_max from public.conta_crm_atributo where objeto_id = v_obj;
  insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones, sensible, orden)
  select p_cuenta, v_obj, a ->> 'clave', a ->> 'nombre', a ->> 'tipo', coalesce(a -> 'opciones', '{}'::jsonb),
         coalesce((a ->> 'sensible')::boolean, false), v_max + i * 10
    from jsonb_array_elements(v_atr) with ordinality t(a, i)
  on conflict (objeto_id, clave) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.conta_crm_cliente_sector(uuid, text) from public, anon;
grant execute on function public.conta_crm_cliente_sector(uuid, text) to authenticated, service_role;

-- Crear (p_id null) o cambiar un campo del cliente. El tipo no se cambia después (los valores guardados dependen de él).
-- p_opciones: los nombres de las opciones de una lista, en orden (las que ya estaban conservan su clave).
create or replace function public.conta_crm_cliente_campo_guardar(
  p_cuenta uuid, p_id uuid, p_nombre text, p_tipo text, p_opciones text[] default null, p_sensible boolean default false)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_obj uuid; a record; v_ops jsonb := '[]'::jsonb; v_viejas jsonb := '[]'::jsonb; x text; v_cl text; v_id uuid := p_id; v_tipo text;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  if length(btrim(coalesce(p_nombre, ''))) not between 1 and 60 then raise exception 'Ponle un nombre al campo (hasta 60 letras).' using errcode = '22023'; end if;
  v_obj := public._conta_crm_cliente_objeto(p_cuenta);
  if v_id is not null then
    select * into a from public.conta_crm_atributo where id = v_id and objeto_id = v_obj for update;
    if a.id is null then raise exception 'Ese campo ya no existe.' using errcode = 'P0002'; end if;
    v_tipo := a.tipo; v_viejas := coalesce(a.opciones -> 'opciones', '[]'::jsonb);
  else
    v_tipo := p_tipo;
    if v_tipo is null or v_tipo not in ('texto', 'texto_largo', 'numero', 'importe', 'fecha', 'si_no', 'lista', 'lista_multiple', 'telefono', 'correo') then
      raise exception 'Ese tipo de campo no existe.' using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.conta_crm_atributo where objeto_id = v_obj and lower(nombre) = lower(btrim(p_nombre)) and id is distinct from v_id) then
    raise exception 'Ya hay un campo que se llama «%».', btrim(p_nombre) using errcode = '23505';
  end if;
  if v_tipo in ('lista', 'lista_multiple') then
    foreach x in array coalesce(p_opciones, '{}') loop
      x := btrim(x);
      continue when x = '' or exists (select 1 from jsonb_array_elements(v_ops) e where lower(e ->> 'nombre') = lower(x));
      select e ->> 'clave' into v_cl from jsonb_array_elements(v_viejas) e where lower(e ->> 'nombre') = lower(x) limit 1;
      if v_cl is null then
        v_cl := left(trim(both '_' from regexp_replace(lower(translate(x, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')), '[^a-z0-9]+', '_', 'g')), 40);
        if v_cl = '' or exists (select 1 from jsonb_array_elements(v_ops) e where e ->> 'clave' = v_cl) then v_cl := 'op_' || (jsonb_array_length(v_ops) + 1); end if;
      end if;
      v_ops := v_ops || jsonb_build_array(jsonb_build_object('clave', v_cl, 'nombre', left(x, 80)));
      v_cl := null;
    end loop;
    if jsonb_array_length(v_ops) = 0 then raise exception 'Una lista necesita al menos una opción.' using errcode = '22023'; end if;
  end if;
  if v_id is null then
    insert into public.conta_crm_atributo (account_id, objeto_id, clave, nombre, tipo, opciones, sensible, orden)
    values (p_cuenta, v_obj, public._conta_crm_clave_de(v_obj, p_nombre), btrim(p_nombre), v_tipo,
            case when v_tipo in ('lista', 'lista_multiple') then jsonb_build_object('opciones', v_ops) else '{}'::jsonb end,
            coalesce(p_sensible, false),
            (select coalesce(max(orden), 0) + 10 from public.conta_crm_atributo where objeto_id = v_obj))
    returning id into v_id;
  else
    update public.conta_crm_atributo
       set nombre = btrim(p_nombre), sensible = coalesce(p_sensible, sensible),
           opciones = case when v_tipo in ('lista', 'lista_multiple') then jsonb_set(opciones, '{opciones}', v_ops) else opciones end
     where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_cliente_campo_guardar(uuid, uuid, text, text, text[], boolean) from public, anon;
grant execute on function public.conta_crm_cliente_campo_guardar(uuid, uuid, text, text, text[], boolean) to authenticated, service_role;

-- Ocultar (o volver a enseñar) un campo. Sus valores no se pierden.
create or replace function public.conta_crm_cliente_campo_ocultar(p_cuenta uuid, p_id uuid, p_oculto boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  update public.conta_crm_atributo a set archivado_at = case when p_oculto then coalesce(a.archivado_at, now()) end
    from public.conta_crm_objeto o
   where a.id = p_id and o.id = a.objeto_id and o.account_id = p_cuenta and o.clave = 'cliente';
  if not found then raise exception 'Ese campo ya no existe.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_cliente_campo_ocultar(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_crm_cliente_campo_ocultar(uuid, uuid, boolean) to authenticated, service_role;

-- Ordenar los campos: p_ids en el orden nuevo (los que no vengan, detrás, como estaban).
create or replace function public.conta_crm_cliente_campo_ordenar(p_cuenta uuid, p_ids uuid[]) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_obj uuid;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  select id into v_obj from public.conta_crm_objeto where account_id = p_cuenta and clave = 'cliente';
  if v_obj is null then return; end if;
  update public.conta_crm_atributo a set orden = r.n * 10
    from (select a2.id, row_number() over (order by coalesce(array_position(p_ids, a2.id), 100000 + a2.orden / 10), a2.creado_at) n
            from public.conta_crm_atributo a2 where a2.objeto_id = v_obj) r
   where a.id = r.id and a.orden is distinct from r.n * 10;
end $$;
revoke all on function public.conta_crm_cliente_campo_ordenar(uuid, uuid[]) from public, anon;
grant execute on function public.conta_crm_cliente_campo_ordenar(uuid, uuid[]) to authenticated, service_role;

-- Los valores de un cliente, con los sensibles tapados a quien no debe verlos: {"datos": {clave: valor}, "tapados": [clave]}.
create or replace function public.conta_crm_cliente_datos(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_datos jsonb; v_tapados text[];
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM26: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  select d.datos into v_datos from public.conta_crm_cliente_dato d where d.party_id = p_party and d.account_id = p_cuenta;
  v_datos := coalesce(v_datos, '{}'::jsonb);
  if not public._conta_crm_ve_sensibles(p_cuenta) then
    select array_agg(a.clave) into v_tapados
      from public.conta_crm_atributo a join public.conta_crm_objeto o on o.id = a.objeto_id
     where o.account_id = p_cuenta and o.clave = 'cliente' and a.sensible and v_datos ? a.clave;
    v_datos := v_datos - coalesce(v_tapados, '{}');
  end if;
  return jsonb_build_object('datos', v_datos, 'tapados', to_jsonb(coalesce(v_tapados, '{}')));
end $$;
revoke all on function public.conta_crm_cliente_datos(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_cliente_datos(uuid, uuid) to authenticated, service_role;

-- Guardar el valor de un campo de un cliente (null o '' = vaciarlo). Deja una nota de sistema en la ficha.
create or replace function public.conta_crm_cliente_dato_guardar(p_cuenta uuid, p_party uuid, p_clave text, p_valor jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a record; v jsonb; v_antes jsonb; ver_antes text; ver_despues text;
begin
  perform public._conta_crm_ficha_puedo(p_cuenta, p_party);
  select at.* into a from public.conta_crm_atributo at join public.conta_crm_objeto o on o.id = at.objeto_id
   where o.account_id = p_cuenta and o.clave = 'cliente' and at.clave = p_clave and at.archivado_at is null;
  if a.id is null then raise exception 'Ese campo no está en la ficha.' using errcode = 'P0002'; end if;
  if a.sensible and not public._conta_crm_ve_sensibles(p_cuenta) then
    raise exception '«%» es un dato delicado: lo cambia el administrador o encargado de la cuenta.', a.nombre using errcode = '42501';
  end if;
  v := public._conta_crm_campo_valor(a.tipo, a.opciones, a.nombre, p_valor);
  select datos -> p_clave into v_antes from public.conta_crm_cliente_dato where party_id = p_party for update;
  if v_antes is not distinct from v then return v; end if;
  insert into public.conta_crm_cliente_dato as d (party_id, account_id, datos, actualizado_por)
  values (p_party, p_cuenta, case when v is null then '{}'::jsonb else jsonb_build_object(p_clave, v) end, auth.uid())
  on conflict (party_id) do update
     set datos = case when v is null then d.datos - p_clave else d.datos || jsonb_build_object(p_clave, v) end,
         actualizado_at = now(), actualizado_por = auth.uid();
  ver_antes := case when v_antes is null then 'vacío' when jsonb_typeof(v_antes) = 'string' then v_antes #>> '{}' else v_antes::text end;
  ver_despues := case when v is null then 'vacío' when jsonb_typeof(v) = 'string' then v #>> '{}' else v::text end;
  if a.tipo in ('lista', 'lista_multiple') then
    select coalesce(string_agg(coalesce((select e ->> 'nombre' from jsonb_array_elements(a.opciones -> 'opciones') e where e ->> 'clave' = k), k), ', '), 'vacío')
      into ver_antes from jsonb_array_elements_text(case when v_antes is null then '[]' when jsonb_typeof(v_antes) = 'array' then v_antes else jsonb_build_array(v_antes) end) k;
    select coalesce(string_agg(coalesce((select e ->> 'nombre' from jsonb_array_elements(a.opciones -> 'opciones') e where e ->> 'clave' = k), k), ', '), 'vacío')
      into ver_despues from jsonb_array_elements_text(case when v is null then '[]' when jsonb_typeof(v) = 'array' then v else jsonb_build_array(v) end) k;
  end if;
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
  values (p_cuenta, p_party, 'sistema',
          case when a.sensible then 'Cambió «' || a.nombre || '» (dato delicado: no se apunta el valor).'
               else 'Cambió «' || a.nombre || '»: ' || left(ver_antes, 200) || ' → ' || left(ver_despues, 200) || '.' end,
          auth.uid());
  return v;
end $$;
revoke all on function public.conta_crm_cliente_dato_guardar(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.conta_crm_cliente_dato_guardar(uuid, uuid, text, jsonb) to authenticated, service_role;

-- IMPORTAR. p_filas: [{"n": 2, "nombre", "nif", "correo", "telefono", "campos": {clave: texto}}, …] (hasta 1.000 por
-- llamada; la pantalla parte los ficheros grandes). p_probar = true: vista previa (todo se deshace). Devuelve
-- {"importacion", "probar", "filas", "nuevos", "completados", "errores", "avisos", "detalle": [{"n","accion","nombre",
-- "party_id","como","avisos": [..], "error"}]}. accion: nuevo | completar | error.
create or replace function public.conta_crm_clientes_importar(p_cuenta uuid, p_filas jsonb, p_fichero text default null, p_probar boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  f jsonb; v_obj uuid; v_atr jsonb; v_det jsonb := '[]'::jsonb; v_res jsonb;
  v_nombre text; v_nif text; v_nif_est text; v_correo text; v_tel text; v_party uuid; v_como text; v_avisos jsonb; v_datos jsonb;
  v_antes jsonb; v_puestos int; k text; a jsonb; v jsonb; v_quien text; v_id uuid;
  n_nuevos int := 0; n_comp int := 0; n_err int := 0; n_av int := 0;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'El fichero no trae filas.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_filas) > 1000 then raise exception 'Como mucho 1.000 filas de cada vez.' using errcode = '22023'; end if;
  v_quien := case when auth.uid() is not null then public._conta_crm_persona_nombre(p_cuenta, auth.uid()) end;

  begin
    v_obj := public._conta_crm_cliente_objeto(p_cuenta);
    select jsonb_object_agg(at.clave, jsonb_build_object('tipo', at.tipo, 'opciones', at.opciones, 'nombre', at.nombre))
      into v_atr from public.conta_crm_atributo at where at.objeto_id = v_obj and at.archivado_at is null;

    for f in select x from jsonb_array_elements(p_filas) x loop
      v_avisos := '[]'::jsonb; v_party := null; v_como := null; v_datos := '{}'::jsonb;
      begin
        v_nombre := nullif(left(btrim(regexp_replace(coalesce(f ->> 'nombre', ''), '\s+', ' ', 'g')), 200), '');
        v_nif := public.party_nif(nullif(btrim(coalesce(f ->> 'nif', '')), ''));
        v_nif_est := public._conta_crm_nif_estado(v_nif);
        if v_nif is not null and v_nif_est not in ('valido', 'extranjero') then
          v_avisos := v_avisos || to_jsonb('El NIF «' || (f ->> 'nif') || '» no es válido: no se guarda.'); v_nif := null;
        end if;
        if v_nif_est = 'falta' then v_nif := null; end if;
        -- Correo y teléfono van como campos (y sirven para encontrar al cliente).
        v_correo := null; v_tel := null;
        if nullif(btrim(coalesce(f ->> 'correo', '')), '') is not null then
          begin v_correo := public._conta_crm_campo_valor('correo', '{}', 'Correo', f -> 'correo') #>> '{}';
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb(sqlerrm || ' No se guarda.'); end;
        end if;
        if nullif(btrim(coalesce(f ->> 'telefono', '')), '') is not null then
          begin v_tel := public._conta_crm_campo_valor('telefono', '{}', 'Teléfono', f -> 'telefono') #>> '{}';
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb('El teléfono «' || (f ->> 'telefono') || '» no es válido: no se guarda.'); end;
        end if;
        if v_nombre is null then raise exception 'Sin nombre: no se importa.' using errcode = 'CR026'; end if;
        if v_correo is not null then v_datos := v_datos || jsonb_build_object('correo', v_correo); end if;
        if v_tel is not null then v_datos := v_datos || jsonb_build_object('telefono', v_tel); end if;
        for k, v in select * from jsonb_each(coalesce(f -> 'campos', '{}'::jsonb)) loop
          a := v_atr -> k;
          continue when a is null or k in ('correo', 'telefono');
          begin
            v := public._conta_crm_campo_valor(a ->> 'tipo', a -> 'opciones', a ->> 'nombre', v);
            if v is not null then v_datos := v_datos || jsonb_build_object(k, v); end if;
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb(sqlerrm || ' Se deja vacío.');
          end;
        end loop;

        -- ¿Quién es? NIF válido, luego correo, luego teléfono (en sus datos o en sus fichas de Bitrix24).
        if v_nif is not null and v_nif_est = 'valido' then
          select id into v_party from public.party where account_id = p_cuenta and tax_id = v_nif and archived_at is null order by created_at limit 1;
          if v_party is not null then v_como := 'nif'; end if;
        end if;
        if v_party is null and v_correo is not null then
          select d.party_id into v_party from public.conta_crm_cliente_dato d join public.party p on p.id = d.party_id and p.archived_at is null
           where d.account_id = p_cuenta and d.datos ->> 'correo' = v_correo limit 1;
          if v_party is null then
            select fu.party_id into v_party from public.conta_crm_fuente fu join public.party p on p.id = fu.party_id and p.archived_at is null
             where fu.account_id = p_cuenta and fu.correo = v_correo and fu.borrado_externo_at is null and fu.tipo in ('company', 'contact')
             order by (fu.tipo = 'company') desc limit 1;
          end if;
          if v_party is not null then v_como := 'correo'; end if;
        end if;
        if v_party is null and v_tel is not null then
          select d.party_id into v_party from public.conta_crm_cliente_dato d join public.party p on p.id = d.party_id and p.archived_at is null
           where d.account_id = p_cuenta and d.datos ->> 'telefono' = v_tel limit 1;
          if v_party is null then
            select fu.party_id into v_party from public.conta_crm_fuente fu join public.party p on p.id = fu.party_id and p.archived_at is null
             where fu.account_id = p_cuenta and fu.telefono = v_tel and fu.borrado_externo_at is null and fu.tipo in ('company', 'contact')
             order by (fu.tipo = 'company') desc limit 1;
          end if;
          if v_party is not null then v_como := 'telefono'; end if;
        end if;

        if v_party is not null then
          -- COMPLETAR: solo lo vacío; lo que choca, se avisa y no se toca.
          if v_nif is not null and exists (select 1 from public.party where id = v_party and tax_id is distinct from v_nif and tax_id is not null) then
            v_avisos := v_avisos || to_jsonb('En Sumied tiene otro NIF: no se cambia.'::text);
          end if;
          select coalesce(datos, '{}'::jsonb) into v_antes from public.conta_crm_cliente_dato where party_id = v_party for update;
          v_antes := coalesce(v_antes, '{}'::jsonb);
          v_puestos := 0;
          for k, v in select * from jsonb_each(v_datos) loop
            if not (v_antes ? k) then v_antes := v_antes || jsonb_build_object(k, v); v_puestos := v_puestos + 1;
            elsif v_antes -> k is distinct from v then
              v_avisos := v_avisos || to_jsonb('«' || coalesce(v_atr -> k ->> 'nombre', k) || '» ya tiene otro valor en Sumied: no se cambia.');
            end if;
          end loop;
          if v_puestos > 0 then
            insert into public.conta_crm_cliente_dato as d (party_id, account_id, datos, actualizado_por)
            values (v_party, p_cuenta, v_antes, auth.uid())
            on conflict (party_id) do update set datos = excluded.datos, actualizado_at = now(), actualizado_por = auth.uid();
            insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
            values (p_cuenta, v_party, 'sistema', 'Completado desde la importación' || coalesce(' de «' || left(p_fichero, 120) || '»', '')
                    || ': ' || v_puestos || case when v_puestos = 1 then ' campo vacío rellenado.' else ' campos vacíos rellenados.' end, auth.uid());
          end if;
          n_comp := n_comp + 1;
          v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'completar', 'party_id', v_party, 'como', v_como,
                   'nombre', (select name from public.party where id = v_party), 'puestos', v_puestos, 'avisos', v_avisos));
        else
          if exists (select 1 from public.party p where p.account_id = p_cuenta and p.archived_at is null
                        and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre)) then
            v_avisos := v_avisos || to_jsonb('Ya hay otro cliente que se llama igual (sin NIF, correo ni teléfono en común): se crea aparte. Si es el mismo, únelos desde su ficha.'::text);
          end if;
          insert into public.party (account_id, name, tax_id, source, created_by, created_by_name)
          values (p_cuenta, v_nombre, v_nif, 'crm', auth.uid(), v_quien) returning id into v_party;
          if v_datos <> '{}'::jsonb then
            insert into public.conta_crm_cliente_dato (party_id, account_id, datos, actualizado_por) values (v_party, p_cuenta, v_datos, auth.uid());
          end if;
          insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
          values (v_party, p_cuenta, 'inactivo', true, false, 'Importado de un fichero: sin cobro activo en GoCardless', null, false, null, 0, now())
          on conflict (party_id) do nothing;
          insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
          values (p_cuenta, v_party, 'sistema', 'Dado de alta en Sumied desde la importación' || coalesce(' de «' || left(p_fichero, 120) || '»', '')
                  || ' (fila ' || coalesce(f ->> 'n', '?') || ').', auth.uid());
          n_nuevos := n_nuevos + 1;
          v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'nuevo', 'party_id', v_party, 'nombre', v_nombre, 'avisos', v_avisos));
        end if;
        if jsonb_array_length(v_avisos) > 0 then n_av := n_av + 1; end if;
      exception when sqlstate 'CR026' or sqlstate '22023' then
        n_err := n_err + 1;
        v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'error', 'nombre', v_nombre, 'error', sqlerrm, 'avisos', v_avisos));
      end;
    end loop;

    v_res := jsonb_build_object('probar', p_probar, 'filas', jsonb_array_length(p_filas), 'nuevos', n_nuevos, 'completados', n_comp,
                                'errores', n_err, 'avisos', n_av, 'detalle', v_det);
    if p_probar then
      -- La vista previa no deja nada: se deshace todo lo de este bloque (v_res se queda).
      raise exception 'crm26 vista previa' using errcode = 'CR027';
    end if;
  exception when sqlstate 'CR027' then
    return v_res || jsonb_build_object('importacion', null);
  end;

  insert into public.conta_crm_importacion (account_id, fichero, por, por_nombre, filas, nuevos, completados, errores, avisos, detalle)
  values (p_cuenta, left(p_fichero, 200), auth.uid(), v_quien, jsonb_array_length(p_filas), n_nuevos, n_comp, n_err, n_av,
          (select coalesce(jsonb_agg(jsonb_build_object('n', d -> 'n', 'accion', d -> 'accion', 'party_id', d -> 'party_id', 'nombre', d -> 'nombre')), '[]'::jsonb)
             from jsonb_array_elements(v_det) d))
  returning id into v_id;
  return v_res || jsonb_build_object('importacion', v_id);
end $$;
revoke all on function public.conta_crm_clientes_importar(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.conta_crm_clientes_importar(uuid, jsonb, text, boolean) to authenticated, service_role;
