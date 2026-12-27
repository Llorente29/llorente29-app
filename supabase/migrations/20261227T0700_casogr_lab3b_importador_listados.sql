-- cambia: lab_import_lote · prueba: supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
-- cambia: lab_import_fila · prueba: supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
-- cambia: lab_persona · prueba: supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
-- cambia: trg_assign_onboarding_training_on_employee_insert · prueba: supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
-- cambia: trg_assign_onboarding_training_on_employee_update · prueba: supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
--
-- LAB3b · LABORAL · traer trabajadores con un listado de Cegid de VARIAS empresas: la base (spec: /mnt/project-files/laboral/LAB3_especificacion.md).
-- Las pantallas van en LAB3c. Aquí no entra ningún trabajador: solo se crea por dónde entrarán.
--
--   · AÑADE columnas a lab_import_lote y lab_import_fila, la tabla lab_import_mapeo, un único en lab_persona (empresa + código
--     de Cegid; medido el 27/12: 19 filas, ningún repetido) y las funciones lab_listado_*.
--   · CAMBIA los dos disparadores de la formación de bienvenida: en una cuenta con marca no asignan cursos a quien no tiene acceso.
--     Folvy (cuentas sin marca), igual.
--   · NO CAMBIA el importador del paquete de nueve hojas (lab_import_*, lab_volcar_lote): un listado lleva otra huella, otros
--     estados y otro formato, así que aquellas funciones no lo reconocen, y estas no reconocen un paquete.
--   · NO TOCA cuotas (conta_linea, conta_tarifa, conta_servicio), usuarios, accesos, PIN ni avisos.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0700_casogr_lab3b_importador_listados.down.sql
set local lock_timeout = '10s';

-- ═════════════════════════ 1 · El lote y sus filas ═════════════════════════
alter table public.lab_import_lote add column if not exists formato text not null default 'paquete';
alter table public.lab_import_lote add column if not exists via text not null default 'fichero';
alter table public.lab_import_lote add column if not exists cabeceras jsonb;
alter table public.lab_import_lote add column if not exists mapeo jsonb;
alter table public.lab_import_lote drop constraint if exists lab_import_lote_formato_check;
alter table public.lab_import_lote add constraint lab_import_lote_formato_check
  check (formato in ('paquete', 'listado') and via in ('fichero', 'conexion') and (formato = 'paquete' or company_id is null));
alter table public.lab_import_lote drop constraint if exists lab_import_lote_estado_check;
alter table public.lab_import_lote add constraint lab_import_lote_estado_check
  check (estado in ('leido', 'validado', 'aplicado', 'deshecho', 'descartado', 'abierto', 'ensayado'));
comment on column public.lab_import_lote.formato is 'LAB3b · «paquete» = las nueve hojas de una empresa (LAB1); «listado» = un listado de Cegid de varias empresas (company_id siempre nula; la empresa va en cada fila).';
comment on column public.lab_import_lote.via is 'LAB3b · Por dónde llega: un fichero subido o la conexión con Cegid.';
comment on column public.lab_import_lote.mapeo is 'LAB3b · Qué es cada columna del listado: {hoja: {columna del fichero: dato}}.';

alter table public.lab_import_fila add column if not exists company_id uuid null references public.company(id) on delete set null;
alter table public.lab_import_fila add column if not exists party_id uuid null references public.party(id) on delete set null;
alter table public.lab_import_fila add column if not exists accion text null
  check (accion in ('crear', 'completar', 'igual', 'espera_empresa', 'duda', 'ignorar'));
alter table public.lab_import_fila add column if not exists plan jsonb;
alter table public.lab_import_fila add column if not exists elegido jsonb;
alter table public.lab_import_fila add column if not exists antes jsonb;
comment on column public.lab_import_fila.plan is 'LAB3b · Lo que el ensayo dice que se escribiría y las diferencias con la ficha que ya hay.';
comment on column public.lab_import_fila.elegido is 'LAB3b · Lo que ha decidido una persona sobre la fila: {accion: ignorar|crear, pisar: [tabla.campo]}.';
comment on column public.lab_import_fila.antes is 'LAB3b · Lo que se escribió al traerla y lo que había, para poder deshacer.';
create index if not exists lab_import_fila_esperan on public.lab_import_fila (account_id) where accion = 'espera_empresa';

-- El último reparto de columnas para unas cabeceras: la segunda vez no se pregunta. Solo nombres de columna, ningún valor.
create table if not exists public.lab_import_mapeo (
  account_id   uuid not null references public.accounts(id) on delete cascade,
  huella       text not null,
  mapeo        jsonb not null,
  guardado_por uuid default auth.uid(),
  guardado_at  timestamptz not null default now(),
  primary key (account_id, huella)
);
comment on table public.lab_import_mapeo is 'LAB3b · El último reparto de columnas de un listado de Cegid, por cuenta y cabeceras. Se escribe solo con lab_listado_mapear.';
alter table public.lab_import_mapeo enable row level security;
revoke all on public.lab_import_mapeo from anon, authenticated;
grant select on public.lab_import_mapeo to authenticated;
drop policy if exists lab_import_mapeo_leer on public.lab_import_mapeo;
create policy lab_import_mapeo_leer on public.lab_import_mapeo for select to authenticated using (public.current_user_is_admin_of(account_id));
drop policy if exists acc_limite on public.lab_import_mapeo;
create policy acc_limite on public.lab_import_mapeo as restrictive for all to authenticated
  using ((select public._acc_libre()) or (select public._acc_lee_tabla('lab_import_mapeo')))
  with check ((select public._acc_libre()) or (select public._acc_lee_tabla('lab_import_mapeo')));

-- ═════════════════════════ 2 · Ayudas para leer ═════════════════════════
-- Un código de Cegid, para comparar: Excel quita los ceros de delante, le pone «.0» detrás o separa los miles («1.000» es el 1000).
create or replace function public._lab_cod(t text) returns text language sql immutable parallel safe as $$
  select case when s = '' then null when s ~ '^0+$' then '0' else ltrim(s, '0') end
    from (select case when c ~ '^[1-9][0-9]{0,2}([.,][0-9]{3})+([.,]0{1,2})?$' then regexp_replace(regexp_replace(c, '[.,]0{1,2}$', ''), '[.,]', '', 'g')
                      else regexp_replace(c, '^([0-9]+)[.,]0{1,2}$', '\1') end s
            from (select upper(btrim(coalesce(t, ''))) c) y) x
$$;
-- NIF sin separadores, sin «ES» delante y con los ceros que quita Excel.
create or replace function public._lab_listado_nif(t text) returns text language sql immutable parallel safe as $$
  select nullif(case when n ~ '^[0-9]{5,7}[A-Z]$' then lpad(n, 9, '0') when n ~ '^ES[0-9A-Z]{9}$' then substr(n, 3) else n end, '')
    from (select upper(regexp_replace(coalesce(t, ''), '[^A-Za-z0-9]', '', 'g')) n) x
$$;
-- Número de la Seguridad Social: 12 cifras y las dos últimas son el resto de dividir entre 97.
create or replace function public._lab_naf_valido(t text) returns boolean language sql immutable parallel safe as $$
  select case when t !~ '^[0-9]{12}$' then false
    else (case when substr(t, 3, 8)::bigint < 10000000 then substr(t, 1, 2)::bigint * 10000000 + substr(t, 3, 8)::bigint
               else substr(t, 1, 10)::bigint end) % 97 = substr(t, 11, 2)::int end
$$;
-- Una fecha del listado. Fuera de 1900–2100 no se cree: quien llama avisa. Cuatro o seis cifras seguidas no son una fecha segura.
create or replace function public._lab_listado_fecha(t text) returns date language plpgsql immutable as $$
declare s text := split_part(replace(btrim(coalesce(t, '')), 'T', ' '), ' ', 1); v date;
begin
  if s ~ '^\d{1,2}[-.]\d{1,2}[-.]\d{4}$' then s := translate(s, '-.', '//'); end if;
  if s ~ '^(19|20)\d{2}(0[1-9]|1[0-2])\d{2}$' then s := substr(s, 1, 4) || '-' || substr(s, 5, 2) || '-' || substr(s, 7, 2);
  elsif s ~ '^\d{2}(0[1-9]|1[0-2])(19|20)\d{2}$' then s := substr(s, 1, 2) || '/' || substr(s, 3, 2) || '/' || substr(s, 5, 4); end if;
  if s ~ '^\d+$' and length(s) <> 5 then return null; end if;
  v := public._lab_fecha(s);
  return case when v > date '1900-01-01' and v < date '2100-01-01' then v end;
end $$;
-- Un número del listado, con «€», «h» o miles. p_miles: «18.000» son dieciocho mil (un salario); si no, es un decimal (un coeficiente).
create or replace function public._lab_listado_num(t text, p_miles boolean) returns numeric language sql immutable as $$
  select case when p_miles and s ~ '^-?[1-9][0-9]{0,2}([.][0-9]{3})+(,[0-9]+)?$' then replace(replace(s, '.', ''), ',', '.')::numeric
              when p_miles and s ~ '^-?[1-9][0-9]{0,2}(,[0-9]{3})+([.][0-9]+)?$' then replace(s, ',', '')::numeric
              else public._lab_num(s) end
    from (select regexp_replace(regexp_replace(lower(coalesce(t, '')), '(€|eur(os?)?|h(oras?|rs?)?|%)[.]?\s*$', ''), '\s', '', 'g') s) x
$$;
-- La fila del fichero, por datos: {dato: texto}. Lo vacío no sale, ni las fechas con las que un programa dice «sin fecha» (00/00/0000, 31/12/9999…).
create or replace function public._lab_listado_leer(p_datos jsonb, p_mapeo jsonb) returns jsonb language sql immutable parallel safe as $$
  select coalesce(jsonb_object_agg(m.value, m.v) filter (where m.v <> '' and not (m.value in ('nacimiento', 'alta', 'baja', 'antiguedad', 'contrato_alta', 'contrato_fin', 'contrato_baja')
             and (m.v ~ '^[-/.0]+( [0:]+)?$' or m.v ~ '9999' or m.v ~ '^(0?1[-/.]0?1[-/.](0001|1900)|(0001|1900)-01-01)'))), '{}'::jsonb)
    from (select x.value, btrim(coalesce(p_datos ->> x.key, '')) v from jsonb_each_text(coalesce(p_mapeo, '{}'::jsonb)) x) m
$$;
-- Los datos que se pueden decir de una columna, con el nombre que enseña la pantalla. «hace_falta»: la empresa y el trabajador, por su código o por
-- su NIF (uno de los dos), y el nombre. Lo demás, si viene.
create or replace function public._lab_listado_datos() returns table (dato text, nombre text, hace_falta text) language sql immutable as $$
  values ('empresa_codigo', 'Código de la empresa', 'empresa'), ('empresa_nif', 'NIF de la empresa', 'empresa'),
    ('trabajador_codigo', 'Código del trabajador', 'trabajador'), ('nif', 'NIF del trabajador', 'trabajador'), ('nombre', 'Nombre', 'nombre'),
    ('apellido1', 'Primer apellido (o los dos)', null), ('apellido2', 'Segundo apellido', null),
    ('nacimiento', 'Fecha de nacimiento', null), ('sexo', 'Sexo', null), ('nacionalidad', 'Nacionalidad', null),
    ('naf', 'Número de afiliación', null), ('iban', 'IBAN', null), ('movil', 'Móvil', null), ('telefono', 'Teléfono', null), ('email', 'Correo', null),
    ('domicilio', 'Dirección', null), ('cp', 'Código postal', null), ('poblacion', 'Población', null), ('provincia', 'Provincia', null),
    ('nivel_formativo', 'Nivel formativo', null), ('discapacidad', 'Discapacidad', null),
    ('alta', 'Fecha de alta', null), ('baja', 'Fecha de baja', null), ('en_alta', 'Está de alta (sí o no)', null), ('antiguedad', 'Antigüedad', null),
    ('puesto', 'Puesto', null), ('centro', 'Centro de trabajo', null), ('horas_semana', 'Horas a la semana', null), ('salario_anual', 'Salario bruto al año', null),
    ('contrato_numero', 'Número de contrato', null), ('contrato_codigo', 'Código de contrato', null), ('contrato_alta', 'Inicio del contrato', null),
    ('contrato_fin', 'Fin previsto del contrato', null), ('contrato_baja', 'Baja del contrato', null),
    ('jornada', 'Jornada (completa o parcial)', null), ('coef_parcial', 'Coeficiente de parcialidad', null), ('grupo_cotizacion', 'Grupo de cotización', null),
    ('ocupacion', 'Ocupación (CNO)', null), ('categoria', 'Categoría', null), ('convenio', 'Código del convenio', null), ('cuenta_cotizacion', 'Cuenta de cotización', null)
