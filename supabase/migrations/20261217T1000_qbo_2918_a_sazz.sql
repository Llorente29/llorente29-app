-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261217_qbo_2918_a_sazz_prueba.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261217_qbo_2918_a_sazz_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261217_qbo_2918_a_sazz_prueba.sql
-- (Las tres: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la A13, el K12 y la F01.
-- Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir facturas, asientos y apuntes.)
--
-- supabase/migrations/20261217T1000_qbo_2918_a_sazz.sql
--
-- QBO · La factura 2026/1/2918 cambia de cliente: del 902 al 894 (Julio, 09/12, 20:46). Solo la empresa de QBO
-- (58e574ec-…). Sin nombres ni NIF en el repositorio (T11): ids y códigos; el nombre y el NIF se leen de la base.
--
-- Julio: «No se hace rectificativa». La 2918 (30/11/2026, 242,00 €) no está declarada en ninguna parte (Verifactu:
-- «no_se_envia»; el IVA de noviembre, sin presentar): es un ajuste del proceso. GoCardless la casó por el correo con la
-- persona (cliente 902) y la paga la sociedad (cliente 894), la que Cegid facturaba hasta octubre por esa cuota.
--
-- Qué cambia:
--   1 · La factura: party_id, el cliente (customer: como al hacer una factura, conta_venta_guardar, desde la ficha del 894
--       que QBO corrigió en la pantalla el 09/12: nombre fiscal, NIF, calle, CP, población y provincia) y el PDF:
--       pdf_path, pdf_sha256 y pdf_bytes a null y fuera el documento «factura_expedida» de su asiento, para rehacerlo con
--       «Hacer los N PDF que faltan» (como la A13; el archivo viejo se queda en el almacén sin que nada lo apunte).
--       La huella de la factura (Verifactu) NO cambia: lleva emisor|número|fecha|total|anterior, no el cliente.
--   2 · Su asiento y los dos cobros de GoCardless que la pagan (24,20 € y 217,80 €): el tercero, el concepto y la 430
--       (43000902 → 43000894, la del cliente 894). Su libro de IVA: el tercero, el nombre y el NIF.
--       En el mismo asiento y con el mismo número, como «Modificar» (K12): conta_asiento_modificado con lo de antes y
--       lo de después de cada uno.
--   3 · La cadena de huellas de los asientos de la empresa, vuelta a encadenar desde el primero de los tres hasta el
--       último, con la función de siempre (journal_huella, como K12, A13 y F01). Los eslabones y su orden no cambian.
--       Antes de esta tanda la cadena tiene 10 eslabones que no cuadran: las 10 de la serie 3 que la A21b pasó de la
--       70500000 a la 70500001 (conta_cuenta_cambio) sin volver a encadenar. Esta tanda lo comprueba (cada uno da su
--       huella guardada con la 70500000 donde ahora hay 70500001, y nada más) y, como vuelve a encadenar desde antes de
--       ellos, los deja cuadrando. Si hay cualquier otro eslabón roto, PARA.
--   4 · Lo de Sumied que cuelga de la factura: su línea de la emisión de noviembre (conta_factura_sumied_emitida), al
--       cliente 894; los dos cobros preparados (conta_gc_asiento): cuenta, nombre y concepto; su historial: «Cliente
--       cambiado». Su revisión de noviembre (conta_factura_revision, «bien», cliente 902) NO se toca: lo ya emitido no se
--       vuelve a revisar y la base no deja cambiarla (_conta_qbo_ya_emitida); queda como lo que se revisó entonces.
--   5 · GoCardless: los dos clientes de GoCardless de la persona (CU01KW2B6DP6TB, con el mandato y las suscripciones;
--       CU01KW26T7E6ZR, sin mandatos vivos) atados al cliente 894 POR UNA PERSONA, como «Es esta» y la R23j: la decisión
--       (conta_gestoria_decision, la que lee la lectura de cada noche), el enlace (conta_gc_enlace, «persona», «atado»: lo
--       automático no lo pisa y conta_gc_enlace_elegido da el CU01KW2B6DP6TB, el de más mandatos vivos), los dos enlaces
--       de antes (conta_gc_cliente y conta_cobro_cliente) y su mandato de Sumied (conta_mandato). La ficha del 894 recibe
--       su código de Cegid (_conta_cegid_atar, Q10: sin él «Facturar el mes» no la emite). La del 902 se queda sin
--       cliente de GoCardless (no le queda ninguno) y con su código.
--       Las cuotas que paga ese cliente de GoCardless (3 conta_linea, 2 conta_tarifa y su conta_gc_importacion), a la
--       ficha del 894: son las suyas (gestoría mensual y laboral de sus trabajadores; Julio lo confirmó el 09/12, 21:26).
--   No toca: las líneas mandadas a Cegid en noviembre (conta_cegid_incidencia, historial de Cegid), lo leído de GoCardless
--   (conta_gc_cobro, conta_gc_cobro_factura: el cobro sigue en la misma factura), el número, la fecha ni los importes, ni
--   la salida a ERP10 (conta_erp10_envio y conta_erp10_salida_partida: allí se cambia a mano, la 1/3098 y los asientos
--   3/4084 y 3/4348; lo hace Julio).
--
-- PARA, sin tocar nada, si: la factura, sus asientos o sus apuntes no están como se midieron el 09/12; se ha enviado al
-- cliente; está en Verifactu con otro estado; el IVA de noviembre está presentado o el mes, cerrado; algún apunte está en
-- un modelo calculado; la cadena tiene un eslabón roto que no sea de la A21b; la 43000894 no es la del 894 o está cerrada;
-- el NIF de la ficha del 894 no es el de su cliente de Cegid; la ficha del 894 no tiene entero su nombre o su domicilio; alguien ya
-- decidió a mano esos clientes de GoCardless; el código 894 ya lo tiene una ficha.
-- Al final, la comprobación: la factura con el cliente nuevo y su misma huella; los tres asientos cuadrados, con la 894 y
-- sin la 902; la cadena entera sin un eslabón roto; el enlace elegido del 894 y nada del 902 en GoCardless; ninguna otra
-- factura ni otro asiento de la cuenta tocados (salvo la huella de los de detrás en la cadena).
--
-- destruye: update en customer_invoice, journal_entry, journal_line, vat_book_entry, conta_gc_asiento,
-- conta_factura_sumied_emitida, conta_gc_cliente, conta_cobro_cliente, conta_mandato, conta_linea,
-- conta_tarifa y conta_gc_importacion; delete en journal_entry_document. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_2918_sazz) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1000_qbo_2918_a_sazz.down.sql

