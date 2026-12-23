-- supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_presentadas_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_presentadas_prueba.sql
-- (En las dos solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 20261223T1410.
-- Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir asientos y apuntes.)
--
-- QBO · LAS 85 COMPRAS AUTOLIQUIDADAS DE LOS TRIMESTRES YA PRESENTADOS (1T DE 2025 A 3T DE 2026), COMO EN ERP10. Sigue a la 20261223T1410, que
-- arregló las del 4T de 2026. Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11).
--
-- Decisión de Julio (23/12, 5:41, en tarjeta): «Sí, solo en Sumied». ERP10 ya declaró esos 5.623,01 € devengados y Sumied no los tenía: con ellos, el
-- I.V.A. devengado de cada uno de los siete trimestres es, al céntimo, el de la liquidación de ERP10. ERP10 y lo presentado no cambian.
--
-- Son asientos de la serie 2 de ERP10 que llevan la 472 y la 477 por lo mismo, pero el apunte de la 472 entró con el tipo corriente. Cambia:
--   1 · Ese apunte: su tipo pasa a «Inversión del sujeto pasivo». El 347 de 2026 es de un proveedor de otro país de la UE: va igual que sus otras 13
--       compras de 2025 y 2026, que ya están así desde la 20261223T1240. Por la casilla [12]/[13] o por la [10]/[11] el 303 da lo mismo, y así el
--       349 de esos trimestres no se mueve.
--   2 · Su línea del libro de recibidas: autoliquidada (sin el tipo de recargo del corriente), como la escribe conta_vat_book_desde_asiento.
--   3 · La cadena de huellas de los asientos, vuelta a encadenar desde el primero que cambia hasta el último, con la función de siempre.
-- Ni el número, ni la fecha, ni las cuentas, ni los importes de ningún asiento o factura cambian. Lo que se deduce, el 347 y el 349, tampoco.
--
-- PARA, sin tocar nada, si no son las 85 medidas el 23/12 (fecha, número, base y cuota, una a una), si queda alguna otra así en esos trimestres, si
-- Sumied tiene presentado alguno de sus 303, o si la cadena, el 303, el 347, el 349 o la liquidación de
-- ERP10 no cuadran.
--
-- destruye: update en journal_entry, journal_line y vat_book_entry. Por eso pide autorizo. Con su respaldo
-- (conta_respaldo_xnb8jd_presentados) para la vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.down.sql

