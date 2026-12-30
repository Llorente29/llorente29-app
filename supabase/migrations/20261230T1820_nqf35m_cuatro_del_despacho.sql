-- supabase/migrations/20261230T1820_nqf35m_cuatro_del_despacho.sql
--
-- CUATRO FACTURAS DEL DESPACHO QUE NO ENTRABAN SOLAS EN LOS LIBROS DE SU CLIENTE, miradas una a una el 30/12: no están en Sumied ni en Cegid. Aquí no se apunta
-- ninguna: se quita lo que las frenaba, y las apuntan los procesos de siempre, con sus comprobaciones de siempre.
--   1. 2026/1/2519 (662,50 €, código 834). Lleva 134,26 € de suplidos (el Registro Mercantil, pagado por el despacho). EMC10 los admite: base + IVA + suplidos = total,
--      y el suplido al debe, sin IVA, en la cuenta de suplidos del cliente, como ya se hacía a mano. Y validarla (conta_recibida_motivos) no la da por descuadrada si su asiento lleva justo ese suplido. Con retención, en un abono o sin una única cuenta de suplidos, una persona.
--   2. 2026/2/37 (−48,40 €, código 1201). El abono del despacho en un autónomo se guarda solo si la factura que corrige ya está en sus libros, y en su mismo grupo y actividad.
--   3. 2026/1/2729 (60,50 €, código 1429). Está a nombre de la sociedad en Sumied y en Cegid, pero el PDF de Cegid es el de antes, a nombre de quien pagó. Se le hace el del
--      modelo de la empresa con lo que aquí se guarda (conta_emitida_erp10_pdf.con_modelo); entonces se entrega y se apunta sola.
--   4. 2026/1/2746 (537,60 €, código 1044). Faltaba la cuenta de gasto del despacho en su ficha de proveedor: la 62900002, la de sus otras cinco de 2026.
-- Nada anterior al 01/10/2026. Nada se envía a nadie. Nada en el camino del pedido.
--
-- cambia: _conta_del_despacho_segura, _conta_del_despacho_apuntar, conta_recibida_motivos, _conta_estimacion_recibida_segura, conta_facturas_sin_pdf, una columna y dos filas · prueba: supabase/staging/sql/20261230_nqf35m_cuatro_del_despacho_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T1820_nqf35m_cuatro_del_despacho.down.sql (lo ya apuntado se queda).

alter table public.conta_emitida_erp10_pdf add column if not exists con_modelo jsonb;
comment on column public.conta_emitida_erp10_pdf.con_modelo is
  'El PDF de Cegid no vale (está a nombre de otro) y se hace con el modelo de la empresa: {cliente: {dirección}, tipo, lineas: [{concepto, cantidad, precio, descuento, tipo, importe}]}. Solo lo pone una persona o una tanda.';

