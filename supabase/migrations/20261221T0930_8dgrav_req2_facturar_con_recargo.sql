-- supabase/migrations/20261221T0930_8dgrav_req2_facturar_con_recargo.sql
-- cambia: public.conta_venta_guardar · prueba: supabase/staging/sql/20261221_req2_facturar_con_recargo_prueba.sql
-- cambia: public.conta_motivos_para_validar · prueba: supabase/staging/sql/20261221_req2_facturar_con_recargo_prueba.sql
-- cambia: public.conta_venta_modificar_emitida · prueba: supabase/staging/sql/20261221_req2_facturar_con_recargo_prueba.sql
-- cambia: public.conta_venta_copiar · prueba: supabase/staging/sql/20261221_req2_facturar_con_recargo_prueba.sql
--
-- REQ2 · FACTURAR CON RECARGO DE EQUIVALENCIA DESDE SUMIED (Julio, 19/12: «hay que hacerlo»). El 303 lo lleva desde REQ1 (#1370) y
-- el 390 desde el PR #1471. Hasta hoy, conta_venta_guardar paraba cualquier factura con recargo («el libro y el 303 aún no saben
-- llevarlo»). Lo demás ya estaba: _conta_venta_cifras calcula el recargo por tipo (tax_rate.surcharge_rate: 5,2 con el 21, 1,4 con el
-- 10, 0,5 con el 4), _conta_venta_apuntes lo lleva a la 477 en su apunte, conta_venta_emitir lo pone en el libro de IVA
-- (vat_book_entry.surcharge_amount) y Verifactu lo declara (_verifactu_desglose: tipo_recargo y cuota_recargo).
-- Desde esta:
--   1. Se puede guardar una factura con recargo, solo a un cliente marcado «recargo de equivalencia» en su ficha
--      (customer_fiscal.equivalence_surcharge: el minorista en recargo, Ley 37/1992, art. 154 y 156). Si no, no se guarda y lo dice.
--   2. Con recargo, cada línea con I.V.A. va al 21, 10 o 4 % (los que el 303 y el 390 saben poner); una sin I.V.A. no lleva recargo.
--   3. EL ASIENTO SE VALIDA: _conta_venta_apuntes lleva el recargo a la 477 en un apunte SIN tipo ni libro (su base y su tipo ya están
--      en el apunte del I.V.A. y en el libro, surcharge_amount), y conta_motivos_para_validar no dejaba pasar una 477 sin tipo («un
--      apunte de IVA lleva base, tipo y libro registro»; medido en la base local: «No se valida: apunte 4 (47700021)…»). Ahora la deja
--      pasar SOLO en el asiento de una factura de venta de Sumied con recargo (o su contraasiento) y solo si la 477 sin tipo suma, al
--      céntimo, su recargo (el de sus cifras: _conta_venta_cifras, o _conta_venta_diferencia en una rectificativa). Cualquier otra 477
--      sin tipo sigue parada como hasta hoy.
--   4. «Modificar» una emitida (conta_venta_modificar_emitida) con las mismas reglas: el recargo no cambia (se corrige con una
--      rectificativa), el cliente nuevo tiene que estar en recargo y las líneas, en 21/10/4. «Copiar» (conta_venta_copiar) copia el
--      recargo (antes la copia salía sin él).
--   5. La rectificativa y la resumen de un cierre llevan el recargo que ya tenían (conta_venta_corregir lo copia): no se elige. Y si no viene
--      la clave «recargo», la factura se queda con el que tenía (antes, sin la clave, se quitaba).
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpo de partida = producción 21/12, cada trozo medido una vez),
-- con respaldo. Se puede pasar dos veces (marca «REQ2»). Ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T0930_8dgrav_req2_facturar_con_recargo.down.sql

create or replace function pg_temp.req2f_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'REQ2: no está %.', p_firma; end if;
  if strpos(v_def, 'REQ2') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'REQ2: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261221T0930_8dgrav_req2_facturar_con_recargo');
  execute v_def;
