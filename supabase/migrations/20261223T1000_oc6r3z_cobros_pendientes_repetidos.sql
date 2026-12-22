-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261223_oc6r3z_cobros_pendientes_repetidos_prueba.sql
-- (Solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 20261223T0910.)
--
-- supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
--
-- QBO · LO QUE COBROS ENSEÑA PENDIENTE Y NO SE DEBE (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11).
--
-- De dónde sale: al traer 2024, 2025 y 2026 de ERP10 en noviembre,
--   · las facturas se leyeron por páginas sin orden y unas salieron dos (y hasta tres) veces: 279 fichas son copia de otra. 275 no tienen
--     asiento y 4 (4/8, 4/9, 4/10 y 4/11 de 2026) se quedaron enganchadas al asiento de su cobro;
--   · 30 de 2024 no casaron con su asiento (otro NIF en ERP10, casi todas) y se quedaron sueltas;
--   · lo pendiente de cada factura se dedujo leyendo el concepto de los cobros, año a año: lo cobrado en un año posterior, con un concepto
--     sin número o con un abono no se descontó, y 690 facturas enseñan pendiente con la cuenta de su cliente a cero.
-- Cobros suma así 146.061,07 € de facturas traídas: 28.770,29 de las copias, 2.941,51 de las 30 de 2024 y
-- 114.349,27 de las demás.
--
-- La vara: la cuenta 43x del cliente en el diario, que es el de ERP10 hasta el 31/10/2026 (el día antes del de inicio) y el de Sumied después.
--
-- Qué cambia:
--   1 · Las 279 copias, fuera. Solo si su factura buena está, con su asiento y con el mismo número, fecha, base, cuota, total y cliente; si en el
--       diario hay un solo asiento con ese número; y si nada en la base apunta a la copia (cobros, recibos, avisos, enlaces, PDF…).
--   2 · Sus facturas buenas (y 6 que ya no tienen otra igual) dejan de ir marcadas «repetida en ERP10»: ninguna lo es.
--   3 · Las 30 de 2024: enlazadas a su asiento, en la ficha del cliente de su cuenta y sin nada pendiente. Conservan el nombre y el NIF de ERP10.
--   4 · Lo pendiente de las 690: el saldo de la cuenta de su cliente al 31/10/2026, menos lo cobrado después con su número. Queda en cero en
--       689, y en 112,11 € en la 2026/1/271, que es lo único que se debe.
-- Ningún asiento, ni apunte, ni línea del libro de IVA, ni importe de ninguna factura cambia. En ERP10 no se toca nada.
--
-- PARA, sin tocar nada, si los recuentos y las sumas no son los medidos el 22/12 o si algo no cumple lo de arriba.
--
-- destruye: delete y update en customer_invoice. Por eso pide autorizo. Con su respaldo entero (conta_respaldo_oc6r3z_cobros) para la vuelta
-- atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1000_oc6r3z_cobros_pendientes_repetidos.down.sql

create table if not exists public.conta_respaldo_oc6r3z_cobros (
  id     uuid primary key,
  que    text not null check (que in ('copia', 'buena', 'enlazada', 'pendiente')),
  antes  jsonb not null,
  at     timestamptz not null default now()
);
comment on table public.conta_respaldo_oc6r3z_cobros is
  'QBO · lo pendiente que no se debe (22/12): la fila entera, antes de la 20261223T1000, de cada factura traída que borra (copia) o cambia: para la vuelta atrás.';
alter table public.conta_respaldo_oc6r3z_cobros enable row level security;
revoke all on public.conta_respaldo_oc6r3z_cobros from public, anon, authenticated;

