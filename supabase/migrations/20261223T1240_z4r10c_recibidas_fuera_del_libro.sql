-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261223_z4r10c_recibidas_fuera_del_libro_prueba.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_z4r10c_recibidas_fuera_del_libro_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_z4r10c_recibidas_fuera_del_libro_prueba.sql
-- (En las dos del diario solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 20261223T0910.
-- Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir asientos y apuntes.)
--
-- supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
--
-- QBO · LAS 91 COMPRAS DE 2025 Y 2026 QUE NO ESTÁN COMO EN ERP10 (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí
-- (T11): se leen de la base. Es la hermana de la 20261223T0910 (emitidas).
--
-- De dónde salen: al traer 2025 y 2026 en noviembre, los asientos entraron todos y bien; la factura con otra fecha que su asiento, o con el
-- proveedor repetido, no casó con él, y su IVA no se marcó para el libro. Faltan en el libro de recibidas y en el 347.
--
-- Qué cambia:
--   1 · 79 asientos de recibida (serie 2 de ERP10) con IVA: su apunte del 472 (o los suyos: 19 llevan varios) pasa al libro de recibidas, con
--       su tipo y su base (la del tramo de su factura en ERP10). Los 32 de proveedores de fuera que autoliquidan (472 y 477 por lo mismo) van
--       como inversión del sujeto pasivo: el 303 los suma a los dos lados. Los otros 12 no llevan IVA y no van al libro, como los demás de
--       ERP10 sin IVA: cuentan por su ficha.
--       Y su línea del libro, con la función de siempre (conta_vat_book_desde_asiento).
--       Ni el número, ni la fecha, ni las cuentas, ni los importes de ningún asiento cambian: solo las marcas de IVA de ese apunte.
--   2 · Sus fichas: 11 ya la tenían; 71 la tenían suelta (mismo número y total): se enlaza y pasa a la ficha del proveedor de su cuenta 40x
--       (22 estaban en una repetida del mismo proveedor); 4 la tenían puesta en otro asiento (3 en el de su pago; 1 en el de otra factura
--       del mismo importe, que recibe la suya, suelta): pasa al suyo; y 5 no la tenían: se hace, con los importes de su asiento, pagada (su
--       cuenta 40x ya no debía nada de ella el 31/10/2026: se comprueba aquí).
--       Lo pendiente y el estado de las que ya estaban no se tocan (los lleva la 20261223T1100; esta vale antes o después de aquella).
--   3 · La cadena de huellas de los asientos, vuelta a encadenar desde el primero que cambia hasta el último, con la función de siempre.
--
-- LOS TRIMESTRES YA PRESENTADOS. El libro sube 6.990,70 € de cuota soportada, de los que 3.219,04 € son de autoliquidadas (también
-- devengados): 3.771,66 € más de IVA a deducir, 3.697,36 € de trimestres que ERP10 ya presentó y dedujo. Ni ERP10 ni lo presentado cambian.
-- Sumied no tiene ningún 303 presentado de esta empresa; si lo tuviera de alguno de esos trimestres, PARA.
--
-- El asiento 2/390 de 2026 no entra: en ERP10 ya está borrado (era otra vez el 2/306).
--
-- PARA, sin tocar nada, si los recuentos y las sumas no son los medidos el 22/12, si un apunte de IVA no casa con el tramo de su factura, si
-- una cuenta no tiene su proveedor o si la cadena no cuadra.
--
-- destruye: update en supplier_invoice, journal_entry y journal_line. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_z4r10c_recibidas) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1240_z4r10c_recibidas_fuera_del_libro.down.sql

