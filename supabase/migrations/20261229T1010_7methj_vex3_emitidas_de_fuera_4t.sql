-- supabase/migrations/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261229_7methj_vex3_emitidas_de_fuera_4t_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261229_7methj_vex3_emitidas_de_fuera_4t_prueba.sql
-- (Las dos: solo se apaga y se enciende su candado de «inalterable» en esta transacción, como la 20261226T1310.)
--
-- VEX3 · LAS VENTAS SIN I.V.A. DEL 4T DE 2026 QUE FALTAN EN EL LIBRO DE EMITIDAS, en cuatro sociedades traídas de ERP10 (la 1441, la 1006, la 955 y la 1489).
--   1 · DOCE FACTURAS, 103.122,45 €, cuyo asiento está y su línea del libro no: su línea de venta pasa al libro sin cuota, y la línea del libro la hace la función de siempre.
--       Van con la operación que dice ERP10: inversión del sujeto pasivo, a la [122] (8: 87.992,96 €); intracomunitaria, a la [59] (3: 13.249,49 €); corriente, exenta (1: 1.880,00 €).
--   2 · UNA de la 1441 que ya estaba en el libro como exenta, sin casilla (19.351,40 €), pasa a la [122]: es lo que enseña su 303 en ERP10 (97.196,37 €; Julio, 29/12).
--   3 · De las doce, a una de la 955 le falta también la ficha de factura: ERP10 tiene dos con el mismo número, y Sumied tomó la segunda por repetida. Entra atada a su asiento.
--   4 · La cadena de huellas de las cuatro, vuelta a encadenar desde el primer asiento que cambia. Antes tiene que cuadrar entera, y después también.
-- Ni un asiento, ni una fecha, ni el saldo de una cuenta, ni una cuota de I.V.A. cambia: se comprueba al final. Todo es del 01/10/2026 en adelante: nada presentado.
-- PARA, sin tocar nada, si algo no es lo medido el 29/12. Fuera de producción (sin esas empresas) no hace nada. Se puede pasar dos veces.
-- Ni nombres ni N.I.F. aquí (T11).
--
-- autorizo: 20261229T1010_7methj_vex3_emitidas_de_fuera_4t.sql (Julio, 29/12: «La 122, como está en Cegid»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en journal_line, vat_book_entry y journal_entry (de esta, solo la huella), import_run y conta_alta_sociedad, de esas cuatro sociedades y con su respaldo
-- (conta_respaldo_7methj_emitidas). La factura solo se añade. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.down.sql

create table if not exists public.conta_respaldo_7methj_emitidas (
  tabla text not null, fila text not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, fila));
comment on table public.conta_respaldo_7methj_emitidas is
  'VEX3 · Las ventas sin I.V.A. del 4T de 2026 de cuatro sociedades: cómo estaba, antes de la 20261229T1010, cada apunte y cada huella que cambia, y lo que se añade. Solo para su vuelta atrás.';
alter table public.conta_respaldo_7methj_emitidas enable row level security;
revoke all on public.conta_respaldo_7methj_emitidas from public, anon, authenticated;

-- 1 · La factura de la 955 que falta. ---------------------------------------------------------------------------------------------------
do $$
declare
  c constant uuid := 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24';
  v_id constant uuid := '7e7a0000-0000-4000-8000-000000000001';
  x record; v_run public.import_run; v_h public.customer_invoice; v_saldo numeric;
