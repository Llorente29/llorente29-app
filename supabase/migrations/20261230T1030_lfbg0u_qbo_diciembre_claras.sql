-- supabase/migrations/20261230T1030_lfbg0u_qbo_diciembre_claras.sql
--
-- QBO · DICIEMBRE: LAS FACTURAS PERFECTAMENTE CLARAS DE LO COBRADO. 10 facturas por 1.360,90 €. Solo la empresa de QBO (58e574ec-…).
-- Julio, 30/12, 9:50: «de diciembre, las facturas a emitir que esten perfectamente claras, hazlo», y 9:51: «incluye lo que tengas 100% de seguridad del punto 3 y 4».
-- Ni nombres de personas ni N.I.F. aquí (T11): el cliente se lee de la base.
--
--   1 · Emite 10 facturas (serie 1), con la fecha de hoy: la serie no deja una anterior a su última factura. NO se envía ninguna.
--   2 · APLICA el cobro que ya está apuntado: seis transferencias (3/310, 3/313, 3/315, 3/318, 3/322 y 3/323) y dos recibos de GoCardless (4/672 y 4/673). No apunta otro
--       cobro. El de 161,00 estaba en «Clientes varios» (43000504): pasa a la 430 de su cliente con un traspaso, sin tocar el banco.
--       Los tres recibos del 28/12 (677,60) aún no tienen asiento: los apunta solo el proceso de los cobros al día, en cuanto tienen su factura.
--   3 · Deja en BORRADOR cuatro rectificativas (serie 2): dos facturas que se hicieron a quien no era (se anulan enteras) y dos con una línea que no va (se quita).
--       No se emiten aquí: la serie 2 exige leer antes el último número en ERP10, y eso lo hace la pantalla cuando una persona pulsa «Emitir». Sus cobros no se mueven
--       hasta que estén emitidas.
--
-- NO devuelve dinero a nadie, no envía nada a clientes ni a Hacienda, y no toca una factura ya emitida ni un asiento que ya esté.
--
-- PARA, sin tocar nada, si algo no es lo medido el 30/12: un cobro que cambia o ya tiene factura, un cliente con una factura posterior a la medida (la regla de oro,
-- Julio 22/12: en Sumied y en Cegid), un saldo que no es el que era, o si no suma.
--
-- autorizo: 20261230T1030_lfbg0u_qbo_diciembre_claras.sql (Julio, 30/12, 9:50 y 9:51).
-- destruye: update en customer_invoice (solo las que crea esta tanda), conta_cegid_incidencia (una línea preparada se deshace: decía otro recibo), conta_gc_asiento (dos filas: se
--           les pone su factura), conta_banco_decision (una que decía otra cosa; lo de antes queda en «antes») y conta_factura_pendiente (dos se resuelven). No borra nada. Nada en
--           el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

create table if not exists public.conta_respaldo_lfbg0u_diciembre (
  n          int primary key,
  invoice_id uuid not null,
  numero     text,
  cent       bigint not null,
  claves     text[] not null,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_lfbg0u_diciembre is
  'QBO · las 10 facturas claras de diciembre y las cuatro rectificativas en borrador que hizo la 20261230T1030, con sus cobros. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_diciembre enable row level security;
revoke all on public.conta_respaldo_lfbg0u_diciembre from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 30/12, diciembre)';
  v_que    constant text := 'QBO · claras de diciembre';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; r record; l record; v_n int; v_s numeric; v_varios numeric; v_mal text; v_lin jsonb; v_iva jsonb; v_fil jsonb; v_g jsonb; v_e jsonb; v_r jsonb;
  v_id uuid; v_num text; v_total numeric; v_iva21 uuid; v_705 uuid; v_cod int; v_con text; v_430 text; v_entry uuid; v_o public.customer_invoice;
