-- supabase/migrations/20261219T1830_ret2b_tipo_retencion_emitidas.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261219_ret2b_tipo_retencion_prueba.sql
-- RET2b (19/12) · Guardar el TipoRetencion y la BaseRetencion de ERP10 en las emitidas del autónomo en estimación.
-- Solo añade dos columnas (nulas) y la función las rellena al traer; lo ya traído se queda en NULL hasta volver a traer.
alter table public.conta_estimacion_emitida add column if not exists retencion_tipo_erp10 smallint;
alter table public.conta_estimacion_emitida add column if not exists retencion_base numeric;
comment on column public.conta_estimacion_emitida.retencion_tipo_erp10 is 'RET2b · TipoRetencion de ERP10 (1 profesionales, 5 módulos al 1 %…), tal como viene de la API.';
comment on column public.conta_estimacion_emitida.retencion_base is 'RET2b · BaseRetencion de ERP10 (la base sobre la que se retiene), tal como viene de la API.';

select public._respaldar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261219T1830_ret2b_tipo_retencion_emitidas');
create or replace function public.conta_estimacion_traer_erp10_ingresos(p_company uuid, p_emitidas jsonb, p_otros jsonb, p_actividades jsonb, p_ensayo boolean DEFAULT true, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_mapa jsonb := '{}'::jsonb; v_sin jsonb := '{}'::jsonb; v_por jsonb := '{}'::jsonb; v_avisos jsonb := '[]'::jsonb;
  v_ca public.company_activity;
  v_supl numeric; v_sin_supl jsonb; v_quita int; -- IMP4 · El suplido de una emitida.
  r jsonb; v_act uuid; v_grupo text; v_fecha date; v_total numeric; v_num text; v_ya uuid; v_id uuid; v_numero int; v_imp numeric; v_conc text;
  e_nuevas int := 0; e_casadas int := 0; e_ya int := 0; e_mal int := 0; n_sin int := 0;
  o_nuevos int := 0; o_casados int := 0; o_ya int := 0; o_mal int := 0; o_renum int := 0;
  -- GRP1 · Las repartidas en varios grupos.
  v_lineas jsonb; v_mal text; e_repartidas int := 0; o_repartidos int := 0;
begin
  if not exists (select 1 from public.company_tax_profile where company_id = p_company and account_id = v_account
                  and tax_regime in ('directa_normal', 'directa_simplificada')) then
    raise exception 'Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.' using errcode = '22023';
  end if;
  if p_emitidas is not null and jsonb_typeof(p_emitidas) <> 'array' or p_otros is not null and jsonb_typeof(p_otros) <> 'array'
     or p_actividades is not null and jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'Las emitidas, los otros ingresos y las actividades van en listas.' using errcode = '22023';
  end if;

  begin
    -- Las actividades atadas: de esta empresa y vivas (o de baja con su número: lo de años pasados también es suyo).
    for r in select value from jsonb_array_elements(coalesce(p_actividades, '[]'::jsonb)) loop
      select * into v_ca from public.company_activity where id = nullif(r->>'actividad_id', '')::uuid and company_id = p_company and account_id = v_account;
      if v_ca.id is null or (v_ca.erp10_number is not null and v_ca.erp10_number <> (r->>'numero')::int) then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: la de Sumied a la que se ataba no es de esta empresa o ya es otra actividad de ERP10; no se ata.', r->>'numero'));
        continue;
      end if;
      v_mapa := v_mapa || jsonb_build_object(r->>'numero', v_ca.id);
    end loop;

    -- ── Las emitidas ──
    for r in select value from jsonb_array_elements(coalesce(p_emitidas, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'emitida'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        e_ya := e_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_total := nullif(r->>'total', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or v_total is null or extract(year from v_fecha)::int not between (r->>'ejercicio')::int - 1 and (r->>'ejercicio')::int + 1 then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: sin fecha o sin total en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      -- GRP1 · Repartida en varios grupos (ING2..5 con IMPI1..5): entra con todas sus líneas, que suman su base.
      -- IMP4 · Con SUPLIDO (SUPLI de ERP10): ERP10 lo apunta como un grupo más (el 07, por su importe), y entonces los grupos suman
      -- la base MÁS el suplido. El suplido no es ingreso (art. 78.Tres.3 de la Ley del I.V.A.: fuera de la base; no va al 130 ni
      -- al 303): se quita el grupo que es el suplido (el último con su importe), lo demás tiene que sumar la base, y el suplido se
      -- guarda como suplido (conta_estimacion_emitida.suplido; el total de la factura lo lleva dentro, como en Facturación).
      v_supl := coalesce(nullif(r->>'suplido', '')::numeric, 0);
      v_lineas := case when jsonb_typeof(r->'grupos') = 'array' and jsonb_array_length(r->'grupos') > 1 then r->'grupos' end;
      v_mal := null;
      if v_lineas is not null then
        select string_agg(distinct coalesce(x->>'grupo', ''), ', ') into v_mal from jsonb_array_elements(v_lineas) x
         where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'ingresos' and g.codigo = x->>'grupo');
        if v_mal is not null then
          v_mal := format('Emitida %s: va repartida en grupos de ingresos que no existen (%s); no entra. Mira sus grupos en ERP10 y vuelve a importar.', v_num, v_mal);
        elsif round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100)
              not in (round((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x) * 100),
                      -round((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x) * 100)) then
          -- IMP4 · ¿Suman la base más el suplido? El grupo del suplido sale de las líneas.
          v_sin_supl := null;
          if v_supl <> 0 and abs(round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100))
                             = abs(round(((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x) + v_supl) * 100)) then
            select max(x.o) into v_quita from jsonb_array_elements(v_lineas) with ordinality x(v, o)
             where abs(round((x.v->>'importe')::numeric * 100)) = abs(round(v_supl * 100));
            if v_quita is not null then
              select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) into v_sin_supl from jsonb_array_elements(v_lineas) with ordinality x(v, o) where x.o <> v_quita;
            end if;
          end if;
          if v_sin_supl is not null then
            -- Con un solo grupo después de quitar el suplido, la factura entera con ese grupo (como siempre).
            if jsonb_array_length(v_sin_supl) = 1 then v_grupo := v_sin_supl->0->>'grupo'; v_lineas := null; else v_lineas := v_sin_supl; v_grupo := v_sin_supl->0->>'grupo'; end if;
          else
            v_mal := format('Emitida %s: los importes de sus grupos suman %s € y su base %s €%s; no entra. Corrige en ERP10 los importes de sus grupos para que sumen la base%s y vuelve a importar.', v_num,
              (select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x),
              (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
              case when v_supl <> 0 then format(' (con %s € de suplido)', v_supl) else '' end,
              case when v_supl <> 0 then ' (o la base más el suplido)' else '' end);
          end if;
        end if;
        if v_mal is not null then
          e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran'); v_avisos := v_avisos || to_jsonb(v_mal); continue;
        end if;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      -- ¿Ya está en Sumied como factura suya (emitida en Facturación)? El mismo número y el mismo total: es ésa, no se duplica.
      select ci.id into v_ya from public.customer_invoice ci
       where ci.account_id = v_account and ci.company_id = p_company and ci.status = 'emitida'
         and nullif(btrim(coalesce(r->>'factura', '')), '') is not null
         and public.conta_clave_numero(ci.number_text) = public.conta_clave_numero(r->>'factura')
         and round(ci.total * 100) = round(v_total * 100)
       order by ci.created_at limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        e_casadas := e_casadas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_casadas'); continue;
      end if;
      insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_id, actividad_erp10,
        cliente_nombre, cliente_nif, grupo, concepto, tramos, base, iva, recargo, retencion_pct, retencion, retencion_tipo_erp10, retencion_base, total,
        cobro_fecha, cobro_importe, cobro_datos, creado_por, creado_por_nombre, suplido)
      values (v_account, p_company, (r->>'ejercicio')::int, (r->>'numero')::int, nullif(btrim(coalesce(r->>'factura', '')), ''), v_fecha, v_act, (r->>'actividad')::int,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 120), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 20), ''), v_grupo,
        nullif(left(btrim(coalesce(r->>'concepto', '')), 200), ''), coalesce(r->'tramos', '[]'::jsonb),
        (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        (select coalesce(sum((x->>'cuota')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        coalesce(nullif(r->>'recargo', '')::numeric, 0), nullif(r->'retencion'->>'pct', '')::numeric, coalesce(nullif(r->'retencion'->>'cuota', '')::numeric, 0),
        nullif(r->'retencion'->>'tipo', '')::smallint, nullif(r->'retencion'->>'base', '')::numeric, v_total,
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then coalesce(nullif(r->>'importe_cobrado', '')::numeric, v_total) end,
        case when nullif(r->>'cobrada', '') is not null then 'Cobrada en ERP10' end, auth.uid(), coalesce(v_quien, 'ERP10'), nullif(v_supl, 0))
      returning id into v_id;
      -- GRP1 · La repartida, con todas sus líneas (la base de cada grupo; I.V.A., recargo y retención en proporción).
      if v_lineas is not null then perform public._conta_estimacion_lineas_escribir(null, v_id, v_lineas); e_repartidas := e_repartidas + 1; end if;
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      e_nuevas := e_nuevas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_nuevas');
    end loop;

    -- ── Los otros ingresos (como los otros gastos del REC1) ──
    for r in select value from jsonb_array_elements(coalesce(p_otros, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'otro_ingreso'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        o_ya := o_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      -- IMP4 · Uno a 0 € entra a 0 €, con su número y su grupo, como está en ERP10; solo no entra el que no tiene fecha de su año.
      v_imp := coalesce(nullif(r->>'importe', '')::numeric, 0);
      v_grupo := r->>'grupo';
      if v_fecha is null or extract(year from v_fecha)::int <> (r->>'ejercicio')::int then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: en ERP10 no tiene fecha, o la tiene de otro año; no entra. Ponle en ERP10 una fecha de su año y vuelve a importar.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      -- GRP1 · Repartido en varios grupos: sus líneas, que suman su importe y con grupos que existen.
      v_lineas := case when jsonb_typeof(r->'lineas') = 'array' and jsonb_array_length(r->'lineas') > 1 then r->'lineas' end;
      if v_lineas is not null and (exists (select 1 from jsonb_array_elements(v_lineas) x where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'ingresos' and g.codigo = x->>'grupo'))
          or exists (select 1 from jsonb_array_elements(v_lineas) x where coalesce(nullif(x->>'importe', '')::numeric, 0) = 0)
          or round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100) <> round(v_imp * 100)) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: sus grupos no existen todos o sus importes no suman %s €; no entra.', v_num, v_imp)); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      select m.id into v_ya from public.conta_otro_movimiento m
       where m.company_id = p_company and m.account_id = v_account and m.tipo = 'ingreso' and m.fecha = v_fecha
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = m.id)
         and (select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) = v_imp
         and exists (select 1 from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id and l.grupo = v_grupo)
       order by m.numero limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        o_casados := o_casados + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_casados'); continue;
      end if;
      v_numero := (r->>'numero')::int;
      perform 1 from public.company where id = p_company for update;
      if exists (select 1 from public.conta_otro_movimiento m where m.company_id = p_company and m.tipo = 'ingreso'
                  and m.ejercicio = (r->>'ejercicio')::int and m.numero = v_numero) then
        select coalesce(max(m.numero), 0) + 1 into v_numero from public.conta_otro_movimiento m
         where m.company_id = p_company and m.tipo = 'ingreso' and m.ejercicio = (r->>'ejercicio')::int;
        o_renum := o_renum + 1;
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: entra con el número %s de Sumied (el %s ya lo tiene otro ingreso de este año).', v_num, v_numero, r->>'numero'));
      end if;
      v_conc := left(btrim(coalesce(nullif(btrim(r->>'concepto'), ''), nullif(btrim(r->>'cliente'), ''), 'Otro ingreso de ERP10')), 40);
      insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif,
        cobro_fecha, cobro_datos, creado_por, creado_por_nombre, cambiado_por_nombre)
      values (v_account, p_company, 'ingreso', (r->>'ejercicio')::int, v_numero, v_fecha, v_act,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 40), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 15), ''),
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then 'Cobrado en ERP10' end,
        auth.uid(), coalesce(v_quien, 'ERP10'), coalesce(v_quien, 'ERP10'))
      returning id into v_id;
      insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe)
      select v_id, v_account, x.ordinality, x.value->>'grupo', v_conc, (x.value->>'importe')::numeric
        from jsonb_array_elements(coalesce(v_lineas, jsonb_build_array(jsonb_build_object('grupo', v_grupo, 'importe', v_imp)))) with ordinality x;
      if v_lineas is not null then o_repartidos := o_repartidos + 1; end if;
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      o_nuevos := o_nuevos + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_nuevos');
    end loop;

    if coalesce(p_ensayo, true) then
      raise exception 'imp2: ensayo, se deshace' using errcode = 'RE001';
    end if;
  exception when sqlstate 'RE001' then
    null;
  end;

  select v_avisos || coalesce(jsonb_agg(to_jsonb(format('Actividad %s de ERP10: %s %s no %s porque esa actividad no está atada a ninguna de Sumied.',
           k, v, case when v::int = 1 then 'documento' else 'documentos' end, case when v::int = 1 then 'entra' else 'entran' end)) order by k), '[]'::jsonb)
    into v_avisos from jsonb_each_text(v_sin) as x(k, v);
  return jsonb_build_object('ensayo', coalesce(p_ensayo, true), 'por_ejercicio', v_por,
    'emitidas', jsonb_build_object('nuevas', e_nuevas, 'casadas', e_casadas, 'ya', e_ya, 'no_entran', e_mal, 'repartidas', e_repartidas),
    'otros', jsonb_build_object('nuevos', o_nuevos, 'casados', o_casados, 'ya', o_ya, 'renumerados', o_renum, 'no_entran', o_mal, 'repartidos', o_repartidos),
    'documentos_sin_atar', n_sin, 'avisos', v_avisos,
    'texto', format('%s %s %s y %s %s.%s%s',
      case when coalesce(p_ensayo, true) then 'Entrarían' else 'Traídas' end,
      e_nuevas + e_casadas, case when e_nuevas + e_casadas = 1 then 'factura emitida' else 'facturas emitidas' end,
      o_nuevos + o_casados, case when o_nuevos + o_casados = 1 then 'otro ingreso' else 'otros ingresos' end,
      case when e_ya + o_ya > 0 then format(' Ya traído antes: %s.', e_ya + o_ya) else '' end,
      case when e_mal + o_mal + n_sin > 0 then format(' No %s: %s (abajo, por qué).', case when e_mal + o_mal + n_sin = 1 then 'entra' else 'entran' end, e_mal + o_mal + n_sin) else '' end));
end $function$

;
