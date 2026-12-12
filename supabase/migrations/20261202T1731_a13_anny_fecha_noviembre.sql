-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261202_a13_anny_fecha_noviembre_prueba.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261202_a13_anny_fecha_noviembre_prueba.sql
-- (customer_invoice y journal_entry: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como
-- conta_asiento_modificar (X14d) y el «Borrar» del S01q. Hasta el final de la transacción, las demás cuentas leen pero
-- esperan para escribir facturas y asientos.)
--
-- supabase/migrations/20261202T1731_a13_anny_fecha_noviembre.sql
--
-- A13 · DATOS de la autónoma (Julio, 02/12): las facturas de noviembre, con fecha 30/11/2026. Solo su empresa
-- (dc43e21d-…): QBO no se toca.
--
-- «Emitir las facturas» de noviembre las emitió el 02/12 con la fecha de ese día (conta_qbo_emitir pone la de hoy). Son 59:
-- la serie 1, de la 574 a la 631 (58, 5.621,20 €), y la serie 3, la 17 (36,30 €). Julio: su fecha es el 30/11/2026, la del
-- mes que se factura. Los números no cambian.
--
-- Qué cambia, en cada una:
--   · la factura: issue_date al 30/11 (y due_date, que era la misma fecha);
--   · su asiento: entry_date y document_date al 30/11; el libro de IVA (vat_book_entry.issue_date), al 30/11;
--   · las huellas: la del asiento lleva la fecha (journal_entry_canonico) y la de la factura también (conta_venta_emitir:
--     emisor|número|fecha|total|anterior). Se rehacen las dos cadenas con las funciones de siempre: la de los asientos, desde
--     el primero de estos hasta el último de la empresa (journal_huella, como conta_asiento_modificar); la de las facturas,
--     cada una con la MISMA anterior que tenía (la nueva huella de esa anterior), para que solo cambie la fecha;
--   · el PDF lleva la fecha: pdf_path, pdf_sha256 y pdf_bytes a null, y fuera el documento «factura_expedida» de su asiento
--     (lo vuelve a poner conta_venta_pdf_guardar), para que Julio los rehaga con «Hacer los N PDF que faltan». El archivo viejo
--     se queda en el almacén, sin que nada lo apunte;
--   · su historial: «Fecha cambiada al 30/11/2026 por decisión de Julio (02/12, A13).».
-- Lo que agrupa por mes de la relación y de la emisión (conta_factura_sumied_emitida.mes = 2026-11) no cambia; la salida a
-- ERP10 agrupa por la fecha del asiento: con el 30/11, en noviembre.
--
-- PARA, sin tocar nada, si: no son exactamente esas 59 con esos importes; alguna se ha enviado (sent_at o conta_factura_envio);
-- alguna ha salido a ERP10 o la salida de la empresa está encendida; alguna está en Verifactu; el IVA de noviembre o de
-- diciembre está presentado o el mes, cerrado; después de ellas se ha emitido otra factura en la empresa; la cadena de
-- asientos ya estaba rota; o la huella de alguna no sale con la fórmula de conta_venta_emitir.
-- Y al final, la comprobación: las 59 con el 30/11, los mismos números e importes, sin PDF, sus asientos al 30/11 y cuadrados,
-- las dos cadenas bien, y ninguna otra factura, asiento ni libro de la cuenta tocados.
--
-- destruye: update sobre customer_invoice, journal_entry y vat_book_entry, delete en journal_entry_document e insert en
-- customer_invoice_event. Por eso pide autorizo. Con su respaldo (conta_respaldo_a13_fecha) para la vuelta atrás.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1731_a13_anny_fecha_noviembre.down.sql

