-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261213_pdf1_signo_menos_prueba.sql
-- (customer_invoice: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como en la 2040 del
-- A14: el candado no deja cambiar pdf_sha256 de una emitida. Hasta el final de la transacción, las demás cuentas leen pero
-- esperan para escribir facturas.)
--
-- supabase/migrations/20261213T1222_pdf1_pdf_de_las_54_por_rehacer.sql
--
-- PDF1 · DATOS de la autónoma (Julio, 13/12): los PDF de sus 54 facturas de noviembre CON RETENCIÓN, por rehacer. Solo su
-- empresa (dc43e21d-…): QBO no se toca.
--
-- Esos 54 PDF se hicieron el 02/12 con «Hacer los PDF que faltan» de «Facturar el mes» (modelo de QBO, _shared/facturaQboPdf.ts,
-- después de la 2040 del A14). Su retención se pintaba con el signo menos DIBUJADO aparte (una raya), y el texto del PDF dice
-- «126,00 €» sin signo: quien copia el texto, lo busca o lo lee con un programa (ERP10, un lector de facturas) lee un importe
-- positivo. PDF1 lo arregla en el origen (_shared/pdfLetras.ts: el signo se escribe y la letra lo tiene) y estos 54 se rehacen
-- con él. Las facturas, sus números, fechas, importes, huellas y asientos no cambian: solo su PDF.
-- Son la serie 1 del 30/11/2026, de la 574 a la 631, las que llevan retención: 54, por 5.512,30 € y 699,00 € de retención.
-- Medido en producción en SOLO LECTURA el 13/12: ninguna enviada (sent_at vacío, 0 en conta_factura_envio), ninguna con
-- registro de Verifactu, ni llave de ERP10 (conta_erp10_pdf_llave), ni envío a ERP10 (conta_erp10_envio), ni partida de su
-- salida (conta_erp10_salida_partida); las 54 con su documento «factura_expedida» en el asiento, que es su PDF.
--
-- Qué cambia, en cada una (lo mismo que hizo la 2040 del A14 con el PDF):
--   · la factura: pdf_path, pdf_sha256 y pdf_bytes a null, para que Julio los rehaga con «Hacer los 54 PDF que faltan»;
--   · fuera el documento «factura_expedida» de su asiento, que apunta al PDF de antes: conta_venta_pdf_guardar solo lo pone
--     si el asiento no tiene ninguno. El archivo viejo se queda en el almacén, sin que nada lo apunte;
--   · su historial: «PDF por rehacer: la retención salía sin su signo menos (PDF1)».
--
-- PARA, sin tocar nada, si: no son exactamente esas 54 con esos importes; alguna se ha enviado; alguna ya no tiene PDF o el
-- documento de su asiento no es su PDF; algo depende de su PDF o de su huella (Verifactu, ERP10); alguna no está en la
-- emisión de 2026-11 con lo que pinta su PDF (el botón no la rehará); alguna con retención no tiene un porcentaje y uno solo
-- (el PDF nuevo no saldría). Y al final, la comprobación: las 54 sin PDF, con sus números, importes y huellas de antes, sin
-- documento en su asiento, con su apunte en el historial, y ninguna otra factura ni otro documento de la cuenta tocados.
--
-- destruye: update sobre customer_invoice, delete en journal_entry_document e insert en customer_invoice_event. Por eso pide
-- autorizo. Con su respaldo (conta_respaldo_pdf1_pdf) para la vuelta atrás.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T1222_pdf1_pdf_de_las_54_por_rehacer.down.sql
--
-- OJO, el orden: el real de esta tanda, después la fusión, y «Hacer los 54 PDF que faltan» SOLO cuando Vercel diga READY. Con
-- el front de antes, el botón volvería a hacer el PDF sin el signo en el texto.