begin
  if not exists (select 1 from public.company where id = c) then raise notice 'VEX3: esta base no tiene esa sociedad. No se hace nada.'; return; end if;
  if exists (select 1 from public.customer_invoice where id = v_id) then raise notice 'VEX3: la factura ya estaba.'; return; end if;
  select j.id asiento, j.entry_date fecha, j.import_run_id run, l.debit total, l.party_id, l.company_account_id cuenta, p.name nombre, p.tax_id nif into strict x
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id and l.debit = 471.60 and l.credit = 0
    join public.company_account a on a.id = l.company_account_id and a.code = '43000010' join public.party p on p.id = l.party_id
   where j.company_id = c and j.external_series = '1' and j.external_number = '169' and j.entry_date = date '2026-11-30' and j.source_type = 'migrated' and j.status = 'validado';
  if exists (select 1 from public.customer_invoice where entry_id = x.asiento) then raise exception 'VEX3: ese asiento ya tiene su factura.'; end if;
  select * into v_run from public.import_run where id = x.run;
  if jsonb_array_length(coalesce(v_run.detail->'mirar', '[]')) <> 1 or v_run.detail->'mirar'->0->>'frase' not like '%2482%' then raise exception 'VEX3: su carga no tiene el aviso medido.'; end if;
  -- Otra de la misma sociedad: de ella salen quién y cómo.
  select * into v_h from public.customer_invoice where company_id = c and import_run_id = x.run and origin = 'traida' order by issue_date, id limit 1;
  if v_h.id is null then raise exception 'VEX3: su carga no tiene otras facturas.'; end if;
  -- Está sin cobrar: es lo que debe el cliente.
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.company_id = c and j.status = 'validado' and l.company_account_id = x.cuenta;
  if v_saldo is distinct from x.total + (select coalesce(sum(i.import_pending), 0) from public.customer_invoice i where i.company_id = c and i.party_id = x.party_id) then
    raise exception 'VEX3: lo pendiente no da el saldo del cliente (%).', v_saldo; end if;
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer,
      base, tax, withholding_amount, total, entry_id, created_by, created_by_name, issued_at, issued_by_name, import_run_id, import_pending, import_repeated)
  values (v_id, v_h.account_id, c, 'emitida', 'factura', 'traida', 'ERP10-2', 2026, 2482, '2482', x.fecha, x.party_id, jsonb_build_object('nombre', x.nombre, 'nif', x.nif),
      x.total, 0, 0, x.total, x.asiento, v_h.created_by, v_h.created_by_name, now(), v_h.issued_by_name, x.run, x.total, false);
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila, antes) values ('import_run', x.run::text, jsonb_build_object('counts', v_run.counts, 'mirar', v_run.detail->'mirar'));
  update public.import_run set counts = counts || jsonb_build_object('facturas_emitidas', (counts->>'facturas_emitidas')::int + 1, 'mirar', 0), detail = detail || '{"mirar": []}' where id = x.run;
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila, antes)
  select 'conta_alta_sociedad', company_id::text, comprobacion from public.conta_alta_sociedad where company_id = c and codigo = '955';
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', comprobacion->'dentro'->'facturas_erp10'), '{dentro,facturas_fuera}', '[]'), cambiado_en = now()
   where company_id = c and codigo = '955' and (comprobacion->'dentro'->>'facturas')::int = (comprobacion->'dentro'->>'facturas_erp10')::int - 1;
  if not found then raise exception 'VEX3: la 955 no contaba una factura menos.'; end if;
  raise notice 'VEX3: la factura de la 955 que faltaba, dentro.';
end $$;