create table if not exists public.conta_respaldo_a13_fecha (
  tabla  text not null,
  fila   uuid not null,
  antes  jsonb not null,
  lote   uuid not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a13_fecha is
  'A13 · Cómo estaban, antes de la 1731, las 59 facturas de noviembre de la autónoma, sus asientos (y los de detrás en la cadena), su libro de IVA y el documento de su asiento: para la vuelta atrás.';
alter table public.conta_respaldo_a13_fecha enable row level security;
revoke all on public.conta_respaldo_a13_fecha from public, anon, authenticated;

alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_de    constant date := '2026-12-02';
  v_a     constant date := '2026-11-30';
  v_quien constant text := 'Julio (02/12, A13)';
  v_texto constant text := 'Fecha cambiada al 30/11/2026 por decisión de Julio (02/12, A13).';
  v_lote  constant uuid := gen_random_uuid();
  v_cuenta uuid; v_emisor text; v_n int; v_t numeric; v_seq bigint; v_prev text; v_hash text; v_hecho int; r record;
  v_otras_f text; v_otras_e text; v_otras_l text; v_n_e int; v_n_doc int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A13 · 1731: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id, tax_id into v_cuenta, v_emisor from public.company where id = v_e;
  if exists (select 1 from public.conta_respaldo_a13_fecha) then
    raise exception 'A13 · 1731: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- Las 59, por empresa, serie, año, número y fecha.
  create temp table _a13 on commit drop as
  select i.id, i.series_code, i.number, i.number_text, i.total, i.entry_id, i.issued_at, i.prev_hash, i.hash, false as hecha
    from public.customer_invoice i
   where i.company_id = v_e and i.account_id = v_cuenta and i.status = 'emitida' and i.issue_date = v_de and i.fiscal_year = 2026
     and ((i.series_code = '1' and i.number between 574 and 631) or (i.series_code = '3' and i.number = 17));
  select count(*), coalesce(sum(total), 0) into v_n, v_t from _a13 where series_code = '1';
  if v_n <> 58 or v_t <> 5621.20 then
    raise exception 'A13 · 1731: la serie 1 del 02/12 tenía que ser 58 facturas (574 a 631) por 5.621,20 €, y son % por % €. No se toca nada.', v_n, v_t;
  end if;
  select count(*), coalesce(sum(total), 0) into v_n, v_t from _a13 where series_code = '3';
  if v_n <> 1 or v_t <> 36.30 then
    raise exception 'A13 · 1731: la serie 3 del 02/12 tenía que ser la 17 por 36,30 €, y son % por % €. No se toca nada.', v_n, v_t;
  end if;
  if exists (select 1 from _a13 where entry_id is null) or (select count(distinct entry_id) from _a13) <> 59 then
    raise exception 'A13 · 1731: alguna de las 59 no tiene su asiento (o lo comparte). No se toca nada.';
  end if;
  if exists (select 1 from public.journal_entry e join _a13 a on a.entry_id = e.id
              where e.status <> 'validado' or e.entry_date <> v_de or e.company_id <> v_e or e.chain_seq is null
                 or e.source_type <> 'customer_invoice' or e.source_id <> a.id) then
    raise exception 'A13 · 1731: algún asiento de las 59 no es el validado del 02/12 de su factura. No se toca nada.';
  end if;

  -- No se han enviado.
  if exists (select 1 from public.customer_invoice i join _a13 a on a.id = i.id where i.sent_at is not null)
     or exists (select 1 from public.conta_factura_envio v join _a13 a on a.id = v.invoice_id) then
    raise exception 'A13 · 1731: alguna de las 59 ya se ha enviado a su cliente. No se toca nada: se corrige con su rectificativa.';
  end if;
  -- No han pasado a ERP10 y la salida de la empresa está apagada.
  if exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_e and encendida) then
    raise exception 'A13 · 1731: la salida a ERP10 de la empresa está encendida. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_erp10_salida_partida p join _a13 a on a.entry_id = p.entry_id)
     or exists (select 1 from public.external_send x join _a13 a on a.entry_id = x.entry_id) then
    raise exception 'A13 · 1731: el asiento de alguna de las 59 ya ha salido a ERP10 o a Diez. No se toca nada.';
  end if;
  -- No están en Verifactu.
  if exists (select 1 from public.verifactu_registro g join _a13 a on a.id = g.invoice_id)
     or exists (select 1 from public.verifactu_factura_estado s join _a13 a on a.id = s.invoice_id where s.estado <> 'no_se_envia') then
    raise exception 'A13 · 1731: alguna de las 59 está en Verifactu. No se toca nada.';
  end if;
  -- El IVA de los dos meses sin presentar y los meses sin cerrar.
  if public.conta_iva_presentado(v_e, v_a) is not null or public.conta_iva_presentado(v_e, v_de) is not null
     or public.conta_mes_cerrado(v_e, v_a) or public.conta_mes_cerrado(v_e, v_de) then
    raise exception 'A13 · 1731: el IVA de noviembre o de diciembre ya está presentado, o el mes está cerrado. No se toca nada.';
  end if;
  -- Nada emitido después en la empresa (su huella colgaría de estas).
  if exists (select 1 from public.customer_invoice i where i.company_id = v_e and i.hash is not null
               and not exists (select 1 from _a13 a where a.id = i.id) and i.issued_at >= (select min(issued_at) from _a13)) then
    raise exception 'A13 · 1731: después de estas se ha emitido otra factura en la empresa. No se toca nada.';
  end if;
  -- Las dos cadenas, bien antes de tocar nada.
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'A13 · 1731: la cadena de huellas de los asientos de la empresa ya estaba rota. No se toca nada.';
  end if;
  if exists (select 1 from _a13 a where a.hash is distinct from
               encode(sha256(convert_to(concat_ws('|', v_emisor, a.number_text, v_de::text, a.total::text, coalesce(a.prev_hash, '')), 'UTF8')), 'hex')) then
    raise exception 'A13 · 1731: la huella de alguna de las 59 no sale con la fórmula de conta_venta_emitir. No se toca nada.';
  end if;
  if exists (select 1 from _a13 a where a.prev_hash is not null and not exists (select 1 from _a13 b where b.hash = a.prev_hash)
               and not exists (select 1 from public.customer_invoice i where i.company_id = v_e and i.hash = a.prev_hash)) then
    raise exception 'A13 · 1731: la anterior de alguna de las 59 no es una factura de la empresa. No se toca nada.';
  end if;

  -- Lo demás de la cuenta, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.due_date::text, '') || '|' || coalesce(i.hash, '') || '|'
                                 || coalesce(i.prev_hash, '') || '|' || coalesce(i.pdf_path, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
    into v_otras_f from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _a13 a where a.id = i.id);
  select min(e.chain_seq) into v_seq from public.journal_entry e join _a13 a on a.entry_id = e.id;
  select md5(coalesce(string_agg(e.id || '|' || e.entry_date || '|' || coalesce(e.document_date::text, '') || '|' || coalesce(e.hash, '') || '|' || e.status, ';' order by e.id), ''))
    into v_otras_e from public.journal_entry e
   where e.account_id = v_cuenta and not (e.company_id = v_e and e.chain_seq >= v_seq);
  select md5(coalesce(string_agg(v.id || '|' || coalesce(v.issue_date::text, '') || '|' || coalesce(v.tax_amount::text, ''), ';' order by v.id), ''))
    into v_otras_l from public.vat_book_entry v where v.account_id = v_cuenta and not exists (select 1 from _a13 a where a.entry_id = v.entry_id);

  -- El respaldo.
  insert into public.conta_respaldo_a13_fecha (tabla, fila, antes, lote)
  select 'customer_invoice', i.id, jsonb_build_object('issue_date', i.issue_date, 'due_date', i.due_date, 'prev_hash', i.prev_hash, 'hash', i.hash,
           'pdf_path', i.pdf_path, 'pdf_sha256', i.pdf_sha256, 'pdf_bytes', i.pdf_bytes, 'updated_at', i.updated_at), v_lote
    from public.customer_invoice i join _a13 a on a.id = i.id;
  insert into public.conta_respaldo_a13_fecha (tabla, fila, antes, lote)
  select 'journal_entry', e.id, jsonb_build_object('entry_date', e.entry_date, 'document_date', e.document_date, 'prev_hash', e.prev_hash, 'hash', e.hash,
           'chain_seq', e.chain_seq, 'updated_at', e.updated_at, 'de_la_tanda', exists (select 1 from _a13 a where a.entry_id = e.id)), v_lote
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;
  insert into public.conta_respaldo_a13_fecha (tabla, fila, antes, lote)
  select 'vat_book_entry', v.id, jsonb_build_object('issue_date', v.issue_date, 'updated_at', v.updated_at), v_lote
    from public.vat_book_entry v join _a13 a on a.entry_id = v.entry_id;
  insert into public.conta_respaldo_a13_fecha (tabla, fila, antes, lote)
  select 'journal_entry_document', d.id, to_jsonb(d), v_lote
    from public.journal_entry_document d join _a13 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';

  -- 1 · Los asientos al 30/11 y su libro de IVA.
  update public.journal_entry e set entry_date = v_a, document_date = case when e.document_date = v_de then v_a else e.document_date end, updated_at = now()
    from _a13 a where e.id = a.entry_id;
  update public.vat_book_entry v set issue_date = v_a, updated_at = now(), updated_by_name = v_quien
    from _a13 a where v.entry_id = a.entry_id and v.issue_date = v_de;
  -- La cadena de asientos, desde el primero de estos, con la función de siempre (los eslabones y su orden no cambian).
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- 2 · Las facturas al 30/11, sin PDF.
  update public.customer_invoice i set issue_date = v_a, due_date = case when i.due_date = v_de then v_a else i.due_date end,
         pdf_path = null, pdf_sha256 = null, pdf_bytes = null, updated_at = now()
    from _a13 a where i.id = a.id;
  -- Su huella, con la fórmula de conta_venta_emitir y cada una con la misma anterior que tenía: primero las que no cuelgan de
  -- otra de estas, después las que cuelgan de una ya hecha.
  create temp table _a13h (antes text primary key, ahora text not null) on commit drop;
  loop
    v_hecho := 0;
    for r in select a.* from _a13 a
              where not a.hecha and (a.prev_hash is null or not exists (select 1 from _a13 b where b.hash = a.prev_hash)
                                     or exists (select 1 from _a13h h where h.antes = a.prev_hash))
              order by a.issued_at, a.number loop
      v_prev := coalesce((select h.ahora from _a13h h where h.antes = r.prev_hash), r.prev_hash);
      v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, r.number_text, v_a::text, r.total::text, coalesce(v_prev, '')), 'UTF8')), 'hex');
      update public.customer_invoice set prev_hash = v_prev, hash = v_hash where id = r.id;
      insert into _a13h values (r.hash, v_hash);
      update _a13 set hecha = true where id = r.id;
      v_hecho := v_hecho + 1;
    end loop;
    exit when v_hecho = 0;
  end loop;
  if exists (select 1 from _a13 where not hecha) then
    raise exception 'A13 · 1731: la cadena de las facturas no se ha podido rehacer entera (una vuelta en sus anteriores). No se cambia nada.';
  end if;

  -- 3 · Nada apunta al PDF viejo: fuera el documento de su asiento (conta_venta_pdf_guardar lo vuelve a poner con el nuevo).
  delete from public.journal_entry_document d
   using public.conta_respaldo_a13_fecha x where x.tabla = 'journal_entry_document' and x.fila = d.id;

  -- 4 · Su historial.
  for r in select a.id from _a13 a order by a.series_code, a.number loop
    perform public._conta_venta_evento(r.id, 'fecha_cambiada', v_texto,
      jsonb_build_object('antes', v_de, 'ahora', v_a, 'lote', v_lote, 'pdf', 'por rehacer', 'encargo', 'A13'), v_quien);
  end loop;

  -- 5 · La comprobación.
  select count(*) into v_n from public.customer_invoice i join _a13 a on a.id = i.id
   where i.issue_date = v_a and i.due_date = v_a and i.number_text = a.number_text and i.number = a.number and i.series_code = a.series_code
     and i.total = a.total and i.status = 'emitida' and i.entry_id = a.entry_id
     and i.pdf_path is null and i.pdf_sha256 is null and i.pdf_bytes is null and i.sent_at is null;
  if v_n <> 59 then raise exception 'A13 · 1731 · comprobación: % de 59 facturas con el 30/11, sus números, sus importes y sin PDF. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.journal_entry e join _a13 a on a.entry_id = e.id
   where e.entry_date = v_a and e.document_date = v_a and e.status = 'validado'
     and (select sum(l.debit) from public.journal_line l where l.entry_id = e.id) = (select sum(l.credit) from public.journal_line l where l.entry_id = e.id)
     and (select sum(l.debit) from public.journal_line l where l.entry_id = e.id) > 0
     -- la 430, por el total de su factura (con la retención, el debe suma además la 473)
     and exists (select 1 from public.journal_line l join public.company_account c on c.id = l.company_account_id
                  where l.entry_id = e.id and c.code like '430%' and l.debit = a.total);
  if v_n <> 59 then raise exception 'A13 · 1731 · comprobación: % de 59 asientos al 30/11, validados, cuadrados y con la 430 por el total de su factura. No se cambia nada.', v_n; end if;
  select count(*) into v_n_e from public.vat_book_entry v join _a13 a on a.entry_id = v.entry_id;
  if v_n_e = 0 or exists (select 1 from public.vat_book_entry v join _a13 a on a.entry_id = v.entry_id where v.issue_date <> v_a) then
    raise exception 'A13 · 1731 · comprobación: el libro de IVA de las 59 no está entero al 30/11. No se cambia nada.';
  end if;
  select count(*) into v_n_doc from public.journal_entry_document d join _a13 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';
  if v_n_doc <> 0 then raise exception 'A13 · 1731 · comprobación: % asientos siguen apuntando a un PDF. No se cambia nada.', v_n_doc; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'A13 · 1731 · comprobación: después de cambiarlo, la cadena de huellas de los asientos no cuadra. No se cambia nada.';
  end if;
  if exists (select 1 from public.customer_invoice i join _a13 a on a.id = i.id where i.hash is distinct from
               encode(sha256(convert_to(concat_ws('|', v_emisor, i.number_text, i.issue_date::text, i.total::text, coalesce(i.prev_hash, '')), 'UTF8')), 'hex'))
     or exists (select 1 from public.customer_invoice i join _a13 a on a.id = i.id where a.prev_hash is not null
                  and i.prev_hash is distinct from coalesce((select h.ahora from _a13h h where h.antes = a.prev_hash), a.prev_hash)) then
    raise exception 'A13 · 1731 · comprobación: la cadena de huellas de las facturas no cuadra. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.due_date::text, '') || '|' || coalesce(i.hash, '') || '|'
                                     || coalesce(i.prev_hash, '') || '|' || coalesce(i.pdf_path, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
        from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _a13 a where a.id = i.id)) <> v_otras_f then
    raise exception 'A13 · 1731 · comprobación: se ha movido otra factura de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(e.id || '|' || e.entry_date || '|' || coalesce(e.document_date::text, '') || '|' || coalesce(e.hash, '') || '|' || e.status, ';' order by e.id), ''))
        from public.journal_entry e where e.account_id = v_cuenta and not (e.company_id = v_e and e.chain_seq >= v_seq)) <> v_otras_e then
    raise exception 'A13 · 1731 · comprobación: se ha movido otro asiento de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(v.id || '|' || coalesce(v.issue_date::text, '') || '|' || coalesce(v.tax_amount::text, ''), ';' order by v.id), ''))
        from public.vat_book_entry v where v.account_id = v_cuenta and not exists (select 1 from _a13 a where a.entry_id = v.entry_id)) <> v_otras_l then
    raise exception 'A13 · 1731 · comprobación: se ha movido otra línea del libro de IVA de la cuenta. No se cambia nada.';
  end if;
  if exists (select 1 from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq
               and not exists (select 1 from _a13 a where a.entry_id = e.id) and e.entry_date is distinct from
                   ((select x.antes->>'entry_date' from public.conta_respaldo_a13_fecha x where x.tabla = 'journal_entry' and x.fila = e.id))::date) then
    raise exception 'A13 · 1731 · comprobación: un asiento de detrás en la cadena ha cambiado de fecha. No se cambia nada.';
  end if;
  select count(*) into v_n from public.customer_invoice_event ev join _a13 a on a.id = ev.invoice_id where ev.kind = 'fecha_cambiada' and ev.detail->>'lote' = v_lote::text;
  if v_n <> 59 then raise exception 'A13 · 1731 · comprobación: % de 59 facturas con «Fecha cambiada» en su historial. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_factura_sumied_emitida m join _a13 a on a.id = m.invoice_id where m.company_id = v_e and m.mes = '2026-11';
  if v_n <> 59 then raise exception 'A13 · 1731 · comprobación: % de 59 siguen siendo de la emisión de noviembre. No se cambia nada.', v_n; end if;

  raise notice 'A13 · 1731: 59 facturas al 30/11/2026 (58 de la serie 1, 5.621,20 €; 1 de la serie 3, 36,30 €), sin PDF; 59 asientos y % líneas del libro de IVA al 30/11; % asientos con la huella rehecha; % documentos de asiento quitados; 59 apuntes en su historial.',
    v_n_e, (select count(*) from public.conta_respaldo_a13_fecha where tabla = 'journal_entry'), (select count(*) from public.conta_respaldo_a13_fecha where tabla = 'journal_entry_document');
end $$;

alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