create table if not exists public.conta_respaldo_pdf1_pdf (
  tabla  text not null,
  fila   uuid not null,
  antes  jsonb not null,
  lote   uuid not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_pdf1_pdf is
  'PDF1 · Cómo estaban, antes de la 1222, el PDF de las 54 facturas de noviembre con retención de la autónoma y el documento de su asiento: para la vuelta atrás.';
alter table public.conta_respaldo_pdf1_pdf enable row level security;
revoke all on public.conta_respaldo_pdf1_pdf from public, anon, authenticated;

alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_fecha constant date := '2026-11-30';
  v_quien constant text := 'Julio (13/12, PDF1)';
  v_texto constant text := 'PDF por rehacer: la retención salía sin su signo menos (PDF1)';
  v_lote  constant uuid := gen_random_uuid();
  v_cuenta uuid; v_n int; v_t numeric; v_r numeric; v_otras_f text; v_otras_d text; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'PDF1 · 1222: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  if exists (select 1 from public.conta_respaldo_pdf1_pdf) then
    raise exception 'PDF1 · 1222: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- Las 54, por empresa, serie, año, número, fecha y retención.
  create temp table _pdf1 on commit drop as
  select i.id, i.series_code, i.number, i.number_text, i.issue_date, i.total, i.base, i.tax, i.hash, i.prev_hash, i.entry_id, i.pdf_path,
         i.pdf_sha256, i.withholding_amount, i.customer, i.status
    from public.customer_invoice i
   where i.company_id = v_e and i.account_id = v_cuenta and i.status = 'emitida' and i.issue_date = v_fecha and i.fiscal_year = 2026
     and i.series_code = '1' and i.number between 574 and 631 and i.withholding_amount <> 0;
  select count(*), coalesce(sum(total), 0), coalesce(sum(withholding_amount), 0) into v_n, v_t, v_r from _pdf1;
  if v_n <> 54 or v_t <> 5512.30 or v_r <> 699.00 then
    raise exception 'PDF1 · 1222: tenían que ser 54 facturas (serie 1 del 30/11, 574 a 631, con retención) por 5.512,30 € y 699,00 € de retención, y son % por % € y % €. No se toca nada.', v_n, v_t, v_r;
  end if;

  -- Solo las que no se han enviado: si alguna se ha enviado, su PDF ya lo tiene su cliente y se corrige con su rectificativa.
  if exists (select 1 from public.customer_invoice i join _pdf1 a on a.id = i.id where i.sent_at is not null)
     or exists (select 1 from public.conta_factura_envio v join _pdf1 a on a.id = v.invoice_id) then
    raise exception 'PDF1 · 1222: alguna de las 54 ya se ha enviado a su cliente. No se toca nada.';
  end if;
  -- Nada depende de su PDF ni de su huella: ni Verifactu, ni ERP10 (su enlace al PDF, su envío o su salida).
  if exists (select 1 from public.verifactu_registro x join _pdf1 a on a.id = x.invoice_id) then
    raise exception 'PDF1 · 1222: alguna de las 54 tiene registro de Verifactu (su QR va en el PDF). No se toca nada.';
  end if;
  if exists (select 1 from public.conta_erp10_pdf_llave k join _pdf1 a on a.id = k.invoice_id)
     or exists (select 1 from public.conta_erp10_envio e join _pdf1 a on a.entry_id = e.entry_id)
     or exists (select 1 from public.conta_erp10_salida_partida p join _pdf1 a on a.entry_id = p.entry_id) then
    raise exception 'PDF1 · 1222: alguna de las 54 ya ha salido a ERP10 (con su PDF o su enlace). No se toca nada.';
  end if;
  -- Todas con su PDF, y el documento de su asiento es ese PDF.
  if exists (select 1 from _pdf1 where pdf_path is null or pdf_sha256 is null) then
    raise exception 'PDF1 · 1222: alguna de las 54 no tiene PDF (ya está por rehacer). No se toca nada.';
  end if;
  if (select count(*) from public.journal_entry_document d join _pdf1 a on a.entry_id = d.entry_id
       where d.kind = 'factura_expedida' and d.storage_path = a.pdf_path and d.sha256 = a.pdf_sha256) <> 54
     or exists (select 1 from public.journal_entry_document d join _pdf1 a on a.entry_id = d.entry_id
                 where d.kind = 'factura_expedida' and (d.storage_path <> a.pdf_path or d.sha256 <> a.pdf_sha256)) then
    raise exception 'PDF1 · 1222: el documento del asiento de alguna de las 54 no es su PDF. No se toca nada.';
  end if;
  -- El botón las rehace de lo guardado al emitir: las 54 en la emisión de 2026-11, con lo que pinta su PDF.
  if (select count(*) from public.conta_factura_sumied_emitida m join _pdf1 a on a.id = m.invoice_id
       where m.company_id = v_e and m.mes = '2026-11' and m.pdf_datos is not null) <> 54 then
    raise exception 'PDF1 · 1222: alguna de las 54 no está en la emisión de 2026-11 con lo que pinta su PDF («Hacer los PDF que faltan» no la rehará). No se toca nada.';
  end if;
  -- Con un porcentaje de retención y uno solo (si no, el PDF nuevo no saldría: lote.ts, datosDeEmitida).
  if exists (select 1 from _pdf1 a where 1 <> (
               select count(distinct t.rate) from (
                 select w.rate from public.customer_invoice i join public.withholding_rate w on w.id = i.withholding_rate_id where i.id = a.id
                 union all
                 select w.rate from public.customer_invoice_line l join public.withholding_rate w on w.id = l.withholding_rate_id where l.invoice_id = a.id) t)) then
    raise exception 'PDF1 · 1222: alguna de las 54 no tiene porcentaje de retención, o tiene más de uno. No se toca nada.';
  end if;

  -- Lo demás de la cuenta, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.hash, '') || '|' || coalesce(i.pdf_path, '') || '|'
                                 || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
    into v_otras_f from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _pdf1 a where a.id = i.id);
  select md5(coalesce(string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path, ';' order by d.id), ''))
    into v_otras_d from public.journal_entry_document d
   where d.account_id = v_cuenta and not (d.kind = 'factura_expedida' and exists (select 1 from _pdf1 a where a.entry_id = d.entry_id));

  -- El respaldo.
  insert into public.conta_respaldo_pdf1_pdf (tabla, fila, antes, lote)
  -- Con el PDF de antes (para la vuelta atrás) y los datos de la factura (para la comprobación después de rehacerlos:
  -- scripts/conta/pdf1/comprobar-54.sql mira que siguen iguales).
  select 'customer_invoice', i.id, jsonb_build_object('pdf_path', i.pdf_path, 'pdf_sha256', i.pdf_sha256, 'pdf_bytes', i.pdf_bytes, 'updated_at', i.updated_at,
         'number_text', i.number_text, 'issue_date', i.issue_date, 'base', i.base, 'tax', i.tax, 'withholding_amount', i.withholding_amount, 'total', i.total,
         'hash', i.hash, 'prev_hash', i.prev_hash, 'customer', i.customer, 'entry_id', i.entry_id, 'status', i.status), v_lote
    from public.customer_invoice i join _pdf1 a on a.id = i.id;
  insert into public.conta_respaldo_pdf1_pdf (tabla, fila, antes, lote)
  select 'journal_entry_document', d.id, to_jsonb(d), v_lote
    from public.journal_entry_document d join _pdf1 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';

  -- 1 · Las facturas, sin PDF.
  update public.customer_invoice i set pdf_path = null, pdf_sha256 = null, pdf_bytes = null, updated_at = now()
    from _pdf1 a where i.id = a.id;

  -- 2 · Nada apunta al PDF de antes: fuera el documento de su asiento (conta_venta_pdf_guardar lo vuelve a poner con el nuevo).
  delete from public.journal_entry_document d
   using public.conta_respaldo_pdf1_pdf x where x.tabla = 'journal_entry_document' and x.fila = d.id;

  -- 3 · Su historial.
  for r in select a.id from _pdf1 a order by a.number loop
    perform public._conta_venta_evento(r.id, 'pdf_por_rehacer', v_texto,
      jsonb_build_object('lote', v_lote, 'pdf', 'por rehacer', 'motivo', 'la retención sin su signo menos en el texto del PDF', 'encargo', 'PDF1'), v_quien);
  end loop;

  -- 4 · La comprobación.
  select count(*) into v_n from public.customer_invoice i join _pdf1 a on a.id = i.id
   where i.issue_date = a.issue_date and i.number_text = a.number_text and i.total = a.total and i.base = a.base and i.tax = a.tax
     and i.status = 'emitida' and i.entry_id is not distinct from a.entry_id and i.customer = a.customer
     and i.hash is not distinct from a.hash and i.prev_hash is not distinct from a.prev_hash and i.withholding_amount = a.withholding_amount
     and i.pdf_path is null and i.pdf_sha256 is null and i.pdf_bytes is null and i.sent_at is null;
  if v_n <> 54 then raise exception 'PDF1 · 1222 · comprobación: % de 54 facturas sin PDF y con sus números, importes y huellas de antes. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.journal_entry_document d join _pdf1 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';
  if v_n <> 0 then raise exception 'PDF1 · 1222 · comprobación: % asientos siguen apuntando a un PDF. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.customer_invoice_event ev join _pdf1 a on a.id = ev.invoice_id where ev.kind = 'pdf_por_rehacer' and ev.detail->>'lote' = v_lote::text;
  if v_n <> 54 then raise exception 'PDF1 · 1222 · comprobación: % de 54 facturas con «PDF por rehacer» en su historial. No se cambia nada.', v_n; end if;
  if (select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.hash, '') || '|' || coalesce(i.pdf_path, '') || '|'
                                     || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
        from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _pdf1 a where a.id = i.id)) <> v_otras_f then
    raise exception 'PDF1 · 1222 · comprobación: se ha movido otra factura de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path, ';' order by d.id), ''))
        from public.journal_entry_document d where d.account_id = v_cuenta) <> v_otras_d then
    raise exception 'PDF1 · 1222 · comprobación: se ha movido otro documento de asiento de la cuenta. No se cambia nada.';
  end if;

  raise notice 'PDF1 · 1222: 54 facturas sin PDF (serie 1 del 30/11, 5.512,30 €, 699,00 € de retención); % documentos de asiento quitados; 54 apuntes «PDF por rehacer» en su historial.',
    (select count(*) from public.conta_respaldo_pdf1_pdf where tabla = 'journal_entry_document');
end $$;

alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
