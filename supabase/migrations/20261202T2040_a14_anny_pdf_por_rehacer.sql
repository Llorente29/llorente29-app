-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261202_a14_retencion_pct_prueba.sql
-- (customer_invoice: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como en la 1731 del
-- A13: el candado no deja cambiar pdf_sha256 de una emitida. Hasta el final de la transacción, las demás cuentas leen pero
-- esperan para escribir facturas.)
--
-- supabase/migrations/20261202T2040_a14_anny_pdf_por_rehacer.sql
--
-- A14 · DATOS de la autónoma (Julio, 02/12): los PDF de sus 59 facturas de noviembre, por rehacer. Solo su empresa
-- (dc43e21d-…): QBO no se toca.
--
-- Los PDF de estas 59 se hicieron con «Hacer los PDF que faltan» después de la 1731 (A13), y el de las que llevan retención
-- (54, del 15 %) dice «Retención IRPF 0 %»: el porcentaje iba a 0 escrito a mano (lo arregla la 2035 y lote.ts). La cuota y
-- el total del PDF están bien; las facturas, sus asientos y sus huellas, también: no cambian.
-- Son las mismas de la 1731: serie 1, de la 574 a la 631 (58, 5.621,20 €), y la 3/17 (36,30 €), del 30/11/2026.
--
-- Qué cambia, en cada una (lo mismo que hizo la 1731 con el PDF):
--   · la factura: pdf_path, pdf_sha256 y pdf_bytes a null, para que Julio los rehaga con «Hacer los 59 PDF que faltan»;
--   · fuera el documento «factura_expedida» de su asiento, que apunta al PDF con el 0 %: conta_venta_pdf_guardar solo lo pone
--     si el asiento no tiene ninguno, y si se quedara, el asiento seguiría llevando el PDF malo. El archivo viejo se queda en
--     el almacén, sin que nada lo apunte;
--   · su historial: «PDF por rehacer: el porcentaje de la retención salía 0 % (A14)».
--
-- PARA, sin tocar nada, si: no son exactamente esas 59 con esos importes; alguna se ha enviado (sent_at o conta_factura_envio);
-- alguna no tiene PDF (ya estaría por rehacer) o el documento de su asiento no es su PDF; alguna con retención no tiene
-- porcentaje o tiene más de uno (el PDF nuevo no saldría). Y al final, la comprobación: las 59 sin PDF, con sus números,
-- importes y huellas de antes, sin documento en su asiento, con su apunte en el historial, y ninguna otra factura ni otro
-- documento de la cuenta tocados.
--
-- destruye: update sobre customer_invoice, delete en journal_entry_document e insert en customer_invoice_event. Por eso pide
-- autorizo. Con su respaldo (conta_respaldo_a14_pdf) para la vuelta atrás.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T2040_a14_anny_pdf_por_rehacer.down.sql
--
-- OJO, el orden: el real de esta tanda, después la fusión, y «Hacer los 59 PDF que faltan» SOLO cuando Vercel diga READY. Con
-- el front de antes, el botón volvería a pintar «0 %».