$$;
-- ¿Dicen lo mismo lo que hay y lo que viene? Sin mirar tildes, mayúsculas, espacios ni separadores; los números, como números.
create or replace function public._lab_listado_igual(p_campo text, a text, b text) returns boolean language sql stable set search_path = public as $$
  select case when p_campo in ('weekly_hours', 'contracted_hours_week', 'salary', 'coef_parcial', 'horas_semana')
                then public._lab_num(a) is not distinct from public._lab_num(b)
              when p_campo in ('codigo_cegid', 'grupo_cotizacion', 'convenio_codigo', 'categoria', 'cno') then public._lab_cod(a) is not distinct from public._lab_cod(b)
              when p_campo = 'phone' then regexp_replace(regexp_replace(a, '[^0-9]', '', 'g'), '^(00)?34(?=[0-9]{9}$)', '')
                                        = regexp_replace(regexp_replace(b, '[^0-9]', '', 'g'), '^(00)?34(?=[0-9]{9}$)', '')
              when p_campo = 'dni' then public._lab_listado_nif(a) is not distinct from public._lab_listado_nif(b)
              else replace(public._lab_norm(a), ' ', '') is not distinct from replace(public._lab_norm(b), ' ', '') end
$$;
-- Compara un registro que ya existe con lo que viene. Lo vacío se rellena; lo distinto es una diferencia, y solo se escribe si se eligió.
create or replace function public._lab_listado_comparar(p_tabla text, p_hay jsonb, p_viene jsonb, p_pisar jsonb)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  k text; v jsonb; h text; v_poner jsonb := '{}'; v_dif jsonb := '[]'; v_elegida boolean;
begin
  for k, v in select key, value from jsonb_each(p_viene) order by key loop
    if v #>> '{}' is null then continue; end if;
    h := nullif(btrim(p_hay ->> k), '');
    if h is null or (k = 'salary' and public._lab_num(h) = 0) then
      v_poner := v_poner || jsonb_build_object(k, v);
    elsif not public._lab_listado_igual(k, h, v #>> '{}') then
      v_elegida := coalesce(p_pisar ? (p_tabla || '.' || k), false);
      if v_elegida then v_poner := v_poner || jsonb_build_object(k, v); end if;
      v_dif := v_dif || jsonb_build_object('campo', p_tabla || '.' || k, 'hay', h, 'viene', v #>> '{}', 'elegida', v_elegida);
    end if;
  end loop;
  return jsonb_build_object('poner', v_poner, 'diferencias', v_dif);
end $$;

-- Escribe unos campos en un registro y devuelve lo que había y lo que queda, campo a campo.
create or replace function public._lab_listado_poner(p_tabla text, p_id uuid, p_campos jsonb, p_n int)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_clave text := case p_tabla when 'lab_persona' then 'employee_id' else 'id' end;
  v_set text; v_hay jsonb; v_queda jsonb;
begin
  if p_tabla not in ('employees', 'lab_persona', 'lab_contrato', 'lab_contrato_condicion') then raise exception 'TABLA_NO_PREVISTA'; end if;
  if coalesce(p_campos, '{}'::jsonb) = '{}'::jsonb then return '[]'::jsonb; end if;
  execute format('select to_jsonb(t) from public.%I t where t.%I = $1 for update', p_tabla, v_clave) into v_hay using p_id;
  if v_hay is null then return '[]'::jsonb; end if;
  select string_agg(format('%1$I = r.%1$I', key), ', ') into v_set from jsonb_object_keys(p_campos) key;
  execute format('update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $2) r where t.%3$I = $1', p_tabla, v_set, v_clave) using p_id, p_campos;
  execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p_tabla, v_clave) into v_queda using p_id;
  return coalesce((select jsonb_agg(jsonb_build_object('n', p_n, 'tipo', 'cambio', 'tabla', p_tabla, 'id', p_id, 'campo', key, 'antes', v_hay -> key, 'despues', v_queda -> key) order by key)
                     from jsonb_object_keys(p_campos) key where v_hay -> key is distinct from v_queda -> key), '[]'::jsonb);
end $$;
-- La foto de un registro recién creado: al deshacer, si algo ha cambiado desde entonces, no se borra.
create or replace function public._lab_listado_creado(p_tabla text, p_id uuid, p_n int)
returns jsonb language plpgsql stable set search_path = public as $$
declare v_foto jsonb;
begin
  execute format('select to_jsonb(t) - ''updated_at'' from public.%I t where t.%I = $1', p_tabla, case p_tabla when 'lab_persona' then 'employee_id' else 'id' end)
    into v_foto using p_id;
  return jsonb_build_object('n', p_n, 'tipo', 'creado', 'tabla', p_tabla, 'id', p_id, 'foto', v_foto);
end $$;
create or replace function public._lab_listado_como_se_creo(p_tabla text, p_id uuid, p_foto jsonb)
returns boolean language plpgsql stable set search_path = public as $$
declare v_hay jsonb;
begin
  execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p_tabla, case p_tabla when 'lab_persona' then 'employee_id' else 'id' end)
    into v_hay using p_id;
  return v_hay is not null and not exists (select 1 from jsonb_each(p_foto) f where v_hay -> f.key is distinct from f.value);
end $$;

-- Un trabajador de una empresa no puede estar dos veces con el mismo código de Cegid. Sin empresa o sin código, no se mira.
create unique index if not exists lab_persona_codigo_uq on public.lab_persona (account_id, company_id, public._lab_cod(codigo_cegid));
-- Lo mismo, dicho con palabras. Y al cambiar a alguien de empresa: si en la nueva ese código es de otro, se le quita (era de la empresa de antes) y queda apuntado.
create or replace function public._lab_codigo_libre() returns trigger language plpgsql security definer set search_path = public as $$
declare v_cod text := public._lab_cod(new.codigo_cegid); v_otro uuid;
begin
  if new.company_id is null or v_cod is null then return new; end if;
  if tg_op = 'UPDATE' and new.company_id is not distinct from old.company_id and v_cod is not distinct from public._lab_cod(old.codigo_cegid) then return new; end if;
  -- Con execute, para que se planifique cada vez: al traer 2.000 personas la tabla crece dentro de la misma llamada, y el plan hecho
  -- con 20 filas la recorría entera en cada alta.
  execute 'select p.employee_id from public.lab_persona p where p.account_id = $1 and p.company_id = $2 and public._lab_cod(p.codigo_cegid) = $3'
     into v_otro using new.account_id, new.company_id, v_cod;
  if v_otro is null or v_otro = new.employee_id then return new; end if;
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id and new.codigo_cegid is not distinct from old.codigo_cegid then
    insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, fecha_efecto, motivo, quien)
    values (new.account_id, new.employee_id, 'lab_persona', new.employee_id, 'codigo_cegid', to_jsonb(old.codigo_cegid), (now() at time zone 'Europe/Madrid')::date,
            'Cambio de empresa: en la nueva, ese código de Cegid es de otra persona', auth.uid());
    new.codigo_cegid := null;
    return new;
  end if;
  raise exception 'El código de Cegid % ya es de % en esa empresa.', new.codigo_cegid, (select e.name from public.employees e where e.id = v_otro) using errcode = '23505', hint = 'Cada trabajador de una empresa tiene su código. Revisa cuál de los dos es el bueno.';
end $$;
drop trigger if exists trg_zz_lab3b_codigo on public.lab_persona;
create trigger trg_zz_lab3b_codigo before insert or update of codigo_cegid, company_id, employee_id on public.lab_persona for each row execute function public._lab_codigo_libre();

-- ═════════════════════════ 3 · Quién y qué lote ═════════════════════════
-- Trae personas de todas las empresas: solo el administrador del despacho abierto, y sin límites.
create or replace function public._lab_listado_cuenta() returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa();
begin
  if v_acc is null or not public.current_user_is_admin_of(v_acc) or not public._acc_libre() then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'El listado trae a los trabajadores de todas las empresas: solo lo hace un administrador.';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'SOLO_DESPACHOS' using errcode = '22023', hint = 'Los listados de varias empresas son para los despachos.';
  end if;
  return v_acc;
end $$;
create or replace function public._lab_listado_lote(p_lote uuid, p_estados text[]) returns public.lab_import_lote
language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public._lab_listado_cuenta();
  v_lote public.lab_import_lote;
begin
  -- El cerrojo del despacho, siempre antes que el lote: así dos personas a la vez esperan y no se cruzan.
  perform pg_advisory_xact_lock(hashtext('lab_listado:' || v_acc::text));
  select * into v_lote from public.lab_import_lote where id = p_lote and account_id = v_acc and formato = 'listado' for update;
  if v_lote.id is null then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Ese listado no es de este despacho.';
  end if;
  if not (v_lote.estado = any (p_estados)) then
    raise exception 'LOTE_NO_VALE' using errcode = '22023', hint = 'Ese listado está «' || v_lote.estado || '» y así no se puede hacer.';
  end if;
  return v_lote;
end $$;

-- ═════════════════════════ 4 · Abrir, cargar y decir qué es cada columna ═════════════════════════
-- p_cabeceras: {"trabajadores": ["columna", …], "contratos": […]} (la segunda, si hay). El mismo contenido abre el mismo lote.
create or replace function public.lab_listado_abrir(p_nombre text, p_huella text, p_cabeceras jsonb, p_via text default 'fichero')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public._lab_listado_cuenta();
  v_lote public.lab_import_lote;
  v_repetido boolean := false;
  v_mapeo jsonb;
  v_marca text;
