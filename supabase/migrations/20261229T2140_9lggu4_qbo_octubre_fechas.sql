-- supabase/migrations/20261229T2140_9lggu4_qbo_octubre_fechas.sql
--
-- QBO · CERRAR OCTUBRE, SEGUNDA PARTE: LOS 23 ASIENTOS DE OCTUBRE QUE ESTÁN CON FECHA 01/11 (Julio, 29/12: «el último día del mes, los saldos reales del banco
-- y de la contabilidad han de ser exactos»). Solo la empresa de QBO (58e574ec-…). Son movimientos del banco, de la tarjeta y cobros de octubre que se apuntaron el 01/11
-- porque octubre estaba cerrado. Aquí SOLO SE PIDE el cambio (conta_erp10_fecha, la 2130): lo hace la cola, primero en ERP10 y después en Sumied, y para a la primera que
-- no pueda. El de 0,55 va el primero, a propósito: es la prueba. Ninguno lleva IVA. No cambian importes, cuentas ni números. Ni nombres ni NIF aquí (T11).
-- Con ellos, el banco a 31/10 sube los 2.666,16 que faltaban.
--
-- PARA, sin pedir nada, si alguno no está como se midió el 29/12. La segunda vez no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261229T2140_9lggu4_qbo_octubre_fechas.down.sql (quita lo pedido que aún no se haya hecho).

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; c_porque constant text := 'Claude (cerrar octubre, encargo de Julio del 29/12)';
  v_antes constant date := date '2026-11-01'; v_n int; v_banco numeric; v_mal text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · fechas: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.conta_erp10_fecha where company_id = v_e and porque = c_porque) then raise notice 'QBO · fechas: ya estaban pedidas.'; return; end if;

  create temp table _fec (id uuid primary key, numero int not null, documento int not null, fecha date not null, importe numeric not null) on commit drop;
  insert into _fec values
    ('53826a8f-892d-460c-b433-6f238d77f57e', 186, 4914, '2026-10-30', 0.55),
    ('505fac42-aa02-4dda-a769-9518e9149600', 155, 4896, '2026-10-01', 18.31),
    ('d6f7f85c-c424-4472-a0df-290586101f17', 156, 4900, '2026-10-01', 3.62),
    ('62fac09f-24dd-4219-8cee-b29fcae25a87', 157, 4897, '2026-10-01', 55.00),
    ('c0b693df-6f10-4b6f-9a79-5996d1e590d9', 158, 4899, '2026-10-01', 39.20),
    ('84e4b39c-8816-46e5-95eb-c8a446268976', 159, 4898, '2026-10-25', 1403.00),
    ('ee7b29d6-e812-45e0-8a03-5d66a0569606', 160, 4902, '2026-10-25', 18.59),
    ('075e4c15-ee94-4a9d-88fa-514d822a2281', 185, 4913, '2026-10-30', 2830.00),
    ('9dbe0a2b-d311-4000-a539-736fbdd46da3', 191, 4929, '2026-10-02', 32.78),
    ('98988255-c487-48f0-9ff4-9481b90dc134', 192, 4928, '2026-10-14', 21.42),
    ('2f33d2c2-3dee-46c5-823e-79e6839ee8b6', 193, 4927, '2026-10-17', 152.79),
    ('d06ca972-a22b-4091-8d2f-b48cf0188cdf', 194, 4958, '2026-10-05', 84.70),
    ('31ea7b7b-4c8c-4fd3-9855-9fc20defa611', 195, 4935, '2026-10-05', 72.60),
    ('e2eb0356-cccc-4328-a6ab-a1322d682b63', 196, 4959, '2026-10-22', 181.50),
    ('f57976b9-27a5-4bd5-9d63-f1a63d60b5c8', 197, 4962, '2026-10-16', 242.00),
    ('356b6d72-d629-42b7-8169-2f6a590866d7', 198, 4936, '2026-10-05', 12.10),
    ('15cba431-d527-4c18-ad74-17db4073d276', 199, 4934, '2026-10-05', 36.30),
    ('e830c78d-91cd-47a4-92b0-7aec2324edab', 200, 4961, '2026-10-23', 121.00),
    ('a485d797-3263-4a3b-ba43-92d76df215f4', 201, 4957, '2026-10-27', 242.00),
    ('e5b43de5-8d98-4ccf-85d3-63dd40f083c6', 202, 4960, '2026-10-30', 246.00),
    ('082a7ce8-b22a-4d61-8e4b-d93caf6c3eb5', 261, 4979, '2026-10-25', 50.00),
    ('bc19eb12-4f29-46d5-87e1-393b3f86d3d1', 262, 5007, '2026-10-26', 62.90),
    ('10aa4e6f-7a8c-442b-8c06-39ddd195b4b6', 263, 4980, '2026-10-30', 68.90);

  -- LA GUARDA: cada uno, el que se midió, y se le puede cambiar la fecha.
  select string_agg(f.numero || ': ' || coalesce(public._conta_erp10_fecha_no(f.id, v_antes, f.fecha), 'no es el que se midió'), ' · ' order by f.numero) into v_mal
    from _fec f left join public.journal_entry e on e.id = f.id left join public.conta_erp10_envio v on v.entry_id = f.id
   where public._conta_erp10_fecha_no(f.id, v_antes, f.fecha) is not null
      or e.company_id <> v_e or e.series <> 3 or e.number <> f.numero or v.erp10_serie <> '3' or v.erp10_documento <> f.documento
      or (select sum(l.debit) from public.journal_line l where l.entry_id = f.id) is distinct from f.importe;
  if v_mal is not null then raise exception 'QBO · fechas: % No se pide nada.', v_mal using errcode = 'OF001'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_banco from _fec f join public.journal_line l on l.entry_id = f.id join public.company_account a on a.id = l.company_account_id where a.code = '57200000';
  if v_banco <> 2666.16 then raise exception 'QBO · fechas: el banco a 31/10 cambiaría % y tenía que cambiar 2.666,16.', v_banco using errcode = 'OF002'; end if;

  insert into public.conta_erp10_fecha (entry_id, account_id, company_id, antes, fecha, orden, porque)
  select f.id, c.account_id, v_e, v_antes, f.fecha, case when f.numero = 186 then 1 else 100 end, c_porque from _fec f, public.company c where c.id = v_e;
  get diagnostics v_n = row_count;
  if v_n <> 23 then raise exception 'QBO · fechas: se piden % de 23.', v_n using errcode = 'OF003'; end if;
  raise notice 'QBO · fechas: 23 pedidas.';
end $$;
