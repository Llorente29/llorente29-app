-- cambia: lab_alta_guardar · prueba: supabase/staging/sql/20261227_alt1c_datos_de_cegid_prueba.sql
-- cambia: lab_poner_categoria · prueba: supabase/staging/sql/20261227_alt1c_datos_de_cegid_prueba.sql
-- 20261227T1600_f8k2xg_alt1c_datos_de_cegid.sql
-- ALT1c (base) · Dónde guardar lo que Cegid sí tiene y el alta enseñaba como «Todavía no» (Julio 27/12: «como mínimo lo mismo que Cegid»).
--   · AÑADE columnas que admiten nulos a lab_persona, lab_contrato, lab_contrato_condicion y lab_modelo_145. No toca ninguna fila.
--     Lo que ya tenía sitio se reutiliza: código de trabajador = lab_persona.codigo_cegid; foto = employees.photo; bonificaciones =
--     lab_contrato_condicion.bonificaciones; conceptos = lab_persona_concepto.
--   · AÑADE _lab_alta_extra_faltan (comprueba lo nuevo) y _lab_alta_ampliar (lo guarda). Internas, sin permisos para nadie.
--   · REEMPLAZA con la misma firma lab_alta_guardar (ALT1b): solo llama a esas dos. Y lab_poner_categoria: al abrir una condición nueva copia
--     TODAS las columnas (copiaba una lista fija y perdía las pagas).
--   Los permisos son los de cada tabla (current_user_ve_laboral y empresa); no cambian.
-- Vuelta atrás: supabase/vuelta-atras/20261227T1600_f8k2xg_alt1c_datos_de_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public.lab_alta_guardar(jsonb)') is null then raise exception 'ALT1c necesita antes la ALT1b.'; end if;
end $$;
select public._respaldar_funcion('public.lab_alta_guardar(jsonb)', '20261227T1600_f8k2xg_alt1c_datos_de_cegid');
select public._respaldar_funcion('public.lab_poner_categoria(uuid,text,text)', '20261227T1600_f8k2xg_alt1c_datos_de_cegid');

-- ═════════════════════════ 1 · Columnas (todas admiten nulos) ═════════════════════════
alter table public.lab_persona
  add column if not exists tipo_via text,
  add column if not exists via_numero text,
  add column if not exists via_escalera text,
  add column if not exists via_piso text,
  add column if not exists via_puerta text,
  add column if not exists municipio_codigo text,
  add column if not exists nombre_pila text,
  add column if not exists apellido1 text,
  add column if not exists apellido2 text,
  add column if not exists documento_tipo text check (documento_tipo is null or documento_tipo in ('nif', 'nie', 'pasaporte')),
  add column if not exists no_residente boolean,
  add column if not exists telefono_fijo text,
  add column if not exists estado_civil text check (estado_civil is null or estado_civil in ('soltero', 'casado', 'separado', 'viudo')),
  add column if not exists estudios text,
  add column if not exists profesion text,
  add column if not exists autonomo boolean,
  add column if not exists iban2 text,
  add column if not exists iban3 text,
  add column if not exists iban_fijo_principal numeric check (iban_fijo_principal is null or iban_fijo_principal >= 0),
  add column if not exists cuenta_contable text;
alter table public.lab_contrato
  add column if not exists oficina_empleo text,
  add column if not exists sepe_emitido_el date,
  add column if not exists sepe_presentado_el date,
  add column if not exists sepe_identificador text,
  add column if not exists funciones text,
  add column if not exists antiguedad_tope date,
  add column if not exists antiguedad_pct numeric check (antiguedad_pct is null or antiguedad_pct between 0 and 100),
  add column if not exists antiguedad_solo_trabajado boolean;
