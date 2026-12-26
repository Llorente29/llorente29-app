-- supabase/migrations/20261226T1310_d5szpu_soc4_emitidas_1502_1543.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261226_d5szpu_soc4_emitidas_1502_1543_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261226_d5szpu_soc4_emitidas_1502_1543_prueba.sql
-- (Las dos: solo se apaga y se enciende su candado de «inalterable» en esta transacción, como la 20261223T0910.)
--
-- SOC4 · LAS EMITIDAS DE LA 1502 Y LA 1543 QUE EL ALTA DEJÓ A MEDIAS (las dos, dentro desde el 26/12). El programa se arregla en el mismo PR.
--   1 · CUATRO FACTURAS de la 1502 cuyo asiento sí entró y la factura no: sus números son muy largos y acaban igual que los de otra factura, y Sumied las tomó por
--       repetidas (serieQueCabe). Entran, cada una atada a su asiento. Los importes salen de él, y lo pendiente da el saldo del cliente.
--   2 · DOCE EMITIDAS SIN I.V.A. (7 de la 1502 y 5 de la 1543) que en ERP10 están en el libro y aquí no: su línea de venta pasa al libro como exenta, con su importe de
--       base, y su línea del libro la hace la función de siempre. Dos de la 1502 llevan una parte al 21 %: su línea de venta se parte en dos (con I.V.A. y sin él) y se
--       quitan las siete líneas a cero que el alta les puso en la 477. Es justo lo que hace ya el programa arreglado.
--   3 · La cadena de huellas de las dos, vuelta a encadenar desde el primer asiento que cambia. Antes tiene que cuadrar entera, y después también.
-- Ni un asiento, ni una fecha, ni el saldo de una cuenta, ni una cuota de I.V.A. cambia: se comprueba al final. En el 303 no mueve ninguna casilla de I.V.A.
-- PARA, sin tocar nada, si algo no es lo medido el 26/12. Fuera de producción (sin esas empresas) no hace nada. Se puede pasar dos veces.
-- Ni nombres ni N.I.F. aquí (T11).
--
-- autorizo: 20261226T1310_d5szpu_soc4_emitidas_1502_1543.sql (Julio, 24/12 0:30: «ok a lo de sociedades, adelante on ello»; 19/12 17:58: los hilos aplican solos).
-- destruye: update y delete en journal_line, y update en journal_entry (solo la huella), import_run y conta_alta_sociedad, de esas dos sociedades y con su respaldo
-- (conta_respaldo_d5szpu_emitidas). Las facturas solo se añaden. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1310_d5szpu_soc4_emitidas_1502_1543.down.sql

create table if not exists public.conta_respaldo_d5szpu_emitidas (
  tabla text not null, fila text not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, fila));
comment on table public.conta_respaldo_d5szpu_emitidas is
  'SOC4 · Las emitidas de la 1502 y la 1543: cómo estaba, antes de la 20261226T1310, cada apunte y cada huella que cambia, y lo que se añade. Solo para su vuelta atrás.';
alter table public.conta_respaldo_d5szpu_emitidas enable row level security;
revoke all on public.conta_respaldo_d5szpu_emitidas from public, anon, authenticated;

-- 1 · Las cuatro facturas. -------------------------------------------------------------------------------------------------------------
do $$
declare
  c constant uuid := '8119e801-23b1-4962-aaf6-a802824024db';
  v_run constant uuid := 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54';
  v_n integer; v_saldo numeric; v_pend numeric; x record; v_h public.customer_invoice;