begin
  if nullif(btrim(p_nombre), '') is null or coalesce(p_huella, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'FICHERO_SIN_NOMBRE_O_HUELLA' using errcode = '22023';
  end if;
  if p_via is null or p_via not in ('fichero', 'conexion') then raise exception 'VIA_DESCONOCIDA' using errcode = '22023'; end if;
  if jsonb_typeof(p_cabeceras) is distinct from 'object' or not (p_cabeceras ? 'trabajadores' or p_cabeceras ? 'contratos')
     or pg_column_size(p_cabeceras) > 65536 then
    raise exception 'CABECERAS_MAL_FORMADAS' using errcode = '22023', hint = 'Hace falta la lista de columnas del listado.';
  end if;
  if exists (select 1 from jsonb_each(p_cabeceras) h where h.key not in ('trabajadores', 'contratos') or jsonb_typeof(h.value) <> 'array') then
    raise exception 'CABECERAS_MAL_FORMADAS' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each(p_cabeceras) h
              where jsonb_array_length(h.value) = 0
                 or exists (select 1 from jsonb_array_elements(h.value) c where jsonb_typeof(c) <> 'string' or btrim(c #>> '{}') = '')
                 or (select count(*) <> count(distinct c) from jsonb_array_elements_text(h.value) c)) then
    raise exception 'CABECERAS_MAL_FORMADAS' using errcode = '22023', hint = 'Cada columna necesita un nombre, y no se pueden repetir.';
  end if;
  v_marca := md5((select string_agg(h.key || ':' || c, '|' order by h.key, c collate "C") from jsonb_each(p_cabeceras) h, jsonb_array_elements_text(h.value) c));

  -- La huella lleva «listado:» delante: el importador del paquete busca la suya sin nada y nunca coge este lote.
  perform pg_advisory_xact_lock(hashtext('lab_listado:' || v_acc::text));
  select * into v_lote from public.lab_import_lote
   where account_id = v_acc and fichero_huella = 'listado:' || p_huella and estado not in ('deshecho', 'descartado') for update;
  if v_lote.id is not null then
    v_repetido := true;
    if v_lote.cabeceras is distinct from p_cabeceras and v_lote.estado <> 'aplicado' then
      update public.lab_import_lote set cabeceras = p_cabeceras, mapeo = null, estado = 'abierto' where id = v_lote.id returning * into v_lote;
    end if;
  else
    insert into public.lab_import_lote (account_id, origen, formato, via, fichero_nombre, fichero_huella, estado, cabeceras, company_id, subido_por)
    values (v_acc, 'cegid', 'paquete', p_via, btrim(p_nombre), 'listado:' || p_huella, 'abierto', p_cabeceras, null, auth.uid())
    returning * into v_lote;
    -- En dos pasos: al nacer, un disparador le pone la empresa si el despacho solo tiene una, y un listado no es de ninguna.
    update public.lab_import_lote set formato = 'listado', company_id = null where id = v_lote.id returning * into v_lote;
  end if;
  v_mapeo := v_lote.mapeo;
  if v_mapeo is null then
    select m.mapeo into v_mapeo from public.lab_import_mapeo m where m.account_id = v_acc and m.huella = v_marca;
  end if;
  return jsonb_build_object('id', v_lote.id, 'repetido', v_repetido, 'estado', v_lote.estado, 'subido_at', v_lote.subido_at,
    'filas', (select count(*) from public.lab_import_fila where lote_id = v_lote.id),
    'mapeo', v_mapeo, 'recordado', v_lote.mapeo is null and v_mapeo is not null,
    'datos', (select jsonb_agg(jsonb_build_object('dato', d.dato, 'nombre', d.nombre, 'hace_falta', d.hace_falta)) from public._lab_listado_datos() d));
end $$;

-- p_filas: [{"fila": número en el fichero, "hoja": "trabajadores"|"contratos", "datos": {columna: valor}}]. De 500 en 500.
-- p_de_nuevo: quita antes las que hubiera (se vuelve a leer el fichero de otra manera). Con algo ya traído, no.
create or replace function public.lab_listado_cargar(p_lote uuid, p_filas jsonb, p_de_nuevo boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['abierto', 'ensayado', 'aplicado']);
  v_n int;
begin
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then raise exception 'SIN_FILAS' using errcode = '22023'; end if;
  if jsonb_array_length(p_filas) > 1000 or pg_column_size(p_filas) > 4194304 then
    raise exception 'TROZO_DEMASIADO_GRANDE' using errcode = '22023', hint = 'Como mucho 1.000 filas o 4 MB por trozo.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_filas) f
              where jsonb_typeof(f) <> 'object' or jsonb_typeof(f -> 'datos') is distinct from 'object'
                 or coalesce(f ->> 'fila', '') !~ '^[1-9][0-9]{0,6}$' or not (v_lote.cabeceras ? coalesce(f ->> 'hoja', 'trabajadores'))) then
    raise exception 'FILA_MAL_FORMADA' using errcode = '22023', hint = 'Cada fila va con su número, su hoja y sus valores.';
  end if;
  if (select count(*) <> count(distinct (coalesce(f ->> 'hoja', 'trabajadores'), (f ->> 'fila')::int)) from jsonb_array_elements(p_filas) f) then
    raise exception 'FILA_REPETIDA' using errcode = '22023', hint = 'Dos filas llevan el mismo número.';
  end if;
  if p_de_nuevo then
    if v_lote.estado = 'aplicado' then raise exception 'LOTE_YA_TRAIDO' using errcode = '22023', hint = 'De este listado ya se ha traído gente. Deshazlo antes de volver a leerlo.'; end if;
    delete from public.lab_import_fila where lote_id = v_lote.id;
  end if;
  if exists (select 1 from jsonb_array_elements(p_filas) f join public.lab_import_fila x
               on x.lote_id = v_lote.id and x.hoja = coalesce(f ->> 'hoja', 'trabajadores') and x.fila_n = (f ->> 'fila')::int
              where x.antes is not null and x.datos is distinct from f -> 'datos') then
    raise exception 'LOTE_YA_TRAIDO' using errcode = '22023', hint = 'Una fila ya traída no se puede cambiar. Deshaz el listado antes.';
  end if;
  insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella)
  select v_lote.id, v_lote.account_id, coalesce(f ->> 'hoja', 'trabajadores'), (f ->> 'fila')::int, f -> 'datos', md5((f -> 'datos')::text)
    from jsonb_array_elements(p_filas) f
  on conflict (lote_id, hoja, fila_n) do update
     set datos = excluded.datos, huella = excluded.huella, accion = null, plan = null, elegido = null, estado = 'ok', mensajes = '{}'
   where public.lab_import_fila.huella is distinct from excluded.huella;
  get diagnostics v_n = row_count;
  if v_n > 0 and v_lote.estado = 'ensayado' then update public.lab_import_lote set estado = 'abierto' where id = v_lote.id; end if;
  return jsonb_build_object('recibidas', jsonb_array_length(p_filas), 'cambiadas', v_n,
                            'filas', (select count(*) from public.lab_import_fila where lote_id = v_lote.id));
end $$;

-- p_mapeo: {"trabajadores": {"columna": "dato", …}}. Una columna sin dato no va (o va vacía): se guarda igual y se dice.
create or replace function public.lab_listado_mapear(p_lote uuid, p_mapeo jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['abierto', 'ensayado', 'aplicado']);
  v_mapeo jsonb; v_mal text;
begin
  if jsonb_typeof(p_mapeo) is distinct from 'object' or exists (select 1 from jsonb_each(p_mapeo) h where jsonb_typeof(h.value) <> 'object') then
    raise exception 'MAPEO_MAL_FORMADO' using errcode = '22023';
  end if;
  select jsonb_object_agg(h.key, coalesce((select jsonb_object_agg(c.key, c.value) from jsonb_each_text(h.value) c where nullif(c.value, '') is not null), '{}'::jsonb))
    into v_mapeo from jsonb_each(p_mapeo) h;
  select string_agg(h.key || ' · ' || c.key, ', ') into v_mal from jsonb_each(v_mapeo) h, jsonb_each_text(h.value) c
   where not coalesce(v_lote.cabeceras -> h.key ? c.key, false);
  if v_mal is not null then raise exception 'COLUMNA_QUE_NO_ESTA: %', v_mal using errcode = '22023'; end if;
  select string_agg(distinct c.value, ', ') into v_mal from jsonb_each(v_mapeo) h, jsonb_each_text(h.value) c
   where c.value not in (select dato from public._lab_listado_datos());
  if v_mal is not null then raise exception 'DATO_DESCONOCIDO: %', v_mal using errcode = '22023'; end if;
  select string_agg(distinct x.v, ', ') into v_mal from (select c.value v from jsonb_each(v_mapeo) h, jsonb_each_text(h.value) c group by h.key, c.value having count(*) > 1) x;
  if v_mal is not null then raise exception 'DATO_EN_DOS_COLUMNAS: %', v_mal using errcode = '22023', hint = 'Cada dato sale de una sola columna.'; end if;
  select string_agg(c.hoja || ' · ' || d.nombres, ', ') into v_mal
    from jsonb_object_keys(v_lote.cabeceras) c(hoja)
    cross join (select x.hace_falta, array_agg(x.dato) datos, string_agg(x.nombre, ' o ' order by x.nombre) nombres from public._lab_listado_datos() x where x.hace_falta is not null group by 1) d
   where not (c.hoja = 'contratos' and d.hace_falta = 'nombre')
     and not exists (select 1 from jsonb_each_text(coalesce(v_mapeo -> c.hoja, '{}'::jsonb)) m where m.value = any (d.datos));
  if v_mal is not null then raise exception 'FALTA_POR_DECIR: %', v_mal using errcode = '22023', hint = 'Di qué columna es cada uno de estos datos.'; end if;

  update public.lab_import_lote set mapeo = v_mapeo, estado = case when estado = 'aplicado' then estado else 'abierto' end where id = v_lote.id;
  insert into public.lab_import_mapeo (account_id, huella, mapeo, guardado_por, guardado_at)
  values (v_lote.account_id, md5((select string_agg(h.key || ':' || c, '|' order by h.key, c collate "C") from jsonb_each(v_lote.cabeceras) h, jsonb_array_elements_text(h.value) c)), v_mapeo, auth.uid(), now())
  on conflict (account_id, huella) do update set mapeo = excluded.mapeo, guardado_por = excluded.guardado_por, guardado_at = excluded.guardado_at;
  return jsonb_build_object('mapeo', v_mapeo, 'sin_asignar', (
    select coalesce(jsonb_agg(jsonb_build_object('hoja', h.key, 'columna', c) order by h.key, c), '[]'::jsonb)
      from jsonb_each(v_lote.cabeceras) h, jsonb_array_elements_text(h.value) c where not coalesce(v_mapeo -> h.key ? c, false)));
end $$;

-- Lo que decide una persona sobre una fila: apartarla, crear aunque se llame como otra, o qué diferencias manda Cegid. Después se ensaya otra vez.
create or replace function public.lab_listado_elegir(p_lote uuid, p_fila uuid, p_accion text default null, p_pisar text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['ensayado', 'aplicado']);
  v_elegido jsonb;
begin
  if p_accion is not null and p_accion not in ('ignorar', 'crear') then raise exception 'ACCION_DESCONOCIDA' using errcode = '22023'; end if;
  v_elegido := nullif(jsonb_strip_nulls(jsonb_build_object('accion', p_accion, 'pisar', case when cardinality(coalesce(p_pisar, '{}')) > 0 then to_jsonb(p_pisar) end)), '{}'::jsonb);
  update public.lab_import_fila set elegido = v_elegido where id = p_fila and lote_id = v_lote.id;
  if not found then raise exception 'FILA_DE_OTRO_LISTADO' using errcode = '22023'; end if;
  return coalesce(v_elegido, '{}'::jsonb);
end $$;

-- El centro del listado, en Sumied: por empresa, porque dos clientes pueden llamar igual a los suyos. Después se ensaya otra vez.
create or replace function public.lab_listado_centro(p_lote uuid, p_company uuid, p_centro text, p_location uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['abierto', 'ensayado', 'aplicado']);
begin
  if nullif(btrim(p_centro), '') is null then raise exception 'SIN_CENTRO' using errcode = '22023'; end if;
  if not exists (select 1 from public.locations l join public.company c on c.id = p_company and c.account_id = v_lote.account_id
                  where l.id = p_location and l.account_id = v_lote.account_id and l.company_id = p_company) then
    raise exception 'CENTRO_DE_OTRA_EMPRESA' using errcode = '22023', hint = 'Ese centro no es de esa empresa.';
  end if;
  insert into public.lab_centro_local (account_id, company_id, centro, location_id, confirmado_por)
  values (v_lote.account_id, p_company, btrim(p_centro), p_location, auth.uid())
  on conflict (account_id, company_id, centro) do update set location_id = excluded.location_id, confirmado_por = excluded.confirmado_por, confirmado_at = now();
  return jsonb_build_object('company_id', p_company, 'centro', btrim(p_centro), 'location_id', p_location);