end $$;

select pg_temp.req2f_cambiar('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', array[
  -- 1 · Fuera el bloqueo.
  array['  -- El recargo de equivalencia aún no: hoy ninguna 477 se valida sin su tipo' || chr(10) ||
        '  -- y su cuota, y el 303 no sabe dónde va el recargo («recargo» en' || chr(10) ||
        '  -- conta_impuesto_303_cajas). La columna queda preparada; se abre con su' || chr(10) ||
        '  -- propio encargo.' || chr(10) ||
        '  if coalesce((p_datos->>''recargo'')::boolean, false) then' || chr(10) ||
        '    raise exception ''El recargo de equivalencia todavía no se puede facturar desde Sumied: el libro y el 303 aún no saben llevarlo.'' using errcode = ''0A000'';' || chr(10) ||
        '  end if;' || chr(10),
        '  -- REQ2: el recargo de equivalencia se factura (el 303 y el 390 lo llevan). Se comprueba abajo, con la factura ya escrita.' || chr(10), '1'],
  -- 2 · La rectificativa, el de la que corrige; sin la clave, el que tenía.
  array['    surcharge = coalesce((p_datos->>''recargo'')::boolean, false),' || chr(10),
        '    -- REQ2: la rectificativa (y la de un cierre) lleva el recargo que ya tenía; sin la clave «recargo», el que tenía.' || chr(10) ||
        '    surcharge = case when v_f.doc_type = ''rectificativa'' or v_f.origin = ''cierre_dia'' then v_f.surcharge' || chr(10) ||
        '                     when p_datos ? ''recargo'' then coalesce((p_datos->>''recargo'')::boolean, false) else surcharge end,' || chr(10), '1'],
  -- 3 · Solo a un cliente en recargo.
  array['  -- Las líneas, de nuevo enteras (una rectificativa para anular no tiene líneas que cambiar).' || chr(10),
        '  -- REQ2: el recargo, solo a un cliente marcado «recargo de equivalencia» en su ficha (el minorista en recargo). La rectificativa' || chr(10) ||
        '  -- y la de un cierre no se miran: llevan lo de la que corrigen.' || chr(10) ||
        '  if (select ci.surcharge from public.customer_invoice ci where ci.id = v_id) and v_f.doc_type <> ''rectificativa''' || chr(10) ||
        '     and v_f.origin is distinct from ''cierre_dia''' || chr(10) ||
        '     and not exists (select 1 from public.customer_fiscal cf where cf.party_id = v_party and cf.equivalence_surcharge) then' || chr(10) ||
        '    raise exception ''El recargo de equivalencia solo va a un cliente en ese régimen (un minorista): márcalo en su ficha de Contactos o quita el recargo de la factura.''' || chr(10) ||
        '      using errcode = ''23514'', hint = ''recargo'';' || chr(10) ||
        '  end if;' || chr(10) || chr(10) ||
        '  -- Las líneas, de nuevo enteras (una rectificativa para anular no tiene líneas que cambiar).' || chr(10), '1'],
  -- 4 · Con recargo, solo los tipos que el 303 y el 390 saben poner.
  array['        raise exception ''La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10),
        '        raise exception ''La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10) ||
        '      -- REQ2: con recargo, una línea con I.V.A. va al 21, 10 o 4 % (recargo 5,2, 1,4 o 0,5 %): los que el 303 y el 390 saben poner.' || chr(10) ||
        '      if v_t.treatment = ''taxed'' and v_t.rate <> 0 and (select ci.surcharge from public.customer_invoice ci where ci.id = v_id)' || chr(10) ||
        '         and not ((v_t.rate = 21 and v_t.surcharge_rate = 5.2) or (v_t.rate = 10 and v_t.surcharge_rate = 1.4) or (v_t.rate = 4 and v_t.surcharge_rate = 0.5)) then' || chr(10) ||
        '        raise exception ''La línea %: con recargo de equivalencia, el I.V.A. va al 21, 10 o 4 %% (recargo 5,2, 1,4 o 0,5 %%); «%» no lo lleva.'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10), '1']
]);