-- 2, 3 y 4 · La operación, el libro y la cadena. ------------------------------------------------------------------------------------------
set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_exento uuid; v_prev text; v_antes text; v_despues text; v_fuera text; v_fuera2 text; r record; e record;
begin
  if not exists (select 1 from public.company where id = '7bdb5c53-ed23-4a54-9a8c-717705042a55') then raise notice 'VEX3: esta base no tiene esas sociedades. No se hace nada.'; return; end if;
  if exists (select 1 from public.conta_respaldo_7methj_emitidas where tabla = 'journal_line') then raise notice 'VEX3: el libro ya estaba hecho.'; return; end if;
  select id into v_exento from public.tax_rate where is_system and valid_to is null and code = 'exento' and treatment = 'exempt';
  if v_exento is null then raise exception 'VEX3: no está el tipo exento.'; end if;

  -- Los asientos medidos: sociedad, documento de ERP10 (serie 1), día, cuenta de venta, importe, operación (E1: corriente) y si ya estaba en el libro.
  create temp table _vex on commit drop as
  select t.c, t.op, t.estaba, t.importe, j.id asiento, j.chain_seq, l.id linea, i.id factura
    from (values ('7bdb5c53-ed23-4a54-9a8c-717705042a55'::uuid, '12', date '2026-10-14', '70000000', 36963.90, 'S2', false),
                 ('7bdb5c53-ed23-4a54-9a8c-717705042a55', '13', '2026-10-14', '70000000', 34607.40, 'S2', false),
                 ('7bdb5c53-ed23-4a54-9a8c-717705042a55', '14', '2026-10-18', '70000000', 19351.40, 'S2', true),
                 ('7bdb5c53-ed23-4a54-9a8c-717705042a55', '15', '2026-11-10', '70000000', 6273.67, 'S2', false),
                 ('981eeb5f-6bd4-4546-b69d-5b94267128c0', '4', '2026-11-09', '70500000', 4350.00, 'S2', false),
                 ('981eeb5f-6bd4-4546-b69d-5b94267128c0', '5', '2026-12-11', '70500000', 4931.01, 'S2', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '148', '2026-10-06', '76900000', 175.19, 'E5', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '149', '2026-10-13', '70500000', 249.38, 'S2', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '155', '2026-10-31', '70500000', 6639.35, 'E5', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '156', '2026-10-31', '70500000', 146.00, 'S2', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '168', '2026-11-30', '70500000', 6434.95, 'E5', false),
                 ('a84e17f9-8d06-4ef8-a54e-f8e73bc71c24', '169', '2026-11-30', '70500000', 471.60, 'S2', false),
                 ('838663cb-56a1-4373-a377-100eda2084bb', '255', '2026-11-16', '70000000', 1880.00, 'E1', false)) t(c, documento, dia, cuenta, importe, op, estaba)
    join public.journal_entry j on j.company_id = t.c and j.external_series = '1' and j.external_number = t.documento and j.entry_date = t.dia and j.source_type = 'migrated' and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id and l.debit = 0 and l.credit = t.importe and l.vat_book is not distinct from (case when t.estaba then 'issued' end)
    join public.company_account a on a.id = l.company_account_id and a.code = t.cuenta
    join public.customer_invoice i on i.entry_id = j.id and i.base = t.importe and i.tax = 0 and i.origin = 'traida'
   where (select count(*) from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null and v.exempt_cause = 'E1' and v.tax_base = t.importe) = t.estaba::int
     and (select count(*) from public.vat_book_entry v where v.entry_id = j.id) = t.estaba::int
     and (select count(*) from public.journal_line y where y.entry_id = j.id) = 2;
  if (select count(*) || ' ' || count(distinct asiento) || ' ' || sum(importe) filter (where not estaba) from _vex) is distinct from '13 13 103122.45' then
    raise exception 'VEX3: no son las trece medidas (%).', (select count(*) from _vex); end if;
  if exists (select 1 from _vex where chain_seq is null) or exists (select 1 from (select distinct c from _vex) x where public._conta_cadena_rota(x.c) <> 0) then raise exception 'VEX3: la cadena de huellas no cuadra antes de empezar.'; end if;
  if exists (select 1 from public.verifactu_operacion o join _vex d on d.factura = o.invoice_id) then raise exception 'VEX3: alguna ya tiene su operación.'; end if;

  -- Los saldos por cuenta y el resto del libro, para ver al final que no se han movido.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_antes
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (select c from _vex) group by 1, 2) x;
  select md5(string_agg(md5(to_jsonb(v)::text), '' order by v.id)) into v_fuera from public.vat_book_entry v where v.company_id in (select c from _vex) and v.entry_id not in (select asiento from _vex);

  -- El respaldo: la línea de venta de los trece y las huellas desde el primero que cambia (en el que ya estaba en el libro no cambia ningún apunte).
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila, antes) select 'journal_line', l.id::text, to_jsonb(l) from public.journal_line l join _vex d on d.linea = l.id where not d.estaba;
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila, antes)
  select 'journal_entry', j.id::text, jsonb_build_object('prev_hash', j.prev_hash, 'hash', j.hash)
    from public.journal_entry j join (select c, min(chain_seq) s from _vex where not estaba group by c) x on x.c = j.company_id and j.chain_seq >= x.s;
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila, antes) select 'vat_book_entry', v.id::text, to_jsonb(v) from public.vat_book_entry v join _vex d on d.asiento = v.entry_id;

  -- La operación (la que ya estaba en el libro cambia aquí), la línea de venta y su línea del libro.
  perform public._conta_traer_operacion(d.factura, d.op) from _vex d where d.op <> 'E1';
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila) select 'añadido:verifactu_operacion', d.factura::text from _vex d where d.op <> 'E1';
  update public.journal_line l set vat_book = 'issued', tax_rate_id = v_exento, tax_base = d.importe from _vex d where not d.estaba and l.id = d.linea;
  for r in select asiento from _vex where not estaba order by c, chain_seq loop
    if public.conta_vat_book_desde_asiento(r.asiento) <> 1 then raise exception 'VEX3: un asiento no ha dado una línea del libro.'; end if;
  end loop;
  insert into public.conta_respaldo_7methj_emitidas (tabla, fila) select 'añadido:vat_book_entry', v.id::text from public.vat_book_entry v join _vex d on d.asiento = v.entry_id where not d.estaba;

  -- La cadena, desde el primero que cambia hasta el último.
  for e in select c, min(chain_seq) s from _vex where not estaba group by c loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'VEX3: la cadena de huellas no cuadra después.'; end if;
  end loop;

  -- La comprobación.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_despues
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (select c from _vex) group by 1, 2) x;
  if v_despues is distinct from v_antes then raise exception 'VEX3: ha cambiado el saldo de alguna cuenta.'; end if;
  select md5(string_agg(md5(to_jsonb(v)::text), '' order by v.id)) into v_fuera2 from public.vat_book_entry v where v.company_id in (select c from _vex) and v.entry_id not in (select asiento from _vex);
  if v_fuera2 is distinct from v_fuera then raise exception 'VEX3: ha cambiado otra línea del libro.'; end if;
  if exists (select 1 from _vex d left join public.vat_book_entry v on v.entry_id = d.asiento
              where v.id is null or v.tax_base <> d.importe or v.tax_amount <> 0 or v.voided_at is not null or coalesce(v.qualification, v.exempt_cause) is distinct from d.op
                 or (select k.cajas from public.conta_impuesto_303_cajas(v) k) is distinct from (case d.op when 'S2' then array['122'] when 'E5' then array['59'] else '{}'::text[] end)) then
    raise exception 'VEX3: alguna no ha quedado en el libro con su importe y su casilla.'; end if;
  if (select string_agg(x.t, ' ' order by x.t) from (select left(d.c::text, 4) || ':' || d.op || '=' || sum(d.importe) t from _vex d group by d.c, d.op) x)
     is distinct from '7bdb:S2=97196.37 8386:E1=1880.00 981e:S2=9281.01 a84e:E5=13249.49 a84e:S2=866.98' then raise exception 'VEX3: las cifras no son las medidas.'; end if;
  raise notice 'VEX3: trece ventas sin I.V.A. del 4T en el libro con su operación: [122] 107.344,36 €, [59] 13.249,49 € y exenta 1.880,00 €; ningún saldo cambia y la cadena cuadra.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
