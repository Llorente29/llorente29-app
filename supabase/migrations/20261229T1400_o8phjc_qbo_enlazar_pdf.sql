-- supabase/migrations/20261229T1400_o8phjc_qbo_enlazar_pdf.sql
--
-- QBO · 12 MOVIMIENTOS DEL BANCO CUYO DOCUMENTO YA ESTÁ EN SUMIED. Solo la empresa de QBO (58e574ec-…). Ni nombres de personas, ni NIF, ni sueldos aquí (T11).
-- Encargo de Julio, 29/12 («Necesito terminar también la conciliacion contable de qbo»).
--
-- Qué hace:
--   1 · 7 de octubre, que el libro ya tenía (traídos de ERP10): se enlazan con su asiento, con _bank_casar_nucleo. Ningún asiento nuevo.
--   2 · Esos 7 y otros 5 que ya estaban conciliados dicen qué documento tienen (conta_justificante_revision).
--
-- Con vuelta atrás. NO crea ni cambia ningún asiento, ni ninguna factura, ni nada en ERP10. No cambia el saldo de ninguna cuenta.
-- Fuera, a propósito: el cargo de 355,82 del 03/11. Lo que hay es el recibo del banco, no la factura, y sin ella no se descuenta su IVA (61,75).
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12: un movimiento que cambia o ya dice su documento, un documento que no está, o un asiento con otro
-- importe por el banco o conciliado con otro movimiento. La segunda vez, también para.

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (encargo de Julio, 29/12)';
  v_cuenta uuid; r record; v_n int; v_suma numeric; v_antes numeric; v_as bigint;
