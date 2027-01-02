-- supabase/migrations/20270102T1200_96fe5z_cno1_plantilla.sql
-- cambia: _lab_listado_mirar · prueba: supabase/staging/sql/20270102_96fe5z_cno1_prueba.sql
--
-- CNO1 · Laboral › «CNO de la plantilla» (plazo de la Seguridad Social: 01/02/2027).
--   1. lab_cno_lista(): un trabajador en alta por fila (su contrato abierto más reciente), con su código CNO o sin él,
--      los datos que pide el cambio de CNO en RED y el catálogo oficial (lab_catalogo 'ocupacion', tabla T-90).
--   2. lab_cno_confirmar(trabajador, código, código que se veía): lo guarda UNA PERSONA, uno a uno. Completa el dato en la
--      condición vigente (no abre otra: no es un cambio de puesto) y deja línea en lab_cambio (antes, después, quién).
--
-- Permisos: leer, como «Contratos que vencen» (cuenta con marca, perfil de Laboral y solo sus empresas); confirmar, nivel 2.
--   3. «Actualizar con Cegid» (_lab_listado_mirar) no pisa un código confirmado por una persona; la diferencia queda a la vista.
-- Funciones nuevas y un cambio en _lab_listado_mirar (con su copia). No toca datos, no envía nada, nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1200_96fe5z_cno1_plantilla.down.sql
set local lock_timeout = '10s';

create or replace function public.lab_cno_lista() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_acc uuid := public._cuenta_activa();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_libre boolean;
  r jsonb;