select public._respaldar_funcion('public._conta_del_despacho_segura(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._respaldar_funcion('public._conta_del_despacho_apuntar(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._respaldar_funcion('public.conta_recibida_motivos(uuid, uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
-- En staging puede no estar la del PDF (su tanda no llegó allí): entonces no se cambia.
select public._respaldar_funcion('public.conta_facturas_sin_pdf(integer)', '20261230T1820_nqf35m_cuatro_del_despacho') where to_regprocedure('public.conta_facturas_sin_pdf(integer)') is not null;

do $$
declare
  f record; d text; n text;
begin
  -- Cada cambio, sobre un trozo que tiene que estar una vez y solo una.
  for f in select * from (values
    -- 1 · Los suplidos en EMC10.
    (1, 'public._conta_del_despacho_segura(uuid)', 'v_rep jsonb; v_otra boolean := false;', 'v_rep jsonb; v_otra boolean := false; v_sup numeric; v_sup_cta text;'),
    (2, 'public._conta_del_despacho_segura(uuid)', 'v_ret := coalesce(i.withholding_amount, 0); v_bruto := i.base + i.tax;',
$t$v_ret := coalesce(i.withholding_amount, 0); v_bruto := i.base + i.tax;
  -- Sus suplidos: los de la factura o, en la traída de Cegid (que no los trae aparte), los de su asiento en el despacho.
  v_sup := coalesce(i.suplidos, (select sum(s.amount) from public.customer_invoice_suplido s where s.invoice_id = i.id),
    case when i.origin = 'traida' then (select sum(l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = i.entry_id and l.credit > 0 and a.code ~ '^(555|521)') end, 0);$t$),
    (3, 'public._conta_del_despacho_segura(uuid)',
$t$abs(v_bruto - v_ret - i.total) > 0.005
     or exists (select 1 from public.customer_invoice_suplido s where s.invoice_id = i.id) then
    return jsonb_build_object('seguro', false, 'motivo', 'Lleva suplidos, va sin IVA o sus cifras no suman: la mira una persona.');$t$,
$t$abs(v_bruto - v_ret + v_sup - i.total) > 0.005 or v_sup < 0 or v_sup <> 0 and (v_ret <> 0 or i.total < 0) then
    return jsonb_build_object('seguro', false, 'motivo', 'Va sin IVA, sus cifras no suman o lleva suplidos con retención: la mira una persona.');$t$),
    (4, 'public._conta_del_despacho_segura(uuid)', '  if v_ret <> 0 then
    select w.rate, w.filed_in into',
$t$  -- El suplido, a la única cuenta de suplidos de su plan. Si no tiene, o tiene varias, lo decide una persona.
  if v_sup <> 0 then
    select case when count(*) = 1 then min(a.code) end into v_sup_cta from public.company_account a where a.company_id = c.id and a.status = 'activa' and a.code ~ '^(555|521)' and length(a.code) >= 8 and a.name ~* 'suplid';
    if v_sup_cta is null then return jsonb_build_object('seguro', false, 'motivo', 'Lleva suplidos y la empresa no tiene una única cuenta de suplidos: la mira una persona.'); end if;
  end if;
  if v_ret <> 0 then
    select w.rate, w.filed_in into$t$),
    (5, 'public._conta_del_despacho_segura(uuid)', $t$'emitida', i.id, 'otra', v_otra,$t$, $t$'emitida', i.id, 'otra', v_otra, 'suplidos', v_sup, 'sup_cta', v_sup_cta,$t$),
    (6, 'public._conta_del_despacho_apuntar(uuid)', $t$(4, s->>'proveedor', (s->>'total')::numeric, false)) x(o, cuenta, importe, al_debe)$t$,
      $t$(4, s->>'proveedor', (s->>'total')::numeric, false), (5, s->>'sup_cta', coalesce((s->>'suplidos')::numeric, 0), true)) x(o, cuenta, importe, al_debe)$t$),
    (6.1, 'public.conta_recibida_motivos(uuid, uuid)', '+ coalesce(v_f.tax_total, 0) + coalesce(v_f.surcharge_total, 0) - v_ret)) > 0.01 then',
$t$+ coalesce(v_f.tax_total, 0) + coalesce(v_f.surcharge_total, 0) - v_ret)) > 0.01
     -- … o es del despacho y lo que falta son sus suplidos, y su asiento los lleva al debe de la 555 o la 521, al céntimo.
     and not (p_entry is not null and v_f.grand_total > 0 and exists (select 1 from public.conta_emitida_a_cliente e where e.recibida_id = v_f.id and e.company_id = v_f.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba'))
              and v_f.grand_total - (v_f.tax_base_total + coalesce(v_f.tax_total, 0) - v_ret)
                  = coalesce((select sum(l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = p_entry and l.debit > 0 and a.code ~ '^(555|521)'), 0)) then$t$),
    -- 2 · El abono del despacho en un autónomo.
    (7, 'public._conta_estimacion_recibida_segura(uuid)', 'v_quien text; v_ticket boolean; v_nuevo jsonb;  -- REV2', 'v_quien text; v_ticket boolean; v_nuevo jsonb;  -- REV2
  v_corrige uuid;                 -- la factura que corrige un abono del despacho, ya en los libros'),
    (8, 'public._conta_estimacion_recibida_segura(uuid)',
$t$    return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.');
  end if;$t$,
$t$    -- Salvo el que el despacho emitió en Sumied, igual al céntimo, si la factura que corrige ya está en los libros de este cliente y no abona más que ella.
    select o.id into v_corrige from public.conta_emitida_a_cliente e
      join public.customer_invoice i on i.id = e.emitida_id and i.status = 'emitida' and i.doc_type = 'rectificativa' join public.customer_invoice io on io.id = i.corrects_id
      join public.supplier_invoice o on o.id = v.corrects_invoice_id and o.company_id = v.company_id and o.supplier_id = v.supplier_id and o.discarded_at is null and o.status not in ('anulada', 'descartada')
      join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = o.id and g.company_id = v.company_id
     where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba') and v.doc_kind = 'credit_note' and v.grand_total < 0
       and i.total = v.grand_total and i.base = v.tax_base_total and i.tax = v.tax_total and coalesce(i.withholding_amount, 0) = 0 and coalesce(v.withholding_amount, 0) = 0
       and public.conta_clave_numero(i.number_text) = public.conta_clave_numero(v.invoice_number) and public.conta_clave_numero(io.number_text) = public.conta_clave_numero(o.invoice_number)
       -- … con su IVA deducido y en un solo grupo (si no, el abono no se reparte solo), y sin pasar de ella con sus otros abonos.
       and not coalesce(o.vat_non_deductible, false) and not exists (select 1 from public.conta_estimacion_linea l where l.grupo_id = g.id and l.grupo is distinct from g.grupo)
       and abs(v.grand_total) + coalesce((select sum(abs(x.grand_total)) from public.supplier_invoice x where x.corrects_invoice_id = o.id and x.id <> v.id and x.discarded_at is null and x.status not in ('anulada', 'descartada')), 0) <= abs(o.grand_total);
    if v_corrige is null then return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.'); end if;
  end if;$t$),
    (8.1, 'public._conta_estimacion_recibida_segura(uuid)', '  -- c2 · REV2 · A nombre de quién:',
$t$  if v_corrige is not null and v_emitida is null then
    return jsonb_build_object('segura', false, 'motivo', 'Es un abono y puede estar ya en el Cegid del cliente, o no consta leído: lo mira una persona.');
  end if;
  -- c2 · REV2 · A nombre de quién:$t$),
    (9, 'public._conta_estimacion_recibida_segura(uuid)', $t$   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;$t$,
      $t$     and (v_corrige is null or hh.id = v_corrige) -- el abono, en el grupo y la actividad de la que corrige
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;$t$),
    -- 3 · El PDF de la traída cuyo PDF de Cegid no vale.
    (10, 'public.conta_facturas_sin_pdf(integer)', $t$'corregida', 'pdf_por_rehacer'))
  ) x$t$,
$t$'corregida', 'pdf_por_rehacer'))
  union all
  -- 3. La traída cuyo PDF de Cegid está a nombre de otro (no_es): con lo que se dejó dicho en con_modelo, si suma lo que dice la factura.
  select i.issued_at, i.id, i.account_id, i.company_id, jsonb_build_object(
           'id', i.id, 'numero', i.number_text, 'fecha', i.issue_date, 'vence', i.due_date, 'fechaOperacion', i.operation_date, 'notas', i.notes, 'cliente', coalesce(p.con_modelo->'cliente', '{}'::jsonb) || i.customer,
           'codigo', (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = i.company_id and cc.party_id = i.party_id limit 1), 'formaCobro', null,
           'base', i.base, 'iva', i.tax, 'recargo', 0, 'retencion', 0, 'retencionPct', null, 'total', i.total,
           'tipos', jsonb_build_array(jsonb_build_object('pct', (p.con_modelo->>'tipo')::numeric, 'base', i.base, 'iva', i.tax, 'rec', 0)), 'lineas', p.con_modelo->'lineas',
           'suplidos', 0, 'porque', null, 'verifactu', false, 'cobros', '[]'::jsonb, 'corrige', null)
    from public.conta_emitida_erp10_pdf p join public.customer_invoice i on i.id = p.invoice_id
   where p.estado = 'no_es' and p.con_modelo is not null and i.status = 'emitida' and i.origin = 'traida' and i.doc_type = 'factura' and i.pdf_path is null and i.issue_date >= date '2026-10-01'
     and i.total = i.base + i.tax and abs(round(i.base * (p.con_modelo->>'tipo')::numeric / 100, 2) - i.tax) <= 0.02 and (p.con_modelo->>'tipo')::numeric > 0
     and (select sum((l->>'importe')::numeric) = i.base and bool_and((l->>'tipo')::numeric = (p.con_modelo->>'tipo')::numeric) from jsonb_array_elements(p.con_modelo->'lineas') l)
  ) x$t$)
  ) t(o, fn, antes, ahora) order by o
  loop
    if f.fn = 'public.conta_facturas_sin_pdf(integer)' and to_regprocedure(f.fn) is null then continue; end if;
    d := pg_get_functiondef(f.fn::regprocedure);
    if (length(d) - length(replace(d, f.antes, ''))) <> length(f.antes) then raise exception '% no es la que se midió (%).', f.fn, f.o using errcode = 'P0001'; end if;
    n := replace(d, f.antes, f.ahora);
    execute n;
  end loop;
