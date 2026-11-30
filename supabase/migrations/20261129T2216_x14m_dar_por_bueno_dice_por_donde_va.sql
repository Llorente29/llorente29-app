-- supabase/migrations/20261129T2216_x14m_dar_por_bueno_dice_por_donde_va.sql
-- cambia: public.conta_traer_dar_por_bueno · prueba: supabase/staging/sql/20261129_x14m_dar_por_bueno_en_segundo_plano_prueba.sql
--
-- X14m · «Darlo por bueno» dice por dónde va (Julio, 29/11). Va DESPUÉS de la 2215 (que añade _conta_traer_dar_va).
-- conta_traer_dar_por_bueno, misma firma y guardada (respaldo): lo único nuevo es que cada 100 asientos validados, y al acabar
-- los asientos, llama a _conta_traer_dar_va(carga, hechos). Fuera del trabajo en segundo plano (conta_traer_dar_trabajar) no
-- hace nada, así que la llamada de siempre y los ensayos quedan igual. El resto de la función, tal cual la X14i (comprobado: su
-- cuerpo en producción tiene la misma huella md5 que el de la 0710, 4ef8bd29fbb3038f5a9724f037693b89).
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: la devuelve de su respaldo.

select public._respaldar_funcion('public.conta_traer_dar_por_bueno(uuid,text)', '20261129T2216_x14m_dar_por_bueno_dice_por_donde_va');
CREATE OR REPLACE FUNCTION public.conta_traer_dar_por_bueno(p_carga uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_r public.import_run; v_quien text; v_c jsonb; e record; v_msg text; v_prog text; v_inicio date;
  n_a int := 0; n_emi int := 0; n_pagos int; n_cobros int; n_sin int := 0; v_num_desde int; v_num_hasta int;
  x jsonb; v_s record; v_i record; v_texto text; v_vale boolean;
  v_rep boolean; v_dia date;
begin
  select * into v_r from public.import_run where id = p_carga;
  if v_r.id is null or v_r.kind <> 'carga' then raise exception 'Esa carga no existe.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_r.account_id) then
    raise exception 'Solo un administrador de la cuenta da por bueno lo traído.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_r.company_id::text, 0));
  select * into v_r from public.import_run where id = p_carga for update;
  if v_r.status = 'dada_por_buena' then raise exception 'Esta carga ya está dada por buena.' using errcode = '23514', hint = 'dada_por_buena'; end if;
  if v_r.status <> 'en_prueba' then raise exception 'Esta carga no está en prueba: no se da por buena.' using errcode = '23514'; end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor());
  v_prog := case v_r.program when 'erp10' then 'ERP10' when 'diez' then 'Diez' else 'el programa de antes' end;

  -- Antes, el sumas y saldos: con diferencias, no.
  v_c := public._conta_traer_comparar(p_carga);
  -- X14 · 2 · Sin comparar con el sumas y saldos de ERP10 (su fichero), no: si trae asientos, primero se compara.
  if not coalesce((v_c->>'comparado')::boolean, false)
     and exists (select 1 from public.journal_entry where import_run_id = p_carga and source_type = 'migrated') then
    raise exception 'No se ha podido comparar con el sumas y saldos de %: suelta su fichero en «Sumas y saldos» antes de darlo por bueno.', v_prog
      using errcode = '23514', hint = 'sin_comparar';
  end if;
  if jsonb_array_length(v_c->'diferencias') > 0 then
    raise exception 'No cuadra con el sumas y saldos de % en %. Míralas antes de darlo por bueno.', v_prog,
      public._conta_traer_cuantos(jsonb_array_length(v_c->'diferencias'), 'cuenta', 'cuentas') using errcode = '23514', hint = 'no_cuadra';
  end if;

  -- La carga deja de estar en prueba (sus asientos ya se pueden validar), y se validan todos, en orden.
  update public.import_run set status = 'dada_por_buena' where id = p_carga;
  for e in select j.id, j.entry_date, j.external_series, j.external_number from public.journal_entry j
            where j.import_run_id = p_carga and j.source_type = 'migrated' and j.status = 'borrador'
            order by j.entry_date, j.external_series, nullif(regexp_replace(j.external_number, '[^0-9]', '', 'g'), '')::bigint, j.external_number, j.id loop
    begin
      x := public._journal_entry_validar(e.id, v_quien);
    exception when others then
      get stacked diagnostics v_msg = message_text;
      raise exception 'No se ha dado por bueno nada: el asiento n.º % en % (serie %), del %, no se puede validar. %', e.external_number, v_prog,
        e.external_series, to_char(e.entry_date, 'DD/MM/YYYY'), v_msg using errcode = '23514', hint = 'asiento';
    end;
    n_a := n_a + 1;
    v_num_desde := coalesce(v_num_desde, (x->>'numero')::int); v_num_hasta := (x->>'numero')::int;
    -- X14m · En segundo plano, por dónde va (fuera del trabajo, no hace nada).
    if n_a % 100 = 0 then perform public._conta_traer_dar_va(p_carga, n_a); end if;
  end loop;
  perform public._conta_traer_dar_va(p_carga, n_a);

  -- Las emitidas, guardadas con la carga: ahora sí existen (las dejadas fuera, no).
  v_dia := public.conta_dia_de_inicio(v_r.company_id);
  for x in select * from jsonb_array_elements(coalesce(v_r.detail->'emitidas', '[]')) loop
    continue when x->>'marca' is not distinct from 'fuera';
    if exists (select 1 from public.customer_invoice c where c.company_id = v_r.company_id and c.series_code = x->>'serie'
                 and c.fiscal_year = (x->>'ejercicio')::int and c.number = (x->>'numero')::int
                 and c.import_run_id is distinct from p_carga) then
      raise exception 'No se ha dado por bueno nada: ya hay en Sumied una factura emitida %-% del %.', x->>'serie', x->>'numero', x->>'ejercicio'
        using errcode = '23514', hint = 'emitida';
    end if;
    -- X14i (Julio, 26/11) · Lo traído de ERP10 anterior al día de inicio es su historia, y Sumied es copia exacta, errores
    -- incluidos: si su libro de expedidas trae dos veces el mismo número, entran las dos, marcadas «repetida en ERP10». Desde
    -- el día de inicio manda Sumied, y una repetida para, como antes.
    v_rep := (select count(*) from jsonb_array_elements(coalesce(v_r.detail->'emitidas', '[]')) y
               where y->>'marca' is distinct from 'fuera' and y->>'serie' = x->>'serie' and y->>'ejercicio' = x->>'ejercicio'
                 and y->>'numero' = x->>'numero') > 1;
    if v_rep and (v_r.program <> 'erp10' or (v_dia is not null and (x->>'fecha')::date >= v_dia)) then
      raise exception 'No se ha dado por bueno nada: lo traído trae dos veces la factura emitida %-% del %.', x->>'serie', x->>'numero', x->>'ejercicio'
        using errcode = '23514', hint = 'emitida';
    end if;
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date,
                                         party_id, customer, base, tax, withholding_amount, total, entry_id, created_by, created_by_name,
                                         issued_at, issued_by_name, import_run_id, import_mark, import_pending, import_repeated)
    values ((x->>'id')::uuid, v_r.account_id, v_r.company_id, 'emitida', 'factura', 'traida', x->>'serie', (x->>'ejercicio')::int, (x->>'numero')::int,
            x->>'numero_texto', (x->>'fecha')::date, nullif(x->>'party_id', '')::uuid, x->'cliente', (x->>'base')::numeric, (x->>'cuota')::numeric,
            (x->>'retencion')::numeric, (x->>'total')::numeric, nullif(x->>'asiento', '')::uuid, auth.uid(), v_prog || ' (traída)', now(),
            v_prog || ' (traída)', p_carga, x->>'marca', (x->>'pendiente')::numeric, v_rep);
    n_emi := n_emi + 1;
  end loop;

  -- El historial, como traído (si la carga traía asientos). La decisión de trabajar sin lo anterior se
  -- queda escrita, pero ya no hace falta: lo anterior está traído.
  if n_a > 0 then
    update public.fiscal_year set history_imported_at = now()
     where company_id = v_r.company_id and origin in ('mixed', 'migrated') and history_imported_at is null and starts_on <= v_r.period_to;
  end if;

  -- Las recibidas que entraron sin proveedor y tienen el NIF de uno de la carga: lo encuentran.
  for v_s in select s.id, s.name, public._conta_nif_clave(s.tax_id) nif from public.supplier s
              where s.account_id = v_r.account_id and s.archived_at is null and public._conta_nif_clave(s.tax_id) is not null
                and (s.import_run_id = p_carga or s.id in (select (value #>> '{}')::uuid from jsonb_array_elements(coalesce(v_r.detail->'proveedores', '[]')))) loop
    for v_i in select i.id, i.inbox_id, i.company_id from public.supplier_invoice i
                where i.account_id = v_r.account_id and i.supplier_id is null and i.status not in ('anulada', 'descartada')
                  and (i.company_id = v_r.company_id or i.company_id is null)
                  and public._conta_nif_clave(coalesce(i.reading->'factura'->'proveedor'->>'nif', i.issuer_tax_id)) = v_s.nif loop
      v_vale := true;
      begin
        update public.supplier_invoice set supplier_id = v_s.id where id = v_i.id;
      exception when others then v_vale := false;   -- p. ej. resulta repetida: se queda como estaba, sin proveedor
      end;
      continue when not v_vale;
      insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
      values (v_r.account_id, coalesce(v_i.company_id, v_r.company_id), v_i.inbox_id, v_i.id, 'folvy', null, 'corregida',
              format('Sumied le ha puesto su proveedor, %s, al dar por bueno lo traído de %s: tienen el mismo NIF.', v_s.name, v_prog));
      n_sin := n_sin + 1;
    end loop;
  end loop;

  select count(*) into n_pagos from public.supplier_invoice
   where import_run_id = p_carga and source = 'traida' and status = 'aprobada' and import_mark is distinct from 'fuera';
  select count(*) into n_cobros from public.conta_factura_cobro c join public.customer_invoice ci on ci.id = c.invoice_id
   where ci.import_run_id = p_carga and ci.origin = 'traida' and c.pendiente >= 0.005;
  v_inicio := public.conta_dia_de_inicio(v_r.company_id);
  if n_a = 0 and n_emi = 0 and not exists (select 1 from public.supplier_invoice where import_run_id = p_carga) then
    v_texto := format('Hecho. Lo traído de %s ya es parte de tu contabilidad: %s.', v_prog,
                      coalesce(nullif(regexp_replace(coalesce(v_r.detail->>'texto', ''), '^He traído (.*)\. Lo .*$', '\1'), coalesce(v_r.detail->>'texto', '')), 'las cuentas y los terceros'));
  else
    v_texto := format('Hecho. %s de antes del %s ya %s en tu contabilidad', public._conta_traer_cuantos(n_a, 'asiento', 'asientos'),
                      to_char(coalesce(v_inicio, v_r.period_to + 1), 'DD/MM/YYYY'), case when n_a = 1 then 'está' else 'están' end)
      || case when n_pagos + n_cobros = 0 then '.'
              when n_cobros = 0 then format(', y %s %s a Pagos.', public._conta_traer_cuantos(n_pagos, 'factura pendiente', 'facturas pendientes'), case when n_pagos = 1 then 'ha pasado' else 'han pasado' end)
              when n_pagos = 0 then format(', y %s %s a Cobros.', public._conta_traer_cuantos(n_cobros, 'factura pendiente', 'facturas pendientes'), case when n_cobros = 1 then 'ha pasado' else 'han pasado' end)
              else format(', y %s han pasado: %s a Pagos y %s a Cobros.', public._conta_traer_cuantos(n_pagos + n_cobros, 'factura pendiente', 'facturas pendientes'), n_pagos, n_cobros) end;
  end if;
  if n_sin > 0 then
    v_texto := v_texto || format(' %s que %s entrado sin proveedor ya %s.', public._conta_traer_cuantos(n_sin, 'factura', 'facturas'),
                                 case when n_sin = 1 then 'había' else 'habían' end, case when n_sin = 1 then 'lo tiene' else 'lo tienen' end);
  end if;
  update public.import_run set detail = coalesce(detail, '{}') || jsonb_build_object('dada', jsonb_build_object('por', v_quien, 'el', now(),
           'asientos', n_a, 'numeros', case when n_a > 0 then jsonb_build_object('serie', 8, 'desde', v_num_desde, 'hasta', v_num_hasta) end,
           'emitidas', n_emi, 'pagos', n_pagos, 'cobros', n_cobros, 'con_proveedor', n_sin, 'texto', v_texto))
   where id = p_carga;
  return jsonb_build_object('carga', p_carga, 'asientos', n_a, 'emitidas', n_emi, 'pagos', n_pagos, 'cobros', n_cobros, 'con_proveedor', n_sin,
                            'numeros', case when n_a > 0 then jsonb_build_object('desde', v_num_desde, 'hasta', v_num_hasta) end, 'texto', v_texto);
end $function$;
