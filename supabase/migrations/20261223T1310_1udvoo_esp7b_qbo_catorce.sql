-- supabase/migrations/20261223T1310_1udvoo_esp7b_qbo_catorce.sql
--
-- ESP7b · LOS 14 DOCUMENTOS DE QBO QUE EN ERP10 ESTÁN DE OTRA MANERA, COMO EN ERP10, Y LA LLAVE PUESTA (22/12). Solo la empresa de QBO (58e574ec-…).
-- Julio, 22/12, en la tarjeta del hilo: «Sí, y que se igualen solos». Vistos uno a uno en la primera comparación (enero a diciembre de 2026, solo mirando).
-- Aquí no hay nombres ni NIF (T11): cuentas, fechas e importes.
--
--   · Los 3 que nacieron en Sumied se cambian aquí, porque la ESP7 no toca lo que salió de Sumied:
--       2/412  · la fecha del asiento: 01/11/2026 → 30/11/2026 (734,60; mismo trimestre, su línea del libro de IVA no cambia).
--       3/4324 · el cobro de 84,70: de la cuenta 43000477 a la 43000290. A qué factura se aplicó no cambia.
--       3/4358 · de los 1.060,00 al haber de la 57200003, 1.000,00 a la 52100082 (se crea si falta, con el nombre pendiente).
--   · A los 11 traídos se les da el sí: los iguala la función en sus vueltas siguientes, leyendo ERP10 en ese momento, uno a uno y con su copia.
--     El cobro 3/4047 va antes que su factura 1/2916: así lo cobrado la sigue al cambiar de cliente.
--     La ficha suelta de la factura del 2/390 (repetida, y borrada en ERP10) se enlaza a su asiento, para que se vaya con él.
--   · La llave igualar_cambios de QBO, encendida.
-- PARA, sin tocar nada, si uno de los 14 no está como se vio. La segunda vez no hace nada.
-- Cada parada lleva su código (E7B01…), porque el registro del ensayo, que es público, solo enseña el código.
--
-- destruye: update en journal_entry, journal_line, supplier_invoice y conta_erp10_traida_sola de una empresa. Por eso pide autorizo. Copia de los 3 en
-- conta_erp10_cambio_hecho. Nada en el camino del pedido.
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261223T1310_1udvoo_esp7b_qbo_catorce.down.sql

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  c_quien constant text := 'Claude (aprobado por Julio, 22/12)';
  c_dia constant uuid := 'b8016868-319e-414d-9633-ffe9956df9ed'; c_cobro constant uuid := '9aef36d6-3b97-4c6a-9260-30c8bd6d6b6d'; c_tpv constant uuid := 'd74f27c0-3b0a-4425-ba9d-b88bae963ddd';
  c_once constant text[] := array['2026|3|4047', '2026|1|2916', '2026|2|390', '2026|2|381', '2026|2|419', '2026|3|2289', '2026|3|2597', '2026|3|3356', '2026|3|3759', '2026|3|3763', '2026|3|3809'];
  c_tres constant text[] := array['2026|2|412', '2026|3|4324', '2026|3|4358'];
  v_visto text; v_n int; v_mal text; v_desde bigint; v_cta uuid; v_party uuid; v_antes jsonb := '{}'; r record;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then raise notice 'ESP7b · 1310: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.conta_erp10_cambio_hecho where company_id = v_e and clave = any (c_tres)) then raise notice 'ESP7b · 1310: ya estaba hecha.'; return; end if;

  -- Los candados de quien contabiliza, en su orden (como conta_erp10_cambio_igualar).
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- LA GUARDA: los 14, como se vieron. -------------------------------------------------------------------------------------
  select count(*), string_agg(concat_ws(' ', c.numero, c.tipo, c.fecha, coalesce(c.importe_sumied, 0), coalesce(c.importe_erp10, 0)), '; ' order by c.numero collate "C") into v_n, v_visto
    from public.conta_erp10_cambio c where c.company_id = v_e and c.clave = any (c_once || c_tres) and c.estado = 'consultar' and not c.buscar and not c.se_puede;
  if v_visto is distinct from '1/2916 cambiado 2026-10-20 60.50 60.50; 2/381 cambiado 2026-08-31 10.91 10.91; 2/390 borrado 2026-10-01 159.45 0; 2/412 cambiado 2026-11-01 734.60 734.60; 2/419 nuevo 2026-10-08 0 199.63; '
     || '3/2289 nuevo 2026-05-14 0 43.45; 3/2597 nuevo 2026-07-02 0 32.25; 3/3356 cambiado 2026-09-06 150.00 150.00; 3/3759 cambiado 2026-10-05 150.00 150.00; 3/3763 cambiado 2026-10-07 1000.00 1000.00; '
     || '3/3809 cambiado 2026-10-16 1060.00 1060.00; 3/4047 cambiado 2026-10-20 60.50 60.50; 3/4324 cambiado 2026-11-04 84.70 84.70; 3/4358 cambiado 2026-11-06 1060.00 1060.00' then
    raise exception 'ESP7b · 1310: los 14 no están como se vieron (%): %. No se toca nada.', v_n, v_visto using errcode = 'E7B01';
  end if;
  select string_agg(c.numero, ', ') into v_mal from public.conta_erp10_cambio c where c.company_id = v_e and c.clave = any (c_once) and not public._conta_erp10_cambio_con_permiso(c);
  if v_mal is not null then raise exception 'ESP7b · 1310: con el sí no basta para %. No se toca nada.', v_mal using errcode = 'E7B02'; end if;
  if (select que from public.conta_erp10_cambio where company_id = v_e and clave = '2026|2|412') <> 'la fecha: 01/11/2026 en Sumied, 30/11/2026 en ERP10'
     or (select que from public.conta_erp10_cambio where company_id = v_e and clave = '2026|3|4324') <> 'la cuenta 43000290: 0,00 en Sumied, -84,70 en ERP10; la cuenta 43000477: -84,70 en Sumied, 0,00 en ERP10'
     or (select que from public.conta_erp10_cambio where company_id = v_e and clave = '2026|3|4358') <> 'la cuenta 52100082: 0,00 en Sumied, -1.000,00 en ERP10; la cuenta 57200003: -1.060,00 en Sumied, -60,00 en ERP10'
     or (select count(*) from public.conta_erp10_envio v where v.company_id = v_e and v.estado = 'en_erp10' and (v.entry_id, v.erp10_serie, v.erp10_documento) in ((c_dia, '2', 412), (c_cobro, '3', 4324), (c_tpv, '3', 4358))) <> 3 then
    raise exception 'ESP7b · 1310: los tres que nacieron en Sumied no son los que se vieron. No se toca nada.' using errcode = 'E7B03';
  end if;
  if not exists (select 1 from public.conta_erp10_traida_sola where company_id = v_e and encendida) then raise exception 'ESP7b · 1310: la traída sola de QBO está apagada. No se toca nada.' using errcode = 'E7B04'; end if;

  -- LOS TRES DE SUMIED. ----------------------------------------------------------------------------------------------------
  select jsonb_object_agg(x::text, public._conta_erp10_cambio_copia(x)), min(j.chain_seq) into v_antes, v_desde from unnest(array[c_dia, c_cobro, c_tpv]) x join public.journal_entry j on j.id = x;
  -- La cuenta que falta: con el nombre pendiente, como la que ERP10 da sin nombre.
  select id into v_cta from public.company_account where company_id = v_e and code = '52100082';
  if v_cta is null then
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name, name_pending)
    select v_acc, v_e, p.plan, '52100082', p.code, p.name, 'own', 'migrated', 'ERP10 (traída)', true
      from public.company_tax_profile t join public.pgc_account p on p.plan = case t.chart_kind when 'normal' then 'general' else 'pymes' end and p.is_leaf and p.valid_to is null and '52100082' like p.code || '%'
     where t.company_id = v_e order by length(p.code) desc limit 1 returning id into v_cta;
    if v_cta is null then raise exception 'ESP7b · 1310: la 52100082 no cuelga de ninguna cuenta del plan. No se toca nada.' using errcode = 'E7B05'; end if;
  end if;
  select k.entity_id::uuid into v_party from public.company_account_link k join public.company_account a on a.id = k.company_account_id where a.company_id = v_e and a.code = '43000290' and k.entity = 'customer' and k.role = 'principal';
  if v_party is null then raise exception 'ESP7b · 1310: la 43000290 no tiene su cliente. No se toca nada.' using errcode = 'E7B06'; end if;

  -- Solo en esta transacción, sin los candados de «inalterable» (como la ESP7, K12 y X26).
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  update public.journal_entry set entry_date = '2026-11-30' where id = c_dia and entry_date = '2026-11-01';
  get diagnostics v_n = row_count; if v_n <> 1 then raise exception 'ESP7b · 1310: el 2/412 no tiene la fecha que se vio.' using errcode = 'E7B07'; end if;
  update public.journal_line l set party_id = v_party, company_account_id = case when a.code = '43000477' then (select id from public.company_account where company_id = v_e and code = '43000290') else l.company_account_id end
    from public.company_account a where a.id = l.company_account_id and l.entry_id = c_cobro and ((a.code = '43000477' and l.credit = 84.70) or (a.code = '57200002' and l.debit = 84.70));
  get diagnostics v_n = row_count; if v_n <> 2 then raise exception 'ESP7b · 1310: el 3/4324 no tiene las líneas que se vieron.' using errcode = 'E7B08'; end if;
  update public.journal_entry set party_id = v_party where id = c_cobro and party_id is not null;
  update public.journal_line l set credit = 60 from public.company_account a where a.id = l.company_account_id and l.entry_id = c_tpv and a.code = '57200003' and l.credit = 1060 and l.debit = 0;
  get diagnostics v_n = row_count; if v_n <> 1 then raise exception 'ESP7b · 1310: el 3/4358 no tiene la línea que se vio.' using errcode = 'E7B09'; end if;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common)
  select l.account_id, l.company_id, l.entry_id, (select max(position) + 1 from public.journal_line where entry_id = c_tpv), v_cta, 0, 1000, l.concept, l.is_common
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = c_tpv and a.code = '57200003';
  perform public._conta_erp10_cambio_encadenar(v_e, v_desde);
  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
  select v_e, v_acc, c.clave, 'cambiado', j.entry_date, c.numero, c.que, c.importe_sumied, c.importe_erp10, v_antes->(c.entry_id::text), public._conta_erp10_cambio_copia(c.entry_id), c_quien
    from public.conta_erp10_cambio c join public.journal_entry j on j.id = c.entry_id where c.company_id = v_e and c.clave = any (c_tres);
  get diagnostics v_n = row_count; if v_n <> 3 then raise exception 'ESP7b · 1310: no queda copia de los tres.' using errcode = 'E7B10'; end if;
  update public.conta_erp10_cambio set estado = 'igualado', motivo = null, igualado_en = now(), pedido_por = c_quien, pedido_en = null, mirado_en = now() where company_id = v_e and clave = any (c_tres);

  -- LOS ONCE TRAÍDOS: el sí de Julio, en este orden. -----------------------------------------------------------------------
  update public.supplier_invoice s set journal_entry_id = c.entry_id from public.conta_erp10_cambio c
   where c.company_id = v_e and c.clave = '2026|2|390' and s.id = 'd2278ac0-a934-46c4-a6d5-e7c6b52dc836' and s.company_id = v_e and s.source = 'traida' and s.journal_entry_id is null and s.grand_total = 139.88
     and not exists (select 1 from public.supplier_invoice o where o.journal_entry_id = c.entry_id);
  if not exists (select 1 from public.supplier_invoice s join public.conta_erp10_cambio c on c.entry_id = s.journal_entry_id where c.company_id = v_e and c.clave = '2026|2|390' and s.id = 'd2278ac0-a934-46c4-a6d5-e7c6b52dc836') then
    raise exception 'ESP7b · 1310: la ficha de la factura del 2/390 no está con su asiento. No se toca nada.' using errcode = 'E7B11';
  end if;
  update public.conta_erp10_cambio c set pedido_en = now() + (o.k - 20) * interval '1 second', pedido_por = c_quien, con_permiso = true, mirado_en = null
    from unnest(c_once) with ordinality o(clave, k) where c.company_id = v_e and c.clave = o.clave;
  update public.conta_erp10_traida_sola set igualar_cambios = true, cambiado_en = now(), cambiado_por_nombre = c_quien where company_id = v_e;

  -- LA COMPROBACIÓN. -------------------------------------------------------------------------------------------------------
  for r in select l.entry_id from public.journal_line l where l.entry_id in (c_dia, c_cobro, c_tpv) group by 1 having sum(l.debit) <> sum(l.credit) loop raise exception 'ESP7b · 1310 · comprobación: un asiento no cuadra.' using errcode = 'E7B12'; end loop;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'ESP7b · 1310 · comprobación: la cadena de huellas no cuadra.' using errcode = 'E7B13'; end if;
  -- Los once, pedidos y en su orden. No se pregunta a conta_erp10_cambios_pendientes: con algo saliendo hacia ERP10 en ese momento no da ninguno, y está bien.
  select string_agg(c.clave, ',' order by c.pedido_en) into v_visto from public.conta_erp10_cambio c
   where c.company_id = v_e and c.pedido_en is not null and c.con_permiso and c.mirado_en is null and public._conta_erp10_cambio_con_permiso(c);
  if v_visto is distinct from array_to_string(c_once, ',') or not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = v_e) then
    raise exception 'ESP7b · 1310 · comprobación: no le tocan a la función los once: %', v_visto using errcode = 'E7B14';
  end if;
  raise notice 'ESP7b · 1310: 3 igualados, 11 pedidos y la llave de QBO encendida.';
end $$;