-- Primero los candados y después la tabla, como lo que trae solo de ERP10 (ESP6): al revés, los dos se esperarían.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc     constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_antes_inicio constant date := '2026-10-31';
  v_x record; r record; v_n int; v_otras text; v_asientos text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO cobros · 1000: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_oc6r3z_cobros) then
    raise exception 'QBO cobros · 1000: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- LO QUE HAY QUE HACER, medido entero antes de escribir nada. ----------------------------------------------------------
  -- Los asientos de factura traídos de ERP10 (serie 1), por número.
  create temp table _oc_asiento on commit drop as
  select j.id as entry_id, split_part(j.concept, '-', 1) as num, j.entry_date, extract(year from j.entry_date)::int as ejercicio, x.c43, x.n43, x.total
    from public.journal_entry j
    cross join lateral (select (array_agg(l.company_account_id))[1] as c43, count(*) as n43, sum(l.debit - l.credit) as total
                          from public.journal_line l join public.company_account c on c.id = l.company_account_id
                         where l.entry_id = j.id and c.code ~ '^4[34]') x
   where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.external_series = '1';
  create index on _oc_asiento (num, ejercicio);
  create index on _oc_asiento (entry_id);
  -- Las sueltas (sin asiento, o con uno que no es de factura: el de su cobro): copia de una buena, o sin ninguna.
  create temp table _oc_suelta on commit drop as
  select i.id, i.number_text as num, i.fiscal_year, i.total, i.import_repeated, i.entry_id as de_su_cobro,
         (select b.id from public.customer_invoice b
           where b.company_id = v_e and b.origin = 'traida' and b.status = 'emitida' and b.entry_id in (select entry_id from _oc_asiento) and b.series_code = i.series_code and b.number = i.number and b.fiscal_year = i.fiscal_year
             and b.number_text = i.number_text and b.issue_date = i.issue_date and b.base = i.base and b.tax = i.tax and b.withholding_amount = i.withholding_amount
             and b.total = i.total and b.customer = i.customer) as buena,
         (select count(*) from _oc_asiento a where a.num = i.number_text and a.ejercicio = i.fiscal_year) as asientos,
         a.entry_id, a.c43, a.n43, a.total as total_asiento, k.entity_id::uuid as party
    from public.customer_invoice i
    left join _oc_asiento a on a.num = i.number_text and a.entry_date = i.issue_date
    left join public.company_account_link k on k.company_id = v_e and k.entity = 'customer' and k.role = 'principal' and k.company_account_id = a.c43
   where i.company_id = v_e and i.origin = 'traida'
     and (i.entry_id is null or exists (select 1 from public.journal_entry j where j.id = i.entry_id and j.source_type = 'migrated' and j.external_series = '3'));
  -- Las que tienen asiento y enseñan pendiente: lo que de verdad queda. Lo cobrado después, menos lo devuelto, en los asientos que la nombran. Si
  -- la cuenta ya estaba a cero el 31/10/2026, no quedaba nada: un cobro posterior con ese número está de más y no cambia lo pendiente.
  create temp table _oc_pend on commit drop as
  select i.id, i.number_text as num, i.issue_date, i.total, i.import_pending as antes, a.c43, a.n43, s.saldo, d.cobrado, d.varias,
         case when i.issue_date <= v_antes_inicio and s.saldo <= 0 then 0
              when i.issue_date <= v_antes_inicio then least(i.import_pending, s.saldo) - d.cobrado else i.import_pending - d.cobrado end as queda
    from public.customer_invoice i
    left join _oc_asiento a on a.entry_id = i.entry_id
    cross join lateral (select coalesce(sum(l.debit - l.credit), 0) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                         where l.company_account_id = a.c43 and j.status = 'validado' and j.entry_date <= v_antes_inicio) s
    cross join lateral (select coalesce(sum(l.credit - l.debit), 0) as cobrado, count(*) <> count(distinct j.id) as varias
                          from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                         where l.company_account_id = a.c43 and j.status = 'validado' and j.entry_date > v_antes_inicio and j.id <> i.entry_id
                           and j.concept ~ ('(^|[^0-9/])' || i.number_text || '($|[^0-9/])')) d
   where i.company_id = v_e and i.origin = 'traida' and i.entry_id is not null and i.total > 0 and i.import_pending > 0 and i.id not in (select id from _oc_suelta);

  -- LA GUARDA: lo medido el 22/12. ---------------------------------------------------------------------------------------
  select count(*) as n, count(distinct id) as ids, count(buena) as copias, count(distinct buena) as buenas, count(*) filter (where buena is null) as sin_asiento, count(de_su_cobro) as del_cobro,
         sum(total) filter (where buena is not null) as total_copias, sum(total) filter (where buena is null) as total_sin
    into v_x from _oc_suelta;
  if v_x.n <> 309 or v_x.ids <> 309 or v_x.copias <> 279 or v_x.buenas <> 273 or v_x.sin_asiento <> 30 or v_x.del_cobro <> 4 or v_x.total_copias <> 27984.93 or v_x.total_sin <> 4471.51 then
    raise exception 'QBO cobros · 1000: las sueltas no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from _oc_suelta where asientos <> 1 or entry_id is null or n43 <> 1 or total_asiento <> total) then
    raise exception 'QBO cobros · 1000: una suelta no tiene un solo asiento con su número, su fecha y su total. No se toca nada.';
  end if;
  if exists (select 1 from _oc_suelta s where (s.buena is null and s.de_su_cobro is not null) or s.buena is not null and (not s.import_repeated or s.entry_id is distinct from (select b.entry_id from public.customer_invoice b where b.id = s.buena))) then
    raise exception 'QBO cobros · 1000: el asiento de una copia no es el de su factura buena. No se toca nada.';
  end if;
  if exists (select 1 from _oc_suelta s where s.buena is null and (s.party is null or exists (select 1 from public.customer_invoice b where b.entry_id = s.entry_id)
              or (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                   where l.company_account_id = s.c43 and j.status = 'validado' and j.entry_date <= v_antes_inicio) <> 0)) then
    raise exception 'QBO cobros · 1000: una de las 30 de 2024 no tiene cliente, su asiento ya es de otra factura o la cuenta de su cliente no estaba a cero el 31/10/2026. No se toca nada.';
  end if;
  -- Nada apunta a ninguna copia: se mira en todas las tablas con una clave a la factura.
  for r in select c.conrelid::regclass as tabla, a.attname as columna from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.customer_invoice'::regclass and cardinality(c.conkey) = 1 loop
    execute format('select count(*) from %s x join _oc_suelta s on s.id = x.%I where s.buena is not null', r.tabla, r.columna) into v_n;
    if v_n > 0 then raise exception 'QBO cobros · 1000: % filas de % son de una copia: se perderían. No se toca nada.', v_n, r.tabla; end if;
  end loop;
  if exists (select 1 from public.conta_qbo_simplificada_emitida q join _oc_suelta s on s.id = q.invoice_id) then   -- sin clave ajena
    raise exception 'QBO cobros · 1000: una suelta es una simplificada emitida en Sumied. No se toca nada.';
  end if;
  if exists (select 1 from _oc_suelta s join public.customer_invoice i on i.id = s.id where s.buena is not null and (i.pdf_path is not null or i.sent_at is not null or i.hash is not null)) then
    raise exception 'QBO cobros · 1000: una copia tiene PDF, envío o huella. No se toca nada.';
  end if;

  select count(*) as n, sum(antes) as antes, count(*) filter (where queda = 0) as a_cero, sum(queda) as queda, min(num) filter (where queda <> 0) as cual,
         count(*) filter (where c43 is null or n43 <> 1 or queda < 0 or queda > antes) as mal, count(*) filter (where saldo > 0 and issue_date <= v_antes_inicio) as con_saldo,
         count(distinct c43) filter (where saldo > 0 and issue_date <= v_antes_inicio) as cuentas_con_saldo
    into v_x from _oc_pend;
  if v_x.n <> 690 or v_x.antes <> 114349.27 or v_x.a_cero <> 689 or v_x.queda <> 112.11 or v_x.cual <> '2026/1/271' or v_x.mal <> 0 or v_x.con_saldo <> 4 or v_x.cuentas_con_saldo <> 4 then
    raise exception 'QBO cobros · 1000: las que enseñan pendiente no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  -- Ninguna deuda de cliente en otra cuenta (431, 436, otra 430…): el 31/10/2026 solo debían esas 4 cuentas.
  if (select array_agg(c43 order by c43) from (select l.company_account_id as c43 from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account c on c.id = l.company_account_id
                       where j.company_id = v_e and j.status = 'validado' and j.entry_date <= v_antes_inicio and c.code ~ '^4[34]' group by 1 having sum(l.debit - l.credit) > 0) q)
       is distinct from (select array_agg(c43 order by c43) from _oc_pend where saldo > 0 and issue_date <= v_antes_inicio) then
    raise exception 'QBO cobros · 1000: el 31/10/2026 debía dinero alguna cuenta de cliente que no es de las 4 medidas. No se toca nada.';
  end if;
  -- De las que se dan por cobradas después: ningún cobro repartido ni nada al debe de su cuenta que no sea una factura (una devolución).
  if exists (select 1 from _oc_pend p where p.cobrado <> 0 and p.queda <> p.antes and (p.saldo > 0 or p.issue_date > v_antes_inicio)
              and (p.varias or exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                                        where l.company_account_id = p.c43 and j.status = 'validado' and j.entry_date > v_antes_inicio and l.debit > 0
                                          and j.source_type not in ('customer_invoice', 'migrated')))) then
    raise exception 'QBO cobros · 1000: una factura cobrada después del 31/10/2026 tiene una devolución o un cobro repartido. No se toca nada.';
  end if;
  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id in (select id from _oc_pend union all select id from _oc_suelta)) then
    raise exception 'QBO cobros · 1000: una de estas facturas ya tiene un cobro apuntado en Sumied: se descontaría dos veces. No se toca nada.';
  end if;

  -- Las que dejan de ir marcadas «repetida en ERP10»: las que se quedan y no tienen otra que se quede con el mismo número.
  create temp table _oc_unica on commit drop as
  select i.id from public.customer_invoice i
   where i.company_id = v_e and i.origin = 'traida' and i.import_repeated and i.id not in (select id from _oc_suelta)
     and not exists (select 1 from public.customer_invoice o where o.company_id = v_e and o.id not in (select id from _oc_suelta) and o.id <> i.id and o.series_code = i.series_code
                       and o.fiscal_year = i.fiscal_year and o.number = i.number);
  if (select count(*) from _oc_unica) <> 279 then
    raise exception 'QBO cobros · 1000: las marcadas «repetida» que ya no lo serán son %, y no 279. No se toca nada.', (select count(*) from _oc_unica);
  end if;

  -- EL RESPALDO: la fila entera de todas. ----------------------------------------------------------------------------------
  insert into public.conta_respaldo_oc6r3z_cobros (id, que, antes)
  select i.id, case when s.buena is not null then 'copia' when s.id is not null then 'enlazada' when p.id is not null then 'pendiente' else 'buena' end, to_jsonb(i)
    from public.customer_invoice i left join _oc_suelta s on s.id = i.id left join _oc_pend p on p.id = i.id left join _oc_unica u on u.id = i.id
   where s.id is not null or p.id is not null or u.id is not null;

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5(to_jsonb(i)::text), '' order by i.id), '')) into v_otras from public.customer_invoice i
   where i.account_id = v_acc and i.id not in (select id from public.conta_respaldo_oc6r3z_cobros);
  select md5(coalesce(string_agg(j.id::text || coalesce(j.hash, ''), '' order by j.id), '')) || (select count(*) || '·' || coalesce(sum(v.tax_amount), 0) from public.vat_book_entry v where v.company_id = v_e)
    into v_asientos from public.journal_entry j where j.company_id = v_e;

  -- 1 · LAS COPIAS, FUERA. 2 · Y sus buenas ya no están repetidas. ----------------------------------------------------------
  delete from public.customer_invoice i using _oc_suelta s where s.buena is not null and i.id = s.id;
  get diagnostics v_n = row_count;
  if v_n <> 279 then raise exception 'QBO cobros · 1000: ha borrado % y no 279. No se cambia nada.', v_n; end if;
  update public.customer_invoice i set import_repeated = false, updated_at = now() from _oc_unica u where i.id = u.id;
  -- 3 · LAS 30 DE 2024. ----------------------------------------------------------------------------------------------------
  update public.customer_invoice i set entry_id = s.entry_id, party_id = s.party, import_mark = null, import_pending = 0, updated_at = now()
    from _oc_suelta s where s.buena is null and i.id = s.id;
  -- 4 · LO PENDIENTE. ------------------------------------------------------------------------------------------------------
  update public.customer_invoice i set import_pending = p.queda, updated_at = now() from _oc_pend p where i.id = p.id;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  select count(*) filter (where i.entry_id is null) as sueltas, count(*) filter (where i.total > 0 and c.pendiente >= 0.005) as con_pendiente,
         coalesce(sum(c.pendiente) filter (where i.total > 0), 0) as pendiente, count(*) filter (where i.import_repeated) as repetidas
    into v_x from public.customer_invoice i join public.conta_factura_cobro c on c.invoice_id = i.id where i.company_id = v_e and i.origin = 'traida';
  if v_x.sueltas <> 0 or v_x.con_pendiente <> 1 or v_x.pendiente <> 112.11 or v_x.repetidas <> 0 then
    raise exception 'QBO cobros · 1000 · comprobación: no ha quedado como se esperaba: %. No se cambia nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from public.customer_invoice i join public.conta_respaldo_oc6r3z_cobros b on b.id = i.id
              where to_jsonb(i) - array['entry_id', 'party_id', 'import_mark', 'import_pending', 'import_repeated', 'updated_at']
                    <> b.antes - array['entry_id', 'party_id', 'import_mark', 'import_pending', 'import_repeated', 'updated_at']
                 or (b.que <> 'enlazada' and (to_jsonb(i)->'entry_id' <> b.antes->'entry_id' or to_jsonb(i)->'party_id' <> b.antes->'party_id'))) then
    raise exception 'QBO cobros · 1000 · comprobación: ha cambiado en una factura algo que no tocaba. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(md5(to_jsonb(i)::text), '' order by i.id), '')) from public.customer_invoice i
       where i.account_id = v_acc and i.id not in (select id from public.conta_respaldo_oc6r3z_cobros)) <> v_otras
     or (select md5(coalesce(string_agg(j.id::text || coalesce(j.hash, ''), '' order by j.id), '')) || (select count(*) || '·' || coalesce(sum(v.tax_amount), 0) from public.vat_book_entry v where v.company_id = v_e)
           from public.journal_entry j where j.company_id = v_e) <> v_asientos then
    raise exception 'QBO cobros · 1000 · comprobación: se ha movido algo que no es de estas facturas. No se cambia nada.';
  end if;

  raise notice 'QBO cobros · 1000: 279 copias fuera, 279 sin la marca de repetida, 30 de 2024 con su asiento y 689 a cero; pendiente de lo traído: de 146.061,07 a 112,11 (la 2026/1/271).';
end $$;

alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