create table if not exists public.conta_respaldo_z4r10c_recibidas (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_z4r10c_recibidas is
  'QBO · las 91 compras (22/12): cómo estaba, antes de la 20261223T1240, todo lo que cambia (apuntes, fichas y la cadena desde el primer asiento) y lo que se añade (para quitarlo): para la vuelta atrás.';
alter table public.conta_respaldo_z4r10c_recibidas enable row level security;
revoke all on public.conta_respaldo_z4r10c_recibidas from public, anon, authenticated;

-- Los candados de lo que trae solo de ERP10 (ESP6), en su orden y antes de cerrar las tablas: que no entre un asiento a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc     constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_isp     constant uuid := (select id from public.tax_rate where code = 'isp' and is_system and rate = 21 and treatment = 'reverse_charge' and valid_to is null);
  v_desde   constant date := '2025-01-01';
  v_antes_inicio constant date := '2026-10-31';
  v_quien   constant text := 'ERP10 (traída)';
  v_x record; r record; v_seq bigint; v_prev text; v_n int; v_id uuid;
  v_otras_f text; v_otras_e text; v_otras_l text; v_otras_v text; v_otras_t text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO recibidas · 1240: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_z4r10c_recibidas) then
    raise exception 'QBO recibidas · 1240: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_isp is null then
    raise exception 'QBO recibidas · 1240: no encuentro el tipo de inversión del sujeto pasivo. No se toca nada.';
  end if;

  -- LO QUE HAY QUE HACER, medido entero antes de escribir nada. ----------------------------------------------------------
  -- Los asientos de una recibida traída de ERP10 antes del día de inicio (serie 2, con proveedor y sin banco) sin su factura, o con IVA y
  -- fuera del libro.
  create temp table _z4_plan on commit drop as
  with a as (
    select j.id as entry_id, j.entry_date, j.concept, j.import_run_id, x.*
      from public.journal_entry j
      cross join lateral (
        select count(*) filter (where c.code ~ '^4[01]') as n40, (array_agg(l.company_account_id) filter (where c.code ~ '^4[01]'))[1] as c40,
               count(*) filter (where c.code like '472%' and l.debit <> l.credit) as n472,
               count(*) filter (where c.code !~ '^(4[01]|47[27]|2|6)') as notras,
               coalesce(sum(l.credit - l.debit) filter (where c.code ~ '^4[01]'), 0) as total,
               coalesce(sum(l.debit - l.credit) filter (where c.code ~ '^[26]'), 0) as base,
               coalesce(sum(l.debit - l.credit) filter (where c.code like '472%'), 0) as cuota,
               coalesce(sum(l.credit - l.debit) filter (where c.code like '477%'), 0) as autoliquidado,
               bool_or(c.code like '57%') as banco, bool_or(l.vat_book is not null) as en_libro
          from public.journal_line l join public.company_account c on c.id = l.company_account_id
         where l.entry_id = j.id) x
     where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.reverses_entry_id is null
       and j.external_series = '2' and j.entry_date between v_desde and v_antes_inicio
       and not (j.external_number = '390' and extract(year from j.entry_date) = 2026)   -- borrado en ERP10: era otra vez el 2/306
  )
  select a.*, split_part(a.concept, '-', 1) as num, i.id as ficha, case when i.id is not null then 'tenía' end as como, null::uuid as proveedor
    from a left join public.supplier_invoice i on i.journal_entry_id = a.entry_id
   where a.n40 > 0 and not a.banco and (i.id is null or (a.n472 > 0 and not a.en_libro));
  create unique index on _z4_plan (entry_id);

  if exists (select 1 from _z4_plan where n40 <> 1 or notras > 0 or total <= 0 or en_libro or autoliquidado not in (0, cuota)
                or total <> base + cuota - autoliquidado) then
    raise exception 'QBO recibidas · 1240: algún asiento no tiene la forma de una factura (proveedor, gasto, IVA) que se midió. No se toca nada.';
  end if;
  -- Su proveedor: el de su cuenta 40x.
  update _z4_plan p set proveedor = k.entity_id::uuid
    from public.company_account_link k
   where k.company_id = v_e and k.entity = 'supplier' and k.role = 'principal' and k.company_account_id = p.c40;
  if exists (select 1 from _z4_plan where proveedor is null) then
    raise exception 'QBO recibidas · 1240: una cuenta de proveedor no tiene su ficha. No se toca nada.';
  end if;

  -- Su factura: la que ya tiene; la suelta con su número (el principio del concepto) y su total; la que está en otro asiento que no es el
  -- suyo (el de su pago, o el de otra factura); o ninguna.
  create temp table _z4_casa on commit drop as
  select p.entry_id, i.id as ficha, i.journal_entry_id as de, i.journal_entry_id is null as suelta
    from _z4_plan p
    join public.supplier_invoice i on i.company_id = v_e and i.source = 'traida' and i.grand_total = p.total and i.discarded_at is null
                                  and coalesce(i.invoice_number, '') <> '' and starts_with(p.concept, i.invoice_number || '-')
    left join public.journal_entry o on o.id = i.journal_entry_id
   where p.como is null and abs(i.invoice_date - p.entry_date) < 200
     and case when i.journal_entry_id is null then i.import_mark = 'sin_casar'
              else i.supplier_id = p.proveedor and (o.external_series <> '2' or not starts_with(o.concept, i.invoice_number || '-')) end;
  if exists (select 1 from _z4_casa group by ficha having count(*) > 1) or exists (select 1 from _z4_casa where suelta group by entry_id having count(*) > 1)
     or exists (select 1 from _z4_casa c where not suelta group by entry_id having count(*) > 1) then
    raise exception 'QBO recibidas · 1240: una factura casa con dos asientos, o un asiento con dos facturas. No se toca nada.';
  end if;
  update _z4_plan p set ficha = c.ficha, como = 'suelta' from _z4_casa c where c.entry_id = p.entry_id and c.suelta;
  update _z4_plan p set ficha = c.ficha, como = 'movida' from _z4_casa c where c.entry_id = p.entry_id and not c.suelta and p.como is null;
  update _z4_plan set como = 'nueva' where como is null;
  -- El asiento de recibida que pierde la que no era suya recibe la suya, suelta: ya estaba en el libro, solo cambia su factura.
  create temp table _z4_hueco on commit drop as
  select o.id as entry_id, (select i.id from public.supplier_invoice i
                             where i.company_id = v_e and i.source = 'traida' and i.journal_entry_id is null and i.import_mark = 'sin_casar'
                               and i.supplier_id = p.proveedor and i.grand_total = p.total and starts_with(o.concept, i.invoice_number || '-')) as ficha
    from _z4_plan p join _z4_casa c on c.entry_id = p.entry_id and c.ficha = p.ficha join public.journal_entry o on o.id = c.de
   where p.como = 'movida' and o.external_series = '2';

  -- Los apuntes de IVA, cada uno con el tramo de su factura que lleva su cuota; en una nueva (un solo apunte), su gasto entero.
  create temp table _z4_iva on commit drop as
  with l as (
    select l.id as line_id, p.entry_id, p.ficha, p.como, p.base as gasto, p.autoliquidado <> 0 as autoliquidada, l.debit - l.credit as cuota,
           row_number() over (partition by p.entry_id, l.debit - l.credit order by l.position) as k
      from _z4_plan p join public.journal_line l on l.entry_id = p.entry_id join public.company_account c on c.id = l.company_account_id
     where c.code like '472%' and l.debit <> l.credit
  ), t as (
    select x.supplier_invoice_id as ficha, x.vat_pct, x.base, x.vat_amount, row_number() over (partition by x.supplier_invoice_id, x.vat_amount order by x.import_position, x.id) as k
      from public.supplier_invoice_tax x where x.supplier_invoice_id in (select p.ficha from _z4_plan p) and x.vat_amount <> 0
  )
  select l.line_id, l.entry_id, l.cuota, l.autoliquidada, coalesce(t.base, l.gasto) as base, coalesce(t.vat_pct, 21) as pct, l.como = 'nueva' or t.ficha is not null as casa,
         case when l.autoliquidada then v_isp
              else (select r2.id from public.tax_rate r2 where r2.is_system and r2.treatment = 'taxed' and r2.valid_to is null and r2.rate = coalesce(t.vat_pct, 21)
                       and r2.code in ('iva_general', 'iva_reducido', 'iva_superreducido')) end as tax_rate_id
    from l left join t on l.como <> 'nueva' and t.ficha = l.ficha and t.vat_amount = l.cuota and t.k = l.k;
  if exists (select 1 from _z4_iva where not casa or tax_rate_id is null or (autoliquidada and pct <> 21) or abs(cuota - round(base * pct / 100, 2)) > 0.03 or sign(base) <> sign(cuota)) then
    raise exception 'QBO recibidas · 1240: un apunte de IVA no casa con el tramo de su factura: %. No se toca nada.',
      (select jsonb_agg(to_jsonb(i)) from _z4_iva i where not casa or tax_rate_id is null or (autoliquidada and pct <> 21) or abs(cuota - round(base * pct / 100, 2)) > 0.03 or sign(base) <> sign(cuota));
  end if;

  -- LA GUARDA: lo medido el 22/12. ---------------------------------------------------------------------------------------
  select count(*) as n, count(*) filter (where entry_date < date '2026-01-01') as de_2025, count(*) filter (where n472 > 0) as con_iva, count(*) filter (where autoliquidado <> 0) as autoliquidadas,
         sum(cuota) as cuota, sum(autoliquidado) as autoliquidado, sum(cuota - autoliquidado) filter (where entry_date < date '2026-10-01') as neto_presentados,
         count(*) filter (where como = 'tenía') as tenia, count(*) filter (where como = 'suelta') as sueltas, count(*) filter (where como = 'movida') as movidas,
         count(*) filter (where como = 'nueva') as nuevas, (select count(*) from _z4_iva) as apuntes,
         (select count(*) from _z4_hueco where ficha is not null) as huecos, (select count(*) from _z4_hueco) as huecos_todos
    into v_x from _z4_plan;
  if v_x.n <> 91 or v_x.de_2025 <> 44 or v_x.con_iva <> 79 or v_x.autoliquidadas <> 32 or v_x.cuota <> 6990.70 or v_x.autoliquidado <> 3219.04 or v_x.neto_presentados <> 3697.36
     or v_x.tenia <> 11 or v_x.sueltas <> 71 or v_x.movidas <> 4 or v_x.nuevas <> 5 or v_x.huecos <> 1 or v_x.huecos_todos <> 1 or v_x.apuntes <> 105 then
    raise exception 'QBO recibidas · 1240: no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from _z4_plan p join public.supplier_invoice i on i.id = p.ficha
              where i.status not in ('aprobada', 'pagada') or i.withholding_amount is not null
                 or round(i.grand_total, 2) <> p.total or round(i.tax_base_total, 2) <> p.base or round(i.tax_total, 2) <> p.cuota) then
    raise exception 'QBO recibidas · 1240: una factura no tiene los importes de su asiento. No se toca nada.';
  end if;
  if exists (select 1 from (select distinct date_trunc('quarter', entry_date)::date d from _z4_plan) q where public.conta_iva_presentado(v_e, q.d) is not null) then
    raise exception 'QBO recibidas · 1240: Sumied tiene presentado el 303 de uno de esos trimestres. No se toca nada.';
  end if;
  -- Las nuevas, pagadas: lo que su cuenta debía el 31/10/2026 es de facturas posteriores.
  if exists (select 1 from _z4_plan p
              where p.como = 'nueva'
                and (select coalesce(sum(l.credit - l.debit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                      where l.company_account_id = p.c40 and j.status = 'validado' and j.entry_date <= v_antes_inicio)
                  > (select coalesce(sum(l.credit - l.debit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                      where l.company_account_id = p.c40 and j.status = 'validado' and j.source_type = 'migrated' and j.external_series = '2'
                        and j.entry_date > p.entry_date and j.entry_date <= v_antes_inicio)) then
    raise exception 'QBO recibidas · 1240: una de las facturas que faltan podría estar por pagar. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO recibidas · 1240: la cadena de huellas de los asientos ya no cuadra antes de empezar. No se toca nada.';
  end if;
  if exists (select 1 from public.journal_entry j join _z4_plan p on p.entry_id = j.id where j.chain_seq is null) then
    raise exception 'QBO recibidas · 1240: un asiento no está en la cadena de huellas. No se toca nada.';
  end if;
  select min(j.chain_seq) into v_seq from public.journal_entry j join _z4_plan p on p.entry_id = j.id where p.n472 > 0;

  -- Todas las fichas que cambian y a dónde van.
  create temp table _z4_ficha on commit drop as
  select ficha, entry_id, proveedor from _z4_plan where como in ('suelta', 'movida')
  union all select h.ficha, h.entry_id, i.supplier_id from _z4_hueco h join public.supplier_invoice i on i.id = h.ficha;
  if (select count(*) from _z4_ficha) <> 76 or (select count(distinct ficha) from _z4_ficha) <> 76 or (select count(distinct entry_id) from _z4_ficha) <> 76 then
    raise exception 'QBO recibidas · 1240: las facturas que se enlazan no son 76, una por asiento. No se toca nada.';
  end if;
  perform 1 from public.supplier_invoice i where i.id in (select ficha from _z4_ficha) for update;

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5((to_jsonb(i) - case when f.ficha is not null then array['journal_entry_id', 'supplier_id', 'import_mark', 'updated_at'] else '{}'::text[] end)::text), '' order by i.id), ''))
    into v_otras_f from public.supplier_invoice i left join _z4_ficha f on f.ficha = i.id where i.company_id = v_e;
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.company_id = v_e and e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.account_id = v_acc;
  select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id', 'tax_base', 'vat_book', 'vat_deductible'] else '{}'::text[] end)::text), '' order by l.id), ''))
    into v_otras_l from public.journal_line l left join _z4_iva p on p.line_id = l.id where l.company_id = v_e;
  select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) into v_otras_v from public.vat_book_entry v where v.company_id = v_e;
  select md5(coalesce(string_agg(md5(to_jsonb(t)::text), '' order by t.id), '')) into v_otras_t from public.supplier_invoice_tax t join public.supplier_invoice i on i.id = t.supplier_invoice_id where i.company_id = v_e;

  -- EL RESPALDO. ---------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_z4r10c_recibidas (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('tax_rate_id', l.tax_rate_id, 'tax_base', l.tax_base, 'vat_book', l.vat_book, 'vat_deductible', l.vat_deductible)
    from _z4_iva p join public.journal_line l on l.id = p.line_id;
  insert into public.conta_respaldo_z4r10c_recibidas (tabla, fila, antes)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash)
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;
  insert into public.conta_respaldo_z4r10c_recibidas (tabla, fila, antes)
  select 'supplier_invoice', i.id::text, to_jsonb(i) from public.supplier_invoice i where i.id in (select ficha from _z4_ficha);

  -- 1 · LOS APUNTES Y EL LIBRO. ------------------------------------------------------------------------------------------
  update public.journal_line l set vat_book = 'received', tax_rate_id = p.tax_rate_id, tax_base = p.base, vat_deductible = 'yes'
    from _z4_iva p where l.id = p.line_id;
  for r in select entry_id from _z4_plan where n472 > 0 loop perform public.conta_vat_book_desde_asiento(r.entry_id); end loop;
  insert into public.conta_respaldo_z4r10c_recibidas (tabla, fila)
  select 'añadido:vat_book_entry', v.id::text from public.vat_book_entry v join _z4_plan p on p.entry_id = v.entry_id;

  -- 2 · LAS FICHAS. ------------------------------------------------------------------------------------------------------
  update public.supplier_invoice i set journal_entry_id = f.entry_id, supplier_id = f.proveedor, import_mark = null, updated_at = now()
    from _z4_ficha f where i.id = f.ficha;
  for r in select p.*, z.issuer_name, z.issuer_tax_id, s.tax_id, coalesce(s.legal_name, s.name) as nombre,
                  exists (select 1 from public.supplier_invoice o where o.account_id = v_acc and o.supplier_id = p.proveedor and o.grand_total = p.total
                             and public.conta_clave_numero(o.invoice_number) = public.conta_clave_numero(p.num)) as mismo_numero
             from _z4_plan p join public.supplier s on s.id = p.proveedor
             left join lateral (select o.issuer_name, o.issuer_tax_id from public.supplier_invoice o join public.journal_line l on l.entry_id = o.journal_entry_id and l.company_account_id = p.c40
                                 where o.company_id = v_e and o.source = 'traida' order by abs(o.invoice_date - p.entry_date), o.id limit 1) z on true
            where p.como = 'nueva' order by p.entry_date, p.num loop
    insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total,
                                         journal_entry_id, needs_review, created_by_name, approved_at, approved_by_name, issuer_name, issuer_tax_id, import_run_id,
                                         import_mark, import_pending, not_duplicate_confirmed_at, not_duplicate_confirmed_by_name)
    values (v_acc, v_e, r.proveedor, r.num, r.entry_date, 'pagada', 'traida', r.base, r.cuota, r.total,
            r.entry_id, false, v_quien, now(), v_quien, coalesce(r.issuer_name, r.nombre), coalesce(r.issuer_tax_id, r.tax_id), r.import_run_id,
            null, 0, case when r.mismo_numero then now() end, case when r.mismo_numero then v_quien end)   -- otra factura del mismo proveedor lleva ese número en ERP10
    returning id into v_id;
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (v_acc, v_id, case when r.cuota <> 0 then 21 else 0 end, r.base, r.cuota);
    insert into public.conta_respaldo_z4r10c_recibidas (tabla, fila) values ('añadido:supplier_invoice', v_id::text);
  end loop;

  -- 3 · LA CADENA, desde el primero que cambia hasta el último, con la función de siempre. -----------------------------------
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _z4_plan p
    join public.supplier_invoice i on i.journal_entry_id = p.entry_id and i.company_id = v_e and i.supplier_id = p.proveedor and i.import_mark is null
     and starts_with(p.concept, i.invoice_number || '-') and round(i.grand_total, 2) = p.total and round(i.tax_base_total, 2) = p.base and round(i.tax_total, 2) = p.cuota
     and (select round(sum(t.base), 2) = p.base and round(sum(t.vat_amount), 2) = p.cuota from public.supplier_invoice_tax t where t.supplier_invoice_id = i.id);
  if v_n <> 91 or (select count(*) from public.supplier_invoice i join _z4_plan p on p.entry_id = i.journal_entry_id) <> 91 then
    raise exception 'QBO recibidas · 1240 · comprobación: % de 91 asientos con su factura igual que él. No se cambia nada.', v_n;
  end if;
  select count(*) as n, count(distinct v.entry_id) as asientos, sum(v.tax_amount) as cuota, sum(v.deductible_amount) as deducible, sum(v.tax_amount) filter (where v.reverse_charge) as autoliquidado,
         count(distinct v.entry_id) filter (where v.reverse_charge) as autoliquidadas, bool_and(v.book = 'received' and v.tax_amount = i.cuota and v.tax_base = i.base and v.tax_rate = i.pct) as iguales
    into v_x from public.vat_book_entry v join _z4_iva i on i.line_id = v.line_id where v.entry_id in (select entry_id from _z4_plan);
  if v_x.n <> 105 or v_x.asientos <> 79 or v_x.cuota <> 6990.70 or v_x.deducible <> 6990.70 or v_x.autoliquidado <> 3219.04 or v_x.autoliquidadas <> 32 or not v_x.iguales then
    raise exception 'QBO recibidas · 1240 · comprobación: el libro de recibidas no ha quedado con las 79 y sus importes: %. No se cambia nada.', to_jsonb(v_x);
  end if;
  -- No queda ninguna recibida de ERP10 de esos años con IVA fuera del libro ni sin su factura (salvo el 2/390).
  if exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id
              where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.reverses_entry_id is null and j.external_series = '2'
                and j.entry_date between v_desde and v_antes_inicio and not (j.external_number = '390' and extract(year from j.entry_date) = 2026)
                and ((c.code like '472%' and l.debit <> l.credit and l.vat_book is null)
                     or (c.code ~ '^4[01]' and not exists (select 1 from public.supplier_invoice i where i.journal_entry_id = j.id)
                         and not exists (select 1 from public.journal_line b join public.company_account cb on cb.id = b.company_account_id where b.entry_id = j.id and cb.code like '57%')))) then
    raise exception 'QBO recibidas · 1240 · comprobación: queda una recibida sin su factura o con su IVA fuera del libro. No se cambia nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO recibidas · 1240 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(md5((to_jsonb(i) - case when f.ficha is not null then array['journal_entry_id', 'supplier_id', 'import_mark', 'updated_at'] else '{}'::text[] end)::text), '' order by i.id), ''))
        from public.supplier_invoice i left join _z4_ficha f on f.ficha = i.id
       where i.company_id = v_e and i.id::text not in (select fila from public.conta_respaldo_z4r10c_recibidas where tabla = 'añadido:supplier_invoice')) <> v_otras_f
     or (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.company_id = v_e and e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
           from public.journal_entry e where e.account_id = v_acc) <> v_otras_e
     or (select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id', 'tax_base', 'vat_book', 'vat_deductible'] else '{}'::text[] end)::text), '' order by l.id), ''))
           from public.journal_line l left join _z4_iva p on p.line_id = l.id where l.company_id = v_e) <> v_otras_l
     or (select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) from public.vat_book_entry v
          where v.company_id = v_e and v.id::text not in (select fila from public.conta_respaldo_z4r10c_recibidas where tabla = 'añadido:vat_book_entry')) <> v_otras_v
     or (select md5(coalesce(string_agg(md5(to_jsonb(t)::text), '' order by t.id), '')) from public.supplier_invoice_tax t join public.supplier_invoice i on i.id = t.supplier_invoice_id
          where i.company_id = v_e and t.supplier_invoice_id::text not in (select fila from public.conta_respaldo_z4r10c_recibidas where tabla = 'añadido:supplier_invoice')) <> v_otras_t then
    raise exception 'QBO recibidas · 1240 · comprobación: se ha movido algo que no es de estas facturas. No se cambia nada.';
  end if;

  raise notice 'QBO recibidas · 1240: 91 asientos con su factura (11 ya la tenían, 71 enlazadas, 4 pasadas a su asiento, 5 nuevas); 79 al libro de recibidas con 6990.70 de cuota, 3219.04 de autoliquidadas: 3771.66 más a deducir; % asientos vueltos a encadenar desde el %.',
    (select count(*) from public.conta_respaldo_z4r10c_recibidas where tabla = 'journal_entry'), v_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
