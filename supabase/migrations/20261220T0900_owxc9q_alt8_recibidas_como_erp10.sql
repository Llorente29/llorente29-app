-- supabase/migrations/20261220T0900_owxc9q_alt8_recibidas_como_erp10.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261220_owxc9q_alt8_recibidas_como_erp10_prueba.sql
--
-- ALT8 · LAS RECIBIDAS DEL ALTA, COMO ESTÁN EN ERP10 (REGLA 1). El primer cuadre de noche del 22 y el 78 (20/12) no cuadró por tres
-- fallos de «Traer de ERP10» (lo usan el alta de día, el alta en bloque y el botón de la empresa):
--   1. el TipoFactura de ERP10 no se guardaba: las de inversión del sujeto pasivo (7) y las de tipo 3 salían en Sumied como 1 o 5;
--      ahora cada recibida deja el suyo en conta_estimacion_erp10_tipo (la tabla del CUA1), también las ya traídas al volver a traer;
--   2. los tramos se guardaban en valor absoluto: una factura con un tramo negativo (un descuento) salía con él en positivo (el total
--      sí estaba bien). Ahora cada tramo lleva su signo respecto de la factura (en un abono, todo al revés, como antes);
--   3. una retención con su % y SIN cuota (15 % y 0 €) se perdía. Ahora entra con su tipo y 0 € (el 111 solo cuenta las que retienen).
-- Las ya traídas que Sumied creó de ERP10 (como = 'nueva', source = 'traida') se corrigen al volver a traer, solo si su base, su cuota y
-- su total son los de ERP10 y sus tramos son los de ERP10 en valor absoluto, sin tipo de I.V.A. ni recargo puestos a mano (es decir,
-- como los dejó la traída de antes); la retención, solo si no tiene ninguna. Se dice en los avisos, una por una.
--
-- Cambia en caliente una función (misma firma, por sustitución de texto medido, con respaldo) y añade una auxiliar. Sin tablas nuevas.
-- Nada en el camino del pedido. Se puede pasar dos veces (si ya lleva «ALT8», no se toca).
-- Vuelta atrás: supabase/vuelta-atras/20261220T0900_owxc9q_alt8_recibidas_como_erp10.down.sql