create table if not exists public.conta_respaldo_2918_sazz (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  lote   uuid not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_2918_sazz is
  'QBO · 2918 al 894 (09/12): cómo estaba, antes de la 20261217T1000, todo lo que cambia (la factura, sus tres asientos y sus apuntes, la cadena desde el primero, su libro de IVA, su documento, GoCardless y las cuotas) y lo que se añade (para quitarlo): para la vuelta atrás.';
alter table public.conta_respaldo_2918_sazz enable row level security;
revoke all on public.conta_respaldo_2918_sazz from public, anon, authenticated;

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc    constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_inv    constant uuid := '4f406236-2dbd-4e91-89e4-667e614166a2';
  v_ent    constant uuid := '6a400d06-4c93-4686-bd68-fe4ea545ed29';
  v_cob1   constant uuid := '757004cd-022a-48e7-bfc8-aec9927042b7';   -- 24,20 €, 03/11
  v_cob2   constant uuid := '4e422b11-961e-4d69-835b-f9b89722dfb6';   -- 217,80 €, 05/11
  v_vieja  constant uuid := 'b46b4abc-0055-41f9-9082-a4d3f62efe38';   -- ficha del 902
  v_nueva  constant uuid := 'cf8d0b0c-9207-4a64-b465-69b744551479';   -- ficha del 894
  v_c902   constant uuid := 'a39fb6eb-22bf-4dea-98fa-6172a2d8cf33';   -- 43000902
  v_c894   constant uuid := '7e883530-37d7-4e45-a532-1db842b336d1';   -- 43000894
  v_gc1    constant text := 'CU01KW2B6DP6TB';                         -- con el mandato y las suscripciones
  v_gc2    constant text := 'CU01KW26T7E6ZR';                         -- sin mandatos vivos
  v_cod_v  constant int  := 902;
  v_cod_n  constant int  := 894;
  v_quien  constant text := 'Julio (09/12, 2918 al 894)';
  v_tanda  constant text := '20261217T1000_qbo_2918_a_sazz';
  v_entries constant uuid[] := array['6a400d06-4c93-4686-bd68-fe4ea545ed29', '757004cd-022a-48e7-bfc8-aec9927042b7', '4e422b11-961e-4d69-835b-f9b89722dfb6']::uuid[];
  v_lineas  constant uuid[] := array['fe8dda13-cbf8-47ca-8d6a-aef0e32c75cb', '6d989834-f6fe-4474-8071-047bef01a362', 'eb1cd1dc-f0c6-4adc-b7a0-062e2ed6e42b']::uuid[];
  v_tarifas constant uuid[] := array['2e5d8289-82b3-431d-8452-1690ab53bc9b', '1cfc8478-fff3-4375-8438-1a11513f5a46']::uuid[];
  v_lote   constant uuid := gen_random_uuid();
  v_f public.customer_invoice; v_nombre text; v_nombre_antes text; v_nif text; v_cf public.customer_fiscal;
  v_cli jsonb; v_seq bigint; v_prev text; v_n int; v_rotos int := 0; r record; v_gc text; v_frase text; v_id uuid;
  v_otras_f text; v_otras_e text; v_otras_l text; v_cab jsonb; v_lin jsonb;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO 2918 · 1000: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_2918_sazz) then
    raise exception 'QBO 2918 · 1000: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- LA GUARDA ENTERA, antes de escribir nada. ------------------------------------------------------------------------
  select * into v_f from public.customer_invoice where id = v_inv for update;
  if v_f.id is null or v_f.company_id <> v_e or v_f.status <> 'emitida' or v_f.number_text <> '2026/1/2918' or v_f.total <> 242
     or v_f.issue_date <> date '2026-11-30' or v_f.party_id <> v_vieja or v_f.entry_id <> v_ent or v_f.doc_type <> 'factura' then
    raise exception 'QBO 2918 · 1000: la factura no es la 2026/1/2918 de 242 € del cliente 902 que se midió el 09/12. No se toca nada.';
  end if;
  v_nombre_antes := v_f.customer->>'nombre';
  if coalesce(v_nombre_antes, '') = '' or (v_f.customer->>'nif') is distinct from (select tax_id from public.party where id = v_vieja) then
    raise exception 'QBO 2918 · 1000: el cliente guardado en la factura no es el de la ficha del 902. No se toca nada.';
  end if;
  if v_f.hash is distinct from encode(sha256(convert_to(concat_ws('|', (select tax_id from public.company where id = v_e), v_f.number_text, v_f.issue_date::text,
                                                                  v_f.total::text, coalesce(v_f.prev_hash, '')), 'UTF8')), 'hex') then
    raise exception 'QBO 2918 · 1000: la huella de la factura no sale con la fórmula de conta_venta_emitir (no lleva el cliente). No se toca nada.';
  end if;
  if v_f.sent_at is not null or exists (select 1 from public.conta_factura_envio where invoice_id = v_inv) then
    raise exception 'QBO 2918 · 1000: la factura ya se envió a su cliente. No se toca nada: se corrige con su rectificativa.';
  end if;
  if exists (select 1 from public.verifactu_registro where invoice_id = v_inv)
     or exists (select 1 from public.verifactu_factura_estado where invoice_id = v_inv and estado <> 'no_se_envia') then
    raise exception 'QBO 2918 · 1000: la factura está en Verifactu. No se toca nada.';
  end if;
  if public.conta_iva_presentado(v_e, date '2026-11-30') is not null or public.conta_mes_cerrado(v_e, date '2026-11-30') then
    raise exception 'QBO 2918 · 1000: el IVA de noviembre ya está presentado, o el mes está cerrado. No se toca nada.';
  end if;
  if exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = any (v_entries)) then
    raise exception 'QBO 2918 · 1000: algún apunte de estos asientos está en un modelo calculado. No se toca nada.';
  end if;
  -- Los tres asientos: validados, de la empresa, en la cadena y con la 902 donde se midió.
  if (select count(*) from public.journal_entry e where e.id = any (v_entries) and e.company_id = v_e and e.status = 'validado'
        and e.chain_seq is not null and e.party_id = v_vieja) <> 3
     or (select source_id from public.journal_entry where id = v_ent) <> v_inv then
    raise exception 'QBO 2918 · 1000: los tres asientos (la factura y sus dos cobros) no están como se midieron. No se toca nada.';
  end if;
  if (select count(*) from public.journal_line where entry_id = v_ent) <> 3
     or not exists (select 1 from public.journal_line where entry_id = v_ent and position = 1 and company_account_id = v_c902 and debit = 242 and credit = 0)
     or (select count(*) from public.journal_line where entry_id = v_cob1) <> 2
     or not exists (select 1 from public.journal_line where entry_id = v_cob1 and company_account_id = v_c902 and credit = 24.20 and debit = 0)
     or (select count(*) from public.journal_line where entry_id = v_cob2) <> 2
     or not exists (select 1 from public.journal_line where entry_id = v_cob2 and company_account_id = v_c902 and credit = 217.80 and debit = 0)
     or (select count(*) from public.journal_line where entry_id = any (v_entries) and company_account_id = v_c902) <> 3 then
    raise exception 'QBO 2918 · 1000: los apuntes de los tres asientos no son los medidos (la 43000902 una vez en cada uno). No se toca nada.';
  end if;
  if exists (select 1 from public.journal_entry where id in (v_cob1, v_cob2) and strpos(concept, v_nombre_antes) = 0) then
    raise exception 'QBO 2918 · 1000: el concepto de un cobro no lleva el nombre de antes. No se toca nada.';
  end if;
  -- Las dos 430 y el cliente 894: su cuenta, su ficha, su NIF y su nombre.
  if not exists (select 1 from public.company_account where id = v_c902 and company_id = v_e and code = '43000902')
     or not exists (select 1 from public.company_account where id = v_c894 and company_id = v_e and code = '43000894' and status is distinct from 'cerrada')
     or not exists (select 1 from public.company_account_link k where k.company_id = v_e and k.entity = 'customer' and k.entity_id = v_nueva::text
                      and k.role = 'principal' and k.company_account_id = v_c894) then
    raise exception 'QBO 2918 · 1000: la 43000894 no es la subcuenta principal del cliente 894 (o está cerrada). No se toca nada.';
  end if;
  select upper(regexp_replace(coalesce(tax_id, ''), '[^0-9A-Za-z]', '', 'g')) into v_nif from public.party where id = v_nueva and account_id = v_acc;
  if coalesce(v_nif, '') = '' or v_nif is distinct from (select upper(regexp_replace(coalesce(nif, ''), '[^0-9A-Za-z]', '', 'g'))
                                                           from public.conta_cegid_cliente where company_id = v_e and codigo = v_cod_n) then
    raise exception 'QBO 2918 · 1000: la ficha del 894 y el cliente 894 de Cegid no tienen el mismo NIF. No se toca nada.';
  end if;
  -- El cliente de la factura sale de la ficha del 894, como al hacer una factura (conta_venta_guardar): su nombre fiscal, su
  -- NIF y su domicilio (calle, CP, población y provincia), que QBO corrigió en la pantalla el 09/12. Tiene que estar entero.
  select * into v_cf from public.customer_fiscal where party_id = v_nueva;
  v_nombre := nullif(btrim(coalesce(v_cf.legal_name, (select name from public.party where id = v_nueva))), '');
  if v_cf.party_id is null or v_nombre is null or coalesce(btrim(v_cf.fiscal_street), '') = '' or coalesce(v_cf.fiscal_postal_code, '') !~ '^\d{5}$'
     or coalesce(btrim(v_cf.fiscal_city), '') = '' then
    raise exception 'QBO 2918 · 1000: la ficha del 894 no tiene entero su nombre fiscal o su domicilio (calle, CP y población). No se toca nada.';
  end if;
  -- La cadena: los eslabones rotos, solo los de la A21b (y cada uno, con su huella guardada con la cuenta de antes).
  select min(chain_seq) into v_seq from public.journal_entry where id = any (v_entries);
  v_prev := null;
  for r in select e.id, e.prev_hash, e.hash from public.journal_entry e where e.company_id = v_e and e.chain_seq is not null order by e.chain_seq loop
    if r.prev_hash is distinct from v_prev or r.hash is distinct from public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) then
      if r.prev_hash is distinct from v_prev
         or not exists (select 1 from public.conta_cuenta_cambio c where c.entry_id = r.id and c.company_id = v_e
                          and r.hash = public.journal_huella(r.prev_hash, replace(public.journal_entry_canonico(r.id), ':' || c.a_cuenta || ':', ':' || c.de_cuenta || ':')))
         or (select chain_seq from public.journal_entry where id = r.id) < v_seq then
        raise exception 'QBO 2918 · 1000: la cadena de huellas tiene un eslabón roto que no es de la A21b (asiento %). No se toca nada.', r.id;
      end if;
      v_rotos := v_rotos + 1;
    end if;
    v_prev := r.hash;
  end loop;
  -- GoCardless: los dos clientes, en la ficha del 902, sin decisión de nadie.
  if (select count(*) from public.conta_gc_cliente where company_id = v_e and gc_id in (v_gc1, v_gc2) and party_id = v_vieja) <> 2 then
    raise exception 'QBO 2918 · 1000: los dos clientes de GoCardless no están en la ficha del 902. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id in (v_gc1, v_gc2) and tipo = 'enlace')
     or exists (select 1 from public.conta_gc_enlace where company_id = v_e and gc_cliente_id in (v_gc1, v_gc2) and (por = 'persona' or estado = 'conflicto')) then
    raise exception 'QBO 2918 · 1000: alguno de los dos clientes de GoCardless ya lo ha decidido una persona. No se pisa. No se toca nada.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_vieja and codigo_cliente = v_cod_v and gc_cliente_id = v_gc1) then
    raise exception 'QBO 2918 · 1000: la ficha del 902 no tiene su código y el cliente % de GoCardless como se midió. No se toca nada.', v_gc1;
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = v_cod_n and party_id <> v_nueva)
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_nueva and codigo_cliente is not null and codigo_cliente <> v_cod_n) then
    raise exception 'QBO 2918 · 1000: el código 894 lo tiene otra ficha, o la del 894 tiene otro código. No se toca nada.';
  end if;
  if (select count(*) from public.conta_linea where id = any (v_lineas) and party_id = v_vieja and company_id = v_e) <> 3
     or (select count(*) from public.conta_tarifa where id = any (v_tarifas) and party_id = v_vieja and company_id = v_e) <> 2 then
    raise exception 'QBO 2918 · 1000: las cuotas del cliente de GoCardless no están en la ficha del 902 como se midieron. No se toca nada.';
  end if;

  -- Lo demás de la cuenta, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(i.id || '|' || coalesce(i.party_id::text, '') || '|' || coalesce(i.customer::text, '') || '|' || coalesce(i.hash, '') || '|'
                                 || coalesce(i.pdf_path, '') || '|' || i.total || '|' || i.status, ';' order by i.id), ''))
    into v_otras_f from public.customer_invoice i where i.account_id = v_acc and i.id <> v_inv;
  select md5(coalesce(string_agg(e.id || '|' || coalesce(e.party_id::text, '') || '|' || e.concept || '|' || e.entry_date || '|' || e.status || '|'
                                 || case when e.company_id = v_e and e.chain_seq >= v_seq then '' else coalesce(e.hash, '') end, ';' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.account_id = v_acc and e.id <> all (v_entries);
  select md5(coalesce(string_agg(l.id || '|' || l.company_account_id || '|' || coalesce(l.party_id::text, '') || '|' || l.debit || '|' || l.credit, ';' order by l.id), ''))
    into v_otras_l from public.journal_line l join public.journal_entry e on e.id = l.entry_id
   where e.company_id = v_e and e.id <> all (v_entries);

  -- EL RESPALDO. -----------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'customer_invoice', i.id::text, jsonb_build_object('party_id', i.party_id, 'customer', i.customer, 'pdf_path', i.pdf_path,
           'pdf_sha256', i.pdf_sha256, 'pdf_bytes', i.pdf_bytes, 'updated_at', i.updated_at, 'hash', i.hash, 'prev_hash', i.prev_hash), v_lote
    from public.customer_invoice i where i.id = v_inv;
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'journal_entry_document', d.id::text, to_jsonb(d), v_lote from public.journal_entry_document d where d.entry_id = v_ent and d.kind = 'factura_expedida';
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'vat_book_entry', v.id::text, to_jsonb(v), v_lote from public.vat_book_entry v where v.entry_id = v_ent;
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'journal_line', l.id::text, to_jsonb(l), v_lote from public.journal_line l where l.entry_id = any (v_entries);
  -- La cadena desde el primero de los tres: la huella y la anterior de cada uno (y, de los tres, su cabecera).
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash, 'updated_at', e.updated_at,
           'de_la_tanda', e.id = any (v_entries), 'party_id', e.party_id, 'concept', e.concept), v_lote
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_gc_asiento', a.gc_id, to_jsonb(a), v_lote from public.conta_gc_asiento a where a.company_id = v_e and a.factura_id = v_inv;
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_factura_sumied_emitida', m.invoice_id::text, to_jsonb(m), v_lote from public.conta_factura_sumied_emitida m where m.invoice_id = v_inv;
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_gc_cliente', g.gc_id, jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por), v_lote
    from public.conta_gc_cliente g where g.company_id = v_e and g.gc_id in (v_gc1, v_gc2);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_gc_enlace', x.gc, (select to_jsonb(e) from public.conta_gc_enlace e where e.company_id = v_e and e.gc_cliente_id = x.gc), v_lote
    from unnest(array[v_gc1, v_gc2]) x(gc);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_cobro_cliente', x.p::text, (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = x.p), v_lote
    from unnest(array[v_vieja, v_nueva]) x(p);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_mandato', cm.id::text, jsonb_build_object('party_id', cm.party_id), v_lote
    from public.conta_mandato cm join public.conta_gc_mandato gm on gm.company_id = cm.company_id and gm.gc_id = cm.gc_mandato_id
   where cm.company_id = v_e and gm.gc_cliente_id in (v_gc1, v_gc2);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_linea', l.id::text, jsonb_build_object('party_id', l.party_id, 'updated_at', l.updated_at, 'updated_by_name', l.updated_by_name), v_lote
    from public.conta_linea l where l.id = any (v_lineas);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_tarifa', t.id::text, jsonb_build_object('party_id', t.party_id), v_lote from public.conta_tarifa t where t.id = any (v_tarifas);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'conta_gc_importacion', i.suscripcion_gc_id, jsonb_build_object('party_id', i.party_id), v_lote
    from public.conta_gc_importacion i where i.company_id = v_e and i.gc_cliente_id in (v_gc1, v_gc2) and i.party_id = v_vieja;

  -- 1 · LA FACTURA. -------------------------------------------------------------------------------------------------
  v_cli := jsonb_strip_nulls(jsonb_build_object('nombre', v_nombre, 'nif', (select tax_id from public.party where id = v_nueva),
             'tipo_nif', v_cf.tax_id_type, 'pais', coalesce(v_cf.country_code, 'ES'), 'calle', v_cf.fiscal_street, 'cp', v_cf.fiscal_postal_code,
             'ciudad', v_cf.fiscal_city, 'provincia', v_cf.fiscal_province, 'nif_comprobado', v_cf.tax_id_check_status = 'valid'));
  update public.customer_invoice set party_id = v_nueva, customer = v_cli, pdf_path = null, pdf_sha256 = null, pdf_bytes = null, updated_at = now()
   where id = v_inv;
  delete from public.journal_entry_document d using public.conta_respaldo_2918_sazz x
   where x.tabla = 'journal_entry_document' and d.id::text = x.fila;
  update public.vat_book_entry v set party_id = v_nueva, counterpart_name = v_nombre, counterpart_tax_id = (select tax_id from public.party where id = v_nueva),
         counterpart_country = coalesce(v_cf.country_code, 'ES'), updated_at = now(), updated_by_name = v_quien
   where v.entry_id = v_ent;

  -- 2 · LOS TRES ASIENTOS: el tercero, el concepto y la 430, en el mismo asiento y con el mismo número. --------------------
  update public.journal_entry set party_id = v_nueva, concept = 'Factura 2026/1/2918 · ' || v_nombre, updated_at = now() where id = v_ent;
  update public.journal_entry set party_id = v_nueva, concept = replace(concept, v_nombre_antes, v_nombre), updated_at = now() where id in (v_cob1, v_cob2);
  update public.journal_line set party_id = v_nueva where entry_id = any (v_entries) and party_id = v_vieja;
  update public.journal_line set company_account_id = v_c894 where entry_id = any (v_entries) and company_account_id = v_c902;
  update public.journal_line set concept = replace(concept, v_nombre_antes, v_nombre) where entry_id in (v_cob1, v_cob2) and strpos(concept, v_nombre_antes) > 0;

  -- 3 · LA CADENA, desde el primero de los tres hasta el último, con la función de siempre. ----------------------------
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- Cada asiento, en «Modificar» (K12): su cabecera y sus apuntes de antes y de después; la cadena de antes, en el primero.
  for r in select e.* from public.journal_entry e where e.id = any (v_entries) order by e.chain_seq loop
    select x.antes into v_cab from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_entry' and x.fila = r.id::text;
    select coalesce(jsonb_agg(x.antes order by (x.antes->>'position')::int), '[]') into v_lin
      from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_line' and (x.antes->>'entry_id')::uuid = r.id;
    insert into public.conta_asiento_modificado (account_id, company_id, entry_id, numero, cabecera_antes, cabecera_despues, lineas_antes, lineas_despues, cadena_antes, quien)
    values (r.account_id, r.company_id, r.id, r.number,
            jsonb_build_object('fecha', r.entry_date, 'concepto', v_cab->>'concept', 'notas', r.notes, 'tercero', v_cab->>'party_id', 'documento', r.document_ref, 'fecha_documento', r.document_date),
            jsonb_build_object('fecha', r.entry_date, 'concepto', r.concept, 'notas', r.notes, 'tercero', r.party_id, 'documento', r.document_ref, 'fecha_documento', r.document_date),
            v_lin, (select coalesce(jsonb_agg(to_jsonb(j) order by j.position), '[]') from public.journal_line j where j.entry_id = r.id),
            case when r.chain_seq = v_seq then
              (select coalesce(jsonb_agg(jsonb_build_object('entry_id', x.fila, 'chain_seq', (x.antes->>'chain_seq')::bigint, 'prev_hash', x.antes->>'prev_hash', 'hash', x.antes->>'hash')
                                         order by (x.antes->>'chain_seq')::bigint), '[]')
                 from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_entry')
            else '[]'::jsonb end,
            v_quien)
    returning id into v_id;
    insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote) values ('añadido:conta_asiento_modificado', v_id::text, null, v_lote);
  end loop;

  -- 4 · LO DE SUMIED QUE CUELGA DE LA FACTURA. -----------------------------------------------------------------------
  update public.conta_gc_asiento set cuenta = '43000894', nombre = v_nombre, concepto = replace(concepto, v_nombre_antes, v_nombre)
   where company_id = v_e and factura_id = v_inv and cuenta = '43000902';
  update public.conta_factura_sumied_emitida set cliente = v_cod_n where invoice_id = v_inv and cliente = v_cod_v;
  perform public._conta_venta_evento(v_inv, 'cliente_cambiado',
    format('Cliente cambiado al %s por decisión de Julio (09/12): no estaba declarada; sin rectificativa. El PDF, por rehacer.', v_cod_n),
    jsonb_build_object('antes', v_cod_v, 'ahora', v_cod_n, 'lote', v_lote, 'pdf', 'por rehacer', 'tanda', v_tanda), v_quien);

  -- 5 · GOCARDLESS: los dos clientes de la persona, al 894, por una persona (como «Es esta» y la R23j). -----------------
  perform public._conta_cegid_atar(v_e, v_nueva, v_cod_n, 'a_mano', v_quien);
  insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote)
  select 'añadido:conta_cegid_atado', a.id::text, null, v_lote from public.conta_cegid_atado a
   where a.company_id = v_e and a.party_id = v_nueva and a.codigo = v_cod_n and a.quien = v_quien;
  foreach v_gc in array array[v_gc1, v_gc2] loop
    select coalesce(nombre, gc_id) into v_frase from public.conta_gc_cliente where company_id = v_e and gc_id = v_gc;
    v_frase := format('Enlazado: %s de GoCardless es %s. Desde ahora sus cobros salen en su ficha.', v_frase, (select name from public.party where id = v_nueva));
    insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, porque, frase, quien, quien_name)
    values (v_acc, v_e, 'enlace', v_nueva, v_gc, 'Decisión de Julio (09/12): la paga la sociedad, cliente 894; no por el correo de la persona.', v_frase, null, v_quien)
    returning id into v_id;
    insert into public.conta_respaldo_2918_sazz (tabla, fila, antes, lote) values ('añadido:conta_gestoria_decision', v_id::text, null, v_lote);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien, quien_name, decidido_at, updated_at, antes)
    values (v_e, v_gc, v_acc, v_nueva, 'persona', 'atado', '{}', format('%s: es el cliente %s.', v_quien, v_cod_n), null, v_quien, now(), now(),
            jsonb_build_object('tanda', v_tanda,
              'enlace', (select x.antes from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_gc_enlace' and x.fila = v_gc),
              'gc_cliente', (select x.antes from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_gc_cliente' and x.fila = v_gc)))
    on conflict (company_id, gc_cliente_id) do update set
      party_id = excluded.party_id, por = 'persona', estado = 'atado', candidatas = '{}', porque = excluded.porque,
      quien = null, quien_name = excluded.quien_name, decidido_at = excluded.decidido_at, updated_at = excluded.updated_at, antes = excluded.antes;
    update public.conta_gc_cliente set party_id = v_nueva, casado_por = 'persona' where company_id = v_e and gc_id = v_gc;
  end loop;
  update public.conta_cobro_cliente set forma_cobro = coalesce(forma_cobro, 'gocardless'), gc_cliente_id = v_gc1, gc_casado_por = 'persona',
         updated_at = now(), updated_by_name = v_quien
   where company_id = v_e and party_id = v_nueva;
  -- La ficha del 902: ya no le queda ningún cliente de GoCardless; su código, igual.
  update public.conta_cobro_cliente set gc_cliente_id = null, gc_casado_por = null, updated_at = now(), updated_by_name = v_quien
   where company_id = v_e and party_id = v_vieja and gc_cliente_id in (v_gc1, v_gc2);
  update public.conta_mandato cm set party_id = v_nueva
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_mandato' and cm.id::text = x.fila;
  -- Las cuotas que paga ese cliente de GoCardless.
  update public.conta_linea set party_id = v_nueva, updated_at = now(), updated_by_name = v_quien where id = any (v_lineas) and party_id = v_vieja;
  update public.conta_tarifa set party_id = v_nueva where id = any (v_tarifas) and party_id = v_vieja;
  update public.conta_gc_importacion set party_id = v_nueva
   where company_id = v_e and gc_cliente_id in (v_gc1, v_gc2) and party_id = v_vieja;

  -- LA COMPROBACIÓN. --------------------------------------------------------------------------------------------------
  select * into v_f from public.customer_invoice where id = v_inv;
  if v_f.party_id <> v_nueva or v_f.customer->>'nombre' is distinct from v_nombre or v_f.customer->>'nif' is distinct from (select tax_id from public.party where id = v_nueva)
     or v_f.number_text <> '2026/1/2918' or v_f.total <> 242 or v_f.issue_date <> date '2026-11-30' or v_f.status <> 'emitida' or v_f.entry_id <> v_ent
     or v_f.pdf_path is not null or v_f.hash is distinct from (select x.antes->>'hash' from public.conta_respaldo_2918_sazz x where x.tabla = 'customer_invoice')
     or v_f.prev_hash is distinct from (select x.antes->>'prev_hash' from public.conta_respaldo_2918_sazz x where x.tabla = 'customer_invoice')
     or v_f.hash is distinct from encode(sha256(convert_to(concat_ws('|', (select tax_id from public.company where id = v_e), v_f.number_text, v_f.issue_date::text,
                                                                     v_f.total::text, coalesce(v_f.prev_hash, '')), 'UTF8')), 'hex') then
    raise exception 'QBO 2918 · 1000 · comprobación: la factura no ha quedado con el cliente 894, sus mismos datos y su misma huella. No se cambia nada.';
  end if;
  if exists (select 1 from public.journal_entry_document where entry_id = v_ent and kind = 'factura_expedida') then
    raise exception 'QBO 2918 · 1000 · comprobación: el asiento sigue apuntando al PDF viejo. No se cambia nada.';
  end if;
  select count(*) into v_n from public.journal_entry e where e.id = any (v_entries) and e.status = 'validado' and e.party_id = v_nueva
     and (select sum(debit) from public.journal_line where entry_id = e.id) = (select sum(credit) from public.journal_line where entry_id = e.id)
     and (select count(*) from public.journal_line where entry_id = e.id and company_account_id = v_c894) = 1
     and not exists (select 1 from public.journal_line where entry_id = e.id and (company_account_id = v_c902 or party_id = v_vieja));
  if v_n <> 3 then raise exception 'QBO 2918 · 1000 · comprobación: % de 3 asientos cuadrados, con la 43000894 y sin la 902. No se cambia nada.', v_n; end if;
  if exists (select 1 from public.vat_book_entry where entry_id = v_ent and (party_id <> v_nueva or counterpart_name is distinct from v_nombre)) then
    raise exception 'QBO 2918 · 1000 · comprobación: el libro de IVA no ha quedado con el cliente 894. No se cambia nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO 2918 · 1000 · comprobación: después de cambiarlo, la cadena de huellas de los asientos no cuadra. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(i.id || '|' || coalesce(i.party_id::text, '') || '|' || coalesce(i.customer::text, '') || '|' || coalesce(i.hash, '') || '|'
                                     || coalesce(i.pdf_path, '') || '|' || i.total || '|' || i.status, ';' order by i.id), ''))
        from public.customer_invoice i where i.account_id = v_acc and i.id <> v_inv) <> v_otras_f then
    raise exception 'QBO 2918 · 1000 · comprobación: se ha movido otra factura de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(e.id || '|' || coalesce(e.party_id::text, '') || '|' || e.concept || '|' || e.entry_date || '|' || e.status || '|'
                                     || case when e.company_id = v_e and e.chain_seq >= v_seq then '' else coalesce(e.hash, '') end, ';' order by e.id), ''))
        from public.journal_entry e where e.account_id = v_acc and e.id <> all (v_entries)) <> v_otras_e then
    raise exception 'QBO 2918 · 1000 · comprobación: se ha movido otro asiento de la cuenta. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(l.id || '|' || l.company_account_id || '|' || coalesce(l.party_id::text, '') || '|' || l.debit || '|' || l.credit, ';' order by l.id), ''))
        from public.journal_line l join public.journal_entry e on e.id = l.entry_id where e.company_id = v_e and e.id <> all (v_entries)) <> v_otras_l then
    raise exception 'QBO 2918 · 1000 · comprobación: se ha movido otro apunte de la empresa. No se cambia nada.';
  end if;
  if (select gc_cliente_id from public.conta_gc_enlace_elegido where company_id = v_e and party_id = v_nueva) is distinct from v_gc1
     or exists (select 1 from public.conta_gc_enlace_elegido where company_id = v_e and party_id = v_vieja)
     or (select count(*) from public.conta_gc_cliente where company_id = v_e and gc_id in (v_gc1, v_gc2) and party_id = v_nueva and casado_por = 'persona') <> 2
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_nueva and codigo_cliente = v_cod_n and gc_cliente_id = v_gc1 and gc_casado_por = 'persona')
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id <> v_nueva and gc_cliente_id in (v_gc1, v_gc2))
     or (select count(*) from public.conta_gestoria_decision where company_id = v_e and tipo = 'enlace' and gc_cliente_id in (v_gc1, v_gc2) and party_id = v_nueva) <> 2 then
    raise exception 'QBO 2918 · 1000 · comprobación: GoCardless no ha quedado atado al 894 por una persona (o el 902 sigue con alguno). No se cambia nada.';
  end if;
  if (select cliente from public.conta_factura_sumied_emitida where invoice_id = v_inv) <> v_cod_n
     or exists (select 1 from public.conta_linea where id = any (v_lineas) and party_id <> v_nueva)
     or exists (select 1 from public.conta_tarifa where id = any (v_tarifas) and party_id <> v_nueva) then
    raise exception 'QBO 2918 · 1000 · comprobación: la emisión de noviembre o las cuotas no han pasado al 894. No se cambia nada.';
  end if;

  raise notice 'QBO 2918 · 1000: la 2026/1/2918 al cliente %, con su misma huella y el PDF por rehacer; 3 asientos (la factura y sus 2 cobros) con la 43000894; % asientos vueltos a encadenar desde el %, % eslabones de la A21b que no cuadraban ya cuadran, la cadena entera bien; % y % de GoCardless atados al % por una persona, con su mandato y sus % cuotas.',
    v_cod_n, (select count(*) from public.conta_respaldo_2918_sazz where tabla = 'journal_entry'), v_seq, v_rotos, v_gc1, v_gc2, v_cod_n,
    (select count(*) from public.conta_respaldo_2918_sazz where tabla in ('conta_linea', 'conta_tarifa'));
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