begin
  select account_id into v_cuenta from public.company where id = v_e;
  if v_cuenta is null then raise notice 'QBO · enlazar PDF 29/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- «nuevo»: hay que enlazarlo con su asiento. «papel»: dónde está el documento (la bandeja, las nóminas traídas de ERP10 o la factura de proveedor).
  create temp table _pd on commit drop as
  select * from (values
    ('3f5996c3-afeb-4077-91ba-c184290601aa'::uuid, date '2026-10-01', true,  '8ac30de6-4282-45c0-9fac-5cd1cf173046'::uuid, 'nominas', null::uuid, 'Nóminas de octubre, noviembre y diciembre de 2026, pagadas juntas'),
    ('0fd89b79-f7e3-4567-b5ba-bc948de82794', '2026-10-01', true,  '6cdd4b34-18d0-4d42-8412-1704d06522bd', 'nominas', null, 'Nóminas de julio, agosto y septiembre de 2026, pagadas juntas'),
    ('cb3cf86d-2702-4310-89eb-4a831a76c50a', '2026-10-02', true,  'cdc4d9eb-c565-42a6-a0c5-6225fde48f9d', 'bandeja', '35d96639-115a-4541-b55c-0af2bd0589ff', 'Notaría: facturas A-0001896, A-0001897 y A-0001898, pagadas el 02/10'),
    ('a0203c1f-264a-4eeb-bc78-0bfeb15aed9f', '2026-10-02', true,  '457fd658-7c57-4b9e-84bb-a163835c01dd', 'bandeja', 'da9b61f8-ffd7-4bb3-9094-7795b286389f', 'Recibo del viaje del 02/10; su factura es la 3143'),
    ('a7fdd6ce-5877-4c69-a7d2-81a8213e8dd7', '2026-10-09', true,  '5e927748-6e5b-4d59-bc9c-2b91dda2728b', 'bandeja', '56d66e69-01a6-41bf-b6e4-2e60ffba2cdf', 'Factura rectificativa ESCRD26000000085726'),
    ('40f7f192-38d0-498d-94af-aada05265ba1', '2026-10-22', true,  'eb6c761a-a40c-483f-b0e6-140c59fc6ead', 'bandeja', '0fe9aa7a-c61a-48ee-95ff-897c1524a7da', 'Tique 48110261022002/4172, del 22/10'),
    ('6bda31fa-75b4-49e0-828a-4545898cba0a', '2026-10-24', true,  '95fc9089-171d-4823-90a4-7383225e8016', 'factura', 'a67d96e3-5e52-426f-98ab-d580725ab0ed', 'Factura CX/26/00844745, de octubre: este cargo menos sus dos descuentos'),
    ('93cfd480-7745-49dd-a37d-afd33c0e76bf', '2026-10-27', false, 'a080f0d9-65a5-4a60-ab8c-1d26e5d6d6c8', 'factura', 'a67d96e3-5e52-426f-98ab-d580725ab0ed', 'Factura CX/26/00844745, de octubre: descuento del cargo del 24/10'),
    ('6770acdc-3131-4ba8-8b76-5d15472266f2', '2026-10-27', false, '5041a8e4-b8ef-4f2c-831d-3da6c2e750ad', 'factura', 'a67d96e3-5e52-426f-98ab-d580725ab0ed', 'Factura CX/26/00844745, de octubre: descuento del cargo del 24/10'),
    ('9ac039b9-a8e4-4f8b-8d90-60610a8adc37', '2026-10-30', false, '393557e0-c0a6-4908-bac8-5dc6442d0739', 'bandeja', 'd8f84c30-b481-41e4-b829-568288f73c6f', 'Recibo de la Seguridad Social, empleados, septiembre de 2026'),
    ('27686f37-cdab-42ab-b048-8e1b05b7e611', '2026-12-03', false, '280a4bb6-5acc-4d6a-a179-64db296fca11', 'bandeja', '1ffaad87-8f27-4ff3-bb2f-6c7e248081d7', 'Recibo de pago de la factura R05088807, que está en los libros de la autónoma'),
    ('35d76212-c03d-446d-ae3b-1a199622e136', '2026-12-23', false, '8b8cb4d7-1faf-42d3-b210-b0d60f36682f', 'nominas', 'c27275af-7121-4f1e-affa-96336599d285', 'Nómina de diciembre de 2026 y justificante de la transferencia')
  ) t(id, fecha, nuevo, asiento, papel, doc, documento);

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _pd) order by b.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _pd k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.op_date = k.fecha and b.status = case when k.nuevo then 'antes_corte_sin_pareja' else 'casado' end and (b.before_cutover or not k.nuevo);
  if v_n <> 12 or v_suma <> -22217.33 then raise exception 'QBO · enlazar PDF 29/12: de los 12 movimientos están como se midieron %.', v_n; end if;
  if exists (select 1 from public.conta_justificante_revision x where x.movement_id in (select id from _pd)) then raise exception 'QBO · enlazar PDF 29/12: alguno ya dice qué documento tiene (¿ya aplicada?). No se toca nada.'; end if;
  -- Su asiento: validado y con ese importe por el banco. Los ya conciliados, con él; los nuevos, con ninguno.
  select count(*) into v_n from _pd k join public.bank_movement b on b.id = k.id join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado'
   where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = '57200000' and l.debit - l.credit = b.amount)
     and case when k.nuevo then not exists (select 1 from public.bank_match m where m.status = 'vivo' and (m.journal_entry_id = j.id or m.movement_id = k.id))
              else exists (select 1 from public.bank_match m where m.status = 'vivo' and m.journal_entry_id = j.id and m.movement_id = k.id) end;
  if v_n <> 12 then raise exception 'QBO · enlazar PDF 29/12: de los 12 asientos valen %.', v_n; end if;
  -- El documento, guardado de verdad.
  select count(*) into v_n from _pd k
   where case k.papel
           when 'bandeja' then exists (select 1 from public.document_inbox d where d.id = k.doc and d.company_id = v_e and d.file_path is not null)
           when 'factura' then exists (select 1 from public.supplier_invoice i where i.id = k.doc and i.company_id = v_e and i.status = 'pagada' and i.raw_document_url is not null)
           -- las nóminas de esos meses de la misma persona, cada una con su PDF, y entre todas lo que salió del banco
           else exists (select 1 from public.lab_nomina_cegid n join public.bank_movement b on b.id = k.id
                         where n.company_id = v_e and n.anio = 2026 and n.pdf_ruta is not null
                           and n.mes between case extract(month from k.fecha) when 12 then 12 else case when k.documento like '%octubre%' then 10 else 7 end end
                                         and case when k.documento like '%septiembre%' then 9 else 12 end
                         group by n.trabajador, b.amount having sum(n.liquido) = -b.amount and count(*) = case extract(month from k.fecha) when 12 then 1 else 3 end) end;
  if v_n <> 12 then raise exception 'QBO · enlazar PDF 29/12: de los 12 documentos están guardados %.', v_n; end if;

  select count(*), coalesce(sum(l.debit), 0) into v_as, v_antes from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = v_e;

  -- 1 · Los 7 de octubre, con el asiento que ya estaba.
  for r in select * from _pd where nuevo order by fecha, id loop
    perform public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento), 'seguro',
      'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.', '[]'::jsonb, 'folvy', null);
  end loop;
  -- 2 · El documento de los 12.
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, asiento, quien, el)
  select k.id, v_cuenta, v_e, 'con_documento', k.documento, k.asiento, v_quien, now() from _pd k;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _pd k join public.bank_movement b on b.id = k.id and b.status = 'casado'
    join public.bank_match m on m.movement_id = k.id and m.status = 'vivo' and m.journal_entry_id = k.asiento
    join public.conta_justificante_revision x on x.movement_id = k.id and x.estado = 'con_documento' and x.asiento = k.asiento;
  if v_n <> 12 then raise exception 'QBO · enlazar PDF 29/12: quedan cerrados % de 12.', v_n; end if;
  if exists (select 1 from (select count(*) n, coalesce(sum(l.debit), 0) d from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = v_e) x
              where x.n <> v_as or x.d <> v_antes) then raise exception 'QBO · enlazar PDF 29/12: ha cambiado el libro, y no tenía que cambiar.'; end if;
  raise notice 'QBO · enlazar PDF 29/12: 7 movimientos enlazados y 12 con su documento.';
end $$;

set constraints all immediate;