-- «Modificar» una emitida: las mismas reglas que guardar.
select pg_temp.req2f_cambiar('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['  if coalesce((v_d->>''recargo'')::boolean, false) then' || chr(10) ||
        '    raise exception ''El recargo de equivalencia todavía no se puede facturar desde Sumied: el libro y el 303 aún no saben llevarlo.'' using errcode = ''0A000'';' || chr(10) ||
        '  end if;' || chr(10),
        '  -- REQ2: el recargo de equivalencia de una emitida no cambia: se corrige con una rectificativa.' || chr(10) ||
        '  if v_d ? ''recargo'' and coalesce((v_d->>''recargo'')::boolean, false)' || chr(10) ||
        '     is distinct from coalesce((select ci.surcharge from public.customer_invoice ci where ci.id = p_id), false) then' || chr(10) ||
        '    raise exception ''El recargo de equivalencia de una factura emitida no se cambia: hazle una rectificativa.'' using errcode = ''23514'', hint = ''recargo'';' || chr(10) ||
        '  end if;' || chr(10), '1'],
  array['    if v_f.customer ? ''correo'' then v_cli := v_cli || jsonb_build_object(''correo'', v_f.customer->''correo''); end if;' || chr(10),
        '    if v_f.customer ? ''correo'' then v_cli := v_cli || jsonb_build_object(''correo'', v_f.customer->''correo''); end if;' || chr(10) ||
        '    -- REQ2: con recargo, el cliente nuevo tiene que estar en recargo (su ficha).' || chr(10) ||
        '    if v_f.surcharge and not exists (select 1 from public.customer_fiscal cf where cf.party_id = v_party and cf.equivalence_surcharge) then' || chr(10) ||
        '      raise exception ''La factura lleva recargo de equivalencia y ese cliente no está en ese régimen: márcalo en su ficha de Contactos o hazle una rectificativa.'' using errcode = ''23514'', hint = ''recargo'';' || chr(10) ||
        '    end if;' || chr(10), '1'],
  array['        raise exception ''La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10),
        '        raise exception ''La línea %: «%» aún no se puede facturar aquí (solo IVA general, reducido, superreducido o sin IVA).'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10) ||
        '      -- REQ2: con recargo, una línea con I.V.A. va al 21, 10 o 4 % (recargo 5,2, 1,4 o 0,5 %).' || chr(10) ||
        '      if v_f.surcharge and v_t.treatment = ''taxed'' and v_t.rate <> 0' || chr(10) ||
        '         and not ((v_t.rate = 21 and v_t.surcharge_rate = 5.2) or (v_t.rate = 10 and v_t.surcharge_rate = 1.4) or (v_t.rate = 4 and v_t.surcharge_rate = 0.5)) then' || chr(10) ||
        '        raise exception ''La línea %: con recargo de equivalencia, el I.V.A. va al 21, 10 o 4 %% (recargo 5,2, 1,4 o 0,5 %%); «%» no lo lleva.'', v_pos, v_t.name using errcode = ''22023'';' || chr(10) ||
        '      end if;' || chr(10), '1']
]);

-- «Copiar»: la copia lleva el recargo de la copiada (si el cliente ya no está en recargo, guardar lo dice).
select pg_temp.req2f_cambiar('public.conta_venta_copiar(uuid,text)', array[
  array['''correo'', v_f.email_to, ''retencion_id'', v_f.withholding_rate_id),',
        '''correo'', v_f.email_to, ''retencion_id'', v_f.withholding_rate_id, ''recargo'', v_f.surcharge),  -- REQ2', '1']
]);

