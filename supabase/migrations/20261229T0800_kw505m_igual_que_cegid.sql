-- LABORAL · LAB3f · «Actualizar con Cegid» deja a los trabajadores igual que en Cegid.
-- cambia: _lab_listado_mirar · prueba: supabase/staging/sql/20261229_kw505m_igual_que_cegid_prueba.sql
--
--   · Julio, 29/12: «tienes que traer todos y que esten igual que en cegid». Hasta ahora solo se rellenaba lo vacío: una baja, un DNI o un puesto que cambiaban en
--     Cegid se quedaban aquí como estaban. Ahora, solo en esa actualización (cuando la hace el servidor en su turno), manda lo que diga Cegid.
--   · Sigue sin borrarse nada por venir vacío, salvo la baja y el fin de un contrato que en Cegid ya no están: vuelve a estar de alta.
--   · Se respeta lo decidido en Vencimientos (baja, prórroga, indefinido) mientras Cegid no lo tenga, y un NIF o una afiliación incorrectos no pisan los que hay.
--   · El código de Cegid de una persona puede cambiar (vuelve a entrar en la empresa) y su NIF también (de NIE a DNI): es la misma si coincide el otro dato.
--   · Lo que se cambia queda en el historial de la persona (lab_cambio) y se puede deshacer, como todo lo traído. Esta migración no toca ninguna fila.
--   · El listado en Excel y la lectura de una empresa suelta siguen igual: enseñan lo distinto y lo decide una persona.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0800_kw505m_igual_que_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_cegid_de(uuid)') is null then raise exception 'Hace falta antes la 20261228T1900 (cada empresa, en su cuenta).'; end if;
end $$;

/* ¿Es la misma persona, aunque su NIF haya cambiado? Por su afiliación o, si no la hay en los dos sitios, por su nombre y su nacimiento. */
create or replace function public._lab_misma_persona(p_empleado uuid, p_viene jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when x.naf_hay <> '' and x.naf_viene <> '' then x.naf_hay = x.naf_viene
                else x.nacio = public._lab_listado_fecha(p_viene ->> 'nacimiento')
                 and public._lab_norm(x.name) = public._lab_norm(concat_ws(' ', p_viene ->> 'nombre', p_viene ->> 'apellido1', p_viene ->> 'apellido2')) end
      from (select e.name, e.birth_date nacio, ltrim(regexp_replace(coalesce(p.naf, ''), '[^0-9]', '', 'g'), '0') naf_hay,
                   ltrim(regexp_replace(coalesce(p_viene ->> 'naf', ''), '[^0-9]', '', 'g'), '0') naf_viene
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
    "lab_contrato_condicion.horas_semana"]';
$b$),
    (2, $a$    v_pisar := coalesce(f.elegido -> 'pisar', '[]'::jsonb);
$a$, $b$    v_pisar := case when v_desp is not null then c_espejo else coalesce(f.elegido -> 'pisar', '[]'::jsonb) end;
$b$),
    (3, $a$public._lab_listado_nif(e.dni) <> f.nif then
$a$, $b$public._lab_listado_nif(e.dni) <> f.nif
            and not (v_desp is not null and public._lab_misma_persona(e.id, d)) then
$b$),
    (4, $a$          if public._lab_cod(v_t) is not null and coalesce(f.ct, f.ct_min) is not null then
$a$, $b$          if public._lab_cod(v_t) is not null and coalesce(f.ct, f.ct_min) is not null and v_desp is null then
$b$),
    (9, $a$jsonb_build_object('fila', x.fila_n, 'accion', x.accion)), '{}'::jsonb) into v_en_lote$a$, $b$jsonb_build_object('fila', x.fila_n, 'accion', x.accion, 'emp', x.destino_id)), '{}'::jsonb) into v_en_lote$b$),
    -- El contrato de quien ha cambiado de código: su persona es la que ya ha casado por el NIF en esta misma lectura.
    (10, $a$      if v_principal is null then v_accion := 'duda'; v_msg := array['Su trabajador no viene$a$, $b$      if v_desp is not null and v_principal ->> 'accion' in ('completar', 'igual') and v_principal ->> 'emp' is not null then
        select x.* into e from public.employees x where x.id = (v_principal ->> 'emp')::uuid; v_emp := e.id;
      elsif v_principal is null then v_accion := 'duda'; v_msg := array['Su trabajador no viene$b$),
    (5, $a$        if f.hoja = 'trabajadores' and f.puesto_n = 1 then
          if v_dice_baja and e.active is distinct from v_activa then
            v_ficha := v_ficha - 'end_date';
$a$, $b$        if f.hoja = 'trabajadores' and f.puesto_n = 1 then
          if v_desp is not null then
            if v_baja is null and public._lab_decidido(e.id, null, array['baja'], v_alta)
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
$a$, $b$            if v_desp is not null and public._lab_decidido(v_emp, k.id, array['baja', 'prorroga', 'indefinido']) then
              v_con := v_con - 'clave' - 'descripcion' - 'fecha_fin_prevista';
              if v_con ? 'fecha_baja' and public._lab_decidido(v_emp, k.id, array['prorroga', 'indefinido'], null, (v_con ->> 'fecha_baja')::date) then v_con := v_con - 'fecha_baja'; end if;
              -- La baja, solo mientras Cegid no traiga la suya.
              if not v_con ? 'fecha_baja' then v_pisar := v_pisar - 'lab_contrato.fecha_baja'; end if;
            end if;
            r := public._lab_listado_comparar('lab_contrato', to_jsonb(k), v_con, v_pisar);
            -- En Cegid sigue abierto, o ya no tiene fin: aquí tampoco.
            if v_desp is not null and v_pisar ? 'lab_contrato.fecha_baja' and not v_con ? 'fecha_baja' then
              foreach v_t in array array['fecha_baja', 'fecha_fin_prevista'] loop
                if to_jsonb(k) ->> v_t is not null and not v_con ? v_t then
                  r := jsonb_build_object('poner', (r -> 'poner') || jsonb_build_object(v_t, null),
                                          'diferencias', (r -> 'diferencias') || jsonb_build_object('campo', 'lab_contrato.' || v_t, 'hay', to_jsonb(k) ->> v_t, 'viene', '', 'elegida', true));
                end if;
              end loop;
            end if;
$b$),
    (8, $a$if cc.location_id is null and v_loc is not null then$a$, $b$if v_loc is not null and (cc.location_id is null or v_desp is not null and cc.location_id <> v_loc) then$b$)
  ) x(n, antes, ahora) order by n loop
    if (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes) <> 1 then raise exception '% (trozo %): no está, o está más de una vez. Ha cambiado: no se toca.', v_firma, r.n; end if;
    v_def := replace(v_def, r.antes, r.ahora);
  end loop;
  execute v_def;
end $$;
