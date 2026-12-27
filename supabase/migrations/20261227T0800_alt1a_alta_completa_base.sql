-- ALT1a · LABORAL · la base para guardar un alta entera de una vez (spec: /mnt/project-files/laboral/ALT_LAB9_especificacion.md).
-- La pantalla va en ALT1b. Aquí no se da de alta a nadie: solo se crea por dónde entrará.
--
--   · AÑADE la tabla lab_regla (reglas con fecha: plazos y límites de contratos; la misma tabla la usará NOM1a), con sus 15 reglas
--     sembradas, y las funciones lab_regla_en, _lab_nif_valido, _lab_fecha_iso, _lab_num_finito, lab_alta_guardar y lab_alta_falta. Usa _lab_iban_valido, que ya puso LAB3b.
--   · NO CAMBIA ninguna tabla, función ni disparador que ya exista. NO crea usuario, PIN, perfil, curso ni aviso, y no toca cuotas
--     (conta_linea, conta_tarifa, conta_servicio). Folvy sigue con su alta de siempre (la función solo vale en cuentas con marca).
--   · lab_alta_guardar escribe, en una transacción: employees, lab_persona, lab_contrato (origen sumied), la primera lab_contrato_condicion,
--     el salario pactado (lab_persona_concepto), el 145 si viene y una línea en lab_cambio.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0800_alt1a_alta_completa_base.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_iban_valido(text)') is null then
    raise exception 'ALT1a necesita antes la LAB3b (#1841): falta public._lab_iban_valido(text).';
  end if;
end $$;

-- ═════════════════════════ 1 · Reglas con fecha ═════════════════════════
create table if not exists public.lab_regla (
  id          uuid primary key default gen_random_uuid(),
  clave       text not null,
  ambito      jsonb not null default '{}'::jsonb,
  valor       numeric not null,
  unidad      text not null,
  desde       date not null,
  hasta       date,
  norma       text not null,
  articulo    text,
  enlace      text,
  consultado  date not null,
  estado      text not null check (estado in ('publicado', 'proyecto', 'sin_contrastar')),
  check (hasta is null or hasta >= desde)
);
comment on table public.lab_regla is 'ALT1a (27/12/2026). Reglas con fecha (plazos, límites, y luego tipos y topes de NOM1a). Global: es ley, no dato de nadie. Sin dos valores vigentes a la vez para la misma clave y ámbito. Solo se escribe por migración. estado: publicado | proyecto | sin_contrastar (no leído en la norma al sembrar).';

create or replace function public._lab_regla_sin_solape() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.lab_regla r
              where r.clave = new.clave and r.ambito = new.ambito and r.id <> new.id
                and daterange(r.desde, r.hasta, '[]') && daterange(new.desde, new.hasta, '[]')) then
    raise exception 'La regla % con ese ámbito ya tiene un valor en esas fechas.', new.clave using errcode = '23P01';
  end if;
  return new;
end $$;
drop trigger if exists trg_lab_regla_sin_solape on public.lab_regla;
create trigger trg_lab_regla_sin_solape before insert or update on public.lab_regla for each row execute function public._lab_regla_sin_solape();

alter table public.lab_regla enable row level security;
revoke all on public.lab_regla from anon, authenticated;
grant select on public.lab_regla to authenticated;
drop policy if exists lab_regla_leer on public.lab_regla;
create policy lab_regla_leer on public.lab_regla for select to authenticated using (true);

