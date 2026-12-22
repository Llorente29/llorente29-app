-- supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_4t_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_4t_prueba.sql
-- (En las dos solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 20261223T1240.
-- Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir asientos y apuntes.)
--
-- QBO · LAS 6 COMPRAS AUTOLIQUIDADAS DEL 4T DE 2026 QUE EL 303 DEDUCÍA SIN DEVENGAR (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres
-- ni NIF aquí (T11). La 1400 hace que las que vengan entren bien; esta arregla las que ya estaban.
--
-- Son los asientos de la serie 2 de ERP10 363, 367, 372, 391 y 394 (octubre) y 407 (noviembre): llevan la 472 y la 477 por lo mismo, como en ERP10,
-- pero el apunte de la 472 entró con el tipo corriente. Cambia:
--   1 · Ese apunte: su tipo pasa a «Inversión del sujeto pasivo», y el del proveedor de otro país de la UE con NIF-IVA (el 394), a «Compra en
--       otro país de la UE», según su ficha (conta_proveedor_iva_clase).
--   2 · Su línea del libro de recibidas: autoliquidada (y clave 09 la de la UE; sin el tipo de recargo del corriente), como la escribe
--       conta_vat_book_desde_asiento.
--   3 · La cadena de huellas de los asientos, vuelta a encadenar desde el primero que cambia hasta el último, con la función de siempre.
-- Ni el número, ni la fecha, ni las cuentas, ni los importes de ningún asiento o factura cambian.
--
-- El borrador del 303 del 4T: 169,71 € más devengados ([11] 42,38 y [13] 127,33) y lo mismo a deducir que antes (42,38 pasan de la [29] a la [37]).
-- Los trimestres ya presentados no se tocan (85 apuntes así entre 2025 y el 3T de 2026: los decide Julio). ERP10 no se toca.
--
-- PARA, sin tocar nada, si no son las 6 y los importes medidos el 22/12, si queda alguna otra así en el trimestre, si el 303 del 4T ya está
-- presentado, o si la cadena o el 303 no cuadran.
--
-- destruye: update en journal_entry, journal_line y vat_book_entry. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_xnb8jd_autoliquidadas) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.down.sql