begin
  if not exists (select 1 from public.company where id = c) then raise notice 'SOC4: esta base no tiene esa sociedad. No se hace nada.'; return; end if;
  select count(*) into v_n from public.customer_invoice where id::text like '50c40000-0000-4000-8000-00000000010_' and company_id = c;
  if v_n = 4 then raise notice 'SOC4: ya estaba hecho.'; return; end if;
  if v_n <> 0 then raise exception 'SOC4: hay % de las 4.', v_n; end if;
  -- Una de las que sí entraron en esa misma carga: de ella salen quién y cómo.
  select * into v_h from public.customer_invoice where company_id = c and import_run_id = v_run and origin = 'traida' order by issue_date, id limit 1;
  if v_h.id is null then raise exception 'SOC4: no está la carga de la 1502.'; end if;

  for x in
    select t.o, t.numero, t.serie, t.n, t.pendiente, j.id asiento, j.entry_date fecha, l.debit total, l.party_id, p.name nombre, p.tax_id nif,
           (select count(*) from public.journal_line y join public.company_account b on b.id = y.company_account_id where y.entry_id = j.id and b.code ~ '^47' and (y.debit <> 0 or y.credit <> 0)) impuestos
      from (values (1, '2', '092026534236240A001', '6240A-0D65', 1, 0.00), (2, '4', '102026534236240A002', '6240A-00A7', 2, 42.92),
                   (3, '5', '102026534283940A001', '3940A-3348', 1, 55.50), (4, '7', '112026534236240A003', '6240A-CE99', 3, 25.27)) t(o, documento, numero, serie, n, pendiente)
      join public.journal_entry j on j.company_id = c and j.external_series = '1' and j.external_number = t.documento and j.entry_date >= date '2026-10-01' and j.status = 'validado'
      join public.journal_line l on l.entry_id = j.id and l.debit <> 0 and l.concept like t.numero || '-%'
      join public.company_account a on a.id = l.company_account_id and a.code ~ '^43'
      join public.party p on p.id = l.party_id
     order by t.o
  loop
    if x.impuestos <> 0 or exists (select 1 from public.customer_invoice i where i.entry_id = x.asiento or (i.company_id = c and i.number_text = x.numero)) then
      raise exception 'SOC4: la % ya está o no es como se midió.', x.numero;
    end if;
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer,
        base, tax, withholding_amount, total, entry_id, created_by, created_by_name, issued_at, issued_by_name, import_run_id, import_pending, import_repeated)
    values (('50c40000-0000-4000-8000-00000000010' || x.o)::uuid, v_h.account_id, c, 'emitida', 'factura', 'traida', x.serie, 2026, x.n, x.numero, x.fecha, x.party_id,
        jsonb_build_object('nombre', x.nombre, 'nif', x.nif), x.total, 0, 0, x.total, x.asiento, v_h.created_by, v_h.created_by_name, now(), v_h.issued_by_name, v_run, x.pendiente, false);
  end loop;

  select count(*), sum(import_pending) into v_n, v_pend from public.customer_invoice where company_id = c and id::text like '50c40000-0000-4000-8000-00000000010_';
  if v_n <> 4 then raise exception 'SOC4: eran 4 y han entrado %.', v_n; end if;
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.company_id = c and j.status = 'validado' and l.company_account_id = (select y.company_account_id from public.journal_line y join public.company_account a on a.id = y.company_account_id
     where a.code ~ '^43' and y.entry_id = (select i.entry_id from public.customer_invoice i where i.id = '50c40000-0000-4000-8000-000000000101'));
  if v_saldo is distinct from v_pend then raise exception 'SOC4: lo pendiente (%) no da el saldo del cliente (%).', v_pend, v_saldo; end if;

  update public.import_run set counts = counts || '{"facturas_emitidas": 6, "mirar": 0}', detail = detail || jsonb_build_object('mirar', '[]'::jsonb, 'mirar_antes_soc4', detail->'mirar')
   where id = v_run and jsonb_array_length(detail->'mirar') = 4;
  if not found then raise exception 'SOC4: el alta de la 1502 no tiene cuatro avisos.'; end if;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '24'), '{dentro,facturas_fuera}', '[]'), cambiado_en = now()
   where company_id = c and codigo = '1502' and comprobacion->'dentro'->>'facturas' = '20' and comprobacion->'dentro'->>'facturas_erp10' = '24';
  if not found then raise exception 'SOC4: la 1502 no contaba 20 facturas de 24.'; end if;
  raise notice 'SOC4: las 4 emitidas de la 1502, dentro: 24 de 24 facturas, y lo pendiente da el saldo del cliente.';
