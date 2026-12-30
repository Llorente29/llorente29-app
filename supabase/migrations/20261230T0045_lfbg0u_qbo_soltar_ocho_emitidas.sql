-- supabase/migrations/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql
--
-- QBO · OCHO FACTURAS DEL 29/12 QUE NO HAN LLEGADO A CEGID (cerrar diciembre). De las 47 de lo cobrado (20261229T1300), 38 entraron solas; en ocho la conexión se cortó
-- tres veces («Signal timed out.», un 400 al leer o un 500) y la cola las dejó paradas. Suelta esos ocho envíos, y solo esos. No manda nada: lo hace la cola, que antes de
-- escribir mira en ERP10 si la factura ya está. Si está y la había pedido ella, la enlaza en vez de repetirla (la 2026/1/3162 ya está allí, 1/3368); si no la pidió, la deja en duda.
-- La novena (2026/1/3158) lleva suplidos y la conexión no la admite: no se toca. Solo QBO (58e574ec-…). El envío que ya no esté parado se deja como esté.
-- PARA, sin tocar nada, si una factura no es la medida el 30/12. Se puede pasar dos veces.
--
-- autorizo: 20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql (Julio, 29/12 8:30: emitir lo cobrado; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de esos ocho envíos). Nada en el camino del pedido. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.down.sql (los que la cola aún no haya cogido, parados como estaban).

do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_n int; v_mal text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO: aquí no está la empresa: nada que hacer.'; return; end if;
  create temp table _ocho (envio uuid, numero text, total numeric) on commit drop;
  insert into _ocho values
    ('e8c7752b-42b7-4080-943b-8631e711b9c8', '2026/1/3150', 242.00), ('971f5ada-fbef-46d2-b74b-9a808966957f', '2026/1/3159', 375.10),
    ('a7a7b2b3-e179-4602-86d3-f5e06bbc764e', '2026/1/3162', 88.70), ('f05c3445-c1cc-4463-af91-b4478664061f', '2026/1/3168', 183.50),
    ('7c471953-29f1-4949-9dca-e7315e115e31', '2026/1/3173', 60.50), ('6251b626-7f57-44e1-82d9-cd9b8796aff7', '2026/1/3178', 60.50),
    ('0e7d637f-b508-4717-9b08-574552cce6c4', '2026/1/3181', 48.40), ('99658099-0229-443a-81c5-6f9f485ec753', '2026/3/157', 24.20);

  -- Cada envío, el de su factura, emitida el 29/12 por ese importe y con su asiento vivo.
  select string_agg(o.numero, ', ' order by o.numero) into v_mal from _ocho o
   where not exists (select 1 from public.conta_erp10_envio v
                       join public.journal_entry j on j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.entry_date = date '2026-12-29'
                       join public.customer_invoice i on i.id = j.source_id and i.company_id = v_e and i.status = 'emitida'
                      where v.id = o.envio and v.company_id = v_e and v.clase = 'emitida' and i.number_text = o.numero and i.total = o.total);
  if v_mal is not null then raise exception 'QBO: estas no son las medidas el 30/12: %. No se toca nada.', v_mal using errcode = 'P0001'; end if;

  update public.conta_erp10_envio v
     set intentos = 1, como = 'sola', cambiado_en = now() - interval '6 minutes', motivo = 'Se vuelve a mirar: la conexión se cortó tres veces (cierre de diciembre).'
    from _ocho o
   where v.id = o.envio and v.estado = 'no_pudo' and v.intentos >= 3 and v.como = 'sola' and v.erp10_documento is null and v.lote_id is null and v.duda is null;
  get diagnostics v_n = row_count;
  raise notice 'QBO: % envíos sueltos.', v_n;
end $$;