select pg_temp.req2f_cambiar('public.conta_motivos_para_validar(uuid)', array[
  array['v_hay_isp boolean;', 'v_hay_isp boolean; v_recargo_ok boolean := false; v_rec_venta numeric; v_rec_477 numeric; /* REQ2 */', '1'],
  array['where l.entry_id = p_entry and a.template_code like ''472%'' and t.treatment in (''intra_eu'', ''reverse_charge''));' || chr(10),
        'where l.entry_id = p_entry and a.template_code like ''472%'' and t.treatment in (''intra_eu'', ''reverse_charge''));' || chr(10) || chr(10) ||
        '    -- REQ2 (20261221T0930): el recargo de equivalencia de una factura de venta de Sumied va a la 477 SIN tipo ni libro (su base y' || chr(10) ||
        '    -- su tipo están en el apunte del I.V.A. y en el libro, vat_book_entry.surcharge_amount). Se libra solo ese asiento (o su' || chr(10) ||
        '    -- contraasiento), y solo si la 477 sin tipo suma, al céntimo, el recargo de la factura (sus cifras; en una rectificativa, la' || chr(10) ||
        '    -- diferencia). Cualquier otra 477 sin tipo, como siempre.' || chr(10) ||
        '    if v_e.source_type in (''customer_invoice'', ''reversal'') then' || chr(10) ||
        '      select case when o.id = v_e.id then 1 else -1 end * coalesce((case when ci.doc_type = ''rectificativa'' then public._conta_venta_diferencia(ci.id)' || chr(10) ||
        '                                                                          else public._conta_venta_cifras(ci.id) end ->> ''recargo'')::numeric, 0)' || chr(10) ||
        '        into v_rec_venta' || chr(10) ||
        '        from public.journal_entry o join public.customer_invoice ci on ci.id = o.source_id and ci.account_id = o.account_id and ci.company_id = o.company_id' || chr(10) ||
        '       where o.id = case when v_e.source_type = ''reversal'' then v_e.reverses_entry_id else v_e.id end' || chr(10) ||
        '         and o.source_type = ''customer_invoice'' and ci.surcharge;' || chr(10) ||
        '      select coalesce(sum(l.credit - l.debit), 0) into v_rec_477 from public.journal_line l join public.company_account a on a.id = l.company_account_id' || chr(10) ||
        '       where l.entry_id = p_entry and a.template_code like ''477%'' and l.tax_rate_id is null;' || chr(10) ||
        '      v_recargo_ok := coalesce(v_rec_venta, 0) <> 0 and v_rec_477 = v_rec_venta;' || chr(10) ||
        '    end if;' || chr(10), '1'],
  array['and not (a.template_code like ''477%'' and v_hay_isp)', 'and not (a.template_code like ''477%'' and (v_hay_isp or v_recargo_ok))  -- REQ2', '1'],
  array['elsif not v_hay_isp and v_auto_477 <> 0 and not v_cierre and not v_liquidacion then',
        'elsif not v_hay_isp and v_auto_477 <> 0 and not v_cierre and not v_liquidacion and not v_recargo_ok then  -- REQ2', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'REQ2') = 0
     or strpos(pg_get_functiondef('public.conta_venta_copiar(uuid,text)'::regprocedure), 'REQ2') = 0 then
    raise exception 'REQ2: conta_venta_modificar_emitida o conta_venta_copiar no han quedado cambiadas.';
  end if;
  if strpos(pg_get_functiondef('public.conta_motivos_para_validar(uuid)'::regprocedure), 'REQ2') = 0 then
    raise exception 'REQ2: conta_motivos_para_validar no ha quedado cambiada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_motivos_para_validar') <> 1 then
    raise exception 'REQ2: hay una sobrecarga de conta_motivos_para_validar.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)'::regprocedure), 'REQ2') = 0
     or strpos(pg_get_functiondef('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)'::regprocedure), 'todavía no se puede facturar') > 0 then
    raise exception 'REQ2: conta_venta_guardar no ha quedado cambiada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_venta_guardar') <> 1 then
    raise exception 'REQ2: hay una sobrecarga de conta_venta_guardar.';
  end if;
end $$;