end $$;

-- ═════════════════════════ 5 · Mirar: qué pasaría con cada fila ═════════════════════════
-- No escribe en ninguna ficha: solo en las filas del lote. La usan el ensayo y, otra vez, el traer, para que hagan lo mismo.
-- enable_nestloop = off: justo después de traer a mucha gente las estadísticas dicen que las tablas están vacías, y el plan comparaba todo con todo
-- (repasar 2.000 filas ya traídas: de más de 20 s a 3).
create or replace function public._lab_listado_mirar(p_lote uuid)
returns jsonb language plpgsql security definer set search_path = public set enable_nestloop = off as $$
declare
  v_lote public.lab_import_lote;
  v_acc uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_dice_baja boolean;
  v_en_lote jsonb;       -- «empresa|código» → fila del trabajador en este mismo listado
  f record; d jsonb; e public.employees; k public.lab_contrato; cc public.lab_contrato_condicion; r jsonb;
  v_accion text; v_msg text[]; v_emp uuid; v_ids uuid[]; v_nuevo boolean; v_pisar jsonb; v_plan jsonb; v_dif jsonb; v_principal jsonb;
  v_ficha jsonb; v_persona jsonb; v_con jsonb; v_cond jsonb; v_t text; v_n numeric; v_fecha date;
  v_alta date; v_baja date; v_activa boolean; v_desde date; v_cbaja date; v_loc uuid; v_numero text; v_abierto boolean;
  v_sin_centro jsonb := '[]';
  c_fechas constant text[] := array['nacimiento', 'alta', 'baja', 'antiguedad', 'contrato_alta', 'contrato_fin', 'contrato_baja'];