begin
  if not exists (select 1 from public.company where id = v_q) then raise notice '%: aquí no está QBO: nada que hacer.', v_que; return; end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_diciembre) then raise exception '%: ya hay facturas emitidas por esta tanda. No se toca nada.', v_que using errcode = 'DC001'; end if;
  if v_hoy < date '2026-12-30' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y estas facturas son de 2026.', v_que, v_hoy using errcode = 'DC002'; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LAS FACTURAS: su número de orden, el cliente, la nota, el total en céntimos, el saldo de su 430 antes (sin 430 todavía: null) y lo que queda después.
  create temp table _f on commit drop as select t.*, null::uuid invoice_id, null::text numero, null::int codigo, null::text c430 from (values
    (1, '97fa9b56-f2d3-43f0-9ecb-a9ed9fb365d9'::uuid, null::text, 16100::bigint, null::numeric, 0::numeric),
    (2, 'da90c736-9180-4444-8e2c-b2d7e379917d', 'Servicios de noviembre de 2026.', 13510, -135.10, 0),
    (3, '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', null, 1815, -22.15, -4.00),
    (4, '34ea56b3-f258-44dc-a478-b026ab6d14e9', null, 4840, -48.40, 0),
    (5, '76865927-c107-4290-8f37-28f17f50d840', null, 6050, -60.50, 0),
    (6, '59861496-51bf-4664-b304-32d13847a613', null, 6050, -60.50, 0),
    (7, '21bc2411-ce14-4fbb-8089-9c0181084958', 'Servicios de noviembre de 2026.', 19965, -199.65, 0),
    (8, '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', 'Servicios de octubre de 2026.', 21780, 0, 217.80),
    (9, '9b4521be-0bfa-4145-8d45-0b6d9310aac2', 'Servicios de octubre de 2026.', 24200, 0, 242.00),
    (10, '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 'Servicios de octubre de 2026.', 21780, 0, 217.80)
  ) t(n, party_id, nota, cent, saldo, queda);
  -- Sus líneas: concepto, precio, y base e I.V.A. en céntimos.
  create temp table _l on commit drop as select * from (values
    (1, 1, 'Regularización de autónomo', 100::numeric, 10000::bigint, 2100::bigint),
    (1, 2, 'Vigilancia de notificaciones · noviembre 2026', 33.06, 3306, 694),
    (2, 1, 'Gestoría mensual · noviembre 2026', 110, 11000, 2310),
    (2, 2, 'Recargo aplicado cobro devuelto', 1.65, 165, 35),
    (3, 1, 'Baja de autónomo', 15, 1500, 315),
    (4, 1, 'Cambio de tramo de autónomo', 40, 4000, 840),
    (5, 1, 'Declaraciones anuales de 2026', 50, 5000, 1050),
    (6, 1, 'Declaraciones anuales de 2026', 50, 5000, 1050),
    (7, 1, 'Gestoría mensual · noviembre 2026', 150, 15000, 3150),
    (7, 2, 'Baja de autónomo, solo en la AEAT', 15, 1500, 315),
    (8, 1, 'Servicios contables y fiscales · octubre 2026', 180, 18000, 3780),
    (9, 1, 'Servicios contables y fiscales · octubre 2026', 200, 20000, 4200),
    (10, 1, 'Servicios contables y fiscales · octubre 2026', 180, 18000, 3780)
  ) t(n, pos, concepto, precio, base, iva);
  -- Sus cobros: la clave, lo que paga de la factura, lo que entró, el día, y su asiento si ya lo tiene (serie, número, cuenta de cliente en la que está).
  create temp table _c on commit drop as select t.*, null::uuid entry_id from (values
    (1, 'mov:a52991b1-d353-4fe9-ac16-650b3002c94a', 16100::bigint, 16100::bigint, date '2026-12-14', 3, 310, '43000504'),
    (2, 'mov:a579fb9e-5c71-450a-82fc-29aea97c499c', 13510, 13510, '2026-12-17', 3, 313, '43000300'),
    (3, 'mov:838d776c-b965-4d7a-8a1b-16c547641b39', 1815, 2215, '2026-12-18', 3, 315, '43000470'),
    (4, 'mov:9b5908dd-16f0-4281-ae3c-e261857fdf4d', 4840, 4840, '2026-12-19', 3, 318, '43000701'),
    (5, 'mov:748678f1-db46-4ef8-94f1-a85e4843aea6', 6050, 6050, '2026-12-21', 3, 322, '43000186'),
    (6, 'mov:34f74814-7477-4a0e-99de-e158e911394a', 6050, 6050, '2026-12-21', 3, 323, '43000501'),
    (7, 'PM01Y0N99RQ6BV1CFX8JJP4PHB3A', 18150, 18150, '2026-12-04', 4, 672, '43001006'),
    (7, 'PM01Y0QHG6FZFGTMQBFAR6V09AH4', 1815, 1815, '2026-12-04', 4, 673, '43001006'),
    (8, 'PM01Y2TNKJ2E2GW289NVF5XHTZWQ', 21780, 21780, '2026-12-28', null, null, null),
    (9, 'PM01Y2TNG21P4HS5BA345KJRNKA3', 24200, 24200, '2026-12-28', null, null, null),
    (10, 'PM01Y2TNHVXNAHABB10D1HRVKM16', 21780, 21780, '2026-12-28', null, null, null)
  ) t(n, clave, cent, entro, dia, serie, asiento, cuenta);
  -- Las cuatro que se corrigen: la factura, su total, cómo, la línea que se quita, la diferencia y el motivo (va en la rectificativa).
  create temp table _x on commit drop as select * from (values
    (11, '3b966321-725e-47f6-a31d-46f793e395cc'::uuid, '2026/1/3120', 15.00, 'anular', null::int, -15.00, 'La factura se hizo por error a este cliente: el servicio no es suyo'),
    (12, '34246dd7-57e4-46b5-9762-98891395cd2a', '2026/1/3126', 29.22, 'anular', null, -29.22, 'La factura se hizo por error a este cliente: el servicio no es suyo'),
    (13, '39176620-cfc5-415c-a71c-2e4c3cd8a9db', '2026/1/3127', 306.53, 'importes', 1, -125.03, 'Se quita una línea que no corresponde a este cliente'),
    (14, 'e5b65a60-8687-4903-9c98-29cb7c41dff2', '2026/1/3134', 520.98, 'importes', 4, -212.09, 'Se quita una línea repetida: septiembre ya está en la 2026/1/3136')
  ) t(n, id, numero, total, tipo, fuera, dif, motivo);

  -- LA GUARDA: lo medido el 30/12 ------------------------------------------------------------------------------------------
  select count(*), sum(cent) into v_n, v_s from _f;
  if v_n <> 10 or v_s <> 136090 then raise exception '%: la lista tiene % facturas por % céntimos.', v_que, v_n, v_s using errcode = 'DC003'; end if;
  select string_agg(f.n::text, ', ') into v_mal from _f f
   where f.cent <> (select sum(x.base + x.iva) from _l x where x.n = f.n) or f.cent <> (select sum(c.cent) from _c c where c.n = f.n)
      or f.queda <> coalesce(f.saldo, -161.00) + f.cent / 100.0;
  if v_mal is not null then raise exception '%: no suman lo suyo: %.', v_que, v_mal using errcode = 'DC004'; end if;
  select string_agg(x.n || '.' || x.pos, ', ') into v_mal from _l x where round(x.precio * 100) <> x.base or round(x.precio * 21) <> x.iva;
  if v_mal is not null then raise exception '%: líneas que no llevan su I.V.A. al 21 %%: %.', v_que, v_mal using errcode = 'DC005'; end if;
  -- El cliente, de la cuenta, con su N.I.F., su dirección y su código.
  select count(*) into v_n from _f f join public.party p on p.id = f.party_id and p.account_id = v_cuenta and coalesce(btrim(p.tax_id), '') <> ''
    join public.customer_fiscal c on c.party_id = f.party_id and coalesce(btrim(c.fiscal_street), '') <> '' and coalesce(btrim(c.fiscal_postal_code), '') <> '' and coalesce(btrim(c.fiscal_city), '') <> ''
    join public.conta_cobro_cliente k on k.company_id = v_q and k.party_id = f.party_id and k.codigo_cliente is not null;
  if v_n <> 10 then raise exception '%: con cliente, N.I.F., dirección y código hay % de 10.', v_que, v_n using errcode = 'DC006'; end if;
  -- Los cobros: sin factura. Los de GoCardless, cobrados y no devueltos; los del banco, conciliados.
  select string_agg(c.clave, ', ') into v_mal from _c c
   where exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = v_q and (x.gc_id = c.clave or x.gc_id like c.clave || ':%'))
      or exists (select 1 from public.conta_qbo_simplificada_emitida s where s.company_id = v_q and s.clave = c.clave)
      or exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = c.clave and d.decision <> 'facturar');
  if v_mal is not null then raise exception '%: ya tienen factura o algo decidido: %.', v_que, v_mal using errcode = 'DC007'; end if;
  select count(*) into v_n from _c c join public.conta_gc_cobro g on g.company_id = v_q and g.gc_id = c.clave and g.fecha = c.dia and g.estado in ('confirmed', 'paid_out') and g.devuelto_el is null and round(g.importe * 100) = c.entro
    join public.conta_gc_mandato m on m.company_id = v_q and m.gc_id = g.mandato_gc_id join public.conta_gc_cliente k on k.company_id = v_q and k.gc_id = m.gc_cliente_id
    join _f f on f.n = c.n and f.party_id = k.party_id;
  if v_n <> 5 then raise exception '%: de los 5 recibos de GoCardless están como se midieron %.', v_que, v_n using errcode = 'DC008'; end if;
  perform 1 from public.bank_movement b where b.id in (select substr(clave, 5)::uuid from _c where clave like 'mov:%') order by b.id for update;
  select count(*) into v_n from _c c join public.bank_movement b on 'mov:' || b.id = c.clave and b.company_id = v_q and b.op_date = c.dia and round(b.amount * 100) = c.entro and b.status = 'casado'
    join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' join public.journal_entry j on j.id = m.journal_entry_id and j.series = c.serie and j.number = c.asiento;
  if v_n <> 6 then raise exception '%: de los 6 ingresos del banco están como se midieron %.', v_que, v_n using errcode = 'DC009'; end if;
  -- Los ocho asientos que ya están: validados, con su importe en la cuenta de cliente que se midió, y sin pagar ya otra factura.
  update _c c set entry_id = j.id from public.journal_entry j where j.company_id = v_q and j.series = c.serie and j.number = c.asiento and j.entry_date = c.dia and j.status = 'validado'
     and (select sum(x.credit - x.debit) from public.journal_line x join public.company_account a on a.id = x.company_account_id where x.entry_id = j.id and a.code = c.cuenta) = c.entro / 100.0
     and not exists (select 1 from public.customer_invoice_payment p where p.entry_id = j.id);
  select count(*) into v_n from _c where entry_id is not null;
  if v_n <> 8 then raise exception '%: de los 8 asientos del cobro están como se midieron %.', v_que, v_n using errcode = 'DC010'; end if;
  select count(*) into v_n from _c c join public.conta_gc_asiento a on a.company_id = v_q and a.clase = 'cobro' and a.gc_id = c.clave and a.factura_id is null and a.entry_id is not distinct from c.entry_id;
  if v_n <> 5 then raise exception '%: de los 5 recibos, % tienen su fila de cobro como se midió.', v_que, v_n using errcode = 'DC011'; end if;
  -- La regla de oro: ninguna factura de estos clientes hecha después de la medida, ni en Sumied ni en Cegid, y ninguna del año con lo mismo que se factura ahora.
  select string_agg(distinct i.number_text, ', ') into v_mal from public.customer_invoice i join _f f on f.party_id = i.party_id
   where i.company_id = v_q and i.doc_type = 'factura' and (i.created_at >= timestamptz '2026-12-30 08:50+00' or i.status = 'borrador');
  if v_mal is not null or exists (select 1 from public.customer_invoice i join _f f on f.party_id = i.party_id where i.company_id = v_q and i.doc_type = 'factura' and i.status = 'borrador') then
    raise exception '%: hay facturas nuevas de estos clientes: %. Hay que volver a medir.', v_que, v_mal using errcode = 'DC012'; end if;
  select string_agg(distinct i.number_text || ' ' || x.concepto, ', ') into v_mal from _f f join _l x using (n) join public.customer_invoice i on i.company_id = v_q and i.party_id = f.party_id and i.status = 'emitida' and i.issue_date >= date '2026-10-01'
    join public.customer_invoice_line y on y.invoice_id = i.id and lower(y.concept) = lower(x.concepto) and x.concepto not like 'Recargo%';
  if v_mal is not null then raise exception '%: puede que ya estén facturadas: %.', v_que, v_mal using errcode = 'DC013'; end if;
  select string_agg(distinct x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x join _f f on true join public.party p on p.id = f.party_id
    join public.conta_cobro_cliente k on k.company_id = v_q and k.party_id = f.party_id
   where x.company_id = v_q and x.fecha_cegid >= 20261101 and coalesce(x.total, 0) > 0
     and (k.codigo_cliente = x.cliente or upper(regexp_replace(x.nif, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')));
  if v_mal is not null then raise exception '%: Cegid tiene facturas de noviembre o diciembre de estos clientes: %.', v_que, v_mal using errcode = 'DC014'; end if;
  -- Los saldos de partida.
  select string_agg(f.n || ': ' || coalesce(s.saldo::text, 'sin 430'), ', ') into v_mal from _f f
    left join lateral (select coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id where x.company_account_id = a.id and j.status in ('validado', 'anulado')), 0) saldo
                         from public.company_account_link k join public.company_account a on a.id = k.company_account_id
                        where k.company_id = v_q and k.entity = 'customer' and k.entity_id = f.party_id::text and k.role = 'principal') s on true
   where s.saldo is distinct from f.saldo;
  if v_mal is not null then raise exception '%: cuentas de cliente que no tienen el saldo medido: %.', v_que, v_mal using errcode = 'DC015'; end if;
  select coalesce(sum(x.debit - x.credit), 0) into v_varios from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = '43000504';
  -- Las que se corrigen: emitidas, con su total, sin otra rectificativa, y (la que quita septiembre) con septiembre en su propia factura.
  select count(*) into v_n from _x x join public.customer_invoice i on i.id = x.id and i.company_id = v_q and i.number_text = x.numero and i.status = 'emitida' and i.doc_type = 'factura' and i.total = x.total
   where not exists (select 1 from public.customer_invoice z where z.corrects_id = x.id)
     and (x.fuera is null or exists (select 1 from public.customer_invoice_line y where y.invoice_id = x.id and y.position = x.fuera and y.quantity = 1 and y.amount + round(y.amount * 0.21, 2) = -x.dif));
  if v_n <> 4 then raise exception '%: de las 4 que se corrigen están como se midieron %.', v_que, v_n using errcode = 'DC016'; end if;
  if not exists (select 1 from public.customer_invoice i join public.customer_invoice o on o.id = 'e5b65a60-8687-4903-9c98-29cb7c41dff2' and o.party_id = i.party_id
                  where i.company_id = v_q and i.number_text = '2026/1/3136' and i.status = 'emitida' and i.total = 212.09) then
    raise exception '%: septiembre no está en la 2026/1/3136.', v_que using errcode = 'DC017'; end if;

  -- 1 · LAS FACTURAS -------------------------------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  for r in select n, party_id from _f order by n loop
    v_430 := public._conta_cobro_cuenta_cliente(v_q, r.party_id, v_quien);
    select codigo_cliente into v_cod from public.conta_cobro_cliente where company_id = v_q and party_id = r.party_id;
    if v_430 is distinct from '430' || lpad(v_cod::text, 5, '0') then raise exception '%: el código % no es el de la %.', v_que, v_cod, v_430 using errcode = 'DC018'; end if;
    update _f set codigo = v_cod, c430 = v_430 where n = r.n;
  end loop;
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  v_705 := public._conta_cobro_cuenta(v_q, '70500000', 'Prestaciones de servicios', v_quien);
  -- La línea que «Facturar el mes» lee de cada recibo de GoCardless de diciembre: antes de atarlos, porque después no se toca.
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, solo_sumied)
  select v_q, v_cuenta, c.clave, '2026-12', f.codigo, case when c.cent = 1815 then '00003' else '00001' end, '1', x.concepto, x.base / 100.0, c.cent / 100.0, 'mandada', v_quien, true
    from _c c join _f f using (n) join _l x on x.n = f.n and x.base + x.iva = c.cent
   where c.clave like 'PM%' and not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_q and i.gc_cobro_id = c.clave and i.estado in ('mandando', 'mandada', 'facturada'));
  get diagnostics v_n = row_count;
  if v_n <> 5 then raise exception '%: se han preparado % líneas de 5 recibos.', v_que, v_n using errcode = 'DC019'; end if;
  -- Una de las transferencias tenía preparada la línea de un recibo devuelto de diciembre de 2025, que no es lo que paga (y ya está facturado): se deshace.
  update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = v_quien
   where company_id = v_q and mes = '2026-12' and estado = 'mandada' and solo_sumied and origen_clave in (select clave from _c where clave like 'mov:%');
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception '%: la línea preparada de una transferencia no está como se midió: hay % de 1.', v_que, v_n using errcode = 'DC020'; end if;

  for r in select * from _f order by n loop
    v_lin := '[]'; v_iva := '[]'; v_fil := '[]';
    for l in select * from _l x where x.n = r.n order by x.pos loop
      v_lin := v_lin || jsonb_build_object('concepto', l.concepto, 'cantidad', 1, 'precio', l.precio, 'descuento', 0, 'tipo_id', v_iva21, 'cuenta_id', v_705);
      v_iva := v_iva || jsonb_build_object('ivaCent', l.iva);
      v_fil := v_fil || jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', l.concepto, 'cantidad', 1, 'precioCent', l.precio * 100, 'explicacion', null, 'importeCent', l.base);
    end loop;
    v_g := public.conta_venta_guardar(v_q, null, jsonb_build_object('cliente_id', r.party_id, 'fecha', v_hoy, 'serie', '1', 'notas', r.nota), v_lin, v_quien);
    v_id := (v_g ->> 'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', v_iva), (v_g ->> 'total')::numeric);
    if round(v_total * 100) <> r.cent then raise exception '%: la factura % saldría por % y no por %.', v_que, r.n, v_total, r.cent / 100.0 using errcode = 'DC021'; end if;
    if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'DC022'; end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if round((v_e ->> 'total')::numeric * 100) <> r.cent then raise exception '%: la factura % ha salido por %.', v_que, r.n, v_e ->> 'total' using errcode = 'DC023'; end if;
    select number_text into v_num from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    select v_q, v_cuenta, '2026-12', '1', r.codigo, v_id, false, v_quien,
           jsonb_build_object('filas', v_fil, 'codigo', r.codigo, 'suplidos', '[]'::jsonb, 'mes_servicio', nullif(regexp_replace(coalesce(r.nota, ''), '^Servicios de (\w+) de (\d{4})\.$', '\1 \2'), ''),
             'pago', jsonb_build_object('detalle', null, 'forma', case when bool_or(c.clave like 'PM%') then 'Domiciliación bancaria SEPA' else 'Transferencia bancaria' end),
             'pagado', jsonb_build_object('cent', r.cent, 'fecha', max(c.dia)))
      from _c c where c.n = r.n;
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) select v_q, v_cuenta, c.clave, v_id from _c c where c.n = r.n;
    update _f set invoice_id = v_id, numero = v_num where n = r.n;
    insert into public.conta_respaldo_lfbg0u_diciembre (n, invoice_id, numero, cent, claves) select r.n, v_id, v_num, r.cent, array_agg(c.clave order by c.clave) from _c c where c.n = r.n;
  end loop;

  -- 2 · SU COBRO, EL QUE YA ESTÁ APUNTADO ----------------------------------------------------------------------------------
  -- El de «Clientes varios», a la 430 de su cliente: un traspaso del mismo día, que no toca el banco.
  for r in select c.*, f.numero, f.party_id, f.c430 from _c c join _f f using (n) where c.cuenta = '43000504' loop
    v_con := format('Cobro de la factura %s (transferencia del %s), que estaba en clientes varios', r.numero, to_char(r.dia, 'DD/MM'));
    v_r := public._journal_entry_proponer(v_q,
      jsonb_build_object('fecha', r.dia, 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', r.party_id,
        'porque', format('Se cobró sin factura y se apuntó en clientes varios (asiento %s/%s). Ya tiene su factura.', r.serie, r.asiento)),
      jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'debe', r.cent / 100.0, 'haber', 0, 'concepto', v_con, 'comun', true),
                        jsonb_build_object('cuenta', r.c430, 'debe', 0, 'haber', r.cent / 100.0, 'concepto', v_con, 'comun', true, 'tercero_id', r.party_id)),
      '{}'::jsonb, v_quien, null);
    v_entry := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    update _c set entry_id = v_entry where clave = r.clave;
  end loop;
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
  select v_cuenta, v_q, f.invoice_id, c.dia, c.cent / 100.0, case when c.clave like 'PM%' then 'GoCardless' else 'Banco' end,
         case when c.clave like 'PM%' then 'GoCardless ' || c.clave else 'cobro:' || c.clave end, v_julio, v_quien, c.entry_id
    from _c c join _f f using (n) where c.entry_id is not null;
  update public.conta_gc_asiento a set factura_id = f.invoice_id, nota = format('Cobrado sin factura y apuntado el 30/12: es el cobro de la %s.', f.numero)
    from _c c join _f f using (n) where a.company_id = v_q and a.clase = 'cobro' and a.gc_id = c.clave and c.clave like 'PM%' and c.entry_id is not null;
  -- Qué paga cada ingreso, para «Facturar el mes». Del de 22,15 solo 18,15: los 4,00 quedan a favor del cliente.
  insert into public.conta_banco_decision as d (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  select v_q, v_cuenta, c.clave, 'paga_factura', f.codigo, '1/' || split_part(f.numero, '/', 3), v_quien, jsonb_build_object('tanda', '20261230T1030_lfbg0u') from _c c join _f f using (n) where c.clave like 'mov:%'
  on conflict (company_id, clave) do update set decision = excluded.decision, cliente = excluded.cliente, factura = excluded.factura, quien = excluded.quien, at = now(), concepto = null, texto = null,
    antes = excluded.antes || jsonb_build_object('era', to_jsonb(d) - 'antes');
  insert into public.conta_banco_decision_parte (company_id, account_id, clave, factura, cent, quien)
  select v_q, v_cuenta, c.clave, '1/' || split_part(f.numero, '/', 3), c.cent, v_quien from _c c join _f f using (n) where c.clave like 'mov:%' and c.cent <> c.entro;
  update public.conta_factura_pendiente p set resuelto_at = now(), resuelto_por = v_quien, resuelto_por_id = v_julio, resuelto_mes = date '2026-12-01'
   where p.company_id = v_q and p.clave in (select 'gc:' || clave from _c where clave like 'PM%') and p.deshecho_at is null and p.resuelto_at is null;

  -- 3 · LAS CUATRO RECTIFICATIVAS, EN BORRADOR -----------------------------------------------------------------------------
  for r in select * from _x order by n loop
    select * into v_o from public.customer_invoice where id = r.id for update;
    v_id := (public.conta_venta_corregir(r.id, r.tipo, r.motivo, v_quien) ->> 'id')::uuid;
    if r.tipo = 'importes' then
      select jsonb_agg(jsonb_build_object('concepto', y.concept, 'cantidad', y.quantity, 'precio', case when y.position = r.fuera then 0 else y.unit_price end, 'descuento', y.discount_pct,
               'tipo_id', y.tax_rate_id, 'cuenta_id', y.revenue_account_id, 'retencion_id', y.withholding_rate_id) order by y.position)
        into v_lin from public.customer_invoice_line y where y.invoice_id = r.id;
      perform public.conta_venta_guardar(v_q, v_id, jsonb_build_object('cliente_id', v_o.party_id, 'fecha', v_hoy, 'correo', v_o.email_to, 'forma_cobro_id', v_o.payment_method_id, 'local_id', v_o.location_id,
        'retencion_id', v_o.withholding_rate_id), v_lin, v_quien);
    end if;
    if not exists (select 1 from public.customer_invoice i where i.id = v_id and i.status = 'borrador' and i.doc_type = 'rectificativa' and i.number is null and i.series_code = '2' and i.total = r.dif and i.corrects_id = r.id) then
      raise exception '%: la rectificativa de la % no queda en borrador por %.', v_que, r.numero, r.dif using errcode = 'DC024'; end if;
    insert into public.conta_respaldo_lfbg0u_diciembre (n, invoice_id, numero, cent, claves) values (r.n, v_id, null, round(r.dif * 100), array[r.numero]);
  end loop;

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  select count(*), sum(i.total) into v_n, v_s from _f f join public.customer_invoice i on i.id = f.invoice_id and i.company_id = v_q
   where i.status = 'emitida' and i.issue_date = v_hoy and i.sent_at is null and round(i.total * 100) = f.cent and exists (select 1 from public.journal_entry j where j.id = i.entry_id and j.status = 'validado');
  if v_n <> 10 or v_s <> 1360.90 then raise exception '%: han salido bien % facturas por %.', v_que, v_n, v_s using errcode = 'DC025'; end if;
  select string_agg(t.c430 || ' ' || t.saldo, ', ') into v_mal from (
    select f.c430, f.queda, coalesce(sum(x.debit - x.credit), 0) saldo from _f f join public.company_account a on a.company_id = v_q and a.code = f.c430
      left join (public.journal_line x join public.journal_entry j on j.id = x.entry_id and j.status in ('validado', 'anulado')) on x.company_account_id = a.id
     group by f.c430, f.queda) t where t.saldo <> t.queda;
  if v_mal is not null then raise exception '%: cuentas de cliente que no quedan como deben: %.', v_que, v_mal using errcode = 'DC026'; end if;
  select coalesce(sum(x.debit - x.credit), 0) - v_varios into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = '43000504';
  if v_s <> 161.00 then raise exception '%: de «Clientes varios» salen % y no 161,00.', v_que, v_s using errcode = 'DC027'; end if;
  -- Las siete primeras, cobradas enteras; solo un asiento nuevo que no sea de factura (el traspaso), y ninguno de caja o banco.
  select string_agg(f.numero, ', ') into v_mal from _f f where f.n <= 7 and f.cent <> (select coalesce(round(sum(p.amount) * 100), 0) from public.customer_invoice_payment p where p.invoice_id = f.invoice_id);
  if v_mal is not null then raise exception '%: sin cobrar enteras: %.', v_que, v_mal using errcode = 'DC028'; end if;
  if exists (select 1 from public.journal_entry j join public.journal_line x on x.entry_id = j.id join public.company_account a on a.id = x.company_account_id
              where j.company_id = v_q and j.validated_by_name = v_quien and a.code like '57%') then raise exception '%: se ha apuntado otro cobro en el banco.', v_que using errcode = 'DC029'; end if;
  if exists (select 1 from public._conta_cobros_que_esperan(v_q, date '2026-12-01') w where w.clave in (select 'cobro:' || clave from _c where clave like 'PM%' and entry_id is not null)) then
    raise exception '%: un recibo ya apuntado vuelve a salir como pendiente de apuntar.', v_que using errcode = 'DC032'; end if;
  select string_agg(x.clave || ' ' || x.cent, ', ') into v_mal from public._conta_cobrado_sin_factura(v_q, date '2026-12-01') x where x.cent > 0 and x.clave in (select clave from _c);
  if v_mal is not null then raise exception '%: siguen sin factura: %.', v_que, v_mal using errcode = 'DC030'; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que using errcode = 'DC031'; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: 10 facturas, de la % a la %, 1.360,90 €; y cuatro rectificativas en borrador, −381,34 €.', v_que, (select numero from _f where n = 1), (select numero from _f where n = 10);
end $$;

set constraints all immediate;