end $$;

do $$
declare
  a constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v public.supplier_invoice; i public.customer_invoice; v_cli jsonb; v_cta uuid; n int;
begin
  -- En una base sin estas facturas (staging) no hay nada que hacer.
  if not exists (select 1 from public.customer_invoice where id = 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8') then return; end if;

  -- 3 · La 2026/1/2729: su línea, y la dirección que lleva su factura siguiente, con su mismo N.I.F.
  select * into i from public.customer_invoice where id = 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8' and account_id = a;
  if i.number_text is distinct from '2026/1/2729' or i.total <> 60.50 or i.base <> 50 or i.status <> 'emitida' or i.pdf_path is not null then raise exception 'La 2729 no está como se midió.' using errcode = 'P0001'; end if;
  select o.customer - 'nif' - 'nombre' into v_cli from public.customer_invoice o where o.company_id = i.company_id and o.party_id = i.party_id and o.status = 'emitida' and o.customer->>'nif' = i.customer->>'nif' and nullif(o.customer->>'calle', '') is not null
   order by o.issue_date desc, o.number desc limit 1;
  if v_cli is null then raise exception 'La 2729: su cliente no tiene otra factura con dirección.' using errcode = 'P0001'; end if;
  update public.conta_emitida_erp10_pdf set cambiado_en = now(), con_modelo = jsonb_build_object('cliente', v_cli, 'tipo', 21,
           'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Emisión de certificado digital', 'cantidad', 1, 'precio', 50, 'descuento', 0, 'tipo', 21, 'importe', 50)))
   where invoice_id = i.id and estado = 'no_es';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'La 2729 ya no tiene su PDF de Cegid descartado.' using errcode = 'P0001'; end if;

  -- 4 · La 2026/1/2746: la cuenta de gasto del despacho en la ficha de proveedor de esa empresa.
  select * into v from public.supplier_invoice where id = 'e6fc3f08-d677-4012-b91b-d118730c3fd9';
  if v.invoice_number is distinct from '2026/1/2746' or v.grand_total <> 537.60 or v.company_id is distinct from '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' then raise exception 'La 2746 no está como se midió.' using errcode = 'P0001'; end if;
  select x.id into v_cta from public.company_account x where x.company_id = v.company_id and x.code = '62900002' and x.status = 'activa';
  if v_cta is null then raise exception 'La empresa de la 2746 no tiene la 62900002.' using errcode = 'P0001'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v.account_id, v.company_id, v_cta, 'supplier', v.supplier_id::text, 'gasto', 'manual') on conflict (company_id, entity, entity_id, role) do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by_name)
    values (v.account_id, v.company_id, 'enlace_cambiado', '62900002', 'supplier pasa de ninguna a 62900002.', jsonb_build_object('code', null),
            jsonb_build_object('code', '62900002', 'entity', 'supplier', 'entity_id', v.supplier_id, 'role', 'gasto'), 'manual', 'Sumied (la de sus otras cinco de 2026)');
  end if;
end $$;
