-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_i2azfe_centimo_al_21_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_i2azfe_centimo_al_21_prueba.sql
-- (Las dos: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 0910 y la 1230.)
--
-- supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
--
-- QBO · TRES EMITIDAS CON UN CÉNTIMO DE BASE, AL 21 % COMO EN ERP10 (23/12). Solo la empresa de QBO (58e574ec-…).
--
-- El cuadre de la noche del 23/12 da 6.751 emitidas iguales y tres distintas: la 2026/1/466, la 2026/1/522 y la 2026/1/2070. Son suplidos con
-- un céntimo de base. Su asiento no lleva 477 (el 21 % de un céntimo es 0), y la 0910 dio por exento todo lo que no llevaba 477. ERP10 las
-- tiene al 21 %, con cuota 0.
--
-- Qué cambia, en cada una de las tres:
--   1 · El apunte de la venta (70500000) deja de llevar la marca de exento.
--   2 · Entra el apunte del IVA (47700021) con 0 en el debe y 0 en el haber, base 0,01 y tipo 21: la línea «cero de fuera» que ya usan las
--       recibidas traídas de ERP10 con el IVA a 0. Ningún importe del asiento cambia.
--   3 · Su línea del libro de emitidas, la misma, pasa de exenta a sujeta al 21 %: base 0,01, cuota 0, total 0,01.
--   4 · La cadena de huellas, vuelta a encadenar desde la primera de las tres hasta el último asiento, con la función de siempre.
-- La ficha de la factura no se toca (base 0,01, IVA 0).
--
-- Los trimestres son el 1.º y el 3.º de 2026: en Sumied no tienen 303, ni en borrador (si alguno lo tuviera, o un 390, PARA). Cuota: ni un céntimo.
--
-- PARA, sin tocar nada, si algo no está como se midió el 23/12 o si la cadena no cuadra antes o después.
--
-- destruye: update en journal_entry, journal_line y vat_book_entry. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_i2azfe_centimo) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1900_i2azfe_centimo_al_21.down.sql (antes que la de la 0910, si se deshacen las dos).