begin
  select * into v_lote from public.lab_import_lote where id = p_lote;
  v_acc := v_lote.account_id;
  v_dice_baja := exists (select 1 from jsonb_each_text(coalesce(v_lote.mapeo -> 'trabajadores', '{}'::jsonb)) m where m.value in ('baja', 'en_alta'));

  for f in
    with todas as (
      select de.id, de.company_id, de.party_id, public._lab_cod(de.codigo) cod, public._lab_listado_nif(coalesce(nullif(c.tax_id, ''), p.tax_id)) nif, coalesce(c.legal_name, p.name) nombre
        from public.conta_despacho_empresa de left join public.company c on c.id = de.company_id left join public.party p on p.id = de.party_id
       where de.account_id = v_acc
      union all
      select null, c.id, null, null, public._lab_listado_nif(c.tax_id), c.legal_name from public.company c
       where c.account_id = v_acc and not exists (select 1 from public.conta_despacho_empresa de where de.account_id = v_acc and de.company_id = c.id)),
    desp as materialized (select row_number() over () as nd, t.* from todas t),
    por_cod as (select cod, count(*) n, min(nd) nd from desp where cod is not null group by 1),
    por_nif as (select nif, count(*) n, min(nd) nd from desp where nif is not null group by 1),
    -- Las fichas que ya hay, por su NIF y por su nombre: una vez para todo el listado, no una por fila.
    fichas as materialized (
      select e2.id, e2.company_id, public._lab_listado_nif(e2.dni) nif, public._lab_norm(e2.name) nom, public._lab_cod(p.codigo_cegid) is null sin_codigo
        from public.employees e2 left join public.lab_persona p on p.employee_id = e2.id where e2.account_id = v_acc),
    ficha_nif as materialized (select company_id, nif, array_agg(id) ids from fichas where nif is not null group by 1, 2),
    ficha_nombre as materialized (select company_id, nom, bool_or(nif is null) sin_nif from fichas where sin_codigo and company_id is not null group by 1, 2),
    -- «materialized»: cada fila se lee una vez, no una por cada empresa o ficha con la que se compara.
    a as materialized (
      select x.id, x.fila_n, x.hoja, x.elegido, t.id traida,
             public._lab_listado_leer(x.datos, v_lote.mapeo -> x.hoja) d
        from public.lab_import_fila x left join fichas t on t.id = (x.antes ->> 'persona')::uuid where x.lote_id = p_lote),
    b as materialized (
      -- Repetida: lo que se lee de ella es igual que lo de otra (lo de las columnas sin decir no cuenta).
      select a.*, a.d <> '{}'::jsonb and row_number() over w > 1 as repetida, min(a.fila_n) over w as repetida_de,
             coalesce(a.elegido ->> 'accion' = 'ignorar', false) or (a.d <> '{}'::jsonb and row_number() over w > 1) as fuera,
             public._lab_cod(a.d ->> 'empresa_codigo') ce, public._lab_listado_nif(a.d ->> 'empresa_nif') en,
             public._lab_cod(a.d ->> 'trabajador_codigo') ct, public._lab_listado_nif(a.d ->> 'nif') nif,
             public._lab_norm(concat_ws(' ', a.d ->> 'nombre', a.d ->> 'apellido1', a.d ->> 'apellido2')) nom,
             coalesce(public._lab_listado_fecha(a.d ->> 'contrato_alta'), public._lab_listado_fecha(a.d ->> 'alta')) desde
        from a window w as (partition by a.hoja, a.d, coalesce(a.elegido ->> 'accion' = 'ignorar', false) order by a.fila_n rows between unbounded preceding and unbounded following)),
    c as (
      -- La empresa, por su código; sin código (o si Sumied no lo tiene apuntado), por su NIF.
      select b.*, coalesce(pc.n, case when b.ce is null or dn.cod is null then pn.n end) desp_n, dn.cod desp_otro_cod,
             case when pc.n is not null then pc.nd when b.ce is null or dn.cod is null then pn.nd end nd
        from b left join por_cod pc on pc.cod = b.ce left join por_nif pn on pn.nif = b.en left join desp dn on dn.nd = pn.nd),
    co as materialized (
      select c.*, z.id desp_id, z.company_id, z.party_id, z.nif desp_nif, z.nombre desp_nombre,
             coalesce(z.id::text, z.company_id::text, 'c:' || c.ce, 'n:' || c.en) ek
        from c left join desp z on z.nd = c.nd),
    n as (
      select co.*, case when co.nif is not null then min(co.ct) over g end ct_min, case when co.nif is not null then max(co.ct) over g end ct_max
        from co window g as (partition by co.fuera, co.ek, co.nif)),
    q as materialized (
      -- La persona: su código, el que le dé otra fila con su NIF, o su NIF.
      select n.*, coalesce(n.ct, n.ct_min, 'NIF:' || n.nif) pk from n)
    select b.*, aparte.ek is not null as contratos_aparte, fn.ids as nif_ids, sin.nif is not null as nif_sin_empresa, fm.nom is not null as nombre_ya, fm.sin_nif as nombre_sin_nif,
           row_number() over w_persona as puesto_n,
           first_value(b.fila_n) over w_persona as principal,
           min(b.nif) over g_persona as nif_min, max(b.nif) over g_persona as nif_max,
           count(*) over (partition by b.hoja, b.fuera, b.ek, b.pk, b.desde, b.d ->> 'contrato_numero') as mismo_contrato,
           count(*) over (partition by b.hoja, b.fuera, b.ek, b.pk, public._lab_cod(b.d ->> 'contrato_numero')) as mismo_numero,
           min(b.pk) over w_nombre is distinct from max(b.pk) over w_nombre as otro_igual
      from q b
      left join (select distinct x.ek, x.pk from q x where x.hoja = 'contratos' and not x.fuera and x.ek is not null and x.pk is not null) aparte
        on aparte.ek = b.ek and aparte.pk = b.pk and b.hoja = 'trabajadores'
      left join ficha_nif fn on fn.company_id = b.company_id and fn.nif = b.nif
      left join ficha_nif sin on sin.company_id is null and sin.nif = b.nif
      left join ficha_nombre fm on fm.company_id = b.company_id and fm.nom = b.nom
    window w_persona as (partition by b.hoja, b.fuera, b.ek, b.pk order by b.desde desc nulls last, b.fila_n),
           g_persona as (partition by b.fuera, b.ek, b.pk),
           w_nombre as (partition by b.hoja, b.fuera, b.ek, b.nom)
    order by b.hoja desc, puesto_n, b.fila_n
  loop
    d := f.d; v_msg := '{}'; v_accion := null; v_emp := null; v_nuevo := false; v_principal := null; v_plan := '{}'; v_dif := '[]';
    e := null; k := null; cc := null; v_ficha := '{}'; v_persona := '{}'; v_con := null; v_cond := null; v_loc := null;
    v_pisar := coalesce(f.elegido -> 'pisar', '[]'::jsonb);

    -- ── La empresa y lo que no se puede leer ──
    if f.ek is null and f.pk is null then v_accion := 'ignorar'; v_msg := array['No es un trabajador: no trae empresa, código ni NIF.'];
    elsif f.repetida then v_accion := 'ignorar'; v_msg := array['Es igual que la fila ' || f.repetida_de || '.'];
    elsif f.fuera then v_accion := 'ignorar'; v_msg := array['Apartada a mano.'];
    elsif f.ek is null then v_accion := 'duda'; v_msg := array['No trae el código ni el NIF de la empresa.'];
    elsif f.pk is null then v_accion := 'duda'; v_msg := array['No trae el código ni el NIF del trabajador.'];
    elsif f.hoja = 'trabajadores' and not (d ? 'nombre') then v_accion := 'duda'; v_msg := array['No trae el nombre.'];
    elsif f.desp_n is null and f.desp_otro_cod is not null then v_accion := 'duda'; v_msg := array['La empresa con NIF ' || f.en || ' tiene en Sumied el código ' || f.desp_otro_cod || ', no el ' || f.ce || '.'];
    elsif f.desp_n is null then v_accion := 'duda'; v_msg := array['La empresa ' || coalesce(d ->> 'empresa_codigo', 'con NIF ' || f.en) || ' no está en Despacho.'];
    elsif f.desp_n > 1 then v_accion := 'duda'; v_msg := array['Hay más de una empresa con ' || coalesce('el código ' || f.ce, 'el NIF ' || f.en) || '.'];
    elsif f.en is not null and f.desp_nif is not null and f.en <> f.desp_nif then
      v_accion := 'duda'; v_msg := array['La empresa ' || (d ->> 'empresa_codigo') || ' tiene otro NIF en Sumied (' || coalesce(f.desp_nombre, 'sin nombre') || ').'];
    elsif f.nif_min is distinct from f.nif_max then
      v_accion := 'duda'; v_msg := array['El trabajador ' || (d ->> 'trabajador_codigo') || ' sale en el listado con dos NIF distintos.'];
    elsif f.mismo_contrato > 1 then
      v_accion := 'duda'; v_msg := array[coalesce('El trabajador ' || f.ct, 'El NIF ' || f.nif) || ' sale ' || f.mismo_contrato || ' veces con la misma fecha y otros datos. Aparta las que sobren.'];
    elsif d ? 'contrato_numero' and f.mismo_numero > 1 then
      v_accion := 'duda'; v_msg := array['El contrato ' || (d ->> 'contrato_numero') || ' de este trabajador sale ' || f.mismo_numero || ' veces con fechas distintas. Aparta las que sobren.'];
    elsif f.ct_min is distinct from f.ct_max then
      v_accion := 'duda'; v_msg := array['El mismo NIF sale en esta empresa con los códigos ' || f.ct_min || ' y ' || f.ct_max || '. Aparta el que no valga.'];
    elsif f.company_id is null then
      v_accion := 'espera_empresa'; v_msg := array[coalesce(f.desp_nombre, 'La empresa ' || f.ce, 'La empresa con NIF ' || f.en) || ' aún no está abierta en Sumied.'];
    end if;

    -- ── La persona: por empresa y código; si no, por NIF dentro de la empresa. Nunca por el nombre ──
    if v_accion is null then
      -- Con execute, para que el plan sea el de la tabla de ahora (ver _lab_codigo_libre).
      execute 'select p.employee_id from public.lab_persona p where p.account_id = $1 and p.company_id = $2 and public._lab_cod(p.codigo_cegid) = $3'
         into v_emp using v_acc, f.company_id, coalesce(f.ct, f.ct_min);
      if v_emp is not null then select x.* into e from public.employees x where x.id = v_emp; end if;
      if e.id is not null and f.nif is not null and public._lab_listado_nif(e.dni) is not null and public._lab_listado_nif(e.dni) <> f.nif then
        v_accion := 'duda'; v_msg := array['En Sumied el código ' || coalesce(f.ct, f.ct_min) || ' es ' || e.name || ', con otro NIF.'];
      elsif e.id is not null and f.nif is not null and exists (select 1 from unnest(f.nif_ids) x where x <> e.id) then
        v_accion := 'duda'; v_msg := array['El código ' || coalesce(f.ct, f.ct_min) || ' es de ' || e.name || ', pero ese NIF está en otra ficha de la misma empresa.'];
      elsif e.id is null and f.nif is not null then
        v_ids := f.nif_ids;
        if cardinality(v_ids) > 1 then
          v_accion := 'duda'; v_msg := array['Hay ' || cardinality(v_ids) || ' fichas en esa empresa con este NIF.'];
        elsif cardinality(v_ids) = 1 then
          select x.* into e from public.employees x where x.id = v_ids[1];
          select p.codigo_cegid into v_t from public.lab_persona p where p.employee_id = e.id;
          if public._lab_cod(v_t) is not null and coalesce(f.ct, f.ct_min) is not null then
            v_accion := 'duda'; v_msg := array[e.name || ' ya está en Sumied con el código ' || v_t || ', no con el ' || coalesce(f.ct, f.ct_min) || '.'];
          end if;
        elsif f.nif_sin_empresa then
          v_accion := 'duda'; v_msg := array['Hay una ficha con este NIF sin empresa asignada. Ponle la suya y vuelve a ensayar.'];
        end if;
      end if;
    end if;
    v_emp := e.id;
    if v_accion is null and f.traida is not null and v_emp is distinct from f.traida then
      v_accion := 'duda'; v_msg := array['De esta fila ya se trajo una ficha, y ahora tiene otra empresa, otro código u otro NIF. No se crea otra.'];
    end if;

    -- ── El contrato de una fila que no es la del trabajador: su persona está en Sumied o viene en este listado ──
    if v_accion is null and v_emp is null and (f.hoja = 'contratos' or f.puesto_n > 1) then
      if v_en_lote is null and f.hoja = 'contratos' then
        select coalesce(jsonb_object_agg(x.plan ->> 'clave', jsonb_build_object('fila', x.fila_n, 'accion', x.accion)), '{}'::jsonb) into v_en_lote
          from public.lab_import_fila x where x.lote_id = p_lote and x.hoja = 'trabajadores' and (x.plan ->> 'principal')::boolean;
      end if;
      if f.hoja = 'contratos' then v_principal := v_en_lote -> (f.ek || '|' || f.pk);
      else select jsonb_build_object('fila', x.fila_n, 'accion', x.accion) into v_principal from public.lab_import_fila x where x.lote_id = p_lote and x.hoja = f.hoja and x.fila_n = f.principal; end if;
      if v_principal is null then v_accion := 'duda'; v_msg := array['Su trabajador no viene en el listado ni está en Sumied.'];
      elsif v_principal ->> 'accion' <> 'crear' then v_accion := 'duda'; v_msg := array['Antes hay que resolver la fila ' || (v_principal ->> 'fila') || ', que es la de su trabajador.'];
      end if;
    end if;
    if v_accion is null and v_emp is null and f.hoja = 'trabajadores' and f.puesto_n = 1 then
      v_nuevo := true;
      if coalesce(f.elegido ->> 'accion', '') <> 'crear' and f.nombre_ya and (f.nif is null or f.nombre_sin_nif) then
        v_accion := 'duda'; v_nuevo := false;
        v_msg := array['Hay una ficha con el mismo nombre y sin código de Cegid. Si es la misma persona, ponle el NIF y vuelve a ensayar; si no, elige crearla.'];
      end if;
    end if;

    if v_accion is null then
      -- ── Lo que no se entiende se dice y no se escribe ──
      foreach v_t in array c_fechas loop
        if d ? v_t and public._lab_listado_fecha(d ->> v_t) is null then v_msg := v_msg || ('No se entiende la fecha «' || (d ->> v_t) || '».'); end if;
      end loop;
      v_alta := coalesce(public._lab_listado_fecha(d ->> 'alta'), public._lab_listado_fecha(d ->> 'contrato_alta'));
      v_baja := public._lab_listado_fecha(d ->> 'baja');
      v_desde := f.desde;
      v_cbaja := coalesce(public._lab_listado_fecha(d ->> 'contrato_baja'), v_baja);
      if v_baja < v_alta then v_msg := v_msg || 'La baja es anterior al alta.'::text; end if;
      v_activa := coalesce(v_baja >= v_hoy, true);
      if d ? 'en_alta' then
        v_t := public._lab_norm(d ->> 'en_alta');
        if v_t in ('n', 'no', '0', 'false', 'baja', 'de baja', 'inactivo', 'inactiva') then
          if v_baja is null then v_msg := v_msg || 'De baja, pero sin fecha de baja.'::text; end if;
          v_activa := false;
        elsif not (public._lab_si(d ->> 'en_alta') or v_t in ('activo', 'activa')) then v_msg := v_msg || ('No se entiende si está de alta: «' || (d ->> 'en_alta') || '».');
        elsif not v_activa then v_msg := v_msg || 'Dice que está de alta, pero trae una baja pasada: se toma como baja.'::text;
        end if;
      end if;
      if d ? 'centro' then
        select cl.location_id into v_loc from public.lab_centro_local cl join public.locations l on l.id = cl.location_id
         where cl.account_id = v_acc and cl.company_id = f.company_id and public._lab_norm(cl.centro) = public._lab_norm(d ->> 'centro')
           and (l.company_id is null or l.company_id = f.company_id) limit 1;
        if v_loc is null then v_sin_centro := v_sin_centro || jsonb_build_object('company_id', f.company_id, 'centro', d ->> 'centro'); end if;
      end if;
      if d ? 'coef_parcial' and public._lab_listado_num(d ->> 'coef_parcial', false) is null then v_msg := v_msg || ('No se entiende el coeficiente de parcialidad: «' || (d ->> 'coef_parcial') || '».'); end if;
      v_n := public._lab_listado_num(d ->> 'horas_semana', false);
      if d ? 'horas_semana' and (v_n is null or v_n <= 0 or v_n > 168) then v_msg := v_msg || ('No se entienden las horas a la semana: «' || (d ->> 'horas_semana') || '».'); v_n := null; end if;

      -- ── La ficha y lo privado (solo la fila del trabajador) ──
      if f.hoja = 'trabajadores' and f.puesto_n = 1 then
        if f.otro_igual then v_msg := v_msg || 'En el listado hay otro trabajador de esta empresa con el mismo nombre. Si es el mismo, aparta una fila.'::text; end if;
        if d ? 'salario_anual' and public._lab_listado_num(d ->> 'salario_anual', true) is null then v_msg := v_msg || ('No se entiende el salario: «' || (d ->> 'salario_anual') || '».'); end if;
        if f.nif is null then v_msg := v_msg || 'No trae NIF.'::text;
        elsif not public._verifactu_nif_es_valido(f.nif) then v_msg := v_msg || ('El NIF ' || f.nif || ' no es correcto.'); end if;
        v_ficha := jsonb_strip_nulls(jsonb_build_object(
          'name', regexp_replace(concat_ws(' ', d ->> 'nombre', d ->> 'apellido1', d ->> 'apellido2'), '\s+', ' ', 'g'), 'dni', f.nif,
          'birth_date', public._lab_listado_fecha(d ->> 'nacimiento'), 'phone', coalesce(d ->> 'movil', d ->> 'telefono'), 'email', lower(d ->> 'email'),
          'position', d ->> 'puesto', 'start_date', v_alta, 'end_date', v_baja, 'location_id', v_loc, 'weekly_hours', v_n, 'contracted_hours_week', round(v_n, 2),
          'salary', nullif(public._lab_listado_num(d ->> 'salario_anual', true), 0)));
        v_t := regexp_replace(coalesce(d ->> 'naf', ''), '[^0-9]', '', 'g');
        if v_t <> '' then
          v_t := lpad(v_t, 12, '0');
          v_persona := v_persona || jsonb_build_object('naf', v_t);
          if not public._lab_naf_valido(v_t) then v_msg := v_msg || ('El número de afiliación ' || v_t || ' no es correcto.'); end if;
        end if;
        v_t := upper(regexp_replace(coalesce(d ->> 'iban', ''), '[^A-Za-z0-9]', '', 'g'));
        if v_t <> '' then
          if public._lab_iban_valido(v_t) then v_persona := v_persona || jsonb_build_object('iban', v_t);
          else v_msg := v_msg || ('El IBAN que acaba en ' || right(v_t, 4) || ' no es correcto y no se guarda.'); end if;
        end if;
        v_t := d ->> 'nacionalidad';
        if v_t ~ '^[0-9]{1,3}$' then v_t := lpad(v_t, 3, '0');
        elsif v_t is not null then v_t := coalesce((select c.codigo from public.lab_catalogo c where c.catalogo = 'pais' and public._lab_norm(v_t) in (public._lab_norm(c.calle), public._lab_norm(c.oficial)) limit 1), v_t); end if;
        v_persona := v_persona || jsonb_strip_nulls(jsonb_build_object('codigo_cegid', d ->> 'trabajador_codigo', 'nacionalidad', v_t,
          'sexo', case when public._lab_norm(d ->> 'sexo') in ('h', 'v', 'hombre', 'varon', 'masculino') then 'Hombre' when public._lab_norm(d ->> 'sexo') in ('f', 'mujer', 'femenino') then 'Mujer' else d ->> 'sexo' end,
          'nivel_formativo', d ->> 'nivel_formativo', 'domicilio', d ->> 'domicilio',
          'cp', case when d ->> 'cp' ~ '^[0-9]{4}$' then '0' || (d ->> 'cp') else d ->> 'cp' end,
          'poblacion', d ->> 'poblacion', 'provincia', d ->> 'provincia', 'discapacidad', d ->> 'discapacidad'));
      end if;

      -- ── El contrato ──
      if v_desde is null then
        if (v_nuevo and not f.contratos_aparte) or f.hoja = 'contratos' then v_msg := v_msg || 'Sin fecha de alta: no se crea el contrato.'::text; end if;
      else
        v_t := substring(d ->> 'contrato_codigo' from '^\s*([0-9]{3})(?![0-9])');
        v_con := jsonb_strip_nulls(jsonb_build_object('clave', coalesce(v_t, d ->> 'contrato_codigo'), 'descripcion', d ->> 'contrato_codigo', 'fecha_alta', v_desde,
          'fecha_fin_prevista', coalesce(public._lab_listado_fecha(d ->> 'contrato_fin'), case when v_cbaja >= v_hoy then v_cbaja end),
          'fecha_baja', case when v_cbaja < v_hoy then v_cbaja end, 'antiguedad_reconocida', public._lab_listado_fecha(d ->> 'antiguedad')));
        if v_con ? 'clave' and not exists (select 1 from public.lab_catalogo c where c.catalogo = 'contrato' and c.codigo = v_con ->> 'clave') then
          v_msg := v_msg || ('El código de contrato «' || (v_con ->> 'clave') || '» no está en el catálogo.');
        end if;
        v_t := public._lab_norm(d ->> 'jornada');
        v_fecha := public._lab_listado_fecha(d ->> 'contrato_fin');
        if v_fecha < v_hoy and v_cbaja is null and v_activa then v_msg := v_msg || 'El contrato acabó y no trae fecha de baja.'::text; end if;
        v_cond := jsonb_strip_nulls(jsonb_build_object(
          'grupo_cotizacion', public._lab_cod(coalesce(substring(d ->> 'grupo_cotizacion' from '^\s*([0-9]{1,2})(?![0-9])'), d ->> 'grupo_cotizacion')),
          'grupo_desc', case when d ->> 'grupo_cotizacion' ~ '[^0-9 ]' then d ->> 'grupo_cotizacion' end,
          'cno', d ->> 'ocupacion', 'categoria', d ->> 'categoria', 'puesto', d ->> 'puesto', 'convenio_codigo', d ->> 'convenio', 'location_id', v_loc,
          'centro_cegid', d ->> 'centro', 'cuenta_cotizacion', d ->> 'cuenta_cotizacion',
          'jornada', case when v_t like '%parcial%' then 'parcial' when v_t like '%completa%' then 'completa'
                          when public._lab_listado_num(d ->> 'coef_parcial', false) in (0, 1, 100, 1000) then 'completa' when public._lab_listado_num(d ->> 'coef_parcial', false) is not null then 'parcial' end,
          'coef_parcial', public._lab_listado_num(d ->> 'coef_parcial', false), 'horas_semana', v_n));
      end if;

      if v_nuevo then
        v_accion := 'crear';
        v_plan := jsonb_build_object('employees', v_ficha || jsonb_build_object('active', v_activa), 'lab_persona', v_persona,
          'contrato', case when v_con is not null and not f.contratos_aparte then jsonb_build_object('numero', d ->> 'contrato_numero', 'campos', v_con, 'condicion', v_cond) end);
      else
        -- ── Ya existe: se rellena lo vacío. Lo distinto se enseña y solo se escribe si se ha elegido ──
        if f.hoja = 'trabajadores' and f.puesto_n = 1 then
          if v_dice_baja and e.active is distinct from v_activa then
            v_ficha := v_ficha - 'end_date';
            if v_pisar ? 'employees.situacion' then v_plan := v_plan || jsonb_build_object('situacion', jsonb_build_object('active', v_activa, 'end_date', v_baja));
            elsif v_con is not null then v_con := v_con - 'fecha_baja'; end if;
            v_dif := v_dif || jsonb_build_object('campo', 'employees.situacion', 'elegida', v_pisar ? 'employees.situacion',
              'hay', case when e.active then 'De alta' else 'De baja' || coalesce(' desde el ' || to_char(e.end_date, 'DD/MM/YYYY'), '') end,
              'viene', case when v_activa then 'De alta' else 'De baja' || coalesce(' desde el ' || to_char(v_baja, 'DD/MM/YYYY'), '') end);
          end if;
          if v_loc is not null and e.location_id is not null and e.location_id <> v_loc then
            v_ficha := v_ficha - 'location_id';
            if v_pisar ? 'employees.location_id' then v_plan := jsonb_set(v_plan, '{situacion}', coalesce(v_plan -> 'situacion', '{}'::jsonb) || jsonb_build_object('location_id', v_loc)); end if;
            v_dif := v_dif || jsonb_build_object('campo', 'employees.location_id', 'elegida', v_pisar ? 'employees.location_id',
              'hay', (select l.name from public.locations l where l.id = e.location_id), 'viene', (select l.name from public.locations l where l.id = v_loc));
          end if;
          r := public._lab_listado_comparar('employees', to_jsonb(e), v_ficha, v_pisar);
          v_plan := v_plan || jsonb_build_object('employees', (r -> 'poner') || coalesce(v_plan -> 'situacion', '{}'::jsonb)); v_dif := v_dif || (r -> 'diferencias');
          r := public._lab_listado_comparar('lab_persona', coalesce((select to_jsonb(p) from public.lab_persona p where p.employee_id = e.id), '{}'::jsonb), v_persona, v_pisar);
          v_plan := (v_plan - 'situacion') || jsonb_build_object('lab_persona', r -> 'poner'); v_dif := v_dif || (r -> 'diferencias');
        end if;
        -- Con hoja de contratos para esta persona, los contratos salen solo de ella.
        if v_con is not null and not f.contratos_aparte then
          v_numero := d ->> 'contrato_numero';
          if v_emp is not null then
            -- El mismo día es el mismo contrato, aunque aún no se supiera su número; si hay varios de ese día, el del número.
            select x.* into k from public.lab_contrato x where x.employee_id = v_emp and (public._lab_cod(x.numero) = public._lab_cod(v_numero) or x.fecha_alta = v_desde)
             order by coalesce(x.fecha_alta = v_desde, false) desc, coalesce(public._lab_cod(x.numero) = public._lab_cod(v_numero), false) desc, x.created_at limit 1;
          end if;
          if k.id is not null then
            r := public._lab_listado_comparar('lab_contrato', to_jsonb(k), v_con, v_pisar);
            if v_numero is not null and k.numero like 's/n%' and not exists (select 1 from public.lab_contrato x where x.employee_id = v_emp and x.numero = v_numero) then
              r := jsonb_set(r, '{poner,numero}', to_jsonb(v_numero));
            end if;
            v_plan := v_plan || jsonb_build_object('contrato', jsonb_build_object('id', k.id, 'campos', r -> 'poner')); v_dif := v_dif || (r -> 'diferencias');
            select x.* into cc from public.lab_contrato_condicion x where x.contrato_id = k.id order by x.vigente_desde desc limit 1;
            if cc.id is not null then
              r := public._lab_listado_comparar('lab_contrato_condicion', to_jsonb(cc), v_cond - 'location_id', v_pisar);
              if cc.location_id is null and v_loc is not null then r := jsonb_set(r, '{poner,location_id}', to_jsonb(v_loc)); end if;
              v_plan := jsonb_set(jsonb_set(v_plan, '{contrato,condicion_id}', to_jsonb(cc.id)), '{contrato,condicion}', r -> 'poner'); v_dif := v_dif || (r -> 'diferencias');
            elsif v_cond <> '{}'::jsonb then v_plan := jsonb_set(v_plan, '{contrato,condicion}', v_cond); end if;
          else
            -- Con un contrato abierto que empieza otro día y sin número de contrato, no se sabe si es otro: se enseña y no se crea solo.
            select x.fecha_alta into v_fecha from public.lab_contrato x where x.employee_id = v_emp and x.fecha_baja is null order by x.fecha_alta desc nulls last limit 1;
            v_abierto := found and v_numero is null and f.hoja = 'trabajadores';
            if v_abierto then
              v_dif := v_dif || jsonb_build_object('campo', 'lab_contrato.nuevo', 'elegida', v_pisar ? 'lab_contrato.nuevo', 'hay', 'Un contrato desde el ' || coalesce(to_char(v_fecha, 'DD/MM/YYYY'), '(sin fecha)'), 'viene', 'Otro desde el ' || to_char(v_desde, 'DD/MM/YYYY'));
            end if;
            if not v_abierto or v_pisar ? 'lab_contrato.nuevo' then
              v_plan := v_plan || jsonb_build_object('contrato', jsonb_build_object('numero', v_numero, 'campos', v_con, 'condicion', v_cond));
            end if;
          end if;
        end if;
        v_accion := case when coalesce(v_plan -> 'employees', '{}') <> '{}'::jsonb or coalesce(v_plan -> 'lab_persona', '{}') <> '{}'::jsonb
                           or (v_plan ? 'contrato' and (not (v_plan -> 'contrato' ? 'id') or v_plan #> '{contrato,campos}' <> '{}'::jsonb or coalesce(v_plan #> '{contrato,condicion}', '{}') <> '{}'::jsonb))
                         then 'completar' else 'igual' end;
      end if;
    end if;

    update public.lab_import_fila x
       set company_id = f.company_id, party_id = f.party_id, accion = v_accion, mensajes = v_msg,
           plan = v_plan || jsonb_build_object('clave', f.ek || '|' || f.pk, 'principal', f.hoja = 'trabajadores' and f.puesto_n = 1 and not f.fuera and f.ek is not null and f.pk is not null, 'fila_principal', v_principal -> 'fila', 'despacho', f.desp_id, 'diferencias', v_dif),
           destino_tabla = case when coalesce(f.traida, v_emp) is not null then 'employees' end, destino_id = coalesce(f.traida, v_emp),
           estado = case when v_accion = 'duda' then 'error' when v_accion = 'ignorar' then 'ignorada'
                         when cardinality(v_msg) > 0 or v_dif <> '[]'::jsonb then 'aviso' else 'ok' end
     where x.id = f.id;
  end loop;

  -- ── Dos filas que acaban en la misma ficha por caminos distintos, o en el mismo contrato: ninguna manda sobre la otra ──
  update public.lab_import_fila x set accion = 'duda', estado = 'error', mensajes = array[s.porque],
         plan = (x.plan - 'employees' - 'lab_persona' - 'contrato' - 'situacion') || '{"diferencias": []}'::jsonb
    from (
      with y as materialized (
        select z.id, z.destino_id, z.plan ->> 'clave' clave, z.plan #>> '{contrato,id}' contrato from public.lab_import_fila z
         where z.lote_id = p_lote and z.accion in ('completar', 'igual') and z.destino_id is not null),
      w as (
        select y.id, min(y.clave) over (partition by y.destino_id) is distinct from max(y.clave) over (partition by y.destino_id) dos_claves,
               y.contrato is not null and count(*) over (partition by y.contrato) > 1 dos_contratos from y)
      select w.id, case when w.dos_claves then 'Varias filas del listado van a la misma ficha de Sumied, unas por su código y otras por su NIF. Pon los dos datos en todas o aparta las que sobren.'
                        else 'Varias filas del listado van al mismo contrato de Sumied. Aparta las que sobren.' end porque
        from w where w.dos_claves or w.dos_contratos) s
   where x.id = s.id;

  return (
    with x as materialized (select * from public.lab_import_fila where lote_id = p_lote),
    -- Quien viene en el listado: por su ficha o, si no ha casado (una duda), por su código.
    viene as materialized (select destino_id, company_id, split_part(plan ->> 'clave', '|', 2) cod from x where hoja = 'trabajadores'),
    fuera as (
      select e2.id, e2.name, e2.company_id from public.employees e2 join public.lab_persona p on p.employee_id = e2.id
       where e2.account_id = v_acc and e2.active and public._lab_cod(p.codigo_cegid) is not null
         and e2.company_id in (select v.company_id from viene v where v.company_id is not null)
         and e2.id not in (select v.destino_id from viene v where v.destino_id is not null)
         and (e2.company_id, public._lab_cod(p.codigo_cegid)) not in (select v.company_id, v.cod from viene v where v.company_id is not null and v.cod is not null))
    select jsonb_build_object(
      'filas', count(*),
      'acciones', jsonb_build_object('crear', count(*) filter (where accion = 'crear'), 'completar', count(*) filter (where accion = 'completar'),
        'igual', count(*) filter (where accion = 'igual'), 'espera_empresa', count(*) filter (where accion = 'espera_empresa'),
        'duda', count(*) filter (where accion = 'duda'), 'ignorar', count(*) filter (where accion = 'ignorar')),
      'empresas', jsonb_build_object('crear', count(distinct company_id) filter (where accion = 'crear'), 'completar', count(distinct company_id) filter (where accion = 'completar'),
        'espera_empresa', count(distinct plan ->> 'despacho') filter (where accion = 'espera_empresa')),
      'con_diferencias', count(*) filter (where plan -> 'diferencias' <> '[]'::jsonb),
      'con_avisos', count(*) filter (where accion in ('crear', 'completar', 'igual') and cardinality(mensajes) > 0),
      'dice_quien_esta_de_baja', v_dice_baja,
      'centros_sin_casar', (select coalesce(jsonb_agg(jsonb_build_object('company_id', s.c, 'centro', s.n, 'filas', s.q) order by s.c, s.n), '[]'::jsonb)
                              from (select t ->> 'company_id' c, t ->> 'centro' n, count(*) q from jsonb_array_elements(v_sin_centro) t group by 1, 2) s),
      'ya_no_vienen', (select coalesce(jsonb_agg(jsonb_build_object('employee_id', y.id, 'nombre', y.name, 'company_id', y.company_id) order by y.name, y.id), '[]'::jsonb) from fuera y),
      'huella', md5(coalesce(string_agg(hoja || fila_n || coalesce(accion, '') || coalesce(destino_id::text, '') || coalesce(plan::text, ''), '|' order by hoja, fila_n), '')))
      from x);
end $$;

-- p_filas: cuántas filas tiene el fichero. Si no han llegado todas, se dice en vez de dar por perdida a la gente que falta.
-- El tiempo se alarga porque la API corta a los 8 segundos.
create or replace function public.lab_listado_ensayar(p_lote uuid, p_filas int default null)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['abierto', 'ensayado', 'aplicado']);
  v_res jsonb;
begin
  if v_lote.mapeo is null then raise exception 'SIN_MAPEO' using errcode = '22023', hint = 'Primero di qué es cada columna.'; end if;
  if not exists (select 1 from public.lab_import_fila where lote_id = v_lote.id) then raise exception 'SIN_FILAS' using errcode = '22023'; end if;
  if p_filas is distinct from (select count(*) from public.lab_import_fila where lote_id = v_lote.id) and p_filas is not null then
    raise exception 'FALTAN_FILAS' using errcode = '22023', hint = 'No han llegado todas las filas del fichero. Vuelve a subirlo.';
  end if;
  v_res := public._lab_listado_mirar(v_lote.id);
  update public.lab_import_lote set estado = case when estado = 'aplicado' then estado else 'ensayado' end,
         resumen = resumen || jsonb_build_object('ensayo', v_res) where id = v_lote.id;
  return v_res;
end $$;

-- ═════════════════════════ 6 · Traer ═════════════════════════
-- p_resumen_visto: lo que devolvió el ensayo que se tiene delante. Si algo ha cambiado desde entonces, se niega y no toca nada.
create or replace function public.lab_listado_aplicar(p_lote uuid, p_resumen_visto jsonb)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['ensayado', 'aplicado']);
  v_acc uuid := v_lote.account_id;
  v_res jsonb; v_total jsonb; f record; v_emp uuid; v_con uuid; v_cond uuid; v_num text; v_pasos jsonb; v_pl jsonb;
  v_n int := coalesce((v_lote.resumen ->> 'pasos')::int, 0);