create table if not exists public.conta_respaldo_xnb8jd_presentados (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_xnb8jd_presentados is
  'QBO · las 85 autoliquidadas de los trimestres presentados (1T de 2025 a 3T de 2026): cómo estaba, antes de la 20261223T1900, lo que cambia (apuntes, líneas del libro y la cadena desde el primer asiento): para la vuelta atrás.';
alter table public.conta_respaldo_xnb8jd_presentados enable row level security;
revoke all on public.conta_respaldo_xnb8jd_presentados from public, anon, authenticated;

-- Los candados de lo que trae solo de ERP10 (ESP6), en su orden: que no entre un asiento a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
-- Las tablas antes que el número, como la 1410. Si alguien valida o cambia un asiento de QBO en ese instante, uno de los dos se corta y se deshace entero.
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
  v_x record; r record; q record; v_seq bigint; v_prev text; v_303d jsonb; v_c jsonb; v_d jsonb; v_347 jsonb; v_349 text;
  v_otras_e text; v_otras_l text; v_otras_v text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO autoliquidadas · 1900: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_xnb8jd_presentados) then
    raise exception 'QBO autoliquidadas · 1900: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_isp is null then
    raise exception 'QBO autoliquidadas · 1900: no encuentro el tipo de una autoliquidada. No se toca nada.';
  end if;
  if exists (select 1 from generate_series(date '2025-01-01', date '2026-07-01', interval '3 months') d where public.conta_iva_presentado(v_e, d::date) is not null) then
    raise exception 'QBO autoliquidadas · 1900: Sumied tiene presentado un 303 de esos trimestres. No se toca nada.';
  end if;

  -- LO QUE HAY QUE HACER: los apuntes de IVA corriente de esos trimestres cuyo asiento lleva también la 477 por lo mismo. ---------------
  create temp table _x8_plan on commit drop as
  select l.id as line_id, j.id as entry_id, j.chain_seq, j.entry_date, extract(year from j.entry_date)::integer as anio, extract(quarter from j.entry_date)::integer as trim, j.external_series, j.external_number, l.debit - l.credit as cuota, l.tax_base as base, v.id as libro_id,
         public.conta_proveedor_iva_clase(s.country_code, s.tax_id_type, s.tax_id, s.tax_id_check_status, s.vat_regime) = 'intracomunitaria' as de_la_ue,
         t.rate = 21 and i.id is not null and v.id is not null and v.deductible_amount = l.debit - l.credit and v.tax_amount = l.debit - l.credit
           and v.tax_base = l.tax_base and v.operation_key = '01' and v.deduction_period is null
           and x.c472 = x.c477 and i.grand_total = i.tax_base_total and i.tax_total = l.debit - l.credit
           -- El 347 de 2026 lleva en ERP10 una base de I.V.A. mayor que lo que se paga al proveedor: así está, y no se toca.
           and (i.tax_base_total = l.tax_base or (j.entry_date = date '2026-07-08' and j.external_number = '347' and i.tax_base_total = 318.78)) as buena
    from public.journal_entry j
    join public.journal_line l on l.entry_id = j.id and l.vat_book = 'received'
    join public.tax_rate t on t.id = l.tax_rate_id and t.treatment = 'taxed'
    cross join lateral (select sum(z.debit - z.credit) filter (where c.code like '472%') as c472, coalesce(sum(z.credit - z.debit) filter (where c.code like '477%'), 0) as c477
                          from public.journal_line z join public.company_account c on c.id = z.company_account_id where z.entry_id = j.id) x
    left join public.vat_book_entry v on v.line_id = l.id and v.voided_at is null
    left join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = v_e
    left join public.supplier s on s.id = i.supplier_id
   where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.reverses_entry_id is null
     and j.entry_date between date '2025-01-01' and date '2026-09-30' and x.c477 <> 0;

  -- Las 85 medidas en producción el 23/12: fecha, número, base y cuota.
  create temp table _x8_medidas on commit drop as
  select '2' as serie, dia::date as dia, doc, base, cuota from (values
    ('2025-02-24', '33', 16.48, 3.46), ('2025-02-24', '34', 16.49, 3.46), ('2025-03-03', '44', 62.84, 13.20), ('2025-03-23', '62', 50.59, 10.62),
    ('2025-04-01', '67', 62.84, 13.20), ('2025-04-25', '72', 18.39, 3.86), ('2025-04-30', '77', 1300.00, 273.00), ('2025-04-21', '80', 58.99, 12.39), ('2025-04-18', '81', 31.48, 6.61),
    ('2025-04-18', '82', 12.48, 2.62), ('2025-05-11', '92', 23.84, 5.01), ('2025-05-02', '93', 62.84, 13.20), ('2025-05-21', '97', 31.96, 6.71), ('2025-05-21', '98', 15.48, 3.25),
    ('2025-05-21', '99', 12.95, 2.72), ('2025-05-21', '100', 17.49, 3.67), ('2025-05-21', '101', 10.82, 2.27), ('2025-05-22', '102', 38.47, 8.08), ('2025-05-25', '103', 18.47, 3.88),
    ('2025-06-25', '130', 18.06, 3.79), ('2025-06-02', '140', 62.84, 13.20),
    ('2025-07-01', '161', 62.84, 13.20), ('2025-07-02', '166', 9.82, 2.06), ('2025-07-01', '167', 21.82, 4.58), ('2025-07-02', '168', 25.43, 5.34), ('2025-07-01', '169', 39.58, 8.31),
    ('2025-07-01', '170', 6.82, 1.43), ('2025-07-01', '178', 1900.00, 399.00), ('2025-07-26', '180', 32.94, 6.92), ('2025-07-25', '181', 17.72, 3.72), ('2025-07-29', '183', 29.68, 6.23),
    ('2025-07-30', '185', 5.25, 1.10), ('2025-07-14', '190', 37.00, 7.77), ('2025-08-01', '193', 62.84, 13.20), ('2025-08-14', '206', 37.00, 7.77), ('2025-08-27', '214', 59.43, 12.48),
    ('2025-07-31', '216', 14.49, 3.04), ('2025-08-01', '217', -14.49, -3.04), ('2025-08-25', '220', 17.95, 3.77), ('2025-09-09', '225', 15.65, 3.29), ('2025-09-01', '231', 62.84, 13.20),
    ('2025-09-25', '241', 17.72, 3.72), ('2025-07-31', '246', 2534.00, 532.14), ('2025-08-26', '249', 2600.00, 546.00), ('2025-09-14', '250', 40.00, 8.40), ('2025-09-30', '251', 2300.00, 483.00),
    ('2025-10-02', '259', 68.11, 14.30), ('2025-10-14', '271', 25.48, 5.35), ('2025-10-14', '278', 40.00, 8.40), ('2025-10-20', '279', 150.00, 31.50), ('2025-10-01', '289', 62.84, 13.20),
    ('2025-10-25', '290', 17.92, 3.76), ('2025-11-04', '321', 62.84, 13.20), ('2025-11-25', '325', 18.08, 3.80), ('2025-12-04', '349', 62.84, 13.20), ('2025-11-28', '375', 1980.00, 415.80),
    ('2025-12-26', '376', 1980.00, 415.80),
    ('2026-01-31', '19', 14.98, 3.15), ('2026-01-09', '20', 11.37, 2.39), ('2026-01-09', '27', 61.23, 12.86), ('2026-01-02', '29', 62.84, 13.20), ('2026-01-25', '31', 17.72, 3.72),
    ('2026-02-02', '54', 62.84, 13.20), ('2026-03-02', '81', 62.84, 13.20), ('2026-03-01', '98', 2500.00, 525.00),
    ('2026-04-07', '140', 40.00, 8.40), ('2026-04-01', '141', 2640.00, 554.40), ('2026-04-30', '142', 1550.00, 325.50), ('2026-04-25', '146', 188.99, 39.69), ('2026-05-04', '147', 24.17, 5.08),
    ('2026-05-05', '150', 18.49, 3.88), ('2026-05-06', '152', 49.44, 10.38), ('2026-05-07', '156', 40.00, 8.40), ('2026-05-27', '184', 44.64, 9.37), ('2026-05-31', '195', 2100.00, 441.00),
    ('2026-07-07', '251', 40.00, 8.40), ('2026-07-13', '262', 105.67, 22.19), ('2026-08-07', '297', 40.00, 8.40), ('2026-09-07', '315', 40.00, 8.40), ('2026-09-17', '328', 152.79, 32.09),
    ('2026-09-17', '332', -20.35, -4.27), ('2026-09-17', '333', -2.35, -0.49), ('2026-07-08', '347', 364.23, 76.49), ('2026-09-29', '349', 200.00, 42.00), ('2026-07-25', '350', 18.30, 3.84)) m(dia, doc, base, cuota);
  if (select count(*) <> 85 or sum(cuota) <> 5623.01 from _x8_medidas) then
    raise exception 'QBO autoliquidadas · 1900: la lista medida no suma 85 y 5.623,01. No se toca nada.';
  end if;
  select count(*) as n, count(distinct entry_id) as asientos, sum(cuota) as cuota, string_agg(external_number, ',') filter (where de_la_ue) as cual_ue, coalesce(bool_and(buena), false) as buenas,
         (select string_agg(coalesce(p.entry_date, m.dia) || ' ' || coalesce(p.external_series, m.serie) || '/' || coalesce(p.external_number, m.doc), ', ')
            from _x8_plan p full join _x8_medidas m on m.dia = p.entry_date and m.serie = p.external_series and m.doc = p.external_number and m.base = p.base and m.cuota = p.cuota
           where p.line_id is null or m.doc is null) as distintas
    into v_x from _x8_plan;
  if v_x.n <> 85 or v_x.asientos <> 85 or v_x.cuota <> 5623.01 or v_x.cual_ue is distinct from '347' or v_x.distintas is not null or not v_x.buenas then
    raise exception 'QBO autoliquidadas · 1900: no son las que se midieron el 23/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from _x8_plan where chain_seq is null) then
    raise exception 'QBO autoliquidadas · 1900: un asiento no está en la cadena de huellas. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO autoliquidadas · 1900: la cadena de huellas de los asientos ya no cuadra antes de empezar. No se toca nada.';
  end if;
  select min(chain_seq) into v_seq from _x8_plan;
  -- Los siete 303 de antes, con lo que tiene que subir cada uno; el del 4T de 2026, que no se mueve; y el 347 y el 349 de los dos años.
  create temp table _x8_303 on commit drop as
  select p.anio, p.trim, sum(p.base) as base, sum(p.cuota) as cuota,
         public.conta_impuesto_303_desde_libro(v_e, p.anio, p.trim || 'T') as antes
    from _x8_plan p group by p.anio, p.trim
  union all select 2026, 4, 0, 0, public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  select jsonb_agg(to_jsonb(z) order by z.anio, z.book) into v_347 from (select a.anio, x.book, count(*) as n, sum(x.total) as total, count(*) filter (where x.reverse_charge) as auto
    from (values (2025), (2026)) a(anio) cross join lateral public.conta_libro_apuntes_347(v_e, a.anio) x group by a.anio, x.book) z;
  select md5(coalesce(string_agg(to_jsonb(x)::text, ';' order by a.anio, a.trim, x.doc), '')) into v_349
    from (select distinct anio, trim from _x8_303) a cross join lateral public._conta_349_lineas(v_e, a.anio, a.trim || 'T') x;

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.company_id = v_e;
  select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id'] else '{}'::text[] end)::text), '' order by l.id), ''))
    into v_otras_l from public.journal_line l left join _x8_plan p on p.line_id = l.id where l.company_id = v_e;
  select md5(coalesce(string_agg(md5((to_jsonb(v) - case when p.line_id is not null then array['reverse_charge', 'operation_key', 'qualification', 'surcharge_rate'] else '{}'::text[] end)::text), '' order by v.id), ''))
    into v_otras_v from public.vat_book_entry v left join _x8_plan p on p.libro_id = v.id where v.company_id = v_e;

  -- EL RESPALDO. ---------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_xnb8jd_presentados (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('tax_rate_id', l.tax_rate_id) from _x8_plan p join public.journal_line l on l.id = p.line_id;
  insert into public.conta_respaldo_xnb8jd_presentados (tabla, fila, antes)
  select 'vat_book_entry', v.id::text, jsonb_build_object('reverse_charge', v.reverse_charge, 'operation_key', v.operation_key, 'qualification', v.qualification, 'surcharge_rate', v.surcharge_rate)
    from _x8_plan p join public.vat_book_entry v on v.id = p.libro_id;
  insert into public.conta_respaldo_xnb8jd_presentados (tabla, fila, antes)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash)
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;

  -- 1 y 2 · LOS APUNTES Y EL LIBRO. ----------------------------------------------------------------------------------------
  update public.journal_line l set tax_rate_id = v_isp from _x8_plan p where l.id = p.line_id;
  update public.vat_book_entry v set reverse_charge = true, operation_key = '01', qualification = 'S2', surcharge_rate = null
    from _x8_plan p where v.id = p.libro_id;

  -- 3 · LA CADENA, desde el primero que cambia hasta el último, con la función de siempre. -----------------------------------
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO autoliquidadas · 1900 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  -- Los 303: lo de cada trimestre, más devengado; lo mismo a deducir; cada casilla en su sitio; y el devengado, el de la liquidación de ERP10.
  for q in select * from _x8_303 order by anio, trim loop
    v_303d := public.conta_impuesto_303_desde_libro(v_e, q.anio, q.trim || 'T');
    v_c := q.antes->'casillas'; v_d := v_303d->'casillas';
    if (v_303d->>'27')::numeric - (q.antes->>'27')::numeric <> q.cuota or (v_303d->>'45')::numeric <> (q.antes->>'45')::numeric
       or (v_303d->>'46')::numeric - (q.antes->>'46')::numeric <> q.cuota
       or exists (select 1 from (values ('12', q.base), ('13', q.cuota)) k(caja, mas)
                   where coalesce((v_d->>k.caja)::numeric, 0) - coalesce((v_c->>k.caja)::numeric, 0) <> k.mas)
       or v_d - array['12', '13'] is distinct from v_c - array['12', '13'] then
      raise exception 'QBO autoliquidadas · 1900 · comprobación: el 303 del %T de % no se mueve como debe: % → %. No se cambia nada.', q.trim, q.anio, q.antes, v_303d;
    end if;
    if (q.anio, q.trim) <> (2026, 4) and (v_303d->>'27')::numeric is distinct from
         (select sum(l.debit - l.credit) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id
           where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.external_series = '9' and c.code like '477%'
             and extract(year from j.entry_date) = q.anio and extract(quarter from j.entry_date) = q.trim) then
      raise exception 'QBO autoliquidadas · 1900 · comprobación: el devengado del %T de % (%) no es el de la liquidación de ERP10. No se cambia nada.', q.trim, q.anio, v_303d->>'27';
    end if;
  end loop;
  if v_347 is distinct from (select jsonb_agg(to_jsonb(z) order by z.anio, z.book) from (select a.anio, x.book, count(*) as n, sum(x.total) as total, count(*) filter (where x.reverse_charge) as auto
    from (values (2025), (2026)) a(anio) cross join lateral public.conta_libro_apuntes_347(v_e, a.anio) x group by a.anio, x.book) z) then
    raise exception 'QBO autoliquidadas · 1900 · comprobación: el 347 de 2025 o el de 2026 se ha movido. No se cambia nada.';
  end if;
  if v_349 is distinct from (select md5(coalesce(string_agg(to_jsonb(x)::text, ';' order by a.anio, a.trim, x.doc), ''))
    from (select distinct anio, trim from _x8_303) a cross join lateral public._conta_349_lineas(v_e, a.anio, a.trim || 'T') x) then
    raise exception 'QBO autoliquidadas · 1900 · comprobación: el 349 de esos trimestres se ha movido. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
        from public.journal_entry e where e.company_id = v_e) <> v_otras_e
     or (select md5(coalesce(string_agg(md5((to_jsonb(l) - case when p.line_id is not null then array['tax_rate_id'] else '{}'::text[] end)::text), '' order by l.id), ''))
           from public.journal_line l left join _x8_plan p on p.line_id = l.id where l.company_id = v_e) <> v_otras_l
     or (select md5(coalesce(string_agg(md5((to_jsonb(v) - case when p.line_id is not null then array['reverse_charge', 'operation_key', 'qualification', 'surcharge_rate'] else '{}'::text[] end)::text), '' order by v.id), ''))
           from public.vat_book_entry v left join _x8_plan p on p.libro_id = v.id where v.company_id = v_e) <> v_otras_v then
    raise exception 'QBO autoliquidadas · 1900 · comprobación: se ha movido algo que no es de estas compras. No se cambia nada.';
  end if;

  raise notice 'QBO autoliquidadas · 1900: 85 compras del 1T de 2025 al 3T de 2026, autoliquidadas: 5.623,01 € más devengados, como en ERP10; % asientos vueltos a encadenar desde el %.',
    (select count(*) from public.conta_respaldo_xnb8jd_presentados where tabla = 'journal_entry'), v_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