alter table public.lab_contrato_condicion
  add column if not exists ocupacion_at text check (ocupacion_at is null or ocupacion_at in ('a', 'b', 'd', 'f', 'g', 'h')),
  add column if not exists tipo_contratacion text check (tipo_contratacion is null or tipo_contratacion in ('normal', 'interinidad', 'relevo', 'otra')),
  add column if not exists colectivo text,
  add column if not exists pluriempleo boolean,
  add column if not exists guarda_legal boolean,
  add column if not exists cotizacion_especial boolean,
  add column if not exists hijo_autonomo boolean,
  add column if not exists irpf_min_pct numeric check (irpf_min_pct is null or irpf_min_pct between 0 and 100),
  add column if not exists irpf_max_pct numeric check (irpf_max_pct is null or irpf_max_pct between 0 and 100),
  add column if not exists horario jsonb;
alter table public.lab_modelo_145
  add column if not exists ejercicio smallint check (ejercicio is null or ejercicio between 2000 and 2100),
  add column if not exists ceuta_melilla_palma text check (ceuta_melilla_palma is null or ceuta_melilla_palma in ('ceuta', 'melilla', 'la_palma')),
  add column if not exists rentas_irregulares numeric check (rentas_irregulares is null or rentas_irregulares >= 0),
  add column if not exists otros_gastos numeric check (otros_gastos is null or otros_gastos >= 0),
  add column if not exists prevision_retribucion numeric check (prevision_retribucion is null or prevision_retribucion >= 0);
comment on column public.lab_persona.iban_fijo_principal is 'ALT1c. Importe fijo que va a la cuenta principal (iban); el resto, a iban2 e iban3.';
comment on column public.lab_contrato_condicion.ocupacion_at is 'ALT1c. Ocupación a efectos de accidentes (letra de la tarifa). Nulo = la de la actividad de la empresa. La leerá el motor (NOM2c).';
comment on column public.lab_contrato_condicion.pluriempleo is 'ALT1c. Con pluriempleo, el motor de nómina para (no lo contempla).';
comment on column public.lab_contrato_condicion.horario is 'ALT1c. Horario de cada día, {"1":{"m":["09:00","13:00"],"t":["16:00","20:00"]},…} (1 = lunes).';