begin
  v_res := public._lab_listado_mirar(v_lote.id);
  if p_resumen_visto ->> 'huella' is null or v_res ->> 'huella' is distinct from p_resumen_visto ->> 'huella' then
    raise exception 'RESUMEN_CAMBIADO' using errcode = '22023', hint = 'Algo ha cambiado desde que lo revisaste. Vuelve a revisarlo antes de traer.';
  end if;

  for f in select * from public.lab_import_fila where lote_id = v_lote.id and accion in ('crear', 'completar')
            order by hoja desc, (plan ->> 'principal')::boolean desc, fila_n loop
    v_pasos := '[]'; v_n := v_n + 1; v_pl := f.plan; v_con := null;
    if f.accion = 'crear' then
      insert into public.employees (account_id, company_id, location_id, name, dni, birth_date, phone, email, position, active, start_date, end_date,
                                    weekly_hours, contracted_hours_week, salary)
      select v_acc, f.company_id, r.location_id, r.name, coalesce(r.dni, ''), r.birth_date, coalesce(r.phone, ''), coalesce(r.email, ''), coalesce(r.position, ''), r.active,
             r.start_date, r.end_date, r.weekly_hours, r.contracted_hours_week, r.salary
        from jsonb_populate_record(null::public.employees, v_pl -> 'employees') r
      returning id into v_emp;
      insert into public.lab_persona (employee_id, account_id, codigo_cegid, naf, iban, nacionalidad, sexo, nivel_formativo, domicilio, cp, poblacion, provincia, discapacidad, lote_id, fila_n)
      select v_emp, v_acc, r.codigo_cegid, r.naf, r.iban, r.nacionalidad, r.sexo, r.nivel_formativo, r.domicilio, r.cp, r.poblacion, r.provincia, r.discapacidad, v_lote.id, f.fila_n
        from jsonb_populate_record(null::public.lab_persona, v_pl -> 'lab_persona') r;
      v_pasos := v_pasos || public._lab_listado_creado('employees', v_emp, v_n) || public._lab_listado_creado('lab_persona', v_emp, v_n);
    else
      -- Sin ficha todavía al ensayar: es la que acaba de crear la fila de su trabajador.
      v_emp := coalesce(f.destino_id, (select x.destino_id from public.lab_import_fila x where x.lote_id = v_lote.id and x.hoja = 'trabajadores' and x.fila_n = (v_pl ->> 'fila_principal')::int));
      if v_emp is null then raise exception 'SIN_PERSONA: fila %', f.fila_n using errcode = 'P0001'; end if;
      v_pasos := v_pasos || public._lab_listado_poner('employees', v_emp, v_pl -> 'employees', v_n);
      if coalesce(v_pl -> 'lab_persona', '{}') <> '{}'::jsonb then
        if exists (select 1 from public.lab_persona where employee_id = v_emp) then
          v_pasos := v_pasos || public._lab_listado_poner('lab_persona', v_emp, v_pl -> 'lab_persona', v_n);
        else
          insert into public.lab_persona (employee_id, account_id, lote_id, fila_n) values (v_emp, v_acc, v_lote.id, f.fila_n);
          perform public._lab_listado_poner('lab_persona', v_emp, v_pl -> 'lab_persona', v_n);
          v_pasos := v_pasos || public._lab_listado_creado('lab_persona', v_emp, v_n);
        end if;
      end if;
    end if;

    if jsonb_typeof(v_pl -> 'contrato') = 'object' then
      v_con := (v_pl #>> '{contrato,id}')::uuid;
      if v_con is null then
        -- Sin número en el listado, «s/n»: no se inventa. Cuando otro listado lo traiga, se pone.
        v_num := coalesce(v_pl #>> '{contrato,numero}', (select 's/n' || case when n > 1 then ' ' || n else '' end from generate_series(1, 1000) n
                   where not exists (select 1 from public.lab_contrato c where c.employee_id = v_emp and c.numero = 's/n' || case when n > 1 then ' ' || n else '' end) order by n limit 1));
        insert into public.lab_contrato (account_id, employee_id, numero, clave, descripcion, fecha_alta, fecha_fin_prevista, fecha_baja, antiguedad_reconocida, origen, lote_id, fila_n)
        select v_acc, v_emp, v_num, r.clave, r.descripcion, r.fecha_alta, r.fecha_fin_prevista, r.fecha_baja, r.antiguedad_reconocida, 'cegid', v_lote.id, f.fila_n
          from jsonb_populate_record(null::public.lab_contrato, v_pl #> '{contrato,campos}') r
        returning id into v_con;
        v_pasos := v_pasos || public._lab_listado_creado('lab_contrato', v_con, v_n);
      else
        v_pasos := v_pasos || public._lab_listado_poner('lab_contrato', v_con, v_pl #> '{contrato,campos}', v_n);
      end if;
      if v_pl #>> '{contrato,condicion_id}' is not null then
        v_pasos := v_pasos || public._lab_listado_poner('lab_contrato_condicion', (v_pl #>> '{contrato,condicion_id}')::uuid, v_pl #> '{contrato,condicion}', v_n);
      elsif jsonb_typeof(v_pl #> '{contrato,condicion}') = 'object' then
        insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, grupo_desc, cno, categoria, puesto, convenio_codigo, location_id,
                                                   centro_cegid, cuenta_cotizacion, jornada, coef_parcial, horas_semana, lote_id, fila_n)
        select v_acc, v_con, (select coalesce(c.fecha_alta, (now() at time zone 'Europe/Madrid')::date) from public.lab_contrato c where c.id = v_con), r.grupo_cotizacion, r.grupo_desc, r.cno, r.categoria, r.puesto, r.convenio_codigo, r.location_id,
               r.centro_cegid, r.cuenta_cotizacion, r.jornada, r.coef_parcial, r.horas_semana, v_lote.id, f.fila_n
          from jsonb_populate_record(null::public.lab_contrato_condicion, v_pl #> '{contrato,condicion}') r
        returning id into v_cond;
        v_pasos := v_pasos || public._lab_listado_creado('lab_contrato_condicion', v_cond, v_n);
      end if;
    end if;

    -- Lo que Cegid ha cambiado de algo que ya estaba escrito queda en el historial de la persona (el IBAN, solo sus cuatro últimas cifras).
    insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
    select v_acc, v_emp, p ->> 'tabla', (p ->> 'id')::uuid, p ->> 'campo',
           case when p ->> 'campo' = 'iban' then to_jsonb('…' || right(p ->> 'antes', 4)) else p -> 'antes' end,
           case when p ->> 'campo' = 'iban' then to_jsonb('…' || right(p ->> 'despues', 4)) else p -> 'despues' end,
           (now() at time zone 'Europe/Madrid')::date, 'Listado de Cegid', auth.uid()
      from jsonb_array_elements(v_pasos) p where p ->> 'tipo' = 'cambio' and nullif(p ->> 'antes', '') is not null;
    update public.lab_import_fila set destino_tabla = 'employees', destino_id = v_emp,
           antes = jsonb_build_object('persona', v_emp, 'pasos', coalesce(antes -> 'pasos', '[]'::jsonb) || v_pasos) where id = f.id;
  end loop;

  v_total := jsonb_build_object('at', now(), 'por', auth.uid(), 'creadas', v_res #> '{acciones,crear}', 'empresas', v_res #> '{empresas,crear}',
    'completadas', v_res #> '{acciones,completar}', 'iguales', v_res #> '{acciones,igual}', 'esperan', v_res #> '{acciones,espera_empresa}',
    'dudas', v_res #> '{acciones,duda}', 'apartadas', v_res #> '{acciones,ignorar}', 'filas', v_res -> 'filas');
  update public.lab_import_lote set estado = 'aplicado', aplicado_por = auth.uid(), aplicado_at = now(),
         resumen = resumen || jsonb_build_object('ensayo', v_res, 'pasos', v_n, 'traidas', coalesce(resumen -> 'traidas', '[]'::jsonb) || v_total) where id = v_lote.id;
  return v_total;
end $$;

-- ═════════════════════════ 7 · Deshacer ═════════════════════════
-- Las fichas que alguien ya ha usado: cualquier fila de cualquier tabla que apunte a ellas y que no sea de las que creó el listado.
create or replace function public._lab_listado_usadas(p_ids uuid[]) returns table (id uuid, donde text)
language plpgsql stable security definer set search_path = public as $$
declare t record;
begin
  for t in
    select distinct x.tabla, x.col from (
      select c.conrelid::regclass::text tabla, a.attname::text col from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.confrelid = 'public.employees'::regclass and c.contype = 'f'
      union all
      select c.oid::regclass::text, a.attname::text from pg_class c join pg_attribute a on a.attrelid = c.oid
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition and a.attnum > 0 and not a.attisdropped
         and a.atttypid = 'uuid'::regtype and a.attname in ('employee_id', 'matched_employee_id') and c.relname !~ '^_') x
     where x.tabla not in ('lab_persona', 'lab_contrato', 'public.lab_persona', 'public.lab_contrato')
  loop
    -- Lo que el propio listado apunta en el historial no es que alguien la haya usado (y si la cambió otro listado, ya no está como se creó).
    return query execute format('select distinct q.%1$I, %2$L::text from %3$s q where q.%1$I = any ($1) %4$s', t.col, t.tabla, t.tabla,
      case when t.tabla in ('lab_cambio', 'public.lab_cambio') then 'and q.motivo is distinct from ''Listado de Cegid''' end) using p_ids;
  end loop;
end $$;

-- Borra lo creado y devuelve lo cambiado, solo donde nadie ha tocado después. Lo que no se puede, lo dice y lo deja.
-- Un listado del que no se ha traído a nadie se descarta y se borran sus filas.
create or replace function public.lab_listado_deshacer(p_lote uuid)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v_lote public.lab_import_lote := public._lab_listado_lote(p_lote, array['abierto', 'ensayado', 'aplicado']);
  v_no jsonb := '[]'; v_ids uuid[]; v_mal uuid[]; p record; v_hay jsonb; v_borradas int; v_devueltos int := 0; v_quitados int := 0; v_clave text;
begin
  if not exists (select 1 from public.lab_import_fila where lote_id = v_lote.id and antes is not null) then
    delete from public.lab_import_fila where lote_id = v_lote.id;
    update public.lab_import_lote set estado = 'descartado', resumen = '{}'::jsonb where id = v_lote.id;
    return jsonb_build_object('estado', 'descartado', 'borradas', 0, 'devueltos', 0, 'contratos_quitados', 0, 'sin_deshacer', '[]'::jsonb);
  end if;

  -- 1 · Los cambios, del último al primero.
  for p in select s.v ->> 'tabla' tabla, (s.v ->> 'id')::uuid id, s.v ->> 'campo' campo, s.v -> 'antes' antes, s.v -> 'despues' despues, (f.antes ->> 'persona')::uuid persona
             from public.lab_import_fila f, jsonb_array_elements(f.antes -> 'pasos') s(v)
            where f.lote_id = v_lote.id and s.v ->> 'tipo' = 'cambio' order by (s.v ->> 'n')::int desc loop
    v_clave := case p.tabla when 'lab_persona' then 'employee_id' else 'id' end;
    execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p.tabla, v_clave) into v_hay using p.id;
    if v_hay is null then continue; end if;
    if v_hay -> p.campo is not distinct from p.despues then
      perform public._lab_listado_poner(p.tabla, p.id, jsonb_build_object(p.campo, p.antes), 0);
      v_devueltos := v_devueltos + 1;
    else
      v_no := v_no || jsonb_build_object('employee_id', p.persona, 'campo', p.tabla || '.' || p.campo, 'porque', 'Se ha cambiado después.');
    end if;
  end loop;

  -- 2 · Las fichas creadas: solo si siguen como se crearon y nadie las ha usado.
  create temp table if not exists _lab_creado (tabla text, id uuid, foto jsonb, employee_id uuid) on commit drop;
  truncate _lab_creado;
  insert into _lab_creado select s.v ->> 'tabla', (s.v ->> 'id')::uuid, s.v -> 'foto', (f.antes ->> 'persona')::uuid
    from public.lab_import_fila f, jsonb_array_elements(f.antes -> 'pasos') s(v) where f.lote_id = v_lote.id and s.v ->> 'tipo' = 'creado';
  select coalesce(array_agg(c.id), '{}') into v_ids from _lab_creado c join public.employees e on e.id = c.id where c.tabla = 'employees';
  with mal as (
    select c.employee_id id, 'Se ha cambiado después.'::text porque from _lab_creado c where c.employee_id = any (v_ids) and not public._lab_listado_como_se_creo(c.tabla, c.id, c.foto)
    union all select k.employee_id, 'Tiene otro contrato.' from public.lab_contrato k where k.employee_id = any (v_ids) and not exists (select 1 from _lab_creado c where c.id = k.id)
    union all select k.employee_id, 'Su contrato ha cambiado.' from public.lab_contrato k join public.lab_contrato_condicion cc on cc.contrato_id = k.id
               where k.employee_id = any (v_ids) and not exists (select 1 from _lab_creado c where c.id = cc.id)
    union all select u.id, 'Ya se ha usado (' || u.donde || ').' from public._lab_listado_usadas(v_ids) u)
  select coalesce(array_agg(distinct m.id), '{}'), v_no || coalesce((select jsonb_agg(jsonb_build_object('employee_id', g.id, 'porque', g.t)) from (select id, string_agg(distinct porque, ' ') t from mal group by id) g), '[]'::jsonb)
    into v_mal, v_no from mal m;
  delete from public.employees e where e.id = any (v_ids) and not (e.id = any (v_mal));
  get diagnostics v_borradas = row_count;

  -- 3 · Lo creado en fichas que ya estaban: condiciones, contratos y lo privado.
  for p in select c.* from _lab_creado c where c.tabla <> 'employees' and not (c.employee_id = any (v_ids))
            order by case c.tabla when 'lab_contrato_condicion' then 1 when 'lab_contrato' then 2 else 3 end loop
    if public._lab_listado_como_se_creo(p.tabla, p.id, p.foto)
       and not (p.tabla = 'lab_contrato' and (exists (select 1 from public.lab_contrato_condicion x where x.contrato_id = p.id)
                                              or exists (select 1 from public.lab_persona_concepto x where x.contrato_id = p.id))) then
      execute format('delete from public.%I where %I = $1', p.tabla, case p.tabla when 'lab_persona' then 'employee_id' else 'id' end) using p.id;
      if p.tabla = 'lab_contrato' then v_quitados := v_quitados + 1; end if;
    else
      v_no := v_no || jsonb_build_object('employee_id', p.employee_id, 'campo', p.tabla, 'porque', 'Se ha cambiado después.');
    end if;
  end loop;

  -- Las filas llevan datos personales y ya no sirven: solo se guardan las de quien no se ha podido deshacer.
  delete from public.lab_import_fila f
   where f.lote_id = v_lote.id and not exists (select 1 from jsonb_array_elements(v_no) n where (n ->> 'employee_id')::uuid = (f.antes ->> 'persona')::uuid);
  v_hay := jsonb_build_object('estado', 'deshecho', 'at', now(), 'por', auth.uid(), 'borradas', v_borradas, 'devueltos', v_devueltos, 'contratos_quitados', v_quitados,
    'sin_deshacer', (select coalesce(jsonb_agg(n || jsonb_build_object('nombre', (select e.name from public.employees e where e.id = (n ->> 'employee_id')::uuid))), '[]'::jsonb) from jsonb_array_elements(v_no) n));
  update public.lab_import_lote set estado = 'deshecho', resumen = resumen || jsonb_build_object('deshecho', v_hay) where id = v_lote.id;
  return v_hay;
end $$;

-- Cuántos trabajadores esperaban a una empresa que ya está abierta: basta con volver a ensayar su listado.
create or replace function public.lab_listado_esperan() returns table (company_id uuid, lote_id uuid, trabajadores bigint)
language sql stable security definer set search_path = public as $$
  select d.company_id, f.lote_id, count(distinct f.plan ->> 'clave')
    from public.lab_import_fila f
    join public.lab_import_lote l on l.id = f.lote_id and l.formato = 'listado' and l.estado in ('ensayado', 'aplicado')
    join public.conta_despacho_empresa d on d.id = (f.plan ->> 'despacho')::uuid and d.account_id = f.account_id and d.company_id is not null
   where f.accion = 'espera_empresa' and f.account_id = public._cuenta_activa()
     and public.current_user_is_admin_of(f.account_id) and public._acc_libre()
   group by 1, 2
$$;

-- ═════════════════════════ 8 · Sin cursos de bienvenida para quien no tiene acceso (solo cuentas con marca) ═════════════════════════
select public._respaldar_funcion('public.trg_assign_onboarding_training_on_employee_insert()', '20261227T0700_casogr_lab3b_importador_listados');
select public._respaldar_funcion('public.trg_assign_onboarding_training_on_employee_update()', '20261227T0700_casogr_lab3b_importador_listados');
create or replace function public._lab_sin_acceso_en_despacho(p_account uuid, p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.accounts a where a.id = p_account and a.product_brand is not null)
     and not exists (select 1 from public.user_profiles up where up.employee_id = p_employee and up.active)
$$;
create or replace function public.trg_assign_onboarding_training_on_employee_insert()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  -- DM1 · 2b-1: mientras se restaura una demo, nada (la foto ya lo trae hecho).
  if public._restaurando_demo() then return coalesce(new, old); end if;
  -- LAB3b: en un despacho, a quien no tiene acceso no se le asignan cursos.
  if public._lab_sin_acceso_en_despacho(new.account_id, new.id) then return new; end if;
  perform public.assign_onboarding_training(new.id);
  return new;
end;
$function$;
create or replace function public.trg_assign_onboarding_training_on_employee_update()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  -- DM1 · 2b-1: mientras se restaura una demo, nada (la foto ya lo trae hecho).
  if public._restaurando_demo() then return coalesce(new, old); end if;
  if new.position is distinct from old.position then
    -- LAB3b: en un despacho, a quien no tiene acceso no se le asignan cursos.
    if public._lab_sin_acceso_en_despacho(new.account_id, new.id) then return new; end if;
    perform public.assign_onboarding_training(new.id);
  end if;
  return new;
end;
$function$;

-- ═════════════════════════ 9 · Quién las llama ═════════════════════════
revoke all on function public._lab_cod(text), public._lab_listado_nif(text), public._lab_naf_valido(text), public._lab_listado_fecha(text), public._lab_listado_num(text, boolean), public._lab_codigo_libre(),
  public._lab_listado_leer(jsonb, jsonb), public._lab_listado_datos(), public._lab_listado_igual(text, text, text), public._lab_listado_comparar(text, jsonb, jsonb, jsonb),
  public._lab_listado_poner(text, uuid, jsonb, int), public._lab_listado_creado(text, uuid, int), public._lab_listado_como_se_creo(text, uuid, jsonb),
  public._lab_listado_cuenta(), public._lab_listado_lote(uuid, text[]), public._lab_listado_mirar(uuid), public._lab_listado_usadas(uuid[]),
  public._lab_sin_acceso_en_despacho(uuid, uuid) from public, anon, authenticated;
revoke all on function public.lab_listado_abrir(text, text, jsonb, text), public.lab_listado_cargar(uuid, jsonb, boolean), public.lab_listado_mapear(uuid, jsonb),
  public.lab_listado_centro(uuid, uuid, text, uuid), public.lab_listado_elegir(uuid, uuid, text, text[]), public.lab_listado_ensayar(uuid, int), public.lab_listado_aplicar(uuid, jsonb),
  public.lab_listado_deshacer(uuid), public.lab_listado_esperan() from public, anon;
grant execute on function public.lab_listado_abrir(text, text, jsonb, text), public.lab_listado_cargar(uuid, jsonb, boolean), public.lab_listado_mapear(uuid, jsonb),
  public.lab_listado_centro(uuid, uuid, text, uuid), public.lab_listado_elegir(uuid, uuid, text, text[]), public.lab_listado_ensayar(uuid, int), public.lab_listado_aplicar(uuid, jsonb),
  public.lab_listado_deshacer(uuid), public.lab_listado_esperan() to authenticated;
