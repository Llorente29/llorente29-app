-- LABORAL · LAB3f · «Actualizar con Cegid» deja a los trabajadores igual que en Cegid.
-- cambia: _lab_listado_mirar, _lab_cegid_listado · prueba: supabase/staging/sql/20261229_kw505m_igual_que_cegid_prueba.sql
--
--   · Julio, 29/12: «tienes que traer todos y que esten igual que en cegid». Hasta ahora solo se rellenaba lo vacío: una baja, un DNI o un puesto que cambiaban en
--     Cegid se quedaban aquí como estaban. Ahora, solo en esa actualización (cuando la hace el servidor en su turno), manda lo que diga Cegid.
--   · Sigue sin borrarse nada por venir vacío, salvo la baja y el fin de un contrato que en Cegid ya no están: vuelve a estar de alta.
--   · Se respeta lo decidido en Vencimientos (baja, prórroga, indefinido) mientras Cegid siga con lo de antes, y un NIF o una afiliación incorrectos no pisan los que hay.
--   · El código de Cegid de una persona puede cambiar (vuelve a entrar en la empresa) y su NIF también (de NIE a DNI). Es la misma si coinciden su afiliación o su
--     nombre; si no, queda por revisar: un NIF o un código mal puestos en Cegid no mezclan a dos personas.
--   · Un contrato que vino de Cegid y al que allí le han corregido el inicio es el mismo contrato. Los hechos en Sumied no se tocan por parecerse.
--   · Lo que se cambia queda en el historial de la persona (lab_cambio) y se puede deshacer, como todo lo traído. Esta migración no toca ninguna fila.
--   · El listado en Excel y la lectura de una empresa suelta siguen igual: enseñan lo distinto y lo decide una persona.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0800_kw505m_igual_que_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_cegid_de(uuid)') is null then raise exception 'Hace falta antes la 20261228T1900 (cada empresa, en su cuenta).'; end if;
end $$;

/* ¿Es la misma persona? Con el mismo NIF basta que coincida su afiliación o su nombre; si un NIF falta o es otro, hace falta más. */
create or replace function public._lab_misma_persona(p_empleado uuid, p_viene jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when x.naf_hay <> '' and x.naf_hay = x.naf_viene then true
                when x.nif_hay = x.nif_viene then x.mismo_nombre
                when x.nif_hay is null or x.nif_viene is null then x.mismo_nombre and coalesce(x.nac_hay = x.nac_viene, true)
                else x.mismo_nombre and x.nac_hay = x.nac_viene and (x.naf_hay = '' or x.naf_viene = '') end
      from (select e.birth_date nac_hay, public._lab_listado_fecha(p_viene ->> 'nacimiento') nac_viene,
                   coalesce(public._lab_norm(e.name) = public._lab_norm(concat_ws(' ', p_viene ->> 'nombre', p_viene ->> 'apellido1', p_viene ->> 'apellido2')), false) mismo_nombre,
                   public._lab_listado_nif(e.dni) nif_hay, public._lab_listado_nif(p_viene ->> 'nif') nif_viene,
                   ltrim(regexp_replace(coalesce(p.naf, ''), '[^0-9]', '', 'g'), '0') naf_hay, ltrim(regexp_replace(coalesce(p_viene ->> 'naf', ''), '[^0-9]', '', 'g'), '0') naf_viene
              from public.employees e left join public.lab_persona p on p.employee_id = e.id where e.id = p_empleado) x), false)
$$;
revoke all on function public._lab_misma_persona(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._lab_misma_persona(uuid, jsonb) to service_role;

/* Lo decidido en Vencimientos y sin deshacer. */
create or replace function public._lab_decidido(p_empleado uuid, p_contrato uuid, p_campos text[], p_desde date default null, p_fin date default null) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lab_cambio c where c.employee_id = p_empleado and c.tabla = 'lab_contrato' and c.campo = any(p_campos) and (p_contrato is null or c.registro_id = p_contrato)
     -- Un alta posterior a la baja decidida es otra: vuelve a entrar.
     and (p_desde is null or c.campo <> 'baja' or (c.despues ->> 'fecha_baja')::date >= p_desde)
     -- El fin de antes de una prórroga o de pasar a indefinido: Cegid aún no la tiene.
     and (p_fin is null or (c.antes ->> 'fin')::date = p_fin)
     and not exists (select 1 from public.lab_cambio z where z.account_id = c.account_id and z.campo = 'deshecho' and z.registro_id = c.id))
