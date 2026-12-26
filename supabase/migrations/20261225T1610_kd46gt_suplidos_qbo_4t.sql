-- supabase/migrations/20261225T1610_kd46gt_suplidos_qbo_4t.sql
--
-- QBO · SUPLIDOS CLAROS DEL 4T QUE FALTABAN (30/11 al 22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí (T11): se leen
-- de la base. Encargo de Julio, 25/12: el 4T de QBO completo, conciliado y con su documento.
--
-- Qué hace:
--   1 · Abre DOS subcuentas de suplidos (la siguiente 555 libre), una por cliente, como company_account_add.
--   2 · APUNTA y concilia 4 movimientos (+1.943,69), con _bank_casar_nucleo, lo mismo que hace el botón de Bancos:
--       C · 2 pagos por cuenta de un cliente (−56,31): un certificado de nombre y un certificado electrónico. No son un gasto de QBO.
--       S · 2 ingresos a cuenta de suplidos (+2.000,00), a la cuenta de su cliente. No son ventas.
--   3 · Aparta 7 papeles de notaría y registro que seguían por revisar: su pago ya está en la cuenta de su cliente desde el 23/12.
--   4 · Dice en «Sin justificante» qué documento tiene cada uno de esos 4 y de otros 12 suplidos ya conciliados, que no lo decían. De tres falta la factura.
--
-- NO toca los suplidos sin papel o sin cliente claro (van a la lista de Julio), ni nada de antes del 26/10, ni las facturas a clientes.
--
-- PARA, sin tocar nada, si algo no es lo medido el 25/12: un movimiento que falta, cambia o ya está conciliado; un asiento del mismo importe por el banco a
-- menos de una semana (la regla de oro, Julio 22/12); un papel que ya esté en ERP10, en Sumied o contabilizado; o si no suma.
--
-- autorizo: 20261225T1610_kd46gt_suplidos_qbo_4t.sql (encargo de Julio, 25/12).
-- destruye: update en supplier_invoice (siete se apartan). Con su respaldo (conta_respaldo_kd46gt_suplidos). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

create table if not exists public.conta_respaldo_kd46gt_suplidos (
  id       uuid primary key,
  que      text not null check (que in ('movimiento', 'papel')),
  antes    jsonb not null,
  entry_id uuid,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_kd46gt_suplidos is
  'QBO · suplidos del 4T (25/12): 4 movimientos del banco y 7 papeles como estaban antes de la 20261225T1610, y el asiento de cada movimiento. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_kd46gt_suplidos enable row level security;
revoke all on public.conta_respaldo_kd46gt_suplidos from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (encargo de Julio, 25/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_saldo numeric; v_r jsonb; v_code text; v_plan text; v_nombre text; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · suplidos 25/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_kd46gt_suplidos) then raise exception 'QBO · suplidos 25/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- «N1» y «N2» son las dos subcuentas nuevas; su código se pone más abajo.
  create temp table _kd_mov on commit drop as
  select * from (values
    ('dea90d61-9908-41ff-9d2b-d3c6ce90bb18'::uuid, date '2026-11-30',  -27.27, 'N1', 'Suplido: certificado de nombre, factura B-26216145', 'Registro Mercantil Central: el número de factura es B-26216145; falta el PDF', 'falta'),
    ('feada0e3-1e05-4a35-a503-10af628ecadc', '2026-12-01', 1000.00, 'N1', 'Suplido recibido por el TPV', 'Justificante del ingreso, en la carpeta de Drive', 'con_documento'),
    ('286936c6-3b65-455f-97f4-530f3515029f', '2026-12-03',  -29.04, '55500024', 'Suplido: certificado electrónico', 'Certificado de la FNMT: en Drive solo está la captura del cargo; falta su factura', 'falta'),
    ('fac63594-c055-486d-b4a4-659f92d497c5', '2026-12-22', 1000.00, 'N2', 'Suplido recibido por transferencia', 'Justificante de la transferencia, en la carpeta de Drive', 'con_documento')
  ) t(id, fecha, importe, cuenta, concepto, documento, estado);
  -- Los 7 papeles por revisar, con el movimiento que los pagó.
  create temp table _kd_papel on commit drop as
  select * from (values
    ('6eb152a4-9c79-4fe2-b84a-91a2388b561f'::uuid, 357.96, 'a2a5c5b0-abc8-44b1-8661-c4c8a90a5437'::uuid),
    ('2c1bb9fb-d20e-44ab-bcaa-3277cca5c7ca', 404.75, '214044e0-5efa-4317-bd61-9950bec78bbb'),
    ('87cf0043-f166-45ed-9b17-aa65e91df39a',  76.57, '214044e0-5efa-4317-bd61-9950bec78bbb'),
    ('50ff5bb4-ecc1-4935-a3ad-e3efc16d1eba', 180.74, '0cb54d71-5b70-4f93-b31d-3d78410cddbd'),
    ('64537513-7647-40a3-beb7-a8f0486a045c', 200.00, 'd003eba5-0bb4-419b-9f2b-31842e77c7a2'),
    ('3f25f6fa-de2c-42aa-88bc-429fca9ed3d3',  27.27, 'e36380be-4204-4b15-a5ab-1561fde7da6a'),
    ('2386e7c1-e77d-4dda-a197-31b5d03d968b',  29.13, 'c843810b-3d73-4164-a11f-29b6cc37883d')
  ) t(id, total, mov);
  -- Los 12 suplidos ya conciliados que no decían su documento. Los papeles se han leído enteros: suman el pago.
  create temp table _kd_doc on commit drop as
  select * from (values
    ('dbbf9073-d11d-43a7-84a6-76caf5a83c43'::uuid, -486.40, '52100080', 'con_documento', 'Notaría, facturas A-0002241 (409,83 €) y A-0002242 (76,57 €)'),
    ('a2a5c5b0-abc8-44b1-8661-c4c8a90a5437', -357.96, '52100081', 'con_documento', 'Notaría, factura A-0002233'),
    ('31d49ee8-c1d4-4659-84ef-42ad28de9f42', -200.00, '52100080', 'con_documento', 'Registro Mercantil, provisión de la entrada 187.568, factura D/2026/133328'),
    ('1a31b4f1-48ca-4c94-aeb8-ce0345a2443d', -200.00, '52100032', 'con_documento', 'Registro Mercantil, provisión de la entrada 187.573, factura D/2026/131266'),
    ('93c710cd-79ed-4390-9411-8b41588d80b8', -200.00, '52100081', 'con_documento', 'Registro Mercantil, provisión de la entrada 187.572, factura D/2026/134838'),
    ('41ea9968-bd3e-4bf1-bb09-50be7a2fd4a3', -525.10, '55500025', 'con_documento', 'Notaría, facturas A-0002276 (420,84 €) y A-0002277 (104,26 €)'),
    ('f3c18b9b-1c25-40c6-8a1b-581173590712', -200.00, '55500025', 'con_documento', 'Registro Mercantil, provisión de la entrada 193.908, factura D/2026/137642'),
    ('0cb54d71-5b70-4f93-b31d-3d78410cddbd',  -37.08, '55500025', 'con_documento', 'Registro Mercantil, resto de la factura D/2026/137642'),
    ('214044e0-5efa-4317-bd61-9950bec78bbb', -481.32, '55500024', 'con_documento', 'Notaría, facturas A-0002326 (404,75 €) y A-0002327 (76,57 €)'),
    ('d003eba5-0bb4-419b-9f2b-31842e77c7a2', -200.00, '55500024', 'con_documento', 'Registro Mercantil, provisión de la entrada 202.712, factura D/2026/143536'),
    ('e36380be-4204-4b15-a5ab-1561fde7da6a',  -27.27, '55500026', 'con_documento', 'Registro Mercantil Central, factura B-26224200'),
    ('c843810b-3d73-4164-a11f-29b6cc37883d',  -29.04, '55500027', 'falta', 'Certificado de la FNMT: solo hay una nota interna, que dice 29,13 €; falta su factura')
  ) t(id, importe, cuenta, estado, documento);

  -- LA GUARDA: lo medido el 25/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _kd_mov union all select id from _kd_doc) order by b.id for update;
  perform 1 from public.supplier_invoice i where i.id in (select id from _kd_papel) order by i.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _kd_mov k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe and b.status in ('por_aclarar', 'propuesto')
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 4 or v_suma <> 1943.69 then raise exception 'QBO · suplidos 25/12: de los 4 movimientos están como se midieron % (%).', v_n, v_suma; end if;
  -- Los 12: conciliados con un asiento validado, en la cuenta de su cliente y por todo su importe.
  select count(*) into v_n from _kd_doc k join public.bank_movement b on b.id = k.id and b.company_id = v_e and b.amount = k.importe and b.status = 'casado'
    join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado'
   where (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = k.cuenta) = -k.importe;
  if v_n <> 12 then raise exception 'QBO · suplidos 25/12: de los 12 suplidos ya conciliados están como se midieron %.', v_n; end if;
  if exists (select 1 from public.conta_justificante_revision x where x.movement_id in (select id from _kd_mov union all select id from _kd_doc)) then
    raise exception 'QBO · suplidos 25/12: alguno ya dice qué documento tiene.';
  end if;
  select count(*) into v_n from _kd_papel k join public.supplier_invoice i on i.id = k.id join _kd_doc d on d.id = k.mov
   where i.company_id = v_e and i.status = 'en_revision' and i.journal_entry_id is null and i.discarded_at is null and i.grand_total = k.total and public.conta_recibida_repetida(i.id) is null
     and not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id);
  if v_n <> 7 then raise exception 'QBO · suplidos 25/12: de los 7 papeles están como se midieron %.', v_n; end if;
  -- La regla de oro (Julio, 22/12): ningún asiento suelto del mismo importe por el banco, en su lado, a siete días o menos.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_mal from _kd_mov k
   where exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                  where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000'
                    and j.entry_date between k.fecha - 7 and k.fecha + 7 and case when k.importe > 0 then l.debit else l.credit end = abs(k.importe)
                    and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_mal is not null then raise exception 'QBO · suplidos 25/12: puede que ya estén apuntados: %.', v_mal; end if;

  insert into public.conta_respaldo_kd46gt_suplidos (id, que, antes)
  select b.id, 'movimiento', to_jsonb(b) from _kd_mov k join public.bank_movement b on b.id = k.id
  union all select i.id, 'papel', to_jsonb(i) from _kd_papel k join public.supplier_invoice i on i.id = k.id;
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';

  -- 1 · LAS DOS SUBCUENTAS: la siguiente 555 libre. El nombre, de la base: N1, del justificante leído de su ingreso (aún no tiene ficha); N2, de su ficha. ---
  select a.plan into v_plan from public.company_account a where a.company_id = v_e limit 1;
  for r in
    select 'N1' cual, (select i.reading #>> '{factura,destinatario,nombre}' from public.supplier_invoice i where i.id = '0e2f2288-a9ac-48a8-ab83-14cb333ed21d' and i.company_id = v_e) nombre
    union all
    select 'N2', (select p.name from public.party p where p.id = 'ec9fdaef-ba42-43ef-b3be-603b5ad3fb90' and p.account_id = v_c.account_id)
    order by 1
  loop
    v_nombre := btrim(regexp_replace(coalesce(r.nombre, ''), '\s*\(.*$', ''));
    if v_nombre = '' then raise exception 'QBO · suplidos 25/12: falta el cliente de %.', r.cual; end if;
    if exists (select 1 from public.company_account a where a.company_id = v_e and a.code ~ '^(555|521)' and a.name ilike '%' || v_nombre || '%') then
      raise exception 'QBO · suplidos 25/12: el cliente de % ya tiene cuenta de suplidos.', r.cual;
    end if;
    select '555' || lpad((max(substr(a.code, 4)::int) + 1)::text, 5, '0') into v_code from public.company_account a where a.company_id = v_e and a.code ~ '^555[0-9]{5}$';
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name)
    values (v_c.account_id, v_e, v_plan, v_code, '555', 'Suplidos ' || v_nombre, null, 'own', 'manual', v_quien);
    insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
    values (v_c.account_id, v_e, 'subcuenta_creada', v_code, format('Subcuenta %s · Suplidos %s, bajo la 555.', v_code, v_nombre), jsonb_build_object('code', v_code, 'name', 'Suplidos ' || v_nombre), 'manual', v_quien);
    update _kd_mov set cuenta = v_code where cuenta = r.cual;
  end loop;

  -- 2 · LOS 4 ------------------------------------------------------------------------------------------------------------
  for r in select * from _kd_mov order by fecha, id loop
    v_r := public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))),
             'seguro', 'A la ' || r.cuenta || case when r.importe > 0 then ', dinero de su cliente para suplidos.' else ', suplido de su cliente.' end, '[]'::jsonb, 'folvy', null);
    update public.conta_respaldo_kd46gt_suplidos set entry_id = (v_r ->> 'asiento')::uuid where id = r.id;
  end loop;

  -- 3 · LOS 7 PAPELES: apartados, con dónde está su pago. -----------------------------------------------------------------
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien, updated_at = now(),
         discard_reason = format('Es un suplido, no un gasto de QBO: su pago del %s está en la cuenta de su cliente (%s)', to_char(b.op_date, 'DD/MM/YYYY'), d.cuenta)
    from _kd_papel k join _kd_doc d on d.id = k.mov join public.bank_movement b on b.id = k.mov where k.id = i.id;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'descartada', i.discard_reason || '.', jsonb_build_object('antes', i.status_before_discard)
    from _kd_papel k join public.supplier_invoice i on i.id = k.id;

  -- 4 · QUÉ DOCUMENTO TIENE CADA UNO ----------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, asiento, quien, el)
  select k.id, v_c.account_id, v_e, k.estado, k.documento, m.journal_entry_id, v_quien, now()
    from (select id, estado, documento from _kd_mov union all select id, estado, documento from _kd_doc) k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo';

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(distinct j.id), sum(l.debit - l.credit) into v_n, v_suma from _kd_mov k join public.conta_respaldo_kd46gt_suplidos b on b.id = k.id
    join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and j.entry_date = k.fecha
    join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' and m.journal_entry_id = j.id
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code = '57200000';
  if v_n <> 4 or v_suma <> 1943.69 then raise exception 'QBO · suplidos 25/12: los asientos son % y suman % en el banco.', v_n, v_suma; end if;
  select sum(l.debit - l.credit) - v_saldo into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200000';
  if v_suma <> 1943.69 then raise exception 'QBO · suplidos 25/12: el saldo del libro cambia % y no 1.943,69.', v_suma; end if;
  select count(*) into v_n from public.conta_justificante_revision x where x.movement_id in (select id from _kd_mov union all select id from _kd_doc);
  if v_n <> 16 then raise exception 'QBO · suplidos 25/12: dicen su documento % de 16.', v_n; end if;
  raise notice 'QBO · suplidos 25/12: 2 subcuentas, 4 movimientos apuntados (+1.943,69), 7 papeles apartados y 16 con su documento dicho.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