begin
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  v_libre := public._acc_libre() and public.current_user_is_admin_of(v_acc);
  if not (v_libre or public._lab_en_cuenta(v_acc, 1))
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;

  with actual as (
    select distinct on (e.id) e.id as employee_id, e.name, e.dni, e.company_id, k.id as contrato_id, k.fecha_alta as alta,
           coalesce(p.autonomo, false) as autonomo, p.naf
      from public.employees e
      join public.lab_contrato k on k.employee_id = e.id and k.account_id = v_acc and (k.fecha_baja is null or k.fecha_baja >= v_hoy)
      left join public.lab_persona p on p.employee_id = e.id
     where e.account_id = v_acc and e.active and (v_libre or public._acc_ve_empresa(e.company_id))
     order by e.id, (k.fecha_baja is null) desc, k.fecha_alta desc nulls last, k.created_at desc
  ), filas as (
    select a.*, cc.puesto, cc.categoria, cc.cuenta_cotizacion, nullif(btrim(cc.cno), '') as cno, cc.convenio_codigo, cc.location_id,
           o.calle as cno_nombre, coalesce(o.vigente, false) as cno_valido
      from actual a
      left join lateral (select * from public.lab_contrato_condicion x where x.account_id = v_acc and x.contrato_id = a.contrato_id
                          order by x.vigente_desde desc limit 1) cc on true
      left join public.lab_catalogo o on o.catalogo = 'ocupacion' and o.codigo = btrim(cc.cno)
  )
  select jsonb_build_object(
    'hoy', v_hoy,
    -- De alta en la ficha y sin contrato en Sumied: no salen en la lista, pero se dice cuántos.
    'sin_contrato', (select count(*) from public.employees e left join public.lab_persona p on p.employee_id = e.id
                      where e.account_id = v_acc and e.active and (v_libre or public._acc_ve_empresa(e.company_id)) and not coalesce(p.autonomo, false)
                        and (e.end_date is null or e.end_date >= v_hoy)
                        and not exists (select 1 from public.lab_contrato k where k.employee_id = e.id and k.account_id = v_acc)),
    'puede_cambiar', v_libre or public._lab_en_cuenta(v_acc, 2),
    'autonomos', (select count(*) from filas where autonomo),
    'filas', coalesce((select jsonb_agg(jsonb_build_object(
        'employee_id', f.employee_id, 'persona', f.name, 'documento', nullif(btrim(f.dni), ''), 'naf', nullif(btrim(f.naf), ''),
        'company_id', f.company_id, 'empresa', co.legal_name, 'cuenta_cotizacion', f.cuenta_cotizacion, 'centro', l.name,
        'puesto', f.puesto,
        'categoria', (select t.categoria_nombre from public.lab_convenio_tabla t
                       where t.account_id = v_acc and t.convenio_codigo = f.convenio_codigo and t.categoria = f.categoria limit 1),
        'alta', f.alta, 'cno', f.cno, 'cno_nombre', f.cno_nombre, 'cno_valido', f.cno_valido,
        'confirmado', (select jsonb_build_object('en', c.cuando, 'por',
                          (select up.display_name from public.user_profiles up where up.user_id = c.quien and up.account_id = v_acc limit 1))
                         from public.lab_cambio c
                        where c.account_id = v_acc and c.employee_id = f.employee_id and c.campo = 'cno' and c.motivo = 'CNO confirmado'
                          and c.despues #>> '{}' = f.cno
                        order by c.cuando desc limit 1))
        order by co.legal_name, f.name, f.employee_id)
      from filas f
      left join public.company co on co.id = f.company_id and co.account_id = v_acc
      left join public.locations l on l.id = f.location_id and l.account_id = v_acc
     where not f.autonomo), '[]'::jsonb),
    'ocupaciones', coalesce((select jsonb_agg(jsonb_build_array(c.codigo, c.calle) order by c.codigo)
                               from public.lab_catalogo c where c.catalogo = 'ocupacion' and c.vigente), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.lab_cno_lista() from public, anon;
grant execute on function public.lab_cno_lista() to authenticated;

create or replace function public.lab_cno_confirmar(p_employee_id uuid, p_cno text, p_antes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.employees; k public.lab_contrato; cc public.lab_contrato_condicion;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_cno text := btrim(coalesce(p_cno, ''));
begin
  if not coalesce(public._lab_alta_puede(p_employee_id, 2), false) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  select * into e from public.employees where id = p_employee_id for update;  -- de uno en uno
  if not exists (select 1 from public.accounts a where a.id = e.account_id and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  if not exists (select 1 from public.lab_catalogo c where c.catalogo = 'ocupacion' and c.codigo = v_cno and c.vigente) then
    raise exception 'CNO_DESCONOCIDO' using errcode = '22023';
  end if;
  select * into k from public.lab_contrato
   where employee_id = e.id and account_id = e.account_id and (fecha_baja is null or fecha_baja >= v_hoy)
   order by (fecha_baja is null) desc, fecha_alta desc nulls last, created_at desc limit 1;
  if k.id is null or not e.active then raise exception 'SIN_CONTRATO' using errcode = '22023'; end if;
  select * into cc from public.lab_contrato_condicion where contrato_id = k.id order by vigente_desde desc limit 1 for update;
  if nullif(btrim(coalesce(cc.cno, '')), '') is distinct from nullif(btrim(coalesce(p_antes, '')), '') then
    raise exception 'CNO_CAMBIADO' using errcode = 'P0001';
  end if;
  if cc.id is null then
    insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, cno, motivo)
    values (e.account_id, k.id, coalesce(k.fecha_alta, v_hoy), v_cno, 'CNO confirmado') returning * into cc;
  else
    update public.lab_contrato_condicion set cno = v_cno where id = cc.id;
  end if;
  -- También si el código ya era ese (traído de Cegid): queda quién lo ha dado por bueno.
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (e.account_id, e.id, 'lab_contrato_condicion', cc.id, 'cno', to_jsonb(nullif(btrim(coalesce(p_antes, '')), '')), to_jsonb(v_cno), v_hoy, 'CNO confirmado', auth.uid());
  return jsonb_build_object('ok', true, 'cno', v_cno);
end $$;
revoke all on function public.lab_cno_confirmar(uuid, text, text) from public, anon;
grant execute on function public.lab_cno_confirmar(uuid, text, text) to authenticated;

-- ── «Actualizar con Cegid» respeta el código que ha confirmado una persona ──
create or replace function public._lab_cno_confirmado(p_employee uuid, p_cno text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.despues #>> '{}' = btrim(p_cno) from public.lab_cambio c
                    where c.employee_id = p_employee and c.campo = 'cno' and c.motivo = 'CNO confirmado'
                    order by c.cuando desc, c.id desc limit 1), false)
$$;
revoke all on function public._lab_cno_confirmado(uuid, text) from public, anon, authenticated;
grant execute on function public._lab_cno_confirmado(uuid, text) to service_role;

do $$
declare
  v_firma constant text := 'public._lab_listado_mirar(uuid)';
  v_def text := pg_get_functiondef(v_firma::regprocedure);
  v_antes constant text := $a$              r := public._lab_listado_comparar('lab_contrato_condicion', to_jsonb(cc), v_cond - 'location_id', v_pisar);
$a$;
  v_luego constant text := $b$              if v_desp is not null and public._lab_cno_confirmado(k.employee_id, cc.cno) then v_pisar := v_pisar - 'lab_contrato_condicion.cno'; end if;
$b$;
begin
  if position('_lab_cno_confirmado' in v_def) > 0 then return; end if;  -- ya puesta
  if (length(v_def) - length(replace(v_def, v_antes, ''))) <> length(v_antes) then
    raise exception 'CNO1: _lab_listado_mirar no es la que se esperaba; no se toca.';
  end if;
  perform public._respaldar_funcion(v_firma, '20270102T1200_96fe5z_cno1_plantilla');
  execute replace(v_def, v_antes, v_luego || v_antes);
end $$;
