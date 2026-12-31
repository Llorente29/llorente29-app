-- supabase/migrations/20261231T0740_7methj_vex4_partes_sin_iva_4t.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261231_7methj_vex4_partes_sin_iva_4t_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261231_7methj_vex4_partes_sin_iva_4t_prueba.sql
-- (Las dos: solo se apaga y se enciende su candado de «inalterable» en esta transacción, como la 20261229T1010.)
--
-- VEX4 · LO QUE QUEDABA DE LAS VENTAS SIN I.V.A. DEL 4T DE 2026, en tres sociedades traídas de ERP10 (la 955, la 1489 y la 677). Lo sacó el cuadre de las noches del 29 y del 30/12.
--   1 · UNA de la 955 (680,35 €) que está en el libro como exenta, sin casilla, y que en ERP10 es inversión del sujeto pasivo: a la [122] (Julio, 29/12).
--   2 · TRES facturas con una parte con I.V.A. y otra sin él, de las que la parte sin I.V.A. no está en el libro: una de la 1489 (414,00 €) y dos de la 677 (−815,70 y −317,34 €, que
--       restan). En ERP10 son de tipo corriente (leído el 31/12): exentas, sin casilla. Su línea de venta se parte en dos, sin que la cuenta sume otra cosa, y la parte sin I.V.A. va al
--       libro, como en la 20261226T1310; se va la línea a cero que el alta dejó en la 477 en su lugar. La parte al 21 %, que ya estaba en el libro, no se toca.
--   3 · La cadena de huellas de la 1489 y la 677, vuelta a encadenar desde el primer asiento que cambia. Antes tiene que cuadrar entera, y después también.
-- Ni un asiento, ni una fecha, ni el saldo de una cuenta, ni una cuota de I.V.A. cambia: se comprueba al final. Todo es del 01/10/2026 en adelante: nada presentado.
-- PARA, sin tocar nada, si algo no es lo medido el 31/12. Fuera de producción (sin esas empresas) no hace nada. Se puede pasar dos veces.
-- Ni nombres ni N.I.F. aquí (T11).
--
-- autorizo: 20261231T0740_7methj_vex4_partes_sin_iva_4t.sql (Julio, 29/12: «La 122, como está en Cegid»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en journal_line, vat_book_entry y journal_entry (de esta, solo la huella) y delete de tres líneas a cero de journal_line, de esas tres sociedades y con su
-- respaldo (conta_respaldo_7methj_partes). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0740_7methj_vex4_partes_sin_iva_4t.down.sql

create table if not exists public.conta_respaldo_7methj_partes (
  tabla text not null, fila text not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, fila));
comment on table public.conta_respaldo_7methj_partes is
  'VEX4 · Las partes sin I.V.A. del 4T de 2026 de tres sociedades: cómo estaba, antes de la 20261231T0740, cada apunte y cada huella que cambia, y lo que se añade. Solo para su vuelta atrás.';
alter table public.conta_respaldo_7methj_partes enable row level security;
revoke all on public.conta_respaldo_7methj_partes from public, anon, authenticated;

set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_exento uuid; v_prev text; v_antes text; v_despues text; v_fuera text; v_fuera2 text; v_n int; r record; e record;
  k955 constant uuid := 'a84e17f9-8d06-4ef8-a54e-f8e73bc71c24'; k1489 constant uuid := '838663cb-56a1-4373-a377-100eda2084bb'; k677 constant uuid := '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08';