-- Siembra. El BOE y la Seguridad Social no se pudieron abrir al construir (la red del entorno los bloquea): NINGUNA se ha contrastado
-- con la norma. Todas «sin_contrastar» y así se ven en pantalla, hasta que alguien lea el artículo y las pase a «publicado».
insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
select * from (values
  ('alta_ss_anticipacion_max_dias',     '{}'::jsonb, 60,  'dias',          date '2000-01-01', null::date, 'Seguridad Social: alta del trabajador', null, null, date '2026-12-27', 'sin_contrastar'),
  ('sepe_comunicacion_dias_habiles',    '{}'::jsonb, 10,  'dias_habiles',  date '2000-01-01', null, 'Comunicación del contrato al SEPE (guía de terceros)', null, null, date '2026-12-27', 'sin_contrastar'),
  ('temporal_produccion_max_meses',     '{}'::jsonb, 6,   'meses',         date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 15.2', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('temporal_produccion_max_meses',     '{"convenio_sectorial": true}', 12, 'meses', date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 15.2', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('temporal_previsible_max_dias_anio', '{}'::jsonb, 90,  'dias',          date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 15.2', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('formativo_min_meses',               '{"modalidad": "alternancia"}', 3,  'meses', date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 11.2', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('formativo_max_meses',               '{"modalidad": "alternancia"}', 24, 'meses', date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 11.2', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('formativo_min_meses',               '{"modalidad": "practica"}', 6,  'meses', date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 11.3', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('formativo_max_meses',               '{"modalidad": "practica"}', 12, 'meses', date '2022-03-31', null, 'Estatuto de los Trabajadores', 'art. 11.3', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('prueba_max_meses',                  '{"titulado": true}', 6,  'meses', date '2000-01-01', null, 'Estatuto de los Trabajadores', 'art. 14', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('prueba_max_meses',                  '{"titulado": false}', 2, 'meses', date '2000-01-01', null, 'Estatuto de los Trabajadores', 'art. 14', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('prueba_max_meses',                  '{"titulado": false, "empresa_menos_25": true}', 3, 'meses', date '2000-01-01', null, 'Estatuto de los Trabajadores', 'art. 14', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('prueba_temporal_max_meses',         '{"duracion_min_meses": 6}', 1, 'meses', date '2026-11-19', null, 'RDL 39/2026 (en vigor desde el 19/11/2026; convalidado el 26/11 según una guía)', null, null, date '2026-12-27', 'sin_contrastar'),
  ('baja_ss_plazo_dias_naturales',      '{}'::jsonb, 6,   'dias_naturales', date '2026-12-27', null, 'Seguridad Social: baja del trabajador (ampliado por el RD 643/2026)', null, null, date '2026-12-27', 'sin_contrastar'),
  ('preaviso_fin_contrato_dias',        '{"duracion_min_meses": 12}', 15, 'dias', date '2000-01-01', null, 'Estatuto de los Trabajadores', 'art. 49.1.c (guía de terceros: contrastar)', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar')
) v(clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
where not exists (select 1 from public.lab_regla r where r.clave = v.clave and r.ambito = v.ambito);

create or replace function public.lab_regla_en(p_fecha date) returns setof public.lab_regla
language sql stable set search_path = public as $$
  select * from public.lab_regla r where r.desde <= p_fecha and (r.hasta is null or r.hasta >= p_fecha) order by r.clave, r.ambito::text
$$;
-- Una sola regla del día, o nulo si no hay (el motor de nómina dirá «falta el valor»; aquí, simplemente no se avisa).
create or replace function public._lab_regla_valor(p_clave text, p_ambito jsonb, p_fecha date) returns numeric
language sql stable set search_path = public as $$
  select r.valor from public.lab_regla r
   where r.clave = p_clave and r.ambito = coalesce(p_ambito, '{}'::jsonb) and r.desde <= p_fecha and (r.hasta is null or r.hasta >= p_fecha)
$$;

-- ═════════════════════════ 2 · Comprobación del NIF, de fechas y de números ═════════════════════════
create or replace function public._lab_nif_valido(p_nif text) returns boolean
language plpgsql immutable set search_path = public as $$
declare v text := upper(regexp_replace(coalesce(p_nif, ''), '[^0-9A-Za-z]', '', 'g')); n int;
begin
  if v ~ '^[0-9]{8}[A-Z]$' then n := substr(v, 1, 8)::int;
  elsif v ~ '^[XYZ][0-9]{7}[A-Z]$' then n := (translate(left(v, 1), 'XYZ', '012') || substr(v, 2, 7))::int;
  else return false; end if;
  return substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1) = right(v, 1);
end $$;
-- El IBAN lo comprueba public._lab_iban_valido(text), que ya puso LAB3b (#1841); esta migración no la toca.

-- Una fecha escrita como AAAA-MM-DD y entre 1900 y 2100; si no, nulo. (Nada de «today», «infinity» ni de formatos que dependan del DateStyle.)
create or replace function public._lab_fecha_iso(p_texto text) returns date
language plpgsql immutable set search_path = public as $$
declare d date;
begin
  if p_texto is null or p_texto !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  d := p_texto::date;
  if d < date '1900-01-01' or d > date '2100-12-31' then return null; end if;
  return d;
exception when others then return null;
end $$;
-- Un número finito (sin NaN ni infinito) escrito con punto decimal; si no, nulo.
create or replace function public._lab_num_finito(p_texto text) returns numeric
language plpgsql immutable set search_path = public as $$
begin
  if p_texto is null or p_texto !~ '^-?[0-9]+(\.[0-9]+)?$' or length(p_texto) > 15 then return null; end if;
  return p_texto::numeric;
exception when others then return null;
end $$;

-- ═════════════════════════ 3 · Lo que falta, por para qué hace falta ═════════════════════════
-- Interna (sin permisos: la llaman las demás ya comprobadas). La usan la ficha, LAB9 y el motor.
create or replace function public._lab_alta_falta_de(p_employee uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.employees; p public.lab_persona; k public.lab_contrato; c public.lab_contrato_condicion;
  v_ss jsonb := '[]'; v_sepe jsonb := '[]'; v_nom jsonb := '[]'; v_irpf jsonb := '[]'; v_pago jsonb := '[]';
begin
  select * into e from public.employees where id = p_employee;
  if not found then return null; end if;
  select * into p from public.lab_persona where employee_id = p_employee;
  select * into k from public.lab_contrato where employee_id = p_employee
   order by (fecha_baja is null) desc, fecha_alta desc nulls last, created_at desc limit 1;
  if k.id is not null then
    select * into c from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1;
  end if;
  -- Alta en la Seguridad Social
  if nullif(btrim(coalesce(p.naf, '')), '') is null then v_ss := v_ss || jsonb_build_object('campo', 'naf', 'nombre', 'Número de afiliación'); end if;
  if nullif(btrim(coalesce(c.grupo_cotizacion, '')), '') is null then v_ss := v_ss || jsonb_build_object('campo', 'grupo_cotizacion', 'nombre', 'Grupo de cotización'); end if;
  if nullif(btrim(coalesce(c.cno, '')), '') is null then v_ss := v_ss || jsonb_build_object('campo', 'cno', 'nombre', 'Ocupación'); end if;
  if nullif(btrim(coalesce(c.cuenta_cotizacion, '')), '') is null then v_ss := v_ss || jsonb_build_object('campo', 'cuenta_cotizacion', 'nombre', 'Cuenta de cotización'); end if;
  if k.fecha_alta is null then v_ss := v_ss || jsonb_build_object('campo', 'fecha_alta', 'nombre', 'Fecha de alta'); end if;
  -- Contrato en el SEPE
  if nullif(btrim(coalesce(p.nivel_formativo, '')), '') is null then v_sepe := v_sepe || jsonb_build_object('campo', 'nivel_formativo', 'nombre', 'Nivel formativo'); end if;
  if nullif(btrim(coalesce(p.poblacion, '')), '') is null then v_sepe := v_sepe || jsonb_build_object('campo', 'poblacion', 'nombre', 'Municipio'); end if;
  if nullif(btrim(coalesce(p.domicilio, '')), '') is null then v_sepe := v_sepe || jsonb_build_object('campo', 'domicilio', 'nombre', 'Domicilio'); end if;
  -- Calcular la nómina
  if nullif(btrim(coalesce(c.convenio_codigo, '')), '') is null then v_nom := v_nom || jsonb_build_object('campo', 'convenio_codigo', 'nombre', 'Convenio'); end if;
  if nullif(btrim(coalesce(c.categoria, '')), '') is null then v_nom := v_nom || jsonb_build_object('campo', 'categoria', 'nombre', 'Categoría'); end if;
  if not exists (select 1 from public.lab_persona_concepto x where x.employee_id = p_employee and x.contrato_id is not distinct from k.id
                   and (x.vigente_hasta is null or x.vigente_hasta >= (now() at time zone 'Europe/Madrid')::date)) then
    v_nom := v_nom || jsonb_build_object('campo', 'conceptos', 'nombre', 'Salario y conceptos');
  end if;
  -- IRPF
  if not exists (select 1 from public.lab_modelo_145 m where m.employee_id = p_employee) then
    v_irpf := v_irpf || jsonb_build_object('campo', 'modelo_145', 'nombre', 'Modelo 145');
  end if;
  -- Pagarle
  if nullif(btrim(coalesce(p.iban, '')), '') is null then v_pago := v_pago || jsonb_build_object('campo', 'iban', 'nombre', 'IBAN'); end if;
  return jsonb_build_object(
    'seguridad_social', v_ss, 'sepe', v_sepe, 'nomina', v_nom, 'irpf', v_irpf, 'pago', v_pago,
    'total', jsonb_array_length(v_ss) + jsonb_array_length(v_sepe) + jsonb_array_length(v_nom) + jsonb_array_length(v_irpf) + jsonb_array_length(v_pago));
end $$;

-- ¿Puede quien llama ver o cambiar a este trabajador? Administrador sin límites, o Laboral con ese nivel en su empresa.
create or replace function public._lab_alta_puede(p_employee uuid, p_nivel int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees e
                  where e.id = p_employee and e.account_id = public._cuenta_activa()
                    and ((public.current_user_is_admin_of(e.account_id) and public._acc_libre()) or public._lab_puede(e.account_id, e.company_id, p_nivel)))
$$;

create or replace function public.lab_alta_falta(p_employee uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._lab_alta_puede(p_employee, 1) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  return public._lab_alta_falta_de(p_employee);
end $$;

-- ═════════════════════════ 4 · El alta ═════════════════════════
-- p_datos: {
--   empresa (uuid de company), centro (uuid de locations, opcional), reingreso (true para volver a dar de alta a quien está de baja),
--   nombre, nif, nacimiento, sexo, nacionalidad, naf, domicilio, cp, poblacion, provincia, telefono, correo, nivel_formativo, discapacidad, iban,
--   contrato: {clave, fecha_alta, fecha_fin, prueba_dias, descripcion, antiguedad},
--   condicion: {jornada 'completa'|'parcial', horas_semana, coef_parcial, horas_completa, grupo_cotizacion, cno, categoria, puesto, convenio_codigo, cuenta_cotizacion},
--   salario: {importe, periodicidad 'mes'|'paga', concepto_codigo, concepto_nombre},
--   irpf: {situacion_familiar, nif_conyuge, discapacidad, movilidad_geografica, hijos, ascendientes, pension_compensatoria, anualidades_alimentos, prestamo_vivienda, tipo_voluntario_pct}
-- }  Las fechas, como AAAA-MM-DD; los números, con punto decimal.
-- Devuelve {ok:false, faltan:[{campo,mensaje}]} si falta lo obligatorio o es imposible; {ok:false, repetido:true, employee_id} si ya está de alta en esa
-- empresa; {ok:false, reingreso_posible:true, employee_id, fecha_baja} si está de baja (se vuelve a llamar con reingreso:true para abrir contrato nuevo
-- en la misma ficha); o {ok:true, employee_id, contrato_id, numero, reingreso, avisos, falta}. Los avisos avisan, no paran.
create or replace function public.lab_alta_guardar(p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public._cuenta_activa();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_faltan jsonb := '[]'; v_avisos jsonb := '[]';
  v_emp uuid; v_company public.company; v_centro uuid; v_loc public.locations;
  v_nombre text; v_nif text; v_nif_raw text; t text;
  v_alta date; v_fin date; v_clave text; v_texto text; v_vigente boolean;
  v_jornada text; v_horas numeric; v_coef numeric; v_completa numeric; v_prueba int;
  v_indef boolean; v_formativo text; v_produccion boolean; v_parcial_clave boolean; v_completo_clave boolean;
  v_nac date; v_ant date; v_iban text; v_naf text;
  v_exist public.employees; v_reingreso boolean := false; v_ultima_baja date; v_antes jsonb; v_cerrados int;
  v_employee uuid; v_contrato uuid; v_numero text; v_cond uuid;
  v_sal numeric; v_per text; v_tit boolean; v_max numeric; v_lim date; v_n int; v_dias int; v_largo boolean;
  v_irpf jsonb := d -> 'irpf'; v_sf int; v_pension numeric; v_alim numeric; v_vol numeric; v_mov boolean; v_prest boolean; v_nifc text;
  v_resumen jsonb; v_rdl boolean;
begin
  -- Quién y dónde
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'SOLO_DESPACHOS' using errcode = '22023', hint = 'Esta alta es para los despachos. En un restaurante se sigue dando de alta como siempre.';
  end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023'; end if;

  begin v_emp := nullif(d ->> 'empresa', '')::uuid; exception when others then v_emp := null; end;
  if v_emp is null then
    v_faltan := v_faltan || jsonb_build_object('campo', 'empresa', 'mensaje', 'Falta la empresa.');
    if not (public._lab_en_cuenta(v_acc, 2) or (public.current_user_is_admin_of(v_acc) and public._acc_libre())) then
      raise exception 'NO_AUTORIZADO' using errcode = '42501';
    end if;
  else
    select * into v_company from public.company c where c.id = v_emp and c.account_id = v_acc;
    if not found then raise exception 'EMPRESA_AJENA' using errcode = '42501', hint = 'Esa empresa no es de esta cuenta.'; end if;
    if not ((public.current_user_is_admin_of(v_acc) and public._acc_libre()) or public._lab_puede(v_acc, v_emp, 2)) then
      raise exception 'NO_AUTORIZADO' using errcode = '42501';
    end if;
    if v_company.is_active is not true then
      raise exception 'EMPRESA_INACTIVA' using errcode = '22023', hint = 'Esa empresa no está activa en Sumied.';
    end if;
  end if;

  -- Centro (opcional): de la cuenta y de esa empresa
  begin v_centro := nullif(d ->> 'centro', '')::uuid; exception when others then v_centro := null; v_faltan := v_faltan || jsonb_build_object('campo', 'centro', 'mensaje', 'El centro no es válido.'); end;
  if v_centro is not null and v_emp is not null then
    select * into v_loc from public.locations l where l.id = v_centro and l.account_id = v_acc;
    if not found then
      raise exception 'CENTRO_AJENO' using errcode = '42501', hint = 'Ese centro no es de esta cuenta.';
    elsif v_loc.company_id is not null and v_loc.company_id <> v_emp then
      raise exception 'CENTRO_AJENO' using errcode = '42501', hint = 'Ese centro es de otra empresa.';
    end if;
  end if;

  -- Obligatorios
  v_nombre := nullif(btrim(coalesce(d ->> 'nombre', '')), '');
  if v_nombre is null then v_faltan := v_faltan || jsonb_build_object('campo', 'nombre', 'mensaje', 'Falta el nombre.'); end if;
  v_nif_raw := nullif(btrim(coalesce(d ->> 'nif', '')), '');
  v_nif := upper(regexp_replace(coalesce(v_nif_raw, ''), '[^0-9A-Za-z]', '', 'g'));
  if v_nif_raw is null then v_faltan := v_faltan || jsonb_build_object('campo', 'nif', 'mensaje', 'Falta el NIF.');
  elsif not public._lab_nif_valido(v_nif) then v_faltan := v_faltan || jsonb_build_object('campo', 'nif', 'mensaje', 'El NIF no es válido: revisa los números y la letra.'); end if;

  -- Fechas: AAAA-MM-DD y entre 1900 y 2100
  t := nullif(btrim(coalesce(d #>> '{contrato,fecha_alta}', '')), ''); v_alta := public._lab_fecha_iso(t);
  if t is null then v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_alta', 'mensaje', 'Falta la fecha de alta.');
  elsif v_alta is null then v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_alta', 'mensaje', 'La fecha de alta no es una fecha (AAAA-MM-DD).'); end if;
  t := nullif(btrim(coalesce(d #>> '{contrato,fecha_fin}', '')), ''); v_fin := public._lab_fecha_iso(t);
  if t is not null and v_fin is null then v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_fin', 'mensaje', 'La fecha de fin no es una fecha (AAAA-MM-DD).'); end if;
  t := nullif(btrim(coalesce(d ->> 'nacimiento', '')), ''); v_nac := public._lab_fecha_iso(t);
  if t is not null and v_nac is null then v_faltan := v_faltan || jsonb_build_object('campo', 'nacimiento', 'mensaje', 'La fecha de nacimiento no es una fecha (AAAA-MM-DD).'); end if;
  t := nullif(btrim(coalesce(d #>> '{contrato,antiguedad}', '')), ''); v_ant := public._lab_fecha_iso(t);
  if t is not null and v_ant is null then v_faltan := v_faltan || jsonb_build_object('campo', 'antiguedad', 'mensaje', 'La antigüedad no es una fecha (AAAA-MM-DD).'); end if;
  if v_nac is not null and v_alta is not null and v_nac >= v_alta then v_faltan := v_faltan || jsonb_build_object('campo', 'nacimiento', 'mensaje', 'El nacimiento tiene que ser anterior al alta.'); end if;
  if v_ant is not null and v_alta is not null and v_ant > v_alta then v_faltan := v_faltan || jsonb_build_object('campo', 'antiguedad', 'mensaje', 'La antigüedad no puede ser posterior al alta.'); end if;

  -- Clave de contrato
  v_clave := nullif(btrim(coalesce(d #>> '{contrato,clave}', '')), '');
  select c.oficial, c.vigente into v_texto, v_vigente from public.lab_catalogo c where c.catalogo = 'contrato' and c.codigo = v_clave;
  if v_clave is null then v_faltan := v_faltan || jsonb_build_object('campo', 'clave', 'mensaje', 'Falta la clave del contrato.');
  elsif v_texto is null then v_faltan := v_faltan || jsonb_build_object('campo', 'clave', 'mensaje', 'Esa clave de contrato no existe en el catálogo.'); end if;

  -- Jornada: horas a la semana y coeficiente se calculan entre sí. La completa, de las horas al día del convenio por cinco, o de lo que diga el alta.
  v_jornada := nullif(d #>> '{condicion,jornada}', '');
  if v_jornada is null then v_faltan := v_faltan || jsonb_build_object('campo', 'jornada', 'mensaje', 'Falta la jornada (completa o parcial).');
  elsif v_jornada not in ('completa', 'parcial') then v_faltan := v_faltan || jsonb_build_object('campo', 'jornada', 'mensaje', 'La jornada es completa o parcial.'); end if;
  t := nullif(d #>> '{condicion,horas_semana}', ''); v_horas := public._lab_num_finito(t);
  if t is not null and (v_horas is null or v_horas <= 0 or v_horas > 168) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'horas_semana', 'mensaje', 'Las horas a la semana tienen que ser un número entre 0 y 168.'); v_horas := null;
  end if;
  t := nullif(d #>> '{condicion,coef_parcial}', ''); v_coef := public._lab_num_finito(t);
  if t is not null and (v_coef is null or v_coef <= 0 or v_coef >= 1) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'coef_parcial', 'mensaje', 'El coeficiente de una jornada parcial está entre 0 y 1.'); v_coef := null;
  end if;
  t := nullif(d #>> '{condicion,horas_completa}', ''); v_completa := public._lab_num_finito(t);
  if t is not null and (v_completa is null or v_completa <= 0 or v_completa > 168) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'horas_completa', 'mensaje', 'Las horas de la jornada completa tienen que ser un número entre 0 y 168.'); v_completa := null;
  end if;
  if v_completa is null and nullif(d #>> '{condicion,convenio_codigo}', '') is not null then
    select round(cv.horas_dia * 5, 2) into v_completa from public.lab_convenio cv
     where cv.account_id = v_acc and cv.codigo = d #>> '{condicion,convenio_codigo}' and cv.horas_dia > 0 and cv.horas_dia * 5 <= 168;
  end if;
  if v_jornada = 'parcial' and not exists (select 1 from jsonb_array_elements(v_faltan) f where f ->> 'campo' in ('horas_semana', 'coef_parcial', 'horas_completa')) then
    if v_horas is null and v_coef is null then
      v_faltan := v_faltan || jsonb_build_object('campo', 'horas_semana', 'mensaje', 'Una jornada parcial necesita las horas a la semana o el coeficiente.');
    elsif v_completa is null then
      v_faltan := v_faltan || jsonb_build_object('campo', 'horas_completa', 'mensaje', 'Sin las horas al día del convenio, una jornada parcial necesita las horas de la jornada completa.');
    else
      if v_horas is null then v_horas := round(v_coef * v_completa, 2); end if;
      if v_horas >= v_completa then
        v_faltan := v_faltan || jsonb_build_object('campo', 'horas_semana', 'mensaje', 'Una jornada parcial tiene menos horas que la completa.');
      else
        if v_coef is not null and abs(v_coef - v_horas / v_completa) > 0.005 then
          v_avisos := v_avisos || jsonb_build_object('codigo', 'coef_distinto', 'texto', 'El coeficiente no cuadra con las horas: se guarda el que sale de las horas.');
        end if;
        v_coef := round(v_horas / v_completa, 4);
      end if;
    end if;
  elsif v_jornada = 'completa' then
    v_horas := coalesce(v_horas, v_completa); v_coef := null;
  end if;

  -- Imposibles
  if v_alta is not null and v_fin is not null and v_fin < v_alta then
    v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_fin', 'mensaje', 'El fin del contrato no puede ser anterior al alta.');
  end if;
  v_indef := coalesce(v_texto, '') ilike 'INDEFINIDO%';
  if v_indef and v_fin is not null then
    v_faltan := v_faltan || jsonb_build_object('campo', 'fecha_fin', 'mensaje', 'Un contrato indefinido no tiene fecha de fin.');
  end if;
  t := nullif(btrim(coalesce(d #>> '{contrato,prueba_dias}', '')), '');
  if t is not null and t !~ '^[0-9]{1,4}$' then v_prueba := null; v_faltan := v_faltan || jsonb_build_object('campo', 'prueba_dias', 'mensaje', 'Los días de prueba son un número entero, sin negativos.');
  else v_prueba := t::int; end if;
  t := nullif(d #>> '{salario,importe}', ''); v_sal := public._lab_num_finito(t);
  if t is not null and (v_sal is null or v_sal < 0) then v_faltan := v_faltan || jsonb_build_object('campo', 'salario', 'mensaje', 'El salario es un importe, sin negativos.'); v_sal := null; end if;
  v_per := coalesce(nullif(d #>> '{salario,periodicidad}', ''), 'mes');
  if v_per not in ('mes', 'paga') then v_faltan := v_faltan || jsonb_build_object('campo', 'salario', 'mensaje', 'El salario es por mes o por paga.'); end if;

  -- El 145 (todo se comprueba antes de guardar nada)
  if v_irpf is not null and jsonb_typeof(v_irpf) <> 'null' then
    if jsonb_typeof(v_irpf) <> 'object' then
      v_faltan := v_faltan || jsonb_build_object('campo', 'irpf', 'mensaje', 'El modelo 145 no es válido.'); v_irpf := null;
    elsif v_irpf <> '{}'::jsonb then
      t := nullif(v_irpf ->> 'situacion_familiar', '');
      if t is not null and t !~ '^[123]$' then v_faltan := v_faltan || jsonb_build_object('campo', 'situacion_familiar', 'mensaje', 'La situación familiar es 1, 2 o 3.'); else v_sf := t::int; end if;
      t := nullif(v_irpf ->> 'pension_compensatoria', ''); v_pension := public._lab_num_finito(t);
      if t is not null and (v_pension is null or v_pension < 0) then v_faltan := v_faltan || jsonb_build_object('campo', 'pension_compensatoria', 'mensaje', 'La pensión compensatoria es un importe, sin negativos.'); end if;
      t := nullif(v_irpf ->> 'anualidades_alimentos', ''); v_alim := public._lab_num_finito(t);
      if t is not null and (v_alim is null or v_alim < 0) then v_faltan := v_faltan || jsonb_build_object('campo', 'anualidades_alimentos', 'mensaje', 'Las anualidades por alimentos son un importe, sin negativos.'); end if;
      t := nullif(v_irpf ->> 'tipo_voluntario_pct', ''); v_vol := public._lab_num_finito(t);
      if t is not null and (v_vol is null or v_vol < 0 or v_vol > 100) then v_faltan := v_faltan || jsonb_build_object('campo', 'tipo_voluntario_pct', 'mensaje', 'El tipo voluntario está entre 0 y 100.'); end if;
      t := nullif(v_irpf ->> 'movilidad_geografica', '');
      if t is not null and t not in ('true', 'false') then v_faltan := v_faltan || jsonb_build_object('campo', 'movilidad_geografica', 'mensaje', 'La movilidad geográfica es sí o no.'); else v_mov := t::boolean; end if;
      t := nullif(v_irpf ->> 'prestamo_vivienda', '');
      if t is not null and t not in ('true', 'false') then v_faltan := v_faltan || jsonb_build_object('campo', 'prestamo_vivienda', 'mensaje', 'El préstamo de vivienda es sí o no.'); else v_prest := t::boolean; end if;
      if v_irpf ? 'hijos' and jsonb_typeof(v_irpf -> 'hijos') not in ('array', 'null') then v_faltan := v_faltan || jsonb_build_object('campo', 'hijos', 'mensaje', 'Los hijos son una lista.'); end if;
      if v_irpf ? 'ascendientes' and jsonb_typeof(v_irpf -> 'ascendientes') not in ('array', 'null') then v_faltan := v_faltan || jsonb_build_object('campo', 'ascendientes', 'mensaje', 'Los ascendientes son una lista.'); end if;
      v_nifc := nullif(upper(regexp_replace(coalesce(v_irpf ->> 'nif_conyuge', ''), '[^0-9A-Za-z]', '', 'g')), '');
      if v_nifc is not null and not public._lab_nif_valido(v_nifc) then
        v_avisos := v_avisos || jsonb_build_object('codigo', 'nif_conyuge_malo', 'texto', 'El NIF del cónyuge no es válido y no se ha guardado.'); v_nifc := null;
      end if;
    else v_irpf := null; end if;
  else v_irpf := null; end if;

  if jsonb_array_length(v_faltan) > 0 then
    return jsonb_build_object('ok', false, 'faltan', v_faltan);
  end if;

  -- Opcionales con comprobación: no paran, avisan y no se guardan si están mal
  v_iban := nullif(upper(regexp_replace(coalesce(d ->> 'iban', ''), '\s', '', 'g')), '');
  if v_iban is not null and not public._lab_iban_valido(v_iban) then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'iban_malo', 'texto', 'El IBAN no es válido y no se ha guardado.'); v_iban := null;
  end if;
  v_naf := nullif(regexp_replace(coalesce(d ->> 'naf', ''), '\D', '', 'g'), '');
  if v_naf is not null and length(v_naf) <> 12 then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'naf_malo', 'texto', 'El número de afiliación debería tener 12 cifras (se guarda tal cual).');
  end if;
  if v_nac is not null and v_alta - v_nac < 16 * 365 then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'menor_16', 'texto', 'Tiene menos de 16 años el día del alta.');
  end if;
  if v_vigente is false then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'clave_no_vigente', 'texto', 'Esa clave de contrato ya no está vigente.');
  end if;

  -- Una sola alta a la vez por cuenta, empresa y NIF
  perform pg_advisory_xact_lock(hashtextextended(v_acc::text || v_emp::text || v_nif, 0));

  -- Repetidos: mismo NIF y misma empresa
  select * into v_exist from public.employees e
   where e.account_id = v_acc and e.company_id = v_emp and regexp_replace(upper(coalesce(e.dni, '')), '[^0-9A-Z]', '', 'g') = v_nif
   order by e.active desc, e.created_at limit 1;
  if found then
    if v_exist.active then
      return jsonb_build_object('ok', false, 'repetido', true, 'employee_id', v_exist.id, 'nombre', v_exist.name,
                                'mensaje', v_exist.name || ' ya está de alta en esta empresa.');
    end if;
    select greatest(max(k.fecha_baja), v_exist.end_date) into v_ultima_baja from public.lab_contrato k where k.employee_id = v_exist.id;
    v_ultima_baja := greatest(v_ultima_baja, v_exist.end_date);
    if coalesce(d ->> 'reingreso', '') <> 'true' then
      return jsonb_build_object('ok', false, 'reingreso_posible', true, 'employee_id', v_exist.id, 'nombre', v_exist.name, 'fecha_baja', v_ultima_baja,
                                'mensaje', v_exist.name || ' está de baja en esta empresa. Se puede abrir un contrato nuevo en su misma ficha.');
    end if;
    if v_ultima_baja is not null and v_alta <= v_ultima_baja then
      return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'fecha_alta',
        'mensaje', 'El reingreso tiene que ser después de la baja anterior (' || to_char(v_ultima_baja, 'DD/MM/YYYY') || ').')));
    end if;
    v_reingreso := true;
  end if;

  -- Número del contrato: el siguiente
  if v_reingreso then
    select coalesce(max(case when k.numero ~ '^[0-9]{1,15}$' then k.numero::numeric end), 0) + 1 into v_n from public.lab_contrato k where k.employee_id = v_exist.id;
  else v_n := 1; end if;
  v_numero := v_n::text;

  -- La persona
  if v_reingreso then
    v_employee := v_exist.id;
    v_antes := jsonb_build_object('active', v_exist.active, 'start_date', v_exist.start_date, 'end_date', v_exist.end_date, 'termination_type', v_exist.termination_type,
                                  'termination_reason', v_exist.termination_reason, 'termination_communicated_to_gestoria', v_exist.termination_communicated_to_gestoria);
    -- Lo anterior se cierra: el contrato abierto, su condición y los conceptos vigentes (que no se sumen al salario nuevo).
    update public.lab_contrato set fecha_baja = coalesce(v_exist.end_date, v_alta - 1), updated_at = now() where employee_id = v_employee and fecha_baja is null;
    get diagnostics v_cerrados = row_count;
    update public.lab_contrato_condicion c set vigente_hasta = coalesce(v_exist.end_date, v_alta - 1)
     where c.vigente_hasta is null and c.contrato_id in (select k.id from public.lab_contrato k where k.employee_id = v_employee and k.fecha_baja is not null);
    update public.lab_persona_concepto set vigente_hasta = v_alta - 1 where employee_id = v_employee and vigente_hasta is null and vigente_desde <= v_alta - 1;
    update public.employees set active = true, start_date = v_alta, end_date = null, termination_type = null, termination_reason = null,
           termination_communicated_to_gestoria = false, name = v_nombre,
           phone = coalesce(nullif(d ->> 'telefono', ''), phone), email = coalesce(nullif(d ->> 'correo', ''), email), birth_date = coalesce(v_nac, birth_date),
           location_id = coalesce(v_centro, location_id), trial_period_days = v_prueba,
           weekly_hours = coalesce(v_horas, weekly_hours), contracted_hours_week = coalesce(v_horas, contracted_hours_week), updated_at = now()
     where id = v_employee;
  else
    insert into public.employees (account_id, company_id, location_id, name, dni, birth_date, phone, email, position, active, start_date, end_date,
                                  weekly_hours, contracted_hours_week, trial_period_days)
    values (v_acc, v_emp, v_centro, v_nombre, v_nif, v_nac, coalesce(d ->> 'telefono', ''), coalesce(d ->> 'correo', ''), coalesce(d #>> '{condicion,puesto}', ''),
            true, v_alta, null, v_horas, v_horas, v_prueba)
    returning id into v_employee;
  end if;
  -- Lo privado de la persona: en un reingreso solo se pisa lo que viene relleno.
  insert into public.lab_persona (employee_id, account_id, naf, iban, nacionalidad, sexo, nivel_formativo, domicilio, cp, poblacion, provincia, discapacidad)
  values (v_employee, v_acc, v_naf, v_iban, nullif(d ->> 'nacionalidad', ''), nullif(d ->> 'sexo', ''), nullif(d ->> 'nivel_formativo', ''),
          nullif(d ->> 'domicilio', ''), nullif(d ->> 'cp', ''), nullif(d ->> 'poblacion', ''), nullif(d ->> 'provincia', ''), nullif(d ->> 'discapacidad', ''))
  on conflict (employee_id) do update set
    naf = coalesce(excluded.naf, lab_persona.naf), iban = coalesce(excluded.iban, lab_persona.iban), nacionalidad = coalesce(excluded.nacionalidad, lab_persona.nacionalidad),
    sexo = coalesce(excluded.sexo, lab_persona.sexo), nivel_formativo = coalesce(excluded.nivel_formativo, lab_persona.nivel_formativo),
    domicilio = coalesce(excluded.domicilio, lab_persona.domicilio), cp = coalesce(excluded.cp, lab_persona.cp), poblacion = coalesce(excluded.poblacion, lab_persona.poblacion),
    provincia = coalesce(excluded.provincia, lab_persona.provincia), discapacidad = coalesce(excluded.discapacidad, lab_persona.discapacidad), updated_at = now();

  -- El contrato y su primera condición, vigente desde el alta
  insert into public.lab_contrato (account_id, employee_id, numero, clave, descripcion, fecha_alta, fecha_fin_prevista, periodo_prueba_dias, antiguedad_reconocida, origen)
  values (v_acc, v_employee, v_numero, v_clave, coalesce(nullif(d #>> '{contrato,descripcion}', ''), v_texto), v_alta, v_fin, v_prueba, coalesce(v_ant, v_alta), 'sumied')
  returning id into v_contrato;
  insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, cno, categoria, puesto, convenio_codigo, location_id,
                                             cuenta_cotizacion, jornada, coef_parcial, horas_semana, motivo)
  values (v_acc, v_contrato, v_alta, nullif(d #>> '{condicion,grupo_cotizacion}', ''), nullif(d #>> '{condicion,cno}', ''), nullif(d #>> '{condicion,categoria}', ''),
          nullif(d #>> '{condicion,puesto}', ''), nullif(d #>> '{condicion,convenio_codigo}', ''), v_centro, nullif(d #>> '{condicion,cuenta_cotizacion}', ''),
          v_jornada, v_coef, v_horas, case when v_reingreso then 'Reingreso' else 'Alta' end)
  returning id into v_cond;

  -- El salario pactado
  if v_sal is not null then
    insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde)
    values (v_acc, v_employee, v_contrato, coalesce(nullif(d #>> '{salario,concepto_codigo}', ''), 'SALARIO_BASE'),
            coalesce(nullif(d #>> '{salario,concepto_nombre}', ''), 'Salario base'), v_sal, v_per, 'pactado', v_alta);
  end if;

  -- El 145, si viene
  if v_irpf is not null then
    insert into public.lab_modelo_145 (account_id, employee_id, efecto_desde, situacion_familiar, nif_conyuge, discapacidad, movilidad_geografica, hijos, ascendientes,
                                       pension_compensatoria, anualidades_alimentos, prestamo_vivienda, tipo_voluntario_pct)
    values (v_acc, v_employee, v_alta, v_sf, v_nifc, nullif(v_irpf ->> 'discapacidad', ''), v_mov,
            case when jsonb_typeof(v_irpf -> 'hijos') = 'array' then v_irpf -> 'hijos' else '[]'::jsonb end,
            case when jsonb_typeof(v_irpf -> 'ascendientes') = 'array' then v_irpf -> 'ascendientes' else '[]'::jsonb end,
            v_pension, v_alim, v_prest, v_vol);
  end if;

  -- ═══ Avisos (avisan, no paran). Los límites salen de lab_regla, con la fecha del alta. ═══
  v_formativo := case when coalesce(v_texto, '') ilike '%ALTERNANCIA%' then 'alternancia' when coalesce(v_texto, '') ilike '%PRÁCTICAS%' then 'practica' end;
  v_produccion := coalesce(v_texto, '') ilike '%CIRCUNSTANCIAS DE LA PRODUCCIÓN%';
  v_parcial_clave := coalesce(v_texto, '') ilike '%TIEMPO PARCIAL%';
  v_completo_clave := coalesce(v_texto, '') ilike '%TIEMPO COMPLETO%';
  if v_parcial_clave and v_jornada = 'completa' then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'clave_parcial', 'texto', 'La clave de contrato es de jornada parcial y la jornada es completa.');
  elsif v_completo_clave and v_jornada = 'parcial' then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'clave_completa', 'texto', 'La clave de contrato es de jornada completa y la jornada es parcial.');
  end if;
  if v_alta > v_hoy then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'alta_futura', 'texto', 'Empieza el ' || to_char(v_alta, 'DD/MM/YYYY') || '.');
  end if;
  v_max := public._lab_regla_valor('alta_ss_anticipacion_max_dias', '{}', v_alta);
  if v_max is not null and v_alta - v_hoy > v_max then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'ss_demasiado_pronto', 'texto',
      'La Seguridad Social solo admite el alta como pronto ' || v_max::int || ' días antes de empezar: no se puede comunicar todavía.');
  elsif v_alta <= v_hoy then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'ss_ya_empezo', 'texto', 'El alta en la Seguridad Social se hace antes de empezar a trabajar: comprueba que está hecha.');
  end if;
  v_max := public._lab_regla_valor('sepe_comunicacion_dias_habiles', '{}', v_alta);
  if v_max is not null then
    v_lim := v_alta; v_n := 0;
    while v_n < v_max loop v_lim := v_lim + 1; if extract(isodow from v_lim) < 6 then v_n := v_n + 1; end if; end loop;
    if v_lim < v_hoy then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'sepe_vencido', 'texto',
        'Han pasado más de ' || v_max::int || ' días hábiles desde el alta (sin contar festivos): el contrato ya debería estar comunicado al SEPE.');
    end if;
  end if;
  if not v_indef and v_fin is null and v_formativo is null then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'temporal_sin_fin', 'texto', 'Es un contrato temporal y no tiene fecha de fin prevista.');
  end if;
  -- Con la fecha de fin incluida: 6 meses desde el 1 de febrero acaban el 31 de julio.
  if v_fin is not null and v_produccion then
    v_max := public._lab_regla_valor('temporal_produccion_max_meses', '{}', v_alta);
    v_dias := public._lab_regla_valor('temporal_produccion_max_meses', '{"convenio_sectorial": true}', v_alta);
    if v_max is not null and v_fin >= (v_alta + (v_max::int || ' months')::interval)::date then
      if v_dias is not null and v_fin >= (v_alta + (v_dias || ' months')::interval)::date then
        v_avisos := v_avisos || jsonb_build_object('codigo', 'produccion_excede', 'texto',
          'Un contrato por circunstancias de la producción no puede pasar de ' || v_dias || ' meses, ni con convenio sectorial.');
      else
        v_avisos := v_avisos || jsonb_build_object('codigo', 'produccion_6_meses', 'texto',
          'Pasa de ' || v_max::int || ' meses: solo vale si el convenio del sector lo amplía hasta ' || coalesce(v_dias::text, 'más') || '.');
      end if;
    end if;
  end if;
  if v_formativo is not null then
    if v_fin is null then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'formativo_sin_fin', 'texto', 'Un contrato formativo necesita fecha de fin.');
    else
      v_max := public._lab_regla_valor('formativo_min_meses', jsonb_build_object('modalidad', v_formativo), v_alta);
      if v_max is not null and v_fin + 1 < (v_alta + (v_max::int || ' months')::interval)::date then
        v_avisos := v_avisos || jsonb_build_object('codigo', 'formativo_corto', 'texto', 'Un contrato formativo (' || v_formativo || ') dura como mínimo ' || v_max::int || ' meses.');
      end if;
      v_max := public._lab_regla_valor('formativo_max_meses', jsonb_build_object('modalidad', v_formativo), v_alta);
      if v_max is not null and v_fin >= (v_alta + (v_max::int || ' months')::interval)::date then
        v_avisos := v_avisos || jsonb_build_object('codigo', 'formativo_largo', 'texto', 'Un contrato formativo (' || v_formativo || ') dura como máximo ' || v_max::int || ' meses.');
      end if;
    end if;
  end if;
  -- Prueba (en días: un mes son 30,4375)
  if v_prueba is not null and v_prueba > 0 then
    v_tit := coalesce(d #>> '{condicion,grupo_cotizacion}', '') in ('1', '2');
    v_dias := null; v_max := null; v_rdl := false;
    if not v_indef and v_fin is not null then
      v_max := public._lab_regla_valor('prueba_temporal_max_meses', '{"duracion_min_meses": 6}', v_alta);
      if v_max is not null then
        v_rdl := true; v_largo := v_fin + 1 >= (v_alta + interval '6 months')::date;
        if v_largo then
          v_dias := round(v_max * 30.4375)::int;
        else
          -- La proporción exacta de la norma está sin interpretar: se propone la sexta parte de la duración y se avisa.
          v_dias := floor((v_fin - v_alta + 1) / 6.0);
          if v_prueba > v_dias then
            v_avisos := v_avisos || jsonb_build_object('codigo', 'prueba_temporal_proporcion', 'texto',
              'En un temporal de menos de 6 meses la prueba es proporcional (como mucho 1 mes por cada 6). Se propone ' || v_dias || ' días como máximo; la proporción exacta está sin interpretar.');
          end if;
          v_dias := null;
        end if;
      end if;
    end if;
    if not v_rdl then
      v_max := public._lab_regla_valor('prueba_max_meses', jsonb_build_object('titulado', v_tit), v_alta);
      if v_max is not null then v_dias := round(v_max * 30.4375)::int; end if;
    end if;
    if v_dias is not null and v_prueba > v_dias then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'prueba_excede', 'texto',
        'La prueba de ' || v_prueba || ' días pasa del máximo de ' || v_max::int || ' ' || case when v_max = 1 then 'mes' else 'meses' end
        || case when not v_tit and not v_rdl then ' (3 en empresas de menos de 25 trabajadores)' else '' end || '.');
    end if;
  end if;

  -- El historial
  v_resumen := jsonb_build_object('empleado', v_employee, 'contrato', v_contrato, 'condicion', v_cond, 'numero', v_numero, 'clave', v_clave,
                                  'fecha_alta', v_alta, 'fecha_fin', v_fin, 'jornada', v_jornada, 'reingreso', v_reingreso, 'contratos_cerrados', v_cerrados);
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (v_acc, v_employee, 'lab_contrato', v_contrato, case when v_reingreso then 'reingreso' else 'alta' end, v_antes, v_resumen, v_alta,
          case when v_reingreso then 'Reingreso en la misma ficha (contrato ' || v_numero || ')' else 'Alta desde Sumied' end, auth.uid());

  return jsonb_build_object('ok', true, 'employee_id', v_employee, 'contrato_id', v_contrato, 'numero', v_numero, 'reingreso', v_reingreso,
                            'avisos', v_avisos, 'falta', public._lab_alta_falta_de(v_employee));
end $$;
comment on function public.lab_alta_guardar(jsonb) is 'ALT1a (27/12/2026). Guarda un alta entera en una transacción (ficha, persona, contrato, primera condición, salario, 145, historial). Un reingreso abre contrato nuevo en la misma ficha y cierra lo anterior. No crea usuario, PIN, perfil ni cursos. Solo cuentas con marca.';

-- ═════════════════════════ 5 · Permisos ═════════════════════════
revoke all on function public._lab_regla_sin_solape(), public._lab_regla_valor(text, jsonb, date), public._lab_fecha_iso(text), public._lab_num_finito(text), public._lab_alta_falta_de(uuid), public._lab_alta_puede(uuid, int) from public, anon, authenticated;
revoke all on function public.lab_regla_en(date), public._lab_nif_valido(text), public.lab_alta_falta(uuid), public.lab_alta_guardar(jsonb) from public, anon;
grant execute on function public.lab_regla_en(date), public._lab_nif_valido(text), public.lab_alta_falta(uuid), public.lab_alta_guardar(jsonb) to authenticated, service_role;
grant execute on function public._lab_regla_valor(text, jsonb, date), public._lab_fecha_iso(text), public._lab_num_finito(text), public._lab_alta_falta_de(uuid), public._lab_alta_puede(uuid, int) to service_role;