create table if not exists public.conta_respaldo_i2azfe_centimo (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_i2azfe_centimo is
  'QBO · las tres emitidas con un céntimo de base (23/12): cómo estaba, antes de la 20261223T1900, lo que cambia y lo que se añade (para quitarlo): para la vuelta atrás.';
alter table public.conta_respaldo_i2azfe_centimo enable row level security;
revoke all on public.conta_respaldo_i2azfe_centimo from public, anon, authenticated;

-- El mismo candado que la traída sola de ERP10, antes de cerrar las tablas: así ninguna espera a la otra.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc    constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_iva21  constant uuid := (select id from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and treatment = 'taxed' and valid_to is null);
  v_exento constant uuid := (select id from public.tax_rate where code = 'exento' and is_system and rate = 0 and treatment = 'exempt' and valid_to is null);
  v_c477   constant uuid := (select id from public.company_account where company_id = v_e and code = '47700021');
  r record; v_n int; v_seq bigint; v_prev text; v_linea uuid; v_otras_l text; v_otras_v text; v_otras_e text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO céntimo · 1900: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_i2azfe_centimo) then
    raise exception 'QBO céntimo · 1900: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_iva21 is null or v_exento is null or v_c477 is null then
    raise exception 'QBO céntimo · 1900: no encuentro el IVA general, el exento o la cuenta 47700021. No se toca nada.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- Las tres, como se midieron: traídas, con un céntimo de venta marcado exento, sin 477, y una sola línea en el libro.
  create temp table _i2_centimo on commit drop as
  select j.id as entry_id, j.chain_seq, l.id as venta, l.concept, v.id as libro, (select max(x.position) from public.journal_line x where x.entry_id = j.id) as pos
    from public.customer_invoice i
    join public.journal_entry j on j.id = i.entry_id and j.company_id = v_e and j.source_type = 'migrated' and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id and l.vat_book = 'issued' and l.tax_rate_id = v_exento and l.tax_base = 0.01 and l.credit = 0.01 and l.debit = 0
    join public.company_account c on c.id = l.company_account_id and c.code = '70500000'
    join public.vat_book_entry v on v.entry_id = j.id and v.line_id = l.id and v.book = 'issued' and v.exempt_cause = 'E1' and v.qualification is null
                                and v.tax_rate = 0 and v.tax_base = 0.01 and v.tax_amount = 0 and v.total = 0.01 and v.voided_at is null
   where i.company_id = v_e and i.origin = 'traida' and i.number_text in ('2026/1/466', '2026/1/522', '2026/1/2070') and i.base = 0.01 and i.tax = 0
     and j.chain_seq is not null
     and public.conta_iva_presentado(v_e, j.entry_date) is null
     and (select count(*) from public.vat_book_entry x where x.entry_id = j.id) = 1
     and (select count(*) from public.journal_line x where x.entry_id = j.id and x.vat_book is not null) = 1
     and not exists (select 1 from public.journal_line x join public.company_account y on y.id = x.company_account_id where x.entry_id = j.id and y.code like '477%');
  select count(*), min(chain_seq) into v_n, v_seq from _i2_centimo;
  if v_n <> 3 or (select count(distinct entry_id) from _i2_centimo) <> 3 then
    raise exception 'QBO céntimo · 1900: % de 3 facturas están como se midieron. No se toca nada.', v_n;
  end if;
  if exists (select 1 from public.tax_return t where t.company_id = v_e and t.fiscal_year = 2026 and ((t.form_code = '303' and t.period in ('1T', '3T')) or t.form_code = '390')) then
    raise exception 'QBO céntimo · 1900: hay un 303 del 1T o del 3T de 2026, o un 390, aunque sea en borrador: habría que recalcularlo. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO céntimo · 1900: la cadena de huellas no cuadra antes de empezar. No se toca nada.';
  end if;

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5(to_jsonb(l)::text), '' order by l.id), '')) into v_otras_l from public.journal_line l where l.company_id = v_e and l.id not in (select venta from _i2_centimo);
  select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) into v_otras_v from public.vat_book_entry v where v.company_id = v_e and v.id not in (select libro from _i2_centimo);
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.company_id = v_e;

  -- El respaldo.
  insert into public.conta_respaldo_i2azfe_centimo (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('tax_rate_id', l.tax_rate_id, 'tax_base', l.tax_base, 'vat_book', l.vat_book) from public.journal_line l join _i2_centimo p on p.venta = l.id
  union all select 'vat_book_entry', v.id::text, to_jsonb(v) from public.vat_book_entry v join _i2_centimo p on p.libro = v.id
  union all select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash) from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;

  -- 1, 2 y 3 · Los apuntes y el libro.
  update public.journal_line l set vat_book = null, tax_rate_id = null, tax_base = null from _i2_centimo p where l.id = p.venta;
  for r in select * from _i2_centimo order by chain_seq loop
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common, tax_rate_id, tax_base, vat_book, external_zero)
    select l.account_id, l.company_id, l.entry_id, r.pos + 1, v_c477, 0, 0, l.concept, l.is_common, v_iva21, 0.01, 'issued', true from public.journal_line l where l.id = r.venta
    returning id into v_linea;
    insert into public.conta_respaldo_i2azfe_centimo (tabla, fila) values ('añadido:journal_line', v_linea::text);
    update public.vat_book_entry set line_id = v_linea, tax_rate = 21, qualification = 'S1', exempt_cause = null, updated_at = now() where id = r.libro;
  end loop;

  -- 4 · La cadena, desde la primera de las tres hasta el último.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- LA COMPROBACIÓN.
  if (select count(*) from _i2_centimo p join public.vat_book_entry v on v.id = p.libro join public.journal_line l on l.id = v.line_id
       where v.tax_rate = 21 and v.qualification = 'S1' and v.exempt_cause is null and v.tax_base = 0.01 and v.tax_amount = 0 and v.total = 0.01
         and l.entry_id = p.entry_id and l.company_account_id = v_c477 and l.debit = 0 and l.credit = 0 and l.tax_base = 0.01 and l.vat_book = 'issued') <> 3
     or exists (select 1 from _i2_centimo p join public.journal_line l on l.entry_id = p.entry_id group by p.entry_id having sum(l.debit) <> sum(l.credit) or count(*) filter (where l.vat_book is not null) <> 1) then
    raise exception 'QBO céntimo · 1900 · comprobación: las tres no han quedado al 21 %% con cuota 0. No se cambia nada.';
  end if;
  -- El cuadre de cada noche las ve como ERP10: un céntimo al 21, cuota 0.
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(v_e, date '2026-01-01', date '2026-10-31')) x
   where x->>'factura' in ('2026/1/466', '2026/1/522', '2026/1/2070') and jsonb_array_length(x->'tramos') = 1
     and (x#>>'{tramos,0,base}')::numeric = 1 and (x#>>'{tramos,0,tipo}')::numeric = 21 and (x#>>'{tramos,0,cuota}')::numeric = 0;
  if v_n <> 3 then raise exception 'QBO céntimo · 1900 · comprobación: el cuadre de cada noche ve % de 3 como ERP10. No se cambia nada.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO céntimo · 1900 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(md5(to_jsonb(l)::text), '' order by l.id), '')) from public.journal_line l where l.company_id = v_e and l.id not in (select venta from _i2_centimo)
         and l.id::text not in (select fila from public.conta_respaldo_i2azfe_centimo where tabla = 'añadido:journal_line')) <> v_otras_l
     or (select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) from public.vat_book_entry v where v.company_id = v_e and v.id not in (select libro from _i2_centimo)) <> v_otras_v
     or (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
           from public.journal_entry e where e.company_id = v_e) <> v_otras_e then
    raise exception 'QBO céntimo · 1900 · comprobación: se ha movido algo que no es de estas tres. No se cambia nada.';
  end if;
  raise notice 'QBO céntimo · 1900: las tres al 21 %% con cuota 0, y % asientos vueltos a encadenar desde el %.', (select count(*) from public.conta_respaldo_i2azfe_centimo where tabla = 'journal_entry'), v_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
