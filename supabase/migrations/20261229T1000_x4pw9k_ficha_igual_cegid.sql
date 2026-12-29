-- LABORAL · LAB3g · La ficha del trabajador, igual que en Cegid: sexo, nacionalidad, parcialidad (por el camino de siempre, sin SQL), y aquí el IRPF y el sueldo por conceptos.
-- cambia: _lab_cegid_listado · prueba: supabase/staging/sql/20261229_x4pw9k_ficha_igual_cegid_prueba.sql
--
--   · Julio, 29/12: «tienes que traer todos y que esten igual que en cegid».
--   · El sexo (1 hombre, 2 mujer), la nacionalidad (clave de la Seguridad Social, tres cifras) y el coeficiente de parcialidad ya pasan por el listado de siempre:
--     no hace falta tocar _lab_listado_mirar. La jornada la deduce él del coeficiente.
--   · NUEVO, _lab_cegid_ficha(lote): tras traer una empresa, para quien está de alta y con contrato en vigor en Cegid:
--       – su IRPF del contrato → lab_persona.irpf_cegid_pct (un 0 o un vacío no borra lo que hay);
--       – su sueldo por conceptos → lab_persona_concepto, SOLO los de cobro mensual (modalidad 2 de Cegid: 1.357 de las 1.411 líneas). Las otras modalidades (1, 3, 6, 7, 10)
--         no tienen clave confirmada y no se inventan: se cuentan y se dicen. Si el sueldo ya es el mismo, no se toca; si cambia, se cierra el de antes y se abre el nuevo.
--       Todo queda en el historial de la persona (lab_cambio, motivo «Listado de Cegid»).
--   · La gente de baja no se toca: sus conceptos son los de su última nómina.
--   · La ficha y el alta guardan ya el sexo como «Mujer» y «Hombre», que es lo que guarda el listado (antes «M» y «H»: una persona, y la vuelta siguiente la deja igual que Cegid).
--   · Esta migración no toca ninguna fila: crea una función de servidor y añade una línea a la que ya reparte las órdenes del servidor.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1000_x4pw9k_ficha_igual_cegid.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_cegid_listado(uuid,text,jsonb)') is null or to_regprocedure('public._lab_contrato_de(uuid)') is null then
    raise exception 'Faltan antes las migraciones de «Actualizar con Cegid».';
  end if;
end $$;