-- 1 · La auxiliar: corrige una recibida ya traída que Sumied creó de ERP10 ─────────────────────────────────────────────────────────
create or replace function public._conta_alt8_corregir_recibida(p_company uuid, p_account uuid, r jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_doc uuid; si public.supplier_invoice; v_total numeric; v_s int; v_base numeric; v_cuota numeric;
  v_nuevos text; v_viejos text; v_abs text; v_pct numeric; v_cret numeric; v_ret_ids uuid[]; v_cambia boolean := false;
begin
  select k.documento_id into v_doc from public.conta_estimacion_erp10 k
   where k.company_id = p_company and k.account_id = p_account and k.tipo = 'recibida' and k.como = 'nueva'
     and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int;
  if v_doc is null then return false; end if;
  select * into si from public.supplier_invoice i
   where i.id = v_doc and i.account_id = p_account and i.company_id = p_company and i.source = 'traida'
     and i.status not in ('anulada', 'descartada') and i.discarded_at is null;
  if si.id is null then return false; end if;
  v_total := nullif(r->>'total', '')::numeric;
  if v_total is null then return false; end if;
  v_s := case when v_total < 0 then -1 else 1 end;
  select coalesce(sum((x->>'base')::numeric), 0), coalesce(sum(coalesce(nullif(x->>'cuota', '')::numeric, 0)), 0) into v_base, v_cuota
    from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x;
  -- Solo si la factura es la misma: base, cuota y total (como los guarda la traída: en valor absoluto).
  if round(abs(v_total) * 100) <> round(coalesce(si.grand_total, 0) * 100) or round(abs(v_base) * 100) <> round(coalesce(si.tax_base_total, 0) * 100)
     or round(abs(v_cuota) * 100) <> round(coalesce(si.tax_total, 0) * 100) then
    return false;
  end if;

  -- Los tramos, con su signo respecto de la factura.
  select string_agg(format('%s|%s|%s', p, b, c), ';' order by p, b, c) into v_nuevos
    from (select round(coalesce(nullif(x->>'pct', '')::numeric, 0), 2) p, round(v_s * (x->>'base')::numeric, 2) b,
                 round(v_s * coalesce(nullif(x->>'cuota', '')::numeric, 0), 2) c
            from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x where coalesce(nullif(x->>'base', '')::numeric, 0) <> 0) t;
  -- Lo que guardaba la traída de antes del ALT8: los mismos tramos, en valor absoluto.
  select string_agg(format('%s|%s|%s', p, b, c), ';' order by p, b, c) into v_abs
    from (select round(coalesce(nullif(x->>'pct', '')::numeric, 0), 2) p, round(abs((x->>'base')::numeric), 2) b,
                 round(abs(coalesce(nullif(x->>'cuota', '')::numeric, 0)), 2) c
            from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x where coalesce(nullif(x->>'base', '')::numeric, 0) <> 0) t;
  select string_agg(format('%s|%s|%s', p, b, c), ';' order by p, b, c) into v_viejos
    from (select round(coalesce(t.vat_pct, 0), 2) p, round(t.base, 2) b, round(coalesce(t.vat_amount, 0), 2) c
            from public.supplier_invoice_tax t where t.supplier_invoice_id = v_doc) t;
  -- Solo se reescribe lo que dejó así la traída: los tramos de ERP10 en valor absoluto, sin tipo de I.V.A. ni recargo puestos a mano.
  -- Si alguien los cambió después (otro reparto, su tipo, recargo), no se toca.
  if v_nuevos is distinct from v_viejos and v_viejos is not distinct from v_abs
     and not exists (select 1 from public.supplier_invoice_tax t where t.supplier_invoice_id = v_doc
                      and (t.tax_rate_id is not null or coalesce(t.surcharge_amount, 0) <> 0 or t.surcharge_pct is not null)) then
    delete from public.supplier_invoice_tax where supplier_invoice_id = v_doc;
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_pct, surcharge_amount)
    select p_account, v_doc, coalesce(nullif(x->>'pct', '')::numeric, 0), v_s * (x->>'base')::numeric, v_s * coalesce(nullif(x->>'cuota', '')::numeric, 0), null, 0
      from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x where coalesce(nullif(x->>'base', '')::numeric, 0) <> 0;
    v_cambia := true;
  end if;

  -- La retención con su % y sin cuota: su tipo y 0 € (si hay un solo tipo de ese %).
  v_pct := abs(nullif(r->'retencion'->>'pct', '')::numeric);
  v_cret := abs(coalesce(nullif(r->'retencion'->>'cuota', '')::numeric, 0));
  if si.withholding_rate_id is null and coalesce(si.withholding_amount, 0) = 0 and coalesce(v_pct, 0) <> 0 and v_cret = 0 then
    select array_agg(w.id order by w.sort_order, w.code) into v_ret_ids from public.withholding_rate w
     where (w.is_system or w.account_id = p_account) and w.code <> 'capital' and w.rate > 0
       and (w.valid_from is null or w.valid_from <= si.invoice_date) and (w.valid_to is null or w.valid_to >= si.invoice_date)
       and abs(w.rate - v_pct) < 0.005;
    if coalesce(cardinality(v_ret_ids), 0) = 1 then
      update public.supplier_invoice set withholding_rate_id = v_ret_ids[1], withholding_amount = 0 where id = v_doc;
      v_cambia := true;
    end if;
  end if;
  return v_cambia;
end $$;
revoke all on function public._conta_alt8_corregir_recibida(uuid, uuid, jsonb) from public, anon, authenticated;
comment on function public._conta_alt8_corregir_recibida(uuid, uuid, jsonb) is
  'ALT8 · Al volver a traer de ERP10, corrige una recibida que Sumied creó de ERP10 (como nueva) si sus tramos (con su signo) o su retención sin cuota no son los de ERP10. Solo si base, cuota y total son los mismos. Solo la llama conta_estimacion_traer_erp10.';

-- 2 · «Traer de ERP10», por sustitución de texto medido ──────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.alt8_cambiar(p_firma text, p_cambios text[][])
returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'ALT8') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'ALT8: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261220T0900_owxc9q_alt8_recibidas_como_erp10');
  execute v_def;
end $$;