create table if not exists public.conta_respaldo_a14_pdf (
  tabla  text not null,
  fila   uuid not null,
  antes  jsonb not null,
  lote   uuid not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a14_pdf is
  'A14 · Cómo estaban, antes de la 2040, el PDF de las 59 facturas de noviembre de la autónoma y el documento de su asiento: para la vuelta atrás.';
alter table public.conta_respaldo_a14_pdf enable row level security;
revoke all on public.conta_respaldo_a14_pdf from public, anon, authenticated;

alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_fecha constant date := '2026-11-30';
  v_quien constant text := 'Julio (02/12, A14)';
  v_texto constant text := 'PDF por rehacer: el porcentaje de la retención salía 0 % (A14)';
  v_lote  constant uuid := gen_random_uuid();
  v_cuenta uuid; v_n int; v_t numeric; v_ret int; v_otras_f text; v_otras_d text; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A14 · 2040: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  if exists (select 1 from public.conta_respaldo_a14_pdf) then
    raise exception 'A14 · 2040: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- Las 59, por empresa, serie, año, número y fecha.
  create temp table _a14 on commit drop as
  select i.id, i.series_code, i.number, i.number_text, i.total, i.hash, i.prev_hash, i.entry_id, i.pdf_path, i.pdf_sha256, i.withholding_amount
    from public.customer_invoice i
   where i.company_id = v_e and i.account_id = v_cuenta and i.status = 'emitida' and i.issue_date = v_fecha and i.fiscal_year = 2026
     and ((i.series_code = '1' and i.number between 574 and 631) or (i.series_code = '3' and i.number = 17));
  select count(*), coalesce(sum(total), 0) into v_n, v_t from _a14 where series_code = '1';
  if v_n <> 58 or v_t <> 5621.20 then
    raise exception 'A14 · 2040: la serie 1 del 30/11 tenía que ser 58 facturas (574 a 631) por 5.621,20 €, y son % por % €. No se toca nada.', v_n, v_t;
  end if;
  select count(*), coalesce(sum(total), 0) into v_n, v_t from _a14 where series_code = '3';
  if v_n <> 1 or v_t <> 36.30 then
    raise exception 'A14 · 2040: la serie 3 del 30/11 tenía que ser la 17 por 36,30 €, y son % por % €. No se toca nada.', v_n, v_t;
  end if;

  -- Solo las que no se han enviado: si alguna se ha enviado, su PDF ya lo tiene su cliente y se corrige con su rectificativa.
  if exists (select 1 from public.customer_invoice i join _a14 a on a.id = i.id where i.sent_at is not null)
     or exists (select 1 from public.conta_factura_envio v join _a14 a on a.id = v.invoice_id) then
    raise exception 'A14 · 2040: alguna de las 59 ya se ha enviado a su cliente. No se toca nada.';
  end if;
  -- Todas con su PDF, y el documento de su asiento es ese PDF.
  if exists (select 1 from _a14 where pdf_path is null or pdf_sha256 is null) then
    raise exception 'A14 · 2040: alguna de las 59 no tiene PDF (ya está por rehacer). No se toca nada.';
  end if;
  if exists (select 1 from public.journal_entry_document d join _a14 a on a.entry_id = d.entry_id
              where d.kind = 'factura_expedida' and (d.storage_path <> a.pdf_path or d.sha256 <> a.pdf_sha256)) then
    raise exception 'A14 · 2040: el documento del asiento de alguna de las 59 no es su PDF. No se toca nada.';
  end if;
  -- Las que llevan retención, con un porcentaje y uno solo (si no, el PDF nuevo no saldría).
  select count(*) into v_ret from _a14 a where a.withholding_amount <> 0;
  if exists (select 1 from _a14 a where a.withholding_amount <> 0 and 1 <> (
               select count(distinct t.rate) from (
                 select w.rate from public.customer_invoice i join public.withholding_rate w on w.id = i.withholding_rate_id where i.id = a.id
                 union all
                 select w.rate from public.customer_invoice_line l join public.withholding_rate w on w.id = l.withholding_rate_id where l.invoice_id = a.id) t)) then
    raise exception 'A14 · 2040: alguna de las 59 con retención no tiene porcentaje, o tiene más de uno. No se toca nada.';
  end if;

  -- Lo demás de la cuenta, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.hash, '') || '|' || coalesce(i.pdf_path, '') || '|'
                                 || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
    into v_otras_f from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _a14 a where a.id = i.id);
  select md5(coalesce(string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path, ';' order by d.id), ''))
    into v_otras_d from public.journal_entry_document d
   where d.account_id = v_cuenta and not (d.kind = 'factura_expedida' and exists (select 1 from _a14 a where a.entry_id = d.entry_id));

  -- El respaldo.
  insert into public.conta_respaldo_a14_pdf (tabla, fila, antes, lote)
  select 'customer_invoice', i.id, jsonb_build_object('pdf_path', i.pdf_path, 'pdf_sha256', i.pdf_sha256, 'pdf_bytes', i.pdf_bytes, 'updated_at', i.updated_at), v_lote
    from public.customer_invoice i join _a14 a on a.id = i.id;
  insert into public.conta_respaldo_a14_pdf (tabla, fila, antes, lote)
  select 'journal_entry_document', d.id, to_jsonb(d), v_lote
    from public.journal_entry_document d join _a14 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';

  -- 1 · Las facturas, sin PDF.
  update public.customer_invoice i set pdf_path = null, pdf_sha256 = null, pdf_bytes = null, updated_at = now()
    from _a14 a where i.id = a.id;

  -- 2 · Nada apunta al PDF con el 0 %: fuera el documento de su asiento (conta_venta_pdf_guardar lo vuelve a poner con el nuevo).
  delete from public.journal_entry_document d
   using public.conta_respaldo_a14_pdf x where x.tabla = 'journal_entry_document' and x.fila = d.id;

  -- 3 · Su historial.
  for r in select a.id from _a14 a order by a.series_code, a.number loop
    perform public._conta_venta_evento(r.id, 'pdf_por_rehacer', v_texto,
      jsonb_build_object('lote', v_lote, 'pdf', 'por rehacer', 'motivo', 'retención al 0 % en el PDF', 'encargo', 'A14'), v_quien);
  end loop;

  -- 4 · La comprobación.
  select count(*) into v_n from public.customer_invoice i join _a14 a on a.id = i.id
   where i.issue_date = v_fecha and i.number_text = a.number_text and i.total = a.total and i.status = 'emitida' and i.entry_id is not distinct from a.entry_id
     and i.hash is not distinct from a.hash and i.prev_hash is not distinct from a.prev_hash and i.withholding_amount = a.withholding_amount
     and i.pdf_path is null and i.pdf_sha256 is null and i.pdf_bytes is null and i.sent_at is null;
  if v_n <> 59 then raise exception 'A14 · 2040 · comprobación: % de 59 facturas sin PDF y con sus números, importes y huellas de antes. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.journal_entry_document d join _a14 a on a.entry_id = d.entry_id where d.kind = 'factura_expedida';
  if v_n <> 0 then raise exception 'A14 · 2040 · comprobación: % asientos siguen apuntando a un PDF. No se cambia nada.', v_n; end if;
  select count(*) into v_n from public.customer_invoice_event ev join _a14 a on a.id = ev.invoice_id where ev.kind = 'pdf_por_rehacer' and ev.detail->>'lote' = v_lote::text;
  if v_n <> 59 then raise exception 'A14 · 2040 · comprobación: % de 59 facturas con «PDF por rehacer» en su historial. No se cambia nada.', v_n; end if;
  if (select md5(coalesce(string_agg(i.id || '|' || coalesce(i.issue_date::text, '') || '|' || coalesce(i.hash, '') || '|' || coalesce(i.pdf_path, '') || '|'
                                     || coalesce(i.pdf_sha256, '') || '|' || coalesce(i.total::text, '') || '|' || i.status, ';' order by i.id), ''))
        from public.customer_invoice i where i.account_id = v_cuenta and not exists (select 1 from _a14 a where a.id = i.id)) <> v_otras_f then
    raise exception 'A14 · 2040 · comprobación: se ha movido otra factura de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(d.id || '|' || d.entry_id || '|' || d.kind || '|' || d.storage_path, ';' order by d.id), ''))
        from public.journal_entry_document d where d.account_id = v_cuenta) <> v_otras_d then
    raise exception 'A14 · 2040 · comprobación: se ha movido otro documento de asiento de la cuenta. No se cambia nada.';
  end if;

  raise notice 'A14 · 2040: 59 facturas sin PDF (58 de la serie 1, 5.621,20 €; 1 de la serie 3, 36,30 €; % con retención); % documentos de asiento quitados; 59 apuntes «PDF por rehacer» en su historial.',
    v_ret, (select count(*) from public.conta_respaldo_a14_pdf where tabla = 'journal_entry_document');
end $$;

alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