-- ── 2 · IRPF y sueldo por conceptos, de lo leído en Cegid ──
create or replace function public._lab_cegid_ficha(p_lote uuid) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v_lote public.lab_import_lote; f record; e public.employees; k public.lab_contrato; p public.lab_persona;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_irpf numeric; v_baja date; v_fin date; v_cegid jsonb; v_hay jsonb; v_nuevo jsonb;
  n_irpf int := 0; n_conceptos int := 0; n_otras int := 0; n_personas int := 0;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into v_lote from public.lab_import_lote where id = p_lote;
  if v_lote.id is null then raise exception 'LOTE_DESCONOCIDO' using errcode = '22023'; end if;
  for f in select fi.datos, fi.destino_id from public.lab_import_fila fi
            where fi.lote_id = p_lote and fi.hoja = 'trabajadores' and fi.destino_id is not null and fi.accion in ('crear', 'completar', 'igual')
              and coalesce(fi.elegido ->> 'accion', '') <> 'ignorar' loop
    select * into e from public.employees x where x.id = f.destino_id and x.account_id = v_lote.account_id;
    if e.id is null then continue; end if;
    -- De baja en Cegid (o con el contrato ya acabado): no se toca.
    v_baja := case when f.datos ->> 'Baja' ~ '^\d{4}-\d\d-\d\d$' then (f.datos ->> 'Baja')::date end;
    v_fin := case when f.datos ->> 'Final del contrato' ~ '^\d{4}-\d\d-\d\d$' then (f.datos ->> 'Final del contrato')::date end;
    if (v_baja is not null and v_baja < v_hoy) or (v_fin is not null and v_fin < v_hoy) then continue; end if;
    k := public._lab_contrato_de(e.id);
    if k.id is null or k.fecha_baja is not null then continue; end if;
    n_personas := n_personas + 1;

    -- IRPF del contrato
    if f.datos ->> 'IRPF del contrato (%)' ~ '^\d{1,2}(\.\d{1,4})?$' then
      v_irpf := (f.datos ->> 'IRPF del contrato (%)')::numeric;
      select * into p from public.lab_persona x where x.employee_id = e.id;
      if v_irpf > 0 and p.employee_id is not null and p.irpf_cegid_pct is distinct from v_irpf then
        update public.lab_persona set irpf_cegid_pct = v_irpf where employee_id = e.id;
        insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo)
        values (e.account_id, e.id, 'lab_persona', e.id, 'irpf_cegid_pct', to_jsonb(p.irpf_cegid_pct), to_jsonb(v_irpf), v_hoy, 'Listado de Cegid');
        n_irpf := n_irpf + 1;
      end if;
    end if;

    -- Sueldo por conceptos: solo los de cobro mensual y con importe.
    begin v_cegid := (f.datos ->> 'Sueldo del contrato')::jsonb; exception when others then v_cegid := null; end;
    if v_cegid is null or jsonb_typeof(v_cegid) <> 'array' then continue; end if;
    n_otras := n_otras + (select count(*) from jsonb_array_elements(v_cegid) c where (c ->> 'modalidad') is distinct from '2' and coalesce((c ->> 'importe')::numeric, 0) > 0);
    select coalesce(jsonb_agg(jsonb_build_object('codigo', c ->> 'codigo', 'nombre', left(btrim(c ->> 'nombre'), 120), 'importe', round((c ->> 'importe')::numeric, 2))
                              order by (c ->> 'codigo')::int, (c ->> 'importe')::numeric), '[]'::jsonb)
      into v_nuevo from jsonb_array_elements(v_cegid) c
     where (c ->> 'modalidad') = '2' and coalesce((c ->> 'importe')::numeric, 0) > 0 and (c ->> 'codigo') ~ '^\d{1,5}$';
    -- Sin ningún concepto mensual no se borra el sueldo que hay.
    if jsonb_array_length(v_nuevo) = 0 then continue; end if;
    select coalesce(jsonb_agg(jsonb_build_object('codigo', x.concepto_codigo, 'nombre', x.concepto_nombre, 'importe', x.importe)
                              order by x.concepto_codigo::int, x.importe), '[]'::jsonb)
      into v_hay from public.lab_persona_concepto x where x.employee_id = e.id and x.vigente_hasta is null and x.concepto_codigo ~ '^\d{1,5}$';
    -- Igual (códigos e importes; el nombre lo pone Cegid y no cuenta para decidir).
    if (select coalesce(jsonb_agg(jsonb_build_array(a ->> 'codigo', a -> 'importe')), '[]') from jsonb_array_elements(v_hay) a)
       = (select coalesce(jsonb_agg(jsonb_build_array(a ->> 'codigo', a -> 'importe')), '[]') from jsonb_array_elements(v_nuevo) a)
       and not exists (select 1 from public.lab_persona_concepto x where x.employee_id = e.id and x.vigente_hasta is null and x.concepto_codigo !~ '^\d{1,5}$') then continue; end if;
    -- Se cierra el de antes (si empezó hoy, se borra) y se abre el nuevo.
    delete from public.lab_persona_concepto where employee_id = e.id and vigente_hasta is null and vigente_desde >= v_hoy;
    update public.lab_persona_concepto set vigente_hasta = v_hoy - 1 where employee_id = e.id and vigente_hasta is null;
    insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde, company_id)
    select e.account_id, e.id, k.id, c ->> 'codigo', coalesce(nullif(c ->> 'nombre', ''), 'Concepto ' || (c ->> 'codigo')), (c ->> 'importe')::numeric, 'mes', 'pactado', v_hoy, e.company_id
      from jsonb_array_elements(v_nuevo) c;
    insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo)
    values (e.account_id, e.id, 'lab_persona_concepto', k.id, 'conceptos', v_hay, v_nuevo, v_hoy, 'Listado de Cegid');
    n_conceptos := n_conceptos + 1;
  end loop;
  return jsonb_build_object('personas', n_personas, 'irpf', n_irpf, 'sueldos', n_conceptos, 'lineas_sin_traer', n_otras);
end $$;
revoke all on function public._lab_cegid_ficha(uuid) from public, anon, authenticated;
grant execute on function public._lab_cegid_ficha(uuid) to service_role;

-- ── 3 · El servidor la llama con «ficha»: se añade a la lista de _lab_cegid_listado ──
do $$
declare r record; v_def text; v_firma constant text := 'public._lab_cegid_listado(uuid,text,jsonb)';
begin
  perform public._respaldar_funcion(v_firma, '20261229T1000');
  v_def := pg_get_functiondef(v_firma::regprocedure);
  if position('_lab_cegid_ficha' in v_def) > 0 then return; end if;  -- ya puesta
  for r in select * from (values
    (1, $a$when 'deshacer' then public.lab_listado_deshacer((p ->> 'lote')::uuid) end;$a$,
        $b$when 'ficha' then public._lab_cegid_ficha((p ->> 'lote')::uuid)
    when 'deshacer' then public.lab_listado_deshacer((p ->> 'lote')::uuid) end;$b$)
  ) x(n, antes, ahora) order by n loop
    if (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes) <> 1 then raise exception '% (trozo %): no está, o está más de una vez. Ha cambiado: no se toca.', v_firma, r.n; end if;
    v_def := replace(v_def, r.antes, r.ahora);
  end loop;
  execute v_def;
end $$;