create table if not exists public.conta_respaldo_xnb8jd_autoliquidadas (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_xnb8jd_autoliquidadas is
  'QBO · las 6 autoliquidadas del 4T de 2026 (22/12): cómo estaba, antes de la 20261223T1410, lo que cambia (apuntes, líneas del libro y la cadena desde el primer asiento): para la vuelta atrás.';
alter table public.conta_respaldo_xnb8jd_autoliquidadas enable row level security;
revoke all on public.conta_respaldo_xnb8jd_autoliquidadas from public, anon, authenticated;

-- Los candados de lo que trae solo de ERP10 (ESP6), en su orden: que no entre un asiento a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
-- Las tablas antes que el número, como quien contabiliza: al revés, se podrían esperar el uno al otro.
lock table public.journal_entry, public.journal_line in share row exclusive mode;
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_isp   constant uuid := (select id from public.tax_rate where code = 'isp' and is_system and rate = 21 and treatment = 'reverse_charge' and valid_to is null);
  v_ue    constant uuid := (select id from public.tax_rate where code = 'ue_compra' and is_system and rate = 21 and treatment = 'intra_eu' and valid_to is null);
  v_x record; r record; v_seq bigint; v_prev text; v_303 jsonb; v_303d jsonb; v_c jsonb; v_d jsonb;
  v_otras_e text; v_otras_l text; v_otras_v text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO autoliquidadas · 1410: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_xnb8jd_autoliquidadas) then
    raise exception 'QBO autoliquidadas · 1410: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_isp is null or v_ue is null then
    raise exception 'QBO autoliquidadas · 1410: no encuentro los tipos de una autoliquidada. No se toca nada.';
  end if;
  if public.conta_iva_presentado(v_e, date '2026-10-01') is not null then
    raise exception 'QBO autoliquidadas · 1410: Sumied ya tiene presentado el 303 del 4T de 2026. No se toca nada.';
  end if;

  -- LO QUE HAY QUE HACER: los apuntes de IVA corriente del trimestre cuyo asiento lleva también la 477 por lo mismo. ---------------
  create temp table _x8_plan on commit drop as
  select l.id as line_id, j.id as entry_id, j.chain_seq, j.external_series, j.external_number, l.debit - l.credit as cuota, l.tax_base as base, v.id as libro_id,
         public.conta_proveedor_iva_clase(s.country_code, s.tax_id_type, s.tax_id, s.tax_id_check_status, s.vat_regime) = 'intracomunitaria' as de_la_ue,
         t.rate = 21 and i.id is not null and v.id is not null and v.deductible_amount = l.debit - l.credit and v.tax_amount = l.debit - l.credit
           and v.tax_base = l.tax_base and v.operation_key = '01' and v.deduction_period is null
           and x.c472 = x.c477 and i.grand_total = i.tax_base_total and i.tax_base_total = l.tax_base and i.tax_total = l.debit - l.credit as buena
    from public.journal_entry j
    join public.journal_line l on l.entry_id = j.id and l.vat_book = 'received'
    join public.tax_rate t on t.id = l.tax_rate_id and t.treatment = 'taxed'
    cross join lateral (select sum(z.debit - z.credit) filter (where c.code like '472%') as c472, coalesce(sum(z.credit - z.debit) filter (where c.code like '477%'), 0) as c477
                          from public.journal_line z join public.company_account c on c.id = z.company_account_id where z.entry_id = j.id) x
    left join public.vat_book_entry v on v.line_id = l.id and v.voided_at is null
    left join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = v_e
    left join public.supplier s on s.id = i.supplier_id
   where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.reverses_entry_id is null
     and j.entry_date between date '2026-10-01' and date '2026-12-31' and x.c477 <> 0;

  select count(*) as n, count(distinct entry_id) as asientos, string_agg(external_series || '/' || external_number, ',' order by external_number) as cuales, sum(cuota) as cuota, sum(base) as base,
         sum(cuota) filter (where de_la_ue) as cuota_ue, string_agg(external_number, ',') filter (where de_la_ue) as cual_ue, coalesce(bool_and(buena), false) as buenas
    into v_x from _x8_plan;
  if v_x.n <> 6 or v_x.asientos <> 6 or v_x.cuales <> '2/363,2/367,2/372,2/391,2/394,2/407' or v_x.cuota <> 169.71 or v_x.base <> 808.10
     or v_x.cuota_ue is distinct from 42.38 or v_x.cual_ue is distinct from '394' or not v_x.buenas then
    raise exception 'QBO autoliquidadas · 1410: no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from _x8_plan where chain_seq is null) then
    raise exception 'QBO autoliquidadas · 1410: un asiento no está en la cadena de huellas. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO autoliquidadas · 1410: la cadena de huellas de los asientos ya no cuadra antes de empezar. No se toca nada.';
  end if;
  select min(chain_seq) into v_seq from _x8_plan;
  v_303 := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.company_id = v_e;
  select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id'] else '{}'::text[] end)::text), '' order by l.id), ''))
    into v_otras_l from public.journal_line l left join _x8_plan p on p.line_id = l.id where l.company_id = v_e;
  select md5(coalesce(string_agg(md5((to_jsonb(v) - case when p.line_id is not null then array['reverse_charge', 'operation_key', 'qualification', 'surcharge_rate'] else '{}'::text[] end)::text), '' order by v.id), ''))
    into v_otras_v from public.vat_book_entry v left join _x8_plan p on p.libro_id = v.id where v.company_id = v_e;

  -- EL RESPALDO. ---------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_xnb8jd_autoliquidadas (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('tax_rate_id', l.tax_rate_id) from _x8_plan p join public.journal_line l on l.id = p.line_id;
  insert into public.conta_respaldo_xnb8jd_autoliquidadas (tabla, fila, antes)
  select 'vat_book_entry', v.id::text, jsonb_build_object('reverse_charge', v.reverse_charge, 'operation_key', v.operation_key, 'qualification', v.qualification, 'surcharge_rate', v.surcharge_rate)
    from _x8_plan p join public.vat_book_entry v on v.id = p.libro_id;
  insert into public.conta_respaldo_xnb8jd_autoliquidadas (tabla, fila, antes)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash)
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;

  -- 1 y 2 · LOS APUNTES Y EL LIBRO. ----------------------------------------------------------------------------------------
  update public.journal_line l set tax_rate_id = case when p.de_la_ue then v_ue else v_isp end from _x8_plan p where l.id = p.line_id;
  update public.vat_book_entry v set reverse_charge = true, operation_key = case when p.de_la_ue then '09' else '01' end, qualification = 'S2', surcharge_rate = null
    from _x8_plan p where v.id = p.libro_id;

  -- 3 · LA CADENA, desde el primero que cambia hasta el último, con la función de siempre. -----------------------------------
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO autoliquidadas · 1410 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  -- El 303: 169,71 € más devengados, lo mismo a deducir, y cada casilla en su sitio.
  v_303d := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  v_c := v_303->'casillas'; v_d := v_303d->'casillas';
  if (v_303d->>'27')::numeric - (v_303->>'27')::numeric <> 169.71 or (v_303d->>'45')::numeric <> (v_303->>'45')::numeric or (v_303d->>'46')::numeric - (v_303->>'46')::numeric <> 169.71
     or exists (select 1 from (values ('10', 201.83), ('11', 42.38), ('12', 606.27), ('13', 127.33), ('28', -201.83), ('29', -42.38), ('36', 201.83), ('37', 42.38)) q(caja, mas)
                 where coalesce((v_d->>q.caja)::numeric, 0) - coalesce((v_c->>q.caja)::numeric, 0) <> q.mas)
     or v_d - array['10', '11', '12', '13', '28', '29', '36', '37'] is distinct from v_c - array['10', '11', '12', '13', '28', '29', '36', '37'] then
    raise exception 'QBO autoliquidadas · 1410 · comprobación: el 303 del 4T no se mueve como debe: % → %. No se cambia nada.', v_303, v_303d;
  end if;
  if (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
        from public.journal_entry e where e.company_id = v_e) <> v_otras_e
     or (select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id'] else '{}'::text[] end)::text), '' order by l.id), ''))
           from public.journal_line l left join _x8_plan p on p.line_id = l.id where l.company_id = v_e) <> v_otras_l
     or (select md5(coalesce(string_agg(md5((to_jsonb(v) - case when p.line_id is not null then array['reverse_charge', 'operation_key', 'qualification', 'surcharge_rate'] else '{}'::text[] end)::text), '' order by v.id), ''))
           from public.vat_book_entry v left join _x8_plan p on p.libro_id = v.id where v.company_id = v_e) <> v_otras_v then
    raise exception 'QBO autoliquidadas · 1410 · comprobación: se ha movido algo que no es de estas compras. No se cambia nada.';
  end if;

  raise notice 'QBO autoliquidadas · 1410: 6 compras del 4T, autoliquidadas (1 de la UE): 169,71 € más devengados; el 303 pasa de % a %; % asientos vueltos a encadenar desde el %.',
    v_303->>'46', v_303d->>'46', (select count(*) from public.conta_respaldo_xnb8jd_autoliquidadas where tabla = 'journal_entry'), v_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