-- ═════════════════════════ 2 · Comprobar lo nuevo (antes de guardar nada) ═════════════════════════
create or replace function public._lab_alta_extra_faltan(p_datos jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb); f jsonb := '[]'; t text; x jsonb; k text; v numeric; r record;
begin
  -- Fechas
  for r in select * from (values ('{contrato,sepe_emitido_el}', 'sepe_emitido_el', 'La fecha de emisión'),
                                 ('{contrato,sepe_presentado_el}', 'sepe_presentado_el', 'La fecha de presentación'),
                                 ('{contrato,antiguedad_tope}', 'antiguedad_tope', 'La fecha tope de antigüedad')) v(ruta, campo, que) loop
    t := nullif(btrim(coalesce(d #>> r.ruta::text[], '')), '');
    if t is not null and public._lab_fecha_iso(t) is null then
      f := f || jsonb_build_object('campo', r.campo, 'mensaje', r.que || ' no es una fecha (AAAA-MM-DD).');
    end if;
  end loop;
  -- Porcentajes (0 a 100)
  for r in select * from (values ('{contrato,antiguedad_pct}', 'antiguedad_pct', 'El porcentaje de antigüedad'),
                                 ('{condicion,irpf_min_pct}', 'irpf_min_pct', 'El porcentaje mínimo de IRPF'),
                                 ('{condicion,irpf_max_pct}', 'irpf_max_pct', 'El porcentaje máximo de IRPF')) v(ruta, campo, que) loop
    t := nullif(d #>> r.ruta::text[], ''); v := public._lab_num_finito(t);
    if t is not null and (v is null or v < 0 or v > 100) then
      f := f || jsonb_build_object('campo', r.campo, 'mensaje', r.que || ' está entre 0 y 100.');
    end if;
  end loop;
  if public._lab_num_finito(d #>> '{condicion,irpf_min_pct}') > public._lab_num_finito(d #>> '{condicion,irpf_max_pct}') then
    f := f || jsonb_build_object('campo', 'irpf_max_pct', 'mensaje', 'El máximo de IRPF no puede ser menor que el mínimo.');
  end if;
  -- Importes (sin negativos)
  for r in select * from (values ('{cobro,fijo_principal}', 'fijo_principal', 'El importe fijo'),
                                 ('{irpf,rentas_irregulares}', 'rentas_irregulares', 'Las rentas irregulares'),
                                 ('{irpf,otros_gastos}', 'otros_gastos', 'Los otros gastos'),
                                 ('{irpf,prevision_retribucion}', 'prevision_retribucion', 'La previsión de salario')) v(ruta, campo, que) loop
    t := nullif(d #>> r.ruta::text[], ''); v := public._lab_num_finito(t);
    if t is not null and (v is null or v < 0) then
      f := f || jsonb_build_object('campo', r.campo, 'mensaje', r.que || ' es un importe, sin negativos.');
    end if;
  end loop;
  t := nullif(d #>> '{irpf,ejercicio}', '');
  if t is not null and t !~ '^20[0-9]{2}$' then f := f || jsonb_build_object('campo', 'ejercicio', 'mensaje', 'El año del modelo 145 son cuatro cifras.'); end if;
  -- Listas cerradas
  for r in select * from (values ('{documento_tipo}', 'documento_tipo', 'El tipo de documento', array['nif','nie','pasaporte']),
                                 ('{estado_civil}', 'estado_civil', 'El estado civil', array['soltero','casado','separado','viudo']),
                                 ('{condicion,ocupacion_at}', 'ocupacion_at', 'La ocupación para accidentes', array['a','b','d','f','g','h']),
                                 ('{condicion,tipo_contratacion}', 'tipo_contratacion', 'El tipo de contratación', array['normal','interinidad','relevo','otra']),
                                 ('{irpf,ceuta_melilla_palma}', 'ceuta_melilla_palma', 'Ceuta, Melilla o La Palma', array['ceuta','melilla','la_palma']),
                                 ('{salario,origen}', 'origen', 'El origen del salario', array['pactado','convenio'])) v(ruta, campo, que, valen) loop
    t := nullif(d #>> r.ruta::text[], '');
    if t is not null and not t = any (r.valen) then f := f || jsonb_build_object('campo', r.campo, 'mensaje', r.que || ' no es válido.'); end if;
  end loop;
  -- Sí o no
  for k in select unnest(array['{no_residente}', '{autonomo}', '{contrato,antiguedad_solo_trabajado}', '{condicion,pluriempleo}',
                               '{condicion,guarda_legal}', '{condicion,cotizacion_especial}', '{condicion,hijo_autonomo}']) loop
    t := nullif(d #>> k::text[], '');
    if t is not null and t not in ('true', 'false') then
      f := f || jsonb_build_object('campo', regexp_replace(k, '^\{(.*,)?|\}$', '', 'g'), 'mensaje', 'Ese dato es sí o no.');
    end if;
  end loop;
  t := nullif(d #>> '{condicion,colectivo}', '');
  if t is not null and not exists (select 1 from public.lab_catalogo c where c.catalogo = 'colectivo_trabajador' and c.codigo = t) then
    f := f || jsonb_build_object('campo', 'colectivo', 'mensaje', 'Ese colectivo no está en el catálogo.');
  end if;
  -- Bonificaciones: lista de {texto, desde}
  x := d #> '{condicion,bonificaciones}';
  if x is not null and jsonb_typeof(x) <> 'null' then
    if jsonb_typeof(x) <> 'array' or jsonb_array_length(case when jsonb_typeof(x) = 'array' then x else '[]' end) > 20
       or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(x) = 'array' then x else '[]' end) b
        where jsonb_typeof(b) <> 'object' or nullif(btrim(coalesce(b ->> 'texto', '')), '') is null
           or (nullif(btrim(b ->> 'desde'), '') is not null and public._lab_fecha_iso(btrim(b ->> 'desde')) is null)) then
      f := f || jsonb_build_object('campo', 'bonificaciones', 'mensaje', 'Cada bonificación necesita su nombre y, si se pone, una fecha válida.');
    end if;
  end if;
  -- Otros conceptos: {codigo?, nombre, importe, periodicidad}
  x := d -> 'conceptos';
  if x is not null and jsonb_typeof(x) <> 'null' then
    if jsonb_typeof(x) <> 'array' or jsonb_array_length(case when jsonb_typeof(x) = 'array' then x else '[]' end) > 40
       or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(x) = 'array' then x else '[]' end) c
        where jsonb_typeof(c) <> 'object' or nullif(btrim(coalesce(c ->> 'nombre', '')), '') is null
           or coalesce(public._lab_num_finito(c ->> 'importe'), -1) < 0 or coalesce(c ->> 'periodicidad', 'mes') not in ('mes', 'paga')) then
      f := f || jsonb_build_object('campo', 'conceptos', 'mensaje', 'Cada concepto necesita nombre, importe (sin negativos) y si es al mes o por paga.');
    end if;
  end if;
  if jsonb_typeof(x) = 'array' and exists (select 1 from jsonb_array_elements(x) c where nullif(btrim(c ->> 'codigo'), '') is not null
        group by btrim(c ->> 'codigo') having count(*) > 1 or btrim(c ->> 'codigo') = coalesce(nullif(d #>> '{salario,concepto_codigo}', ''), 'SALARIO_BASE')) then
    f := f || jsonb_build_object('campo', 'conceptos', 'mensaje', 'Hay un concepto repetido (o el del salario base).');
  end if;
  -- Horario: {"1".."7": {"m":[de,a], "t":[de,a]}}, con horas HH:MM distintas (un turno puede pasar de medianoche)
  x := d #> '{condicion,horario}';
  if x is not null and jsonb_typeof(x) <> 'null' then
    if jsonb_typeof(x) <> 'object' or exists (
         select 1 from jsonb_each(case when jsonb_typeof(x) = 'object' then x else '{}' end) dia
          where dia.key !~ '^[1-7]$' or jsonb_typeof(dia.value) <> 'object'
             or exists (select 1 from jsonb_each(case when jsonb_typeof(dia.value) = 'object' then dia.value else '{}' end) tr
                         where tr.key not in ('m', 't') or jsonb_typeof(tr.value) <> 'array'
                            or jsonb_array_length(case when jsonb_typeof(tr.value) = 'array' then tr.value else '[]' end) <> 2
                            or coalesce(tr.value ->> 0, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                            or coalesce(tr.value ->> 1, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                            or tr.value ->> 0 = tr.value ->> 1)) then
      f := f || jsonb_build_object('campo', 'horario', 'mensaje', 'El horario tiene horas mal escritas (HH:MM, con principio y final).');
    end if;
  end if;
  -- Foto: una imagen ya reducida
  t := nullif(d ->> 'foto', '');
  if t is not null and (t !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' or length(t) > 400000) then
    f := f || jsonb_build_object('campo', 'foto', 'mensaje', 'La foto no es una imagen o pesa demasiado.');
  end if;
  return f;
end $$;

-- ═════════════════════════ 3 · Guardar lo nuevo (la llama lab_alta_guardar, en su misma transacción) ═════════════════════════
create or replace function public._lab_alta_ampliar(p_account uuid, p_employee uuid, p_contrato uuid, p_condicion uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb); v_avisos jsonb := '[]'; v_iban2 text; v_iban3 text; v_alta date; v_hay_145 int;
  c jsonb; n int := 0; v_antes public.lab_persona; v_via boolean; v_partes boolean; v_cod text; r record;
  txt constant text := 'El IBAN de la %s cuenta no es válido y no se ha guardado.';
begin
  select fecha_alta into v_alta from public.lab_contrato where id = p_contrato;
  select * into v_antes from public.lab_persona where employee_id = p_employee;
  -- La dirección y los apellidos van en bloque: si llega algo, se escriben todos (nada de la escalera antigua con la calle nueva).
  v_via := nullif(btrim(coalesce(d ->> 'domicilio', '')), '') is not null or exists (select 1 from jsonb_each_text(case when jsonb_typeof(d -> 'via') = 'object' then d -> 'via' else '{}' end) x where btrim(coalesce(x.value, '')) <> '');
  v_partes := btrim(coalesce(d ->> 'nombre_pila', '') || coalesce(d ->> 'apellido1', '') || coalesce(d ->> 'apellido2', '')) <> '';
  -- El código de Cegid que ya tenía no se cambia solo (la ficha busca con él sus nóminas): se avisa.
  v_cod := nullif(btrim(d ->> 'codigo_trabajador'), '');
  if v_cod is not null and v_antes.codigo_cegid is not null and v_antes.codigo_cegid <> v_cod then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'codigo_distinto', 'texto', 'Ya tenía el código de trabajador ' || v_antes.codigo_cegid || ' y se conserva.');
    v_cod := null;
  end if;
  v_iban2 := nullif(upper(regexp_replace(coalesce(d #>> '{cobro,iban2}', ''), '\s', '', 'g')), '');
  v_iban3 := nullif(upper(regexp_replace(coalesce(d #>> '{cobro,iban3}', ''), '\s', '', 'g')), '');
  if v_iban2 is not null and not public._lab_iban_valido(v_iban2) then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'iban2_malo', 'texto', format(txt, 'segunda')); v_iban2 := null;
  end if;
  if v_iban3 is not null and not public._lab_iban_valido(v_iban3) then
    v_avisos := v_avisos || jsonb_build_object('codigo', 'iban3_malo', 'texto', format(txt, 'tercera')); v_iban3 := null;
  end if;

  -- La persona: en un reingreso solo se pisa lo que viene relleno.
  update public.lab_persona p set
    tipo_via = case when v_via then nullif(btrim(d #>> '{via,tipo}'), '') else p.tipo_via end,
    via_numero = case when v_via then nullif(btrim(d #>> '{via,numero}'), '') else p.via_numero end,
    via_escalera = case when v_via then nullif(btrim(d #>> '{via,escalera}'), '') else p.via_escalera end,
    via_piso = case when v_via then nullif(btrim(d #>> '{via,piso}'), '') else p.via_piso end,
    via_puerta = case when v_via then nullif(btrim(d #>> '{via,puerta}'), '') else p.via_puerta end,
    municipio_codigo = case when v_via then nullif(btrim(d #>> '{via,municipio}'), '') else p.municipio_codigo end,
    nombre_pila = case when v_partes then nullif(btrim(d ->> 'nombre_pila'), '') else p.nombre_pila end,
    apellido1 = case when v_partes then nullif(btrim(d ->> 'apellido1'), '') else p.apellido1 end,
    apellido2 = case when v_partes then nullif(btrim(d ->> 'apellido2'), '') else p.apellido2 end,
    documento_tipo = coalesce(nullif(d ->> 'documento_tipo', ''), p.documento_tipo),
    no_residente = coalesce(nullif(d ->> 'no_residente', '')::boolean, p.no_residente),
    telefono_fijo = coalesce(nullif(btrim(d ->> 'telefono_fijo'), ''), p.telefono_fijo),
    estado_civil = coalesce(nullif(d ->> 'estado_civil', ''), p.estado_civil),
    estudios = coalesce(nullif(btrim(d ->> 'estudios'), ''), p.estudios),
    profesion = coalesce(nullif(btrim(d ->> 'profesion'), ''), p.profesion),
    autonomo = coalesce(nullif(d ->> 'autonomo', '')::boolean, p.autonomo),
    codigo_cegid = coalesce(v_cod, p.codigo_cegid),
    iban2 = coalesce(v_iban2, p.iban2),
    iban3 = coalesce(v_iban3, p.iban3),
    iban_fijo_principal = coalesce(public._lab_num_finito(d #>> '{cobro,fijo_principal}'), p.iban_fijo_principal),
    cuenta_contable = coalesce(nullif(btrim(d #>> '{cobro,cuenta_contable}'), ''), p.cuenta_contable),
    updated_at = now()
  where p.employee_id = p_employee;

  -- Lo que se cambia de una cuenta queda en el historial.
  for r in select x.campo, x.antes, x.despues from public.lab_persona p, lateral (values
             ('iban2', to_jsonb(v_antes.iban2), to_jsonb(p.iban2)), ('iban3', to_jsonb(v_antes.iban3), to_jsonb(p.iban3)),
             ('iban_fijo_principal', to_jsonb(v_antes.iban_fijo_principal), to_jsonb(p.iban_fijo_principal))) x(campo, antes, despues)
            where p.employee_id = p_employee and x.antes is not null and x.antes <> 'null' and x.antes is distinct from x.despues loop
    insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
    values (p_account, p_employee, 'lab_persona', p_employee, r.campo, r.antes, r.despues, v_alta, 'Alta desde Sumied', auth.uid());
  end loop;

  if nullif(d ->> 'foto', '') is not null then
    update public.employees set photo = d ->> 'foto', updated_at = now() where id = p_employee;
  end if;

  update public.lab_contrato set
    oficina_empleo = nullif(btrim(d #>> '{contrato,oficina_empleo}'), ''),
    sepe_emitido_el = public._lab_fecha_iso(btrim(d #>> '{contrato,sepe_emitido_el}')),
    sepe_presentado_el = public._lab_fecha_iso(btrim(d #>> '{contrato,sepe_presentado_el}')),
    sepe_identificador = nullif(btrim(d #>> '{contrato,sepe_identificador}'), ''),
    funciones = nullif(btrim(d #>> '{contrato,funciones}'), ''),
    antiguedad_tope = public._lab_fecha_iso(btrim(d #>> '{contrato,antiguedad_tope}')),
    antiguedad_pct = public._lab_num_finito(d #>> '{contrato,antiguedad_pct}'),
    antiguedad_solo_trabajado = nullif(d #>> '{contrato,antiguedad_solo_trabajado}', '')::boolean
  where id = p_contrato;

  update public.lab_contrato_condicion set
    ocupacion_at = nullif(d #>> '{condicion,ocupacion_at}', ''),
    tipo_contratacion = nullif(d #>> '{condicion,tipo_contratacion}', ''),
    colectivo = nullif(d #>> '{condicion,colectivo}', ''),
    pluriempleo = nullif(d #>> '{condicion,pluriempleo}', '')::boolean,
    guarda_legal = nullif(d #>> '{condicion,guarda_legal}', '')::boolean,
    cotizacion_especial = nullif(d #>> '{condicion,cotizacion_especial}', '')::boolean,
    hijo_autonomo = nullif(d #>> '{condicion,hijo_autonomo}', '')::boolean,
    irpf_min_pct = public._lab_num_finito(d #>> '{condicion,irpf_min_pct}'),
    irpf_max_pct = public._lab_num_finito(d #>> '{condicion,irpf_max_pct}'),
    horario = case when jsonb_typeof(d #> '{condicion,horario}') = 'object' and d #> '{condicion,horario}' <> '{}'::jsonb then d #> '{condicion,horario}' end,
    bonificaciones = case when jsonb_typeof(d #> '{condicion,bonificaciones}') = 'array'
      then coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('texto', btrim(b ->> 'texto'), 'desde', nullif(btrim(b ->> 'desde'), '')))) from jsonb_array_elements(d #> '{condicion,bonificaciones}') b), '[]')
      else bonificaciones end
  where id = p_condicion;

  -- El salario pactado puede venir del convenio; y los demás conceptos de esta persona.
  if d #>> '{salario,origen}' = 'convenio' then
    update public.lab_persona_concepto set origen = 'convenio' where contrato_id = p_contrato and vigente_desde = v_alta;
  end if;
  if jsonb_typeof(d -> 'conceptos') = 'array' then
    for c in select * from jsonb_array_elements(d -> 'conceptos') loop
      n := n + 1;
      insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde)
      values (p_account, p_employee, p_contrato, coalesce(nullif(btrim(c ->> 'codigo'), ''), 'PACTADO_' || n), btrim(c ->> 'nombre'),
              public._lab_num_finito(c ->> 'importe'), coalesce(c ->> 'periodicidad', 'mes'), 'pactado', v_alta);
    end loop;
  end if;

  -- El 145 lo acaba de escribir lab_alta_guardar (misma transacción: created_at = now()).
  update public.lab_modelo_145 set
    ejercicio = nullif(d #>> '{irpf,ejercicio}', '')::smallint,
    ceuta_melilla_palma = nullif(d #>> '{irpf,ceuta_melilla_palma}', ''),
    rentas_irregulares = public._lab_num_finito(d #>> '{irpf,rentas_irregulares}'),
    otros_gastos = public._lab_num_finito(d #>> '{irpf,otros_gastos}'),
    prevision_retribucion = public._lab_num_finito(d #>> '{irpf,prevision_retribucion}')
  where employee_id = p_employee and created_at = now() and efecto_desde = v_alta;
  return v_avisos;
end $$;

-- ═════════════════════════ 4 · El alta (ALT1b más las dos llamadas) y la categoría ═════════════════════════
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
  v_resumen jsonb; v_rdl boolean; v_pagas int; v_prorr boolean; v_motivo text;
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
  -- ALT1b: pagas al año (12 a 16; 12 = todo repartido en el mes) y si van prorrateadas; motivo del temporal por producción
  t := nullif(btrim(coalesce(d #>> '{condicion,pagas}', '')), '');
  if t is not null and t !~ '^(1[2-6])$' then v_faltan := v_faltan || jsonb_build_object('campo', 'pagas', 'mensaje', 'Las pagas al año son un número entre 12 y 16.');
  else v_pagas := t::int; end if;
  t := nullif(btrim(coalesce(d #>> '{condicion,pagas_prorrateadas}', '')), '');
  if t is not null and t not in ('true', 'false') then v_faltan := v_faltan || jsonb_build_object('campo', 'pagas_prorrateadas', 'mensaje', 'Las pagas están prorrateadas o no.');
  else v_prorr := t::boolean; end if;
  v_motivo := nullif(btrim(coalesce(d #>> '{contrato,motivo_temporal}', '')), '');
  if v_motivo is not null and v_motivo not in ('imprevisible', 'previsible') then
    v_faltan := v_faltan || jsonb_build_object('campo', 'motivo_temporal', 'mensaje', 'El motivo del temporal es imprevisible o previsible.'); v_motivo := null;
  end if;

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

  -- ALT1c: lo que Cegid tiene y ya se guarda, comprobado también antes de escribir nada.
  v_faltan := v_faltan || public._lab_alta_extra_faltan(d);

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
  insert into public.lab_contrato (account_id, employee_id, numero, clave, descripcion, fecha_alta, fecha_fin_prevista, periodo_prueba_dias, antiguedad_reconocida, origen, motivo_temporal)
  values (v_acc, v_employee, v_numero, v_clave, coalesce(nullif(d #>> '{contrato,descripcion}', ''), v_texto), v_alta, v_fin, v_prueba, coalesce(v_ant, v_alta), 'sumied', v_motivo)
  returning id into v_contrato;
  insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, cno, categoria, puesto, convenio_codigo, location_id,
                                             cuenta_cotizacion, jornada, coef_parcial, horas_semana, motivo, pagas_anuales, pagas_prorrateadas)
  values (v_acc, v_contrato, v_alta, nullif(d #>> '{condicion,grupo_cotizacion}', ''), nullif(d #>> '{condicion,cno}', ''), nullif(d #>> '{condicion,categoria}', ''),
          nullif(d #>> '{condicion,puesto}', ''), nullif(d #>> '{condicion,convenio_codigo}', ''), v_centro, nullif(d #>> '{condicion,cuenta_cotizacion}', ''),
          v_jornada, v_coef, v_horas, case when v_reingreso then 'Reingreso' else 'Alta' end, v_pagas, v_prorr)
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

  -- ALT1c: lo demás, sobre las mismas filas.
  v_avisos := v_avisos || public._lab_alta_ampliar(v_acc, v_employee, v_contrato, v_cond, d);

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
  -- ALT1b · Temporal previsible (campañas): 90 días al año, no seguidos. Un solo contrato solo puede comprobar su duración.
  if v_produccion and v_motivo = 'previsible' then
    v_max := public._lab_regla_valor('temporal_previsible_max_dias_anio', '{}', v_alta);
    if v_fin is null then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'previsible_sin_fin', 'texto', 'Un temporal previsible necesita fecha de fin.');
    elsif v_max is not null and v_fin - v_alta + 1 > v_max then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'previsible_90_dias', 'texto',
        'Un temporal previsible (campaña) no puede pasar de ' || v_max::int || ' días al año, y este dura ' || (v_fin - v_alta + 1) || '.');
    elsif v_max is not null then
      v_avisos := v_avisos || jsonb_build_object('codigo', 'previsible_90_suma', 'texto',
        'Un temporal previsible suma como mucho ' || v_max::int || ' días al año, no seguidos: Sumied no mira los otros contratos de esta persona.');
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

create or replace function public.lab_poner_categoria(p_contrato_id uuid, p_categoria text, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k  public.lab_contrato;
  cc public.lab_contrato_condicion;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_nombre text;
begin
  select * into k from public.lab_contrato where id = p_contrato_id;
  if k.id is null or not public.current_user_ve_laboral(k.account_id) or not public._acc_ve_empresa(k.company_id) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'La categoría la pone quien tiene el permiso de Laboral.';
  end if;
  select * into cc from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1;
  if cc.id is null or cc.convenio_codigo is null then
    raise exception 'SIN_CONVENIO' using errcode = '22023', hint = 'El contrato no tiene convenio: no hay lista de categorías.';
  end if;
  select categoria_nombre into v_nombre from public.lab_convenio_tabla
   where account_id = k.account_id and convenio_codigo = cc.convenio_codigo and categoria = btrim(p_categoria) limit 1;
  if not found then
    raise exception 'CATEGORIA_DESCONOCIDA' using errcode = '22023', hint = 'Esa categoría no está en las tablas de su convenio.';
  end if;
  if cc.categoria is not distinct from btrim(p_categoria) then
    return jsonb_build_object('categoria', cc.categoria, 'nombre', v_nombre, 'cambia', false);
  end if;
  if cc.vigente_desde >= v_hoy then
    update public.lab_contrato_condicion set categoria = btrim(p_categoria), motivo = coalesce(p_motivo, motivo) where id = cc.id;
  else
    update public.lab_contrato_condicion set vigente_hasta = v_hoy - 1 where id = cc.id;
    -- ALT1c: se copia la fila entera (con las pagas, el horario y lo demás) y solo cambia lo que cambia.
    insert into public.lab_contrato_condicion
    select * from jsonb_populate_record(null::public.lab_contrato_condicion, to_jsonb(cc) || jsonb_build_object(
      'id', gen_random_uuid(), 'vigente_desde', v_hoy, 'vigente_hasta', null, 'categoria', btrim(p_categoria),
      'motivo', coalesce(p_motivo, 'Categoría del convenio'), 'lote_id', null, 'fila_n', null));
  end if;
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (k.account_id, k.employee_id, 'lab_contrato_condicion', k.id, 'categoria', to_jsonb(cc.categoria), to_jsonb(btrim(p_categoria)),
          v_hoy, coalesce(p_motivo, 'Categoría del convenio'), auth.uid());
  return jsonb_build_object('categoria', btrim(p_categoria), 'nombre', v_nombre, 'cambia', true);
end $$;

-- ═════════════════════════ 5 · Permisos ═════════════════════════
revoke all on function public._lab_alta_extra_faltan(jsonb), public._lab_alta_ampliar(uuid, uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public._lab_alta_extra_faltan(jsonb), public._lab_alta_ampliar(uuid, uuid, uuid, uuid, jsonb) to service_role;