$$;
revoke all on function public._lab_decidido(uuid, uuid, text[], date, date) from public, anon, authenticated;
grant execute on function public._lab_decidido(uuid, uuid, text[], date, date) to service_role;

-- ── _lab_listado_mirar: solo cambian estos trozos, y solo cuentan con «lab.cegid_despacho» puesto (el turno del servidor) ──
do $$
declare r record; v_def text; v_firma constant text := 'public._lab_listado_mirar(uuid)';
begin
  perform public._respaldar_funcion(v_firma, '20261229T0800');
  v_def := pg_get_functiondef(v_firma::regprocedure);
  if position('c_espejo' in v_def) > 0 then return; end if;  -- ya puesta
  for r in select * from (values
    (1, $a$  v_dice_baja boolean;
$a$, $b$  v_dice_baja boolean;
  c_espejo constant jsonb := '["employees.situacion","employees.name","employees.dni","employees.birth_date","employees.phone","employees.email","employees.position","employees.start_date","employees.end_date","employees.location_id",
    "employees.weekly_hours","employees.contracted_hours_week","employees.salary","lab_persona.codigo_cegid","lab_persona.naf","lab_persona.iban","lab_persona.nacionalidad","lab_persona.sexo","lab_persona.nivel_formativo",
    "lab_persona.domicilio","lab_persona.cp","lab_persona.poblacion","lab_persona.provincia","lab_persona.discapacidad","lab_contrato.clave","lab_contrato.descripcion","lab_contrato.fecha_alta","lab_contrato.fecha_fin_prevista",
    "lab_contrato.fecha_baja","lab_contrato.antiguedad_reconocida","lab_contrato_condicion.grupo_cotizacion","lab_contrato_condicion.grupo_desc","lab_contrato_condicion.cno","lab_contrato_condicion.categoria",
    "lab_contrato_condicion.puesto","lab_contrato_condicion.convenio_codigo","lab_contrato_condicion.centro_cegid","lab_contrato_condicion.cuenta_cotizacion","lab_contrato_condicion.jornada","lab_contrato_condicion.coef_parcial",
    "lab_contrato_condicion.horas_semana","lab_persona.nombre_pila","lab_persona.apellido1","lab_persona.apellido2","lab_persona.documento_tipo"]';
  v_hay jsonb; v_quitar jsonb; v_abierto_alli boolean; v_sin_fin_alli boolean; v_dec record;
$b$),
    (2, $a$    v_pisar := coalesce(f.elegido -> 'pisar', '[]'::jsonb);
$a$, $b$    v_pisar := case when v_desp is not null then c_espejo else coalesce(f.elegido -> 'pisar', '[]'::jsonb) end;
$b$),
    -- En la actualización, un contrato es de quien ha casado su trabajador en esta misma lectura: por sí solo no trae ni nombre ni afiliación.
    (3, $a$    if v_accion is null then
      -- Con execute$a$, $b$    if v_accion is null and v_desp is not null and f.hoja = 'contratos' then
      if v_en_lote is null then
        select coalesce(jsonb_object_agg(x.plan ->> 'clave', jsonb_build_object('fila', x.fila_n, 'accion', x.accion, 'emp', x.destino_id)), '{}'::jsonb) into v_en_lote
          from public.lab_import_fila x where x.lote_id = p_lote and x.hoja = 'trabajadores' and (x.plan ->> 'principal')::boolean;
      end if;
      v_principal := v_en_lote -> (f.ek || '|' || f.pk);
      if v_principal ->> 'accion' in ('completar', 'igual') then select x.* into e from public.employees x where x.id = (v_principal ->> 'emp')::uuid; end if;
    elsif v_accion is null then
      -- Con execute$b$),
    (4, $a$public._lab_listado_nif(e.dni) <> f.nif then
$a$, $b$public._lab_listado_nif(e.dni) <> f.nif
            and not (v_desp is not null and public._lab_misma_persona(e.id, d)) then
$b$),
    (9, $a$      elsif e.id is null and f.nif is not null then
        v_ids$a$, $b$      elsif v_desp is not null and e.id is not null and (f.nif is null or public._lab_listado_nif(e.dni) is null) and not public._lab_misma_persona(e.id, d) then
        v_accion := 'duda'; v_msg := array['En Sumied el código ' || coalesce(f.ct, f.ct_min) || ' es ' || e.name || ', y en Cegid parece otra persona.'];
      elsif e.id is null and f.nif is not null then
        v_ids$b$),
    (10, $a$          if public._lab_cod(v_t) is not null and coalesce(f.ct, f.ct_min) is not null then
$a$, $b$          if public._lab_cod(v_t) is not null and coalesce(f.ct, f.ct_min) is not null and not (v_desp is not null and public._lab_misma_persona(e.id, d)) then
$b$),
    -- Con el código y el NIF nuevos (vuelve a entrar, y ahora tiene DNI), por su afiliación y su nombre.
    (11, $a$    v_emp := e.id;
    if v_accion is null and f.traida$a$, $b$    if v_accion is null and v_desp is not null and e.id is null and f.hoja = 'trabajadores' and ltrim(regexp_replace(coalesce(d ->> 'naf', ''), '[^0-9]', '', 'g'), '0') <> '' then
      select array_agg(x.id) into v_ids from public.employees x join public.lab_persona p on p.employee_id = x.id
       where x.account_id = v_acc and x.company_id = f.company_id
         and ltrim(regexp_replace(coalesce(p.naf, ''), '[^0-9]', '', 'g'), '0') = ltrim(regexp_replace(d ->> 'naf', '[^0-9]', '', 'g'), '0')
         and public._lab_norm(x.name) = f.nom;
      if cardinality(v_ids) = 1 then select x.* into e from public.employees x where x.id = v_ids[1]; end if;
    end if;
    v_emp := e.id;
    if v_accion is null and f.traida$b$),
    (12, $a$min(b.nif) over g_persona as nif_min,$a$, $b$array_remove(array_agg(case when b.hoja = 'contratos' then b.desde end) over g_persona, null) as desdes, min(b.nif) over g_persona as nif_min,$b$),
    (13, $a$          r := public._lab_listado_comparar('lab_persona', coalesce((select to_jsonb(p) from public.lab_persona p where p.employee_id = e.id), '{}'::jsonb), v_persona, v_pisar);
          v_plan := (v_plan - 'situacion') || jsonb_build_object('lab_persona', r -> 'poner');$a$, $b$          v_hay := coalesce((select to_jsonb(p) from public.lab_persona p where p.employee_id = e.id), '{}'::jsonb); v_quitar := '{}';
          -- El nombre y el domicilio por partes, solo si alguien los ha escrito así: que no digan otra cosa.
          if v_desp is not null then
            if coalesce(v_hay ->> 'nombre_pila', v_hay ->> 'apellido1', v_hay ->> 'apellido2') is not null then
              v_persona := v_persona || jsonb_strip_nulls(jsonb_build_object('nombre_pila', d ->> 'nombre', 'apellido1', d ->> 'apellido1', 'apellido2', d ->> 'apellido2'));
            end if;
            if v_hay ->> 'documento_tipo' in ('nif', 'nie') and public._verifactu_nif_es_valido(f.nif) then
              v_persona := v_persona || jsonb_build_object('documento_tipo', case when f.nif ~ '^[XYZ]' then 'nie' else 'nif' end);
            end if;
            if v_persona ? 'domicilio' and coalesce(v_hay ->> 'tipo_via', v_hay ->> 'via_numero', v_hay ->> 'via_escalera', v_hay ->> 'via_piso', v_hay ->> 'via_puerta') is not null then
              if public._lab_listado_igual('domicilio', concat_ws(' ', v_hay ->> 'tipo_via', v_hay ->> 'domicilio', v_hay ->> 'via_numero', 'esc ' || (v_hay ->> 'via_escalera'), v_hay ->> 'via_piso', v_hay ->> 'via_puerta'), v_persona ->> 'domicilio') then
                v_persona := v_persona - 'domicilio';
              else v_quitar := '{"tipo_via": null, "via_numero": null, "via_escalera": null, "via_piso": null, "via_puerta": null}'; end if;
            end if;
          end if;
          r := public._lab_listado_comparar('lab_persona', v_hay, v_persona, v_pisar);
          v_plan := (v_plan - 'situacion') || jsonb_build_object('lab_persona', (r -> 'poner') || v_quitar);$b$),
    (14, $a$coalesce(public._lab_cod(x.numero) = public._lab_cod(v_numero), false) desc, x.created_at limit 1;
$a$, $b$coalesce(public._lab_cod(x.numero) = public._lab_cod(v_numero), false) desc, x.created_at limit 1;
            -- Cegid ha corregido el inicio: uno que vino de allí y ya no está, con el nuevo que le queda más cerca (y al revés).
            if k.id is null and v_desp is not null and f.hoja = 'contratos' then
              select x.* into k from public.lab_contrato x
               where x.employee_id = v_emp and x.origen = 'cegid' and x.fecha_alta <= v_hoy and x.sepe_presentado_el is null and x.fecha_alta <> all(f.desdes) and abs(x.fecha_alta - v_desde) <= 31
               order by abs(x.fecha_alta - v_desde), x.fecha_alta limit 1;
              if k.id is not null and v_desde is distinct from (select u from unnest(f.desdes) u where not exists (select 1 from public.lab_contrato y where y.employee_id = v_emp and y.fecha_alta = u)
                                                                 order by abs(k.fecha_alta - u), u limit 1) then k := null; end if;
            end if;
$b$),
    (5, $a$        if f.hoja = 'trabajadores' and f.puesto_n = 1 then
          if v_dice_baja and e.active is distinct from v_activa then
            v_ficha := v_ficha - 'end_date';
$a$, $b$        if f.hoja = 'trabajadores' and f.puesto_n = 1 then
          if v_desp is not null then
            if coalesce(v_baja >= v_hoy, true) and public._lab_decidido(e.id, null, array['baja'], greatest(v_alta, (select max(u) from unnest(f.desdes) u)))
               or v_baja is not null and public._lab_decidido(e.id, null, array['prorroga', 'indefinido'], null, v_baja) then
              v_pisar := v_pisar - 'employees.situacion'; v_ficha := v_ficha - 'end_date';
            end if;
            if not public._verifactu_nif_es_valido(f.nif) then v_pisar := v_pisar - 'employees.dni'; end if;
            if not public._lab_naf_valido(v_persona ->> 'naf') then v_pisar := v_pisar - 'lab_persona.naf'; end if;
          end if;
          -- También si aquí sigue de alta, pero con una fecha de baja que Cegid ya no tiene.
          if v_dice_baja and (e.active is distinct from v_activa or (v_desp is not null and v_activa and v_baja is null and e.end_date is not null)) then
            v_ficha := v_ficha - 'end_date';
$b$),
    (6, $a$'hay', case when e.active then 'De alta' else 'De baja'$a$, $b$'hay', case when e.active and not (v_activa and e.end_date is not null) then 'De alta' else 'De baja'$b$),
    (7, $a$            r := public._lab_listado_comparar('lab_contrato', to_jsonb(k), v_con, v_pisar);
$a$, $b$            v_abierto_alli := v_desp is not null and not v_con ? 'fecha_baja'; v_sin_fin_alli := v_abierto_alli and not v_con ? 'fecha_fin_prevista';
            -- Lo decidido en Vencimientos: si Cegid sigue con lo de antes, no se toca; si ya dice otra cosa, manda Cegid.
            if v_desp is not null then
              for v_dec in select x.campo, x.antes from public.lab_cambio x where x.registro_id = k.id and x.tabla = 'lab_contrato' and x.campo in ('baja', 'prorroga', 'indefinido')
                          and not exists (select 1 from public.lab_cambio z where z.account_id = x.account_id and z.campo = 'deshecho' and z.registro_id = x.id) loop
                if v_dec.campo = 'baja' then
                  if v_abierto_alli then v_pisar := v_pisar - 'lab_contrato.fecha_baja'; v_abierto_alli := false; end if;
                -- Si allí ya hay otro contrato después de aquel fin, no se prorrogó: se hizo otro.
                elsif coalesce((select max(u) from unnest(f.desdes) u) <= (v_dec.antes ->> 'fin')::date, true) then
                  if v_dec.campo = 'indefinido' and v_con ->> 'clave' = v_dec.antes ->> 'clave' then v_con := v_con - 'clave' - 'descripcion' - 'fecha_fin_prevista'; end if;
                  if v_con ->> 'fecha_fin_prevista' = v_dec.antes ->> 'fin' then v_con := v_con - 'fecha_fin_prevista'; end if;
                  if v_con ->> 'fecha_baja' = v_dec.antes ->> 'fin' then v_con := v_con - 'fecha_baja'; end if;
                end if;
              end loop;
            end if;
            r := public._lab_listado_comparar('lab_contrato', to_jsonb(k), v_con, v_pisar);
            -- En Cegid sigue abierto: aquí también. Y un indefinido no tiene fin; en uno temporal, que falte no lo borra.
            foreach v_t in array array['fecha_baja', 'fecha_fin_prevista'] loop
              if to_jsonb(k) ->> v_t is not null and (case v_t when 'fecha_baja' then v_abierto_alli else v_sin_fin_alli and coalesce(v_con ->> 'clave', k.clave, '4') !~ '^[45]' end) then
                r := jsonb_build_object('poner', (r -> 'poner') || jsonb_build_object(v_t, null) || case v_t when 'fecha_baja' then '{"motivo_baja": null}' else '{}' end::jsonb,
                                        'diferencias', (r -> 'diferencias') || jsonb_build_object('campo', 'lab_contrato.' || v_t, 'hay', to_jsonb(k) ->> v_t, 'viene', '', 'elegida', true));
              end if;
            end loop;
$b$),
    (8, $a$if cc.location_id is null and v_loc is not null then$a$, $b$if v_loc is not null and (cc.location_id is null or v_desp is not null and cc.location_id <> v_loc) then$b$)
    -- «Otro contrato abierto» es uno hecho en Sumied. Uno que vino de Cegid y allí ya no está se dice, y no frena a los demás.
    ,(16, $a$where x.employee_id = v_emp and x.fecha_baja is null order by x.fecha_alta desc nulls last limit 1;$a$,
          $b$where x.employee_id = v_emp and x.fecha_baja is null and not (v_desp is not null and x.origen = 'cegid') order by x.fecha_alta desc nulls last limit 1;$b$)
    ,(17, $a$          -- También si aquí sigue de alta,$a$, $b$          select x.fecha_alta into v_fecha from public.lab_contrato x where v_desp is not null and x.employee_id = e.id and x.fecha_baja is null and x.origen = 'cegid'
             and x.fecha_alta <> all(f.desdes) and cardinality(f.desdes) > 0 limit 1;
          if found then v_msg := v_msg || ('Tiene abierto un contrato desde el ' || to_char(v_fecha, 'DD/MM/YYYY') || ' que ya no está en Cegid.'); end if;
          -- También si aquí sigue de alta,$b$)
    ,(15, $a$jsonb_build_object('situacion', jsonb_build_object('active', v_activa, 'end_date', v_baja));$a$,
          $b$jsonb_build_object('situacion', jsonb_build_object('active', v_activa, 'end_date', v_baja) || case when v_desp is not null and v_activa then '{"termination_type": null, "termination_reason": null}' else '{}' end::jsonb);$b$)
  ) x(n, antes, ahora) order by n loop
    if (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes) <> 1 then raise exception '% (trozo %): no está, o está más de una vez. Ha cambiado: no se toca.', v_firma, r.n; end if;
    v_def := replace(v_def, r.antes, r.ahora);
  end loop;
  execute v_def;
