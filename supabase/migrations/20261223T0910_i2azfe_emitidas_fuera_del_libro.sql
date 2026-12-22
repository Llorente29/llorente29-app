-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261223_i2azfe_emitidas_fuera_del_libro_prueba.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_i2azfe_emitidas_fuera_del_libro_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_i2azfe_emitidas_fuera_del_libro_prueba.sql
-- (Las tres: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 2918, la A13 y la F01.
-- Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir facturas, asientos y apuntes.)
--
-- supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
--
-- QBO · LAS 394 EMITIDAS QUE NO CUADRABAN CON ERP10 (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11): se leen
-- de la base.
--
-- De dónde salen: al traer 2025 y 2026 en noviembre, las facturas de ERP10 se leyeron por páginas sin orden: unas salieron dos veces y
-- otras ninguna. Los asientos entraron todos y bien; la factura que no se leyó, o cuyo NIF en ERP10 no es el de la ficha del cliente, no
-- casó con su asiento, y su IVA no se marcó para el libro.
--
-- Qué cambia:
--   1 · Los 386 asientos de emitidas (serie 1 de ERP10, 2025 y 2026) sin libro:
--       · 354 con IVA al 21 %: el apunte del 477 pasa al libro de emitidas, con su tipo y su base (la suma de las 70x).
--       · 28 sin IVA: el apunte de la venta (70x) pasa al libro como exento, con su importe de base (la norma de la E8b). Ninguna casilla
--         del 303.
--       · 4 que solo llevan suplidos: no van al libro (no hay operación que declarar); cuentan por su ficha (la 0900).
--       Y su línea del libro, con la función de siempre (conta_vat_book_desde_asiento).
--       Ni el número, ni la fecha, ni las cuentas, ni los importes de ningún asiento cambian: solo las tres marcas de IVA de ese apunte.
--   2 · Sus fichas de factura: 29 ya la tenían; 87 la tenían suelta (mismo número, fecha y total): se enlaza (si está dos veces, una; la
--       otra se queda como estaba); 270 no la tenían: se hace, con los importes de su asiento y, de cliente, el nombre y el NIF de la
--       factura traída más cercana en fecha de la misma cuenta 43x (medido quitando cada una de las que están: 5.689 de 5.689 aciertan);
--       si esa cuenta no tiene ninguna (11), los de la ficha del cliente. El cuadre de esa noche mira el NIF de todas contra ERP10.
--       Las 87 enlazadas conservan el nombre y el NIF que llevan en ERP10 y pasan a la ficha del cliente de su cuenta 43x: 28, de una misma
--       cuenta, estaban en la ficha de Anny de esa persona (con el NIE de antes) y no en la de QBO.
--       Pendiente de cobro: 0. Las 213 cuentas de cliente de estas facturas estaban a cero al 31/10/2026, el día antes del de inicio
--       (se comprueba aquí).
--   3 · 7 facturas con el número de otra: su número, el del concepto de su asiento, que es el de ERP10.
--   4 · La 2026/1/2729: su cliente, el 773, como la dejó Julio en ERP10 el 17/12. Solo la ficha de la factura: las subcuentas de su
--       asiento y de su cobro no se tocan.
--   5 · La cadena de huellas de los asientos, vuelta a encadenar desde el primero que cambia hasta el último, con la función de siempre
--       (journal_huella). Los eslabones y su orden no cambian. Antes tiene que cuadrar entera, y después también.
--
-- LOS TRIMESTRES YA PRESENTADOS. 352 de las 354 con IVA son de 2025 y de los tres primeros trimestres de 2026: el libro de Sumied sube
-- 5.386,74 € de cuota, que ERP10 ya liquidó. Ni ERP10 ni lo presentado cambian. Sumied no tiene ningún 303 presentado de esta empresa; si
-- lo tuviera de alguno de esos trimestres, PARA.
--
-- PARA, sin tocar nada, si los recuentos y las sumas no son los medidos el 22/12, si alguna no cuadra al 21 %, si alguna cuenta de cliente
-- no estaba a cero, si falta una ficha de cliente, si un número bueno ya lo tiene una factura que no es repetida o si la cadena no cuadra.
--
-- destruye: update en customer_invoice, journal_entry y journal_line. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_i2azfe_emitidas) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql

create table if not exists public.conta_respaldo_i2azfe_emitidas (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_i2azfe_emitidas is
  'QBO · las 394 emitidas (22/12): cómo estaba, antes de la 20261223T0910, todo lo que cambia (apuntes, fichas y la cadena desde el primer asiento) y lo que se añade (para quitarlo): para la vuelta atrás.';
alter table public.conta_respaldo_i2azfe_emitidas enable row level security;
revoke all on public.conta_respaldo_i2azfe_emitidas from public, anon, authenticated;

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc     constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_iva21   constant uuid := (select id from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and treatment = 'taxed' and valid_to is null);
  v_exento  constant uuid := (select id from public.tax_rate where code = 'exento' and is_system and rate = 0 and treatment = 'exempt' and valid_to is null);
  v_desde   constant date := '2025-01-01';
  v_antes_inicio constant date := '2026-10-31';
  v_inv     constant uuid := 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8';   -- 2026/1/2729
  v_vieja   constant uuid := '5aba93f6-e2e7-4174-ade5-4a69eda71324';   -- su ficha de antes
  v_nueva   constant uuid := '597f3bf4-51df-4f61-b8ff-250239b478be';   -- la del 773
  v_quien   constant text := 'ERP10 (traída)';
  v_x record; r record; v_cli jsonb; v_seq bigint; v_prev text; v_n int; v_id uuid;
  v_otras_f text; v_otras_e text; v_otras_l text; v_otras_v text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO emitidas · 0910: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_i2azfe_emitidas) then
    raise exception 'QBO emitidas · 0910: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_iva21 is null or v_exento is null then
    raise exception 'QBO emitidas · 0910: no encuentro el IVA general al 21 %% o el exento. No se toca nada.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- LO QUE HAY QUE HACER, medido entero antes de escribir nada. ----------------------------------------------------------
  -- Los asientos: de una emitida traída de ERP10 antes del día de inicio (serie 1, con cliente y sin banco) y sin nada en el libro de IVA.
  create temp table _i2_plan on commit drop as
  with a as (
    select j.id as entry_id, j.entry_date, j.import_run_id, split_part(j.concept, '-', 1) as num, x.*
      from public.journal_entry j
      cross join lateral (
        select count(*) filter (where c.code ~ '^4[34]') as n43, (array_agg(l.company_account_id) filter (where c.code ~ '^4[34]'))[1] as c43,
               count(*) filter (where c.code like '477%') as n477, count(*) filter (where c.code like '70%') as n70,
               count(*) filter (where c.code !~ '^(4[34]|477|70|521|555)') as notras,
               coalesce(sum(l.debit - l.credit) filter (where c.code ~ '^4[34]'), 0) as total,
               coalesce(sum(l.credit - l.debit) filter (where c.code like '70%'), 0) as base,
               coalesce(sum(l.credit - l.debit) filter (where c.code like '477%'), 0) as cuota,
               coalesce(sum(l.credit - l.debit) filter (where c.code ~ '^(521|555)'), 0) as suplidos,
               bool_or(c.code like '57%') as banco, bool_or(l.vat_book is not null) as en_libro
          from public.journal_line l join public.company_account c on c.id = l.company_account_id
         where l.entry_id = j.id) x
     where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.reverses_entry_id is null
       and j.external_series = '1' and j.external_number ~ '^[0-9]{1,9}$' and j.entry_date between v_desde and v_antes_inicio
  )
  select a.entry_id, a.entry_date, a.import_run_id, a.num, a.c43, a.n43, a.n477, a.n70, a.notras, a.total, a.base, a.cuota, a.suplidos,
         extract(year from a.entry_date)::int as ejercicio,
         replace(regexp_replace(a.num, '/[0-9]+$', ''), '/', '') as serie, substring(a.num from '[0-9]+$')::int as numero,
         null::uuid as ficha, null::text as como, null::uuid as party, null::jsonb as cliente, false as de_la_ficha
    from a where (a.n477 > 0 or (a.n43 > 0 and not a.banco)) and not a.en_libro;
  create unique index on _i2_plan (entry_id);

  if exists (select 1 from _i2_plan where num !~ '^([0-9]{4}/)?[0-9]{1,2}/[0-9]{1,6}$' or n43 <> 1 or n477 > 1 or notras > 0 or total = 0
                or round(base + cuota + suplidos, 2) <> total or (n477 = 1 and (n70 = 0 or abs(cuota - round(base * 0.21, 2)) > 0.01))) then
    raise exception 'QBO emitidas · 0910: algún asiento no tiene la forma de una factura (cliente, venta, IVA al 21 %%, suplidos) que se midió. No se toca nada.';
  end if;

  -- Su cliente: el de su cuenta 43x.
  update _i2_plan p set party = k.entity_id::uuid
    from public.company_account_link k
   where k.company_id = v_e and k.entity = 'customer' and k.role = 'principal' and k.company_account_id = p.c43;
  if exists (select 1 from _i2_plan where party is null) then
    raise exception 'QBO emitidas · 0910: una cuenta de cliente no tiene su ficha. No se toca nada.';
  end if;
  -- Su ficha de factura: la que ya tiene, la suelta, o ninguna.
  update _i2_plan p set ficha = i.id, como = 'tenía' from public.customer_invoice i where i.entry_id = p.entry_id;
  update _i2_plan p set como = 'suelta', ficha = (
           select i.id from public.customer_invoice i
            where i.company_id = v_e and i.origin = 'traida' and i.status = 'emitida' and i.entry_id is null and i.import_mark = 'sin_casar'
              and i.number_text = p.num and i.fiscal_year = p.ejercicio and i.issue_date = p.entry_date and i.total = p.total and i.base = p.base and i.tax = p.cuota
            order by i.id limit 1)
   where p.como is null;
  update _i2_plan set como = 'nueva' where ficha is null;
  -- Nombre y NIF de las nuevas: los de la factura traída más cercana en fecha de la misma cuenta (también las sueltas, ya con su asiento).
  update _i2_plan p set cliente = coalesce(
           (select z.customer from (
              select i.customer, i.issue_date, 1 as o, i.id from public.customer_invoice i join public.journal_line l on l.entry_id = i.entry_id
               where i.company_id = v_e and i.origin = 'traida' and l.company_account_id = p.c43
              union all
              select i.customer, i.issue_date, 2, i.id from _i2_plan s join public.customer_invoice i on i.id = s.ficha where s.como = 'suelta' and s.c43 = p.c43) z
             order by abs(z.issue_date - p.entry_date), z.o, z.id limit 1),
           (select jsonb_build_object('nombre', coalesce(f.legal_name, t.name), 'nif', nullif(btrim(t.tax_id), ''))
              from public.party t left join public.customer_fiscal f on f.party_id = t.id where t.id = p.party))
   where p.como = 'nueva';
  update _i2_plan p set de_la_ficha = true
   where p.como = 'nueva' and not exists (select 1 from public.customer_invoice i join public.journal_line l on l.entry_id = i.entry_id
                                           where i.company_id = v_e and i.origin = 'traida' and l.company_account_id = p.c43)
     and not exists (select 1 from _i2_plan s where s.como = 'suelta' and s.c43 = p.c43);
  if exists (select 1 from _i2_plan where como = 'nueva' and coalesce(btrim(cliente->>'nombre'), '') = '') then
    raise exception 'QBO emitidas · 0910: una factura que falta se queda sin nombre de cliente. No se toca nada.';
  end if;

  -- LA GUARDA: lo medido el 22/12. ---------------------------------------------------------------------------------------
  select count(*) as n, count(*) filter (where n477 = 1) as con_iva, count(*) filter (where n477 = 0 and n70 > 0) as exentas,
         count(*) filter (where n477 = 0 and n70 = 0) as suplidos, sum(base) filter (where n477 = 1) as base, sum(cuota) as cuota,
         count(*) filter (where como = 'tenía') as tenia, count(*) filter (where como = 'suelta') as sueltas, count(*) filter (where como = 'nueva') as nuevas,
         count(distinct ficha) filter (where ficha is not null) as fichas, count(*) filter (where de_la_ficha) as nif_de_la_ficha,
         coalesce(sum(cuota) filter (where entry_date < date '2026-10-01'), 0) as cuota_presentados
    into v_x from _i2_plan;
  if v_x.n <> 386 or v_x.con_iva <> 354 or v_x.exentas <> 28 or v_x.suplidos <> 4 or v_x.base <> 25790.61 or v_x.cuota <> 5416.14
     or v_x.cuota_presentados <> 5386.74 or v_x.tenia <> 29 or v_x.sueltas <> 87 or v_x.nuevas <> 270 or v_x.fichas <> 116 or v_x.nif_de_la_ficha <> 11 then
    raise exception 'QBO emitidas · 0910: no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from (select distinct date_trunc('quarter', entry_date)::date d from _i2_plan) q where public.conta_iva_presentado(v_e, q.d) is not null) then
    raise exception 'QBO emitidas · 0910: Sumied tiene presentado el 303 de uno de esos trimestres. No se toca nada.';
  end if;
  if exists (select 1 from (select distinct c43 from _i2_plan where como <> 'tenía') q
              where (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                      where l.company_account_id = q.c43 and j.status = 'validado' and j.entry_date <= v_antes_inicio) <> 0) then
    raise exception 'QBO emitidas · 0910: una cuenta de cliente no estaba a cero el 31/10/2026: su factura podría estar pendiente. No se toca nada.';
  end if;
  if exists (select 1 from _i2_plan p join public.customer_invoice i on i.company_id = v_e and i.series_code = p.serie and i.fiscal_year = p.ejercicio and i.number = p.numero
              where p.como = 'nueva') then
    raise exception 'QBO emitidas · 0910: una de las facturas que faltan ya está en Sumied con ese número. No se toca nada.';
  end if;

  -- Los números: la factura enlazada cuyo número no es el del concepto de su asiento.
  create temp table _i2_num on commit drop as
  select i.id, i.number_text as antes, split_part(j.concept, '-', 1) as num
    from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id
   where i.company_id = v_e and i.origin = 'traida' and j.external_series = '1' and j.source_type = 'migrated' and j.entry_date >= v_desde
     and i.number_text is distinct from split_part(j.concept, '-', 1);
  if (select count(*) from _i2_num) <> 7 or exists (select 1 from _i2_num where num !~ '^([0-9]{4}/)?[0-9]{1,2}/[0-9]{1,6}$')
     or exists (select 1 from _i2_num n join public.customer_invoice i on i.id = n.id where not i.import_repeated or i.pdf_path is not null) then
    raise exception 'QBO emitidas · 0910: las facturas con el número de otra no son las 7 medidas. No se toca nada.';
  end if;
  -- La 2026/1/2729: del cliente de antes al 773, con el nombre y el NIF de su última factura traída.
  select i.customer into v_cli from public.customer_invoice i
   where i.company_id = v_e and i.party_id = v_nueva and i.origin = 'traida' and i.entry_id is not null order by i.issue_date desc, i.id limit 1;
  if not exists (select 1 from public.customer_invoice where id = v_inv and company_id = v_e and origin = 'traida' and number_text = '2026/1/2729'
                    and party_id = v_vieja and total = 60.50 and pdf_path is null)
     or v_cli is null or v_cli->>'nif' is distinct from (select tax_id from public.party where id = v_nueva and account_id = v_acc) then
    raise exception 'QBO emitidas · 0910: la 2026/1/2729 o el cliente 773 no están como se midieron. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO emitidas · 0910: la cadena de huellas de los asientos ya no cuadra antes de empezar. No se toca nada.';
  end if;
  select min(j.chain_seq) into v_seq from public.journal_entry j join _i2_plan p on p.entry_id = j.id where p.n477 + p.n70 > 0;
  if v_seq is null or exists (select 1 from public.journal_entry j join _i2_plan p on p.entry_id = j.id where j.chain_seq is null) then
    raise exception 'QBO emitidas · 0910: un asiento no está en la cadena de huellas. No se toca nada.';
  end if;

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5((to_jsonb(i) - 'updated_at')::text), '' order by i.id), '')) into v_otras_f from public.customer_invoice i
   where i.account_id = v_acc and i.id <> v_inv and i.id not in (select id from _i2_num) and i.id not in (select ficha from _i2_plan where como = 'suelta');
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.company_id = v_e and e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.account_id = v_acc;
  select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.entry_id is not null then array['tax_rate_id', 'tax_base', 'vat_book'] else '{}'::text[] end)::text), '' order by l.id), ''))
    into v_otras_l from public.journal_line l left join _i2_plan p on p.entry_id = l.entry_id where l.company_id = v_e;
  select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) into v_otras_v from public.vat_book_entry v where v.company_id = v_e;

  -- EL RESPALDO. ---------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('tax_rate_id', l.tax_rate_id, 'tax_base', l.tax_base, 'vat_book', l.vat_book)
    from _i2_plan p join public.journal_line l on l.entry_id = p.entry_id join public.company_account c on c.id = l.company_account_id
   where (p.n477 = 1 and c.code like '477%') or (p.n477 = 0 and c.code like '70%');
  insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila, antes)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash)
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;
  insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila, antes)
  select 'customer_invoice', i.id::text, to_jsonb(i) from public.customer_invoice i
   where i.id = v_inv or i.id in (select id from _i2_num) or i.id in (select ficha from _i2_plan where como = 'suelta');

  -- 1 · LOS APUNTES Y EL LIBRO. ------------------------------------------------------------------------------------------
  update public.journal_line l set vat_book = 'issued', tax_rate_id = v_iva21, tax_base = p.base
    from _i2_plan p, public.company_account c
   where p.n477 = 1 and l.entry_id = p.entry_id and c.id = l.company_account_id and c.code like '477%';
  update public.journal_line l set vat_book = 'issued', tax_rate_id = v_exento, tax_base = l.credit - l.debit
    from _i2_plan p, public.company_account c
   where p.n477 = 0 and l.entry_id = p.entry_id and c.id = l.company_account_id and c.code like '70%';
  for r in select entry_id from _i2_plan where n477 + n70 > 0 loop perform public.conta_vat_book_desde_asiento(r.entry_id); end loop;
  insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila)
  select 'añadido:vat_book_entry', v.id::text from public.vat_book_entry v join _i2_plan p on p.entry_id = v.entry_id;

  -- 2 · LAS FICHAS. ------------------------------------------------------------------------------------------------------
  update public.customer_invoice i set entry_id = p.entry_id, party_id = p.party, import_mark = null, import_pending = 0, updated_at = now()
    from _i2_plan p where p.como = 'suelta' and i.id = p.ficha;
  for r in select * from _i2_plan where como = 'nueva' order by entry_date, serie, numero loop
    insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date,
                                         party_id, customer, base, tax, withholding_amount, total, entry_id, created_by_name, issued_at, issued_by_name,
                                         import_run_id, import_mark, import_pending, import_repeated)
    values (v_acc, v_e, 'emitida', 'factura', 'traida', r.serie, r.ejercicio, r.numero, r.num, r.entry_date, r.party, r.cliente, r.base, r.cuota, 0, r.total,
            r.entry_id, v_quien, now(), v_quien, r.import_run_id, null, 0, false)
    returning id into v_id;
    insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila) values ('añadido:customer_invoice', v_id::text);
  end loop;

  -- 3 · LOS NÚMEROS. 4 · LA 2026/1/2729. -----------------------------------------------------------------------------------
  update public.customer_invoice i set number_text = n.num, number = substring(n.num from '[0-9]+$')::int,
         series_code = replace(regexp_replace(n.num, '/[0-9]+$', ''), '/', ''), updated_at = now()
    from _i2_num n where i.id = n.id;
  update public.customer_invoice set party_id = v_nueva, customer = v_cli, updated_at = now() where id = v_inv;
  -- Su historial.
  perform public._conta_venta_evento(n.id, 'modificada', format('Número corregido: %s en vez de %s, como en ERP10.', n.num, n.antes),
                                     jsonb_build_object('tanda', '20261223T0910', 'antes', n.antes, 'despues', n.num), v_quien) from _i2_num n;
  perform public._conta_venta_evento(v_inv, 'cliente_cambiado', 'Cliente cambiado al 773, como en ERP10 (Julio, 17/12).',
                                     jsonb_build_object('tanda', '20261223T0910', 'antes', v_vieja, 'despues', v_nueva), v_quien);
  insert into public.conta_respaldo_i2azfe_emitidas (tabla, fila)
  select 'añadido:customer_invoice_event', h.id::text from public.customer_invoice_event h
   where h.company_id = v_e and h.detail->>'tanda' = '20261223T0910' and (h.invoice_id = v_inv or h.invoice_id in (select id from _i2_num));

  -- 5 · LA CADENA, desde el primero que cambia hasta el último, con la función de siempre. -----------------------------------
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _i2_plan p
    join public.customer_invoice i on i.entry_id = p.entry_id and i.company_id = v_e and i.number_text = p.num and i.base = p.base and i.tax = p.cuota and i.total = p.total
   where p.como = 'tenía' or i.import_pending = 0;
  if v_n <> 386 then raise exception 'QBO emitidas · 0910 · comprobación: % de 386 asientos con su factura igual que él. No se cambia nada.', v_n; end if;
  if (select count(*) from public.vat_book_entry v join _i2_plan p on p.entry_id = v.entry_id) <> 382
     or (select sum(v.tax_base) from public.vat_book_entry v join _i2_plan p on p.entry_id = v.entry_id where v.tax_rate = 21 and v.qualification = 'S1') <> 25790.61
     or (select sum(v.tax_amount) from public.vat_book_entry v join _i2_plan p on p.entry_id = v.entry_id) <> 5416.14
     or (select count(*) from public.vat_book_entry v join _i2_plan p on p.entry_id = v.entry_id where v.exempt_cause = 'E1' and v.tax_amount = 0) <> 28 then
    raise exception 'QBO emitidas · 0910 · comprobación: el libro de emitidas no ha quedado con las 382 y sus importes. No se cambia nada.';
  end if;
  if exists (select 1 from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id
              where i.company_id = v_e and i.origin = 'traida' and j.external_series = '1' and j.source_type = 'migrated' and j.entry_date >= v_desde
                and i.number_text is distinct from split_part(j.concept, '-', 1))
     or not exists (select 1 from public.customer_invoice where id = v_inv and party_id = v_nueva and customer = v_cli) then
    raise exception 'QBO emitidas · 0910 · comprobación: los números o el cliente de la 2026/1/2729 no han quedado bien. No se cambia nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO emitidas · 0910 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  -- El cuadre de cada noche ya no ve ninguna fuera del libro, y las ve a todas.
  select count(*) filter (where (x->>'fueraDelLibro')::boolean) as fuera, count(*) filter (where x->>'facturaId' in (select i.id::text from public.customer_invoice i join _i2_plan p on p.entry_id = i.entry_id)) as dentro
    into v_x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(v_e, v_desde, v_antes_inicio)) x;
  if v_x.dentro <> 386 or exists (
       select 1 from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(v_e, v_desde, v_antes_inicio)) x join public.journal_entry j
           on j.company_id = v_e and j.external_series = x->>'serie' and j.external_number = x->>'documento' and extract(year from j.entry_date) = (x->>'ejercicio')::int
         join _i2_plan p on p.entry_id = j.id where (x->>'fueraDelLibro')::boolean) then
    raise exception 'QBO emitidas · 0910 · comprobación: el cuadre de cada noche ve % de 386. No se cambia nada.', v_x.dentro;
  end if;
  if (select md5(coalesce(string_agg(md5((to_jsonb(i) - 'updated_at')::text), '' order by i.id), '')) from public.customer_invoice i
       where i.account_id = v_acc and i.id <> v_inv and i.id not in (select id from _i2_num) and i.id not in (select ficha from _i2_plan where como = 'suelta')
         and i.id::text not in (select fila from public.conta_respaldo_i2azfe_emitidas where tabla = 'añadido:customer_invoice')) <> v_otras_f
     or (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.company_id = v_e and e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
           from public.journal_entry e where e.account_id = v_acc) <> v_otras_e
     or (select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.entry_id is not null then array['tax_rate_id', 'tax_base', 'vat_book'] else '{}'::text[] end)::text), '' order by l.id), ''))
           from public.journal_line l left join _i2_plan p on p.entry_id = l.entry_id where l.company_id = v_e) <> v_otras_l
     or (select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) from public.vat_book_entry v
          where v.company_id = v_e and v.id::text not in (select fila from public.conta_respaldo_i2azfe_emitidas where tabla = 'añadido:vat_book_entry')) <> v_otras_v then
    raise exception 'QBO emitidas · 0910 · comprobación: se ha movido algo que no es de estas facturas. No se cambia nada.';
  end if;

  raise notice 'QBO emitidas · 0910: 386 asientos con su factura (29 ya la tenían, 87 enlazadas, 270 nuevas); 382 al libro de emitidas (354 con IVA: % de base y % de cuota; 28 exentas) y 4 de solo suplidos; 7 números y la 2026/1/2729; % asientos vueltos a encadenar desde el %.',
    25790.61, 5416.14, (select count(*) from public.conta_respaldo_i2azfe_emitidas where tabla = 'journal_entry'), v_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