end $$;

-- 2 y 3 · El libro y la cadena. -----------------------------------------------------------------------------------------------------------
set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_exento uuid; v_n integer; v_seq integer; v_prev text; v_antes text; v_despues text; r record; e record;
begin
  if not exists (select 1 from public.company where id = '8119e801-23b1-4962-aaf6-a802824024db') then raise notice 'SOC4: esta base no tiene esas sociedades. No se hace nada.'; return; end if;
  if exists (select 1 from public.conta_respaldo_d5szpu_emitidas) then raise notice 'SOC4: el libro ya estaba hecho.'; return; end if;
  select id into v_exento from public.tax_rate where is_system and valid_to is null and code = 'exento' and treatment = 'exempt';
  if v_exento is null then raise exception 'SOC4: no está el tipo exento.'; end if;

  -- Los asientos medidos: empresa, documento de ERP10 (serie 1), lo que lleva I.V.A. y lo que no.
  create temp table _d5 on commit drop as
  select t.codigo, t.c, j.id asiento, j.chain_seq, t.con, t.sin, l.id linea, i.id factura
    from (values ('1502', '8119e801-23b1-4962-aaf6-a802824024db'::uuid, '1', 67.86, 4927.11), ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '2', 0, 29.28),
                 ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '3', 0, 4375.65), ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '4', 0, 42.92),
                 ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '5', 0, 55.50), ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '6', 20.00, 4734.74),
                 ('1502', '8119e801-23b1-4962-aaf6-a802824024db', '7', 0, 25.27), ('1543', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e', '3', 0, 550.00),
                 ('1543', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e', '4', 0, 200.00), ('1543', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e', '5', 0, 100.00),
                 ('1543', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e', '6', 0, 550.00), ('1543', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e', '7', 0, 600.00)) t(codigo, c, documento, con, sin)
    join public.journal_entry j on j.company_id = t.c and j.external_series = '1' and j.external_number = t.documento and j.source_type = 'migrated' and j.status = 'validado' and j.entry_date >= date '2026-09-30'
    join public.journal_line l on l.entry_id = j.id and l.position = 1 and l.debit = 0 and l.credit = t.con + t.sin and l.vat_book is null
    join public.company_account a on a.id = l.company_account_id and a.code = '70500000'
    join public.customer_invoice i on i.entry_id = j.id and i.base = t.con + t.sin and i.origin = 'traida'
    left join public.journal_line g on g.entry_id = j.id and g.vat_book = 'issued'
   where (t.con = 0 and g.id is null) or (t.con <> 0 and g.tax_base = t.con);
  if (select count(*) from _d5) <> 12 or (select count(distinct asiento) from _d5) <> 12 or (select sum(sin) from _d5) <> 16190.47 then raise exception 'SOC4: no son las doce medidas (%).', (select count(*) from _d5); end if;
  if exists (select 1 from _d5 where chain_seq is null) or exists (select 1 from (select distinct c from _d5) x where public._conta_cadena_rota(x.c) <> 0) then raise exception 'SOC4: la cadena de huellas no cuadra antes de empezar.'; end if;

  -- Los saldos por cuenta y las cuotas, para ver al final que no se han movido.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_antes
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (select c from _d5) group by 1, 2) x;

  -- El respaldo: los apuntes de los doce asientos y las huellas desde el primero que cambia.
  insert into public.conta_respaldo_d5szpu_emitidas (tabla, fila, antes) select 'journal_line', l.id::text, to_jsonb(l) from public.journal_line l join _d5 d on d.asiento = l.entry_id;
  insert into public.conta_respaldo_d5szpu_emitidas (tabla, fila, antes)
  select 'journal_entry', j.id::text, jsonb_build_object('prev_hash', j.prev_hash, 'hash', j.hash)
    from public.journal_entry j join (select c, min(chain_seq) s from _d5 group by c) x on x.c = j.company_id and j.chain_seq >= x.s;

  -- Las diez enteras.
  update public.journal_line l set vat_book = 'issued', tax_rate_id = v_exento, tax_base = d.sin from _d5 d where d.con = 0 and l.id = d.linea;
  -- Las dos partidas: fuera las líneas a cero de la 477, y la de venta en dos.
  delete from public.journal_line l using _d5 d, public.company_account a
   where d.con <> 0 and l.entry_id = d.asiento and a.id = l.company_account_id and a.code = '47700021' and l.external_zero and l.debit = 0 and l.credit = 0 and l.vat_book is null;
  get diagnostics v_n = row_count;
  if v_n <> 7 then raise exception 'SOC4: eran 7 líneas a cero y son %.', v_n; end if;
  update public.journal_line l set credit = d.con from _d5 d where d.con <> 0 and l.id = d.linea;
  insert into public.journal_line
  select (jsonb_populate_record(l, jsonb_build_object('id', gen_random_uuid(), 'position', 3, 'credit', d.sin, 'vat_book', 'issued', 'tax_rate_id', v_exento, 'tax_base', d.sin))).*
    from _d5 d join public.journal_line l on l.id = d.linea where d.con <> 0;
  insert into public.conta_respaldo_d5szpu_emitidas (tabla, fila)
  select 'añadido:journal_line', l.id::text from public.journal_line l join _d5 d on d.asiento = l.entry_id where d.con <> 0 and l.position = 3;

  -- El libro. En las dos partidas ya estaba la parte al 21 %: se quita y la función de siempre pone las dos.
  insert into public.conta_respaldo_d5szpu_emitidas (tabla, fila, antes) select 'vat_book_entry', v.id::text, to_jsonb(v) from public.vat_book_entry v join _d5 d on d.asiento = v.entry_id;
  if (select count(*) from public.conta_respaldo_d5szpu_emitidas where tabla = 'vat_book_entry') <> 2 then raise exception 'SOC4: en el libro no hay dos de las doce.'; end if;
  delete from public.vat_book_entry v using _d5 d where v.entry_id = d.asiento;
  for r in select asiento from _d5 loop perform public.conta_vat_book_desde_asiento(r.asiento); end loop;
  insert into public.conta_respaldo_d5szpu_emitidas (tabla, fila) select 'añadido:vat_book_entry', v.id::text from public.vat_book_entry v join _d5 d on d.asiento = v.entry_id;

  -- La cadena, desde el primero que cambia hasta el último.
  for e in select c, min(chain_seq) s from _d5 group by c loop
    v_seq := e.s;
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < v_seq order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= v_seq order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'SOC4: la cadena de huellas no cuadra después.'; end if;
  end loop;

  -- La comprobación.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_despues
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (select c from _d5) group by 1, 2) x;
  if v_despues is distinct from v_antes then raise exception 'SOC4: ha cambiado el saldo de alguna cuenta.'; end if;
  if (select count(*) || ' ' || sum(v.tax_base) || ' ' || sum(v.tax_amount) from public.vat_book_entry v join _d5 d on d.asiento = v.entry_id where v.exempt_cause = 'E1') is distinct from '12 16190.47 0.00'
     or (select count(*) || ' ' || sum(v.tax_base) || ' ' || sum(v.tax_amount) from public.vat_book_entry v join _d5 d on d.asiento = v.entry_id where v.qualification = 'S1') is distinct from '2 87.86 18.45' then
    raise exception 'SOC4: el libro no ha quedado con las doce.'; end if;
  if exists (select 1 from _d5 d join public.customer_invoice i on i.id = d.factura where i.base <> (select sum(v.tax_base) from public.vat_book_entry v where v.entry_id = d.asiento)) then raise exception 'SOC4: la base de alguna factura no es la de su libro.'; end if;
  raise notice 'SOC4: doce emitidas sin I.V.A. en el libro (7 de la 1502 y 5 de la 1543), 16.190,47 € de base y 0,00 € de cuota; ningún saldo cambia y la cadena cuadra.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