begin
  if not exists (select 1 from public.company where id = k677) then raise notice 'VEX4: esta base no tiene esas sociedades. No se hace nada.'; return; end if;
  if exists (select 1 from public.conta_respaldo_7methj_partes) then raise notice 'VEX4: ya estaba hecho.'; return; end if;
  select id into v_exento from public.tax_rate where is_system and valid_to is null and code = 'exento' and treatment = 'exempt';
  if v_exento is null then raise exception 'VEX4: no está el tipo exento.'; end if;

  -- 1 · La de la 955, que ya está en el libro. Las otras tres, con su línea de venta, su línea a cero y su línea del libro al 21 %.
  create temp table _una on commit drop as
  select j.id asiento, i.id factura, v.id libro, v.tax_base importe
    from public.journal_entry j join public.customer_invoice i on i.entry_id = j.id and i.origin = 'traida' and i.base = 680.35 and i.tax = 0
    join public.vat_book_entry v on v.entry_id = j.id and v.book = 'issued' and v.exempt_cause = 'E1' and v.qualification is null and v.tax_base = 680.35 and v.voided_at is null
   where j.company_id = k955 and j.external_series = '1' and j.external_number = '166' and j.entry_date = date '2026-10-05' and j.source_type = 'migrated' and j.status = 'validado'
     and (select count(*) from public.vat_book_entry y where y.entry_id = j.id) = 1;
  if (select count(*) from _una) <> 1 then raise exception 'VEX4: la de la 955 no está como se midió.'; end if;
  create temp table _parte on commit drop as
  select t.c, t.con, t.sin, j.id asiento, j.chain_seq, l.id linea, z.id cero, v.id libro, gen_random_uuid() nueva, i.id factura
    from (values (k1489, '223', date '2026-10-20', '70000000', 1352.07, 414.00, 283.93), (k677, '62', '2026-10-31', '70500000', 12452.77, -815.70, 2615.08), (k677, '73', '2026-11-30', '70500000', 14520.44, -317.34, 3049.29))
         t(c, documento, dia, cuenta, con, sin, cuota)
    join public.journal_entry j on j.company_id = t.c and j.external_series = '1' and j.external_number = t.documento and j.entry_date = t.dia and j.source_type = 'migrated' and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id and l.position = 1 and l.debit = 0 and l.credit = t.con + t.sin and l.vat_book is null
    join public.company_account a on a.id = l.company_account_id and a.code = t.cuenta
    join public.journal_line z on z.entry_id = j.id and z.position = 3 and z.external_zero and z.debit = 0 and z.credit = 0 and z.vat_book is null
    join public.company_account b on b.id = z.company_account_id and b.code = '47700021'
    join public.journal_line g on g.entry_id = j.id and g.position = 2 and g.vat_book = 'issued' and g.tax_base = t.con and g.credit = t.cuota
    join public.vat_book_entry v on v.line_id = g.id and v.qualification = 'S1' and v.tax_base = t.con and v.tax_amount = t.cuota and v.withholding_amount is null and v.voided_at is null
    join public.customer_invoice i on i.entry_id = j.id and i.base = t.con + t.sin and i.tax = t.cuota and i.origin = 'traida'
   where (select count(*) from public.vat_book_entry y where y.entry_id = j.id) = 1 and (select count(*) from public.journal_line y where y.entry_id = j.id) = 4;
  if (select count(*) || ' ' || count(distinct asiento) || ' ' || sum(sin) from _parte) is distinct from '3 3 -719.04' then raise exception 'VEX4: no son las tres medidas (%).', (select count(*) from _parte); end if;
  if exists (select 1 from _parte where chain_seq is null) or public._conta_cadena_rota(k1489) <> 0 or public._conta_cadena_rota(k677) <> 0 then raise exception 'VEX4: la cadena de huellas no cuadra antes de empezar.'; end if;
  if exists (select 1 from public.verifactu_operacion o where o.invoice_id in (select factura from _una union all select factura from _parte)) then raise exception 'VEX4: alguna ya tiene su operación.'; end if;

  -- Los saldos por cuenta y el resto del libro, para ver al final que no se han movido.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_antes
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (k955, k1489, k677) group by 1, 2) x;
  select md5(string_agg(md5(to_jsonb(v)::text), '' order by v.id)) into v_fuera from public.vat_book_entry v where v.company_id in (k955, k1489, k677) and v.id not in (select libro from _una);

  -- El respaldo.
  insert into public.conta_respaldo_7methj_partes (tabla, fila, antes) select 'vat_book_entry', v.id::text, to_jsonb(v) from public.vat_book_entry v join _una u on u.libro = v.id;
  insert into public.conta_respaldo_7methj_partes (tabla, fila) select 'añadido:verifactu_operacion', factura::text from _una;
  insert into public.conta_respaldo_7methj_partes (tabla, fila, antes) select 'journal_line', l.id::text, to_jsonb(l) from public.journal_line l join _parte p on l.id in (p.linea, p.cero);
  insert into public.conta_respaldo_7methj_partes (tabla, fila) select 'añadido:journal_line', nueva::text from _parte;
  insert into public.conta_respaldo_7methj_partes (tabla, fila, antes)
  select 'journal_entry', j.id::text, jsonb_build_object('prev_hash', j.prev_hash, 'hash', j.hash)
    from public.journal_entry j join (select c, min(chain_seq) s from _parte group by c) x on x.c = j.company_id and j.chain_seq >= x.s;

  -- La operación de la 955 (ella misma cambia su línea del libro; sus apuntes, no).
  perform public._conta_traer_operacion(u.factura, 'S2') from _una u;
  -- Las tres partidas: fuera la línea a cero, la de venta en dos y su parte sin I.V.A. al libro, con lo demás igual que la línea del 21 % de esa factura.
  delete from public.journal_line l using _parte p where l.id = p.cero;
  get diagnostics v_n = row_count;
  if v_n <> 3 then raise exception 'VEX4: eran 3 líneas a cero y son %.', v_n; end if;
  update public.journal_line l set credit = p.con from _parte p where l.id = p.linea;
  insert into public.journal_line
  select (jsonb_populate_record(l, jsonb_build_object('id', p.nueva, 'position', 3, 'credit', p.sin, 'vat_book', 'issued', 'tax_rate_id', v_exento, 'tax_base', p.sin))).* from _parte p join public.journal_line l on l.id = p.linea;
  insert into public.vat_book_entry
  select (jsonb_populate_record(v, jsonb_build_object('id', gen_random_uuid(), 'line_id', p.nueva, 'qualification', null, 'exempt_cause', 'E1', 'tax_base', p.sin, 'tax_rate', 0, 'tax_amount', 0, 'surcharge_rate', null,
           'total', p.sin, 'created_at', now(), 'updated_at', now()))).* from _parte p join public.vat_book_entry v on v.id = p.libro;
  insert into public.conta_respaldo_7methj_partes (tabla, fila) select 'añadido:vat_book_entry', v.id::text from public.vat_book_entry v join _parte p on p.nueva = v.line_id;

  -- La cadena, desde el primero que cambia hasta el último.
  for e in select c, min(chain_seq) s from _parte group by c loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'VEX4: la cadena de huellas no cuadra después.'; end if;
  end loop;

  -- La comprobación.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_despues
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) d from public.journal_line l where l.company_id in (k955, k1489, k677) group by 1, 2) x;
  if v_despues is distinct from v_antes then raise exception 'VEX4: ha cambiado el saldo de alguna cuenta.'; end if;
  select md5(string_agg(md5(to_jsonb(v)::text), '' order by v.id)) into v_fuera2 from public.vat_book_entry v
   where v.company_id in (k955, k1489, k677) and v.id not in (select libro from _una) and (v.line_id is null or v.line_id not in (select nueva from _parte));
  if v_fuera2 is distinct from v_fuera then raise exception 'VEX4: ha cambiado otra línea del libro.'; end if;
  if (select concat_ws(' ', v.qualification, v.exempt_cause, v.tax_base, v.tax_amount, (select array_to_string(k.cajas, ',') from public.conta_impuesto_303_cajas(v) k)) from public.vat_book_entry v join _una u on u.libro = v.id)
     is distinct from 'S2 680.35 0.00 122' then raise exception 'VEX4: la de la 955 no ha quedado en la 122.'; end if;
  if (select string_agg(concat_ws(' ', v.exempt_cause, v.tax_base, v.tax_amount, v.total, (select array_to_string(k.cajas, ',') from public.conta_impuesto_303_cajas(v) k)), ' | ' order by v.tax_base)
        from public.vat_book_entry v join _parte p on p.nueva = v.line_id where v.entry_id = p.asiento and v.qualification is null and v.voided_at is null)
     is distinct from 'E1 -815.70 0.00 -815.70  | E1 -317.34 0.00 -317.34  | E1 414.00 0.00 414.00 ' then raise exception 'VEX4: las tres partes no han quedado en el libro, exentas y sin casilla.'; end if;
  -- Cada factura suma en el libro su base entera.
  if exists (select 1 from public.customer_invoice i where i.id in (select factura from _una union all select factura from _parte)
              and (i.base, i.tax) is distinct from (select (sum(v.tax_base), sum(v.tax_amount)) from public.vat_book_entry v where v.entry_id = i.entry_id)) then raise exception 'VEX4: una factura no suma en el libro su base.'; end if;
  raise notice 'VEX4: la de la 955, a la [122] (680,35 €); tres partes sin I.V.A. en el libro (414,00, −815,70 y −317,34 €); ningún saldo cambia y la cadena cuadra.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