end $$;

-- ── _lab_cegid_listado: lo decidido en Vencimientos ya lo ha mirado la función de arriba, contrato a contrato. Al escribir, el disparador que lo protege no repite el trabajo ──
do $$
declare r record; v_def text; v_firma constant text := 'public._lab_cegid_listado(uuid,text,jsonb)';
begin
  perform public._respaldar_funcion(v_firma, '20261229T0800');
  v_def := pg_get_functiondef(v_firma::regprocedure);
  if position('lab.decidiendo' in v_def) > 0 then return; end if;
  for r in select * from (values
    (1, $a$set_config('lab.cegid_despacho', v.account_id::text, true);$a$, $b$set_config('lab.cegid_despacho', v.account_id::text, true), set_config('lab.decidiendo', case p_que when 'aplicar' then '1' else '' end, true);$b$),
    (2, $a$set_config('lab.cegid_despacho', '', true);$a$, $b$set_config('lab.cegid_despacho', '', true), set_config('lab.decidiendo', '', true);$b$)
  ) x(n, antes, ahora) order by n loop
    if (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes) <> 1 then raise exception '% (trozo %): no está, o está más de una vez. Ha cambiado: no se toca.', v_firma, r.n; end if;
    v_def := replace(v_def, r.antes, r.ahora);
  end loop;
  execute v_def;
end $$;