select pg_temp.alt8_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  -- a · el recuento de las corregidas
  array['n_repartidas int := 0; o_repartidos int := 0;',
        'n_repartidas int := 0; o_repartidos int := 0; n_corr int := 0;  -- ALT8', '1'],
  -- b · el TipoFactura de ERP10 de cada recibida, tal cual (también de las ya traídas)
  array['    for r in select value from jsonb_array_elements(coalesce(p_recibidas, ''[]''::jsonb)) loop' || chr(10) ||
        '      v_num := format(''n.º %s del %s (actividad %s)'', r->>''numero'', r->>''ejercicio'', r->>''actividad'');' || chr(10),
        '    for r in select value from jsonb_array_elements(coalesce(p_recibidas, ''[]''::jsonb)) loop' || chr(10) ||
        '      v_num := format(''n.º %s del %s (actividad %s)'', r->>''numero'', r->>''ejercicio'', r->>''actividad'');' || chr(10) ||
        '      -- ALT8 · Su TipoFactura de ERP10 (1, 3, 5, 7…), tal cual: decide su casilla del 303 (CUA1). También de las ya traídas.' || chr(10) ||
        '      if (r->>''tipo_factura'') ~ ''^[0-9]{1,4}$'' and (r->>''numero'') ~ ''^[0-9]{1,9}$'' and (r->>''numero'')::int > 0' || chr(10) ||
        '         and (r->>''actividad'') ~ ''^[0-9]{1,4}$'' and (r->>''ejercicio'') ~ ''^[0-9]{4}$'' and (r->>''ejercicio'')::int between 2000 and 2100 then' || chr(10) ||
        '        insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)' || chr(10) ||
        '        values (v_account, p_company, (r->>''ejercicio'')::int, (r->>''actividad'')::int, (r->>''numero'')::int, (r->>''tipo_factura'')::smallint)' || chr(10) ||
        '        on conflict (company_id, ejercicio, actividad, numero) do update set tipo_factura = excluded.tipo_factura, medido_en = now()' || chr(10) ||
        '         where public.conta_estimacion_erp10_tipo.tipo_factura is distinct from excluded.tipo_factura;' || chr(10) ||
        '      end if;' || chr(10), '1'],
  -- c · la ya traída: se corrige si Sumied la creó de ERP10 y sus tramos o su retención no son los de ERP10
  array['        n_ya := n_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>''ejercicio'', ''recibidas_ya''); continue;',
        '        -- ALT8 · La que Sumied creó de ERP10: si sus tramos o su retención sin cuota no son los de ERP10, se corrige (el total no cambia).' || chr(10) ||
        '        if public._conta_alt8_corregir_recibida(p_company, v_account, r) then' || chr(10) ||
        '          n_corr := n_corr + 1;' || chr(10) ||
        '          v_avisos := v_avisos || to_jsonb(format(''Recibida %s: corregida como está en ERP10 (el signo de sus tramos o su retención).'', v_num));' || chr(10) ||
        '        end if;' || chr(10) ||
        '        n_ya := n_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>''ejercicio'', ''recibidas_ya''); continue;', '1'],
  -- d · la retención con su % y sin cuota entra con su tipo y 0 €
  array['      if coalesce(v_ret_imp, 0) = 0 then' || chr(10) ||
        '        v_ret_imp := null;' || chr(10) ||
        '      else' || chr(10),
        '      -- ALT8 · También la que ERP10 lleva con su % y sin cuota (15 % y 0 €): entra con su tipo y 0 €.' || chr(10) ||
        '      if coalesce(v_ret_imp, 0) = 0 and coalesce(abs(nullif(r->''retencion''->>''pct'', '''')::numeric), 0) = 0 then' || chr(10) ||
        '        v_ret_imp := null;' || chr(10) ||
        '      else' || chr(10) ||
        '        v_ret_imp := coalesce(v_ret_imp, 0);' || chr(10), '1'],
  array['        if coalesce(cardinality(v_ret_ids), 0) = 1 then v_ret_id := v_ret_ids[1];' || chr(10) ||
        '        else v_ret_nota :=',
        '        if coalesce(cardinality(v_ret_ids), 0) = 1 then v_ret_id := v_ret_ids[1];' || chr(10) ||
        '        elsif v_ret_imp = 0 then v_ret_imp := null;  -- ALT8: sin cuota y sin tipo único, como antes (nada que mirar)' || chr(10) ||
        '        else v_ret_nota :=', '1'],
  -- e · cada tramo con su signo respecto de la factura (en un abono, al revés: como antes)
  array['select v_account, v_inv, coalesce(nullif(x->>''pct'', '''')::numeric, 0), abs((x->>''base'')::numeric), abs(coalesce(nullif(x->>''cuota'', '''')::numeric, 0)), null, 0',
        'select v_account, v_inv, coalesce(nullif(x->>''pct'', '''')::numeric, 0),' || chr(10) ||
        '             -- ALT8 · con su signo respecto de la factura (un descuento sigue en negativo), no en valor absoluto' || chr(10) ||
        '             case when v_total < 0 then -1 else 1 end * (x->>''base'')::numeric,' || chr(10) ||
        '             case when v_total < 0 then -1 else 1 end * coalesce(nullif(x->>''cuota'', '''')::numeric, 0), null, 0', '1'],
  -- f · en lo que devuelve
  array['''renumeradas'', n_renum, ''repartidas'', n_repartidas)',
        '''renumeradas'', n_renum, ''repartidas'', n_repartidas, ''corregidas'', n_corr)', '1']
]);
