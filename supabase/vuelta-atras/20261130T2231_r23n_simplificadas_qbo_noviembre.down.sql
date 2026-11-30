-- supabase/vuelta-atras/20261130T2231_r23n_simplificadas_qbo_noviembre.down.sql
--
-- Vuelta atrás de la 2231 (R23n): las cuatro decisiones «simplificada» fuera, los cuatro cobros otra vez en Pendientes (como
-- estaban), fuera la serie S y lo pagado antes de la 1/2515 y la 1/2275, y la decisión del suplido de 1.000,00 otra vez la del 27/11 (de su «antes»). PARA si ya hay alguna factura de la serie S (emitida o en borrador) o algún contador de la
-- serie S: una factura emitida no se borra (se corrige con su rectificativa).

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (30/11, R23n)';
  v_union uuid;
  v_claves constant text[] := array['mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', 'mov:5e60ed45-e594-44ce-a510-e06f2c002365', 'tpv:2026-11-09T14:43:54Z|60.00', 'tpv:2026-11-16T20:12:04Z|96.80'];
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'R23n · 2231 vuelta atrás: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  if exists (select 1 from public.customer_invoice where company_id = v_e and series_code = 'S')
     or exists (select 1 from public.customer_invoice_counter where company_id = v_e and series_code = 'S')
     or exists (select 1 from public.conta_qbo_simplificada_emitida where company_id = v_e) then
    raise exception 'R23n · 2231 vuelta atrás: ya hay facturas de la serie S: no se quita nada (se corrigen con su rectificativa).';
  end if;
  delete from public.conta_banco_decision where company_id = v_e and decision = 'simplificada' and clave = any (v_claves);
  update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
   where company_id = v_e and clave = any (v_claves) and resuelto_por = v_quien;
  delete from public.invoice_series where company_id = v_e and code = 'S';
  delete from public.conta_factura_pago_anterior where company_id = v_e and quien = v_quien and factura in ('1/2515', '1/2275');
  -- Las fichas d179c3c9 y 3570aa46: se deshace la junta de la 2231 (todo como estaba, de conta_cliente_union.antes) y después
  -- el atado al 1001 (la fila de cobro de la d179c3c9, otra vez sin código, como el 30/11). Si ya hay líneas mandadas de su
  -- recibo, PARA.
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and cliente = 1001 and mes = '2026-11' and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'R23n · 2231 vuelta atrás: el recibo de noviembre del 1001 ya está mandado a Cegid: primero, deshacerlo.';
  end if;
  select id into v_union from public.conta_cliente_union
   where company_id = v_e and kept_party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56' and gone_party_id = 'd179c3c9-98c7-4842-85b3-bb30772cab02'
     and hecho_por_nombre = v_quien and deshecho_at is null order by hecho_at desc limit 1;
  if v_union is not null then
    perform public._conta_cliente_juntar_deshacer(v_union, v_quien);
    delete from public.conta_cliente_union where id = v_union;
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'd179c3c9-98c7-4842-85b3-bb30772cab02' and codigo_cliente is distinct from 1001) then
    raise exception 'R23n · 2231 vuelta atrás: la ficha d179c3c9 ya no tiene el 1001 como lo dejó la 2231: no se pisa.';
  end if;
  update public.conta_cobro_cliente set codigo_cliente = null, updated_at = timestamptz '2026-11-30 00:00:00+00', updated_by_name = 'GoCardless'
   where company_id = v_e and party_id = 'd179c3c9-98c7-4842-85b3-bb30772cab02';
  delete from public.conta_cegid_atado where company_id = v_e and party_id = 'd179c3c9-98c7-4842-85b3-bb30772cab02' and codigo = 1001 and quien = v_quien;
  update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
   where company_id = v_e and clave = 'ficha:nif:d179c3c9-98c7-4842-85b3-bb30772cab02' and resuelto_por = v_quien;
  update public.conta_banco_decision d
     set decision = d.antes->>'decision', concepto = d.antes->>'concepto', cliente = (d.antes->>'cliente')::int, texto = d.antes->>'texto', factura = d.antes->>'factura',
         quien = d.antes->>'quien', at = (d.antes->>'at')::timestamptz, cuenta_id = null, titular = null, asiento_id = null, nota = null,
         antes = case when jsonb_typeof(d.antes->'antes') = 'object' then d.antes->'antes' end
   where d.company_id = v_e and d.clave = 'tpv:2026-11-05T08:37:18Z|1000.00' and d.decision = 'suplido_recibido' and d.quien = v_quien and d.antes->>'decision' = 'facturar';
end $vuelta$;
