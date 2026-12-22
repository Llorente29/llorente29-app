-- supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
--
-- QBO · LO QUE PAGOS ENSEÑA POR PAGAR Y NO SE DEBE (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11).
--
-- De dónde sale: al traer 2024, 2025 y 2026 de ERP10 en noviembre, lo pendiente de cada recibida se dedujo leyendo el concepto de los pagos. El
-- pago sin número, el que junta varias facturas o el de un año posterior no se descontó; la retención se restó dos veces; y a las que no casaron con
-- su asiento no se les puso nada, así que salen enteras. Pagos enseña así 278 facturas traídas y 284.848,89 €.
--
-- La vara: la cuenta 40x del proveedor en el diario (el de ERP10 hasta el 31/10/2026 y el de Sumied después), menos lo que siga por pagar de sus
-- facturas hechas en Sumied. Lo que queda es de sus últimas facturas: la suma de cada cuenta tiene que salir exacta. Leído ERP10 en directo el 22/12
-- (solo lectura, asiento a asiento), una diferencia toca esto: el 2/390 de 2026 (139,88 €) era otra vez el 2/306 y allí ya está borrado. En Sumied
-- sigue; aquí no cuenta como deuda, y del diario se ocupa lo que iguala los cambios de ERP10 (ESP7).
--
-- Qué cambia, y nada más, en esas 278: lo pendiente (import_pending) y, si queda a cero, el estado «pagada», como las que entraron ya pagadas. Quedan
-- 260 a cero y 18 por pagar según ERP10, 2.651,30 €. Las 54 sin asiento enlazado siguen sin él (las enlaza otra tanda; esta vale antes o después de aquella).
-- Ningún asiento, ni apunte, ni línea del libro de IVA, ni importe de ninguna factura cambia. En ERP10 no se toca nada.
--
-- PARA, sin tocar nada, si los recuentos y las sumas no son los medidos el 22/12 o si una cuenta no sale exacta.
--
-- destruye: update en supplier_invoice. Por eso pide autorizo. Con su respaldo (conta_respaldo_6ukqc8_pagos) para la vuelta atrás. Nada en el camino
-- del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1100_6ukqc8_pagos_pendientes_falsos.down.sql

create table if not exists public.conta_respaldo_6ukqc8_pagos (
  id     uuid primary key,
  queda  numeric(14,2) not null,
  antes  jsonb not null,
  at     timestamptz not null default now()
);
comment on table public.conta_respaldo_6ukqc8_pagos is
  'QBO · lo que Pagos enseñaba por pagar y no se debe (22/12): la fila entera, antes de la 20261223T1100, de cada recibida traída que cambia, y lo que le deja por pagar: para la vuelta atrás.';
alter table public.conta_respaldo_6ukqc8_pagos enable row level security;
revoke all on public.conta_respaldo_6ukqc8_pagos from public, anon, authenticated;

-- Los candados de lo que trae solo de ERP10 (ESP6), en su orden: que no entre un pago a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_x record; v_n int; v_otras text; v_asientos text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO pagos · 1100: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_6ukqc8_pagos) then
    raise exception 'QBO pagos · 1100: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- LO QUE HAY QUE HACER, medido entero antes de escribir nada. ----------------------------------------------------------
  create temp table _pg_ficha on commit drop as
  select i.id, coalesce(i.invoice_number, '') as num, i.invoice_date, i.grand_total as total, i.journal_entry_id, c.pendiente as antes
    from public.supplier_invoice i join public.conta_recibida_pago c on c.invoice_id = i.id
   where i.company_id = v_e and i.source = 'traida' and i.status = 'aprobada' and c.pendiente >= 0.005;
  perform 1 from public.supplier_invoice i where i.id in (select id from _pg_ficha) for update;
  -- Los asientos de recibida traídos de ERP10 (serie 2) con su cuenta de proveedor.
  create temp table _pg_asiento on commit drop as
  select j.id as entry_id, j.entry_date, j.concept, (array_agg(l.company_account_id))[1] as c40, count(distinct l.company_account_id) as n40, sum(l.credit - l.debit) as total
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.external_series = '2' and c.code ~ '^4[01]'
   group by j.id;
  -- El de cada ficha: el suyo o, si va suelta, el que nadie tiene con su número y su total (sin número, con su fecha).
  create temp table _pg_suyo on commit drop as
  select f.id, a.entry_id, a.entry_date, a.c40, a.n40, a.total as total_asiento
    from _pg_ficha f join _pg_asiento a on case when f.journal_entry_id is not null then a.entry_id = f.journal_entry_id
      else a.total = f.total and (case when f.num <> '' then starts_with(a.concept, f.num || '-') else a.entry_date = f.invoice_date end)
           and not exists (select 1 from public.supplier_invoice o where o.journal_entry_id = a.entry_id) end;
  -- Lo que se debe por cada cuenta: su saldo menos lo que siga por pagar de lo hecho en Sumied.
  create temp table _pg_cuenta on commit drop as
  select s.c40, s.saldo, coalesce(o.otras, 0) as otras, greatest(s.saldo - coalesce(o.otras, 0), 0) as debe
    from (select l.company_account_id as c40, sum(l.credit - l.debit) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id
           where j.company_id = v_e and j.status = 'validado' and l.company_account_id in (select c40 from _pg_suyo)
             and (j.external_program, j.external_year, j.external_series, j.external_number) is distinct from ('ERP10', '2026', '2', '390')   -- borrado en ERP10
           group by 1) s
    left join (select x.c40, sum(c.pendiente) as otras
                 from public.supplier_invoice i join public.conta_recibida_pago c on c.invoice_id = i.id
                 cross join lateral (select l.company_account_id as c40 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                      where l.entry_id = i.journal_entry_id and a.code ~ '^4[01]' limit 1) x
                where i.company_id = v_e and i.source <> 'traida' and i.status = 'aprobada' and c.pendiente >= 0.005 group by 1) o on o.c40 = s.c40;
  -- Los pagos van a lo más antiguo: lo que se debe es de sus últimas facturas.
  create temp table _pg_queda on commit drop as
  select f.id, f.num, f.antes, f.total, s.c40, k.debe,
         (least(f.total, greatest(k.debe - coalesce(sum(f.total) over (partition by s.c40 order by s.entry_date desc, f.invoice_date desc, f.id rows between unbounded preceding and 1 preceding), 0), 0)))::numeric(14,2) as queda
    from _pg_ficha f join _pg_suyo s on s.id = f.id join _pg_cuenta k on k.c40 = s.c40;

  -- LA GUARDA: lo medido el 22/12. ---------------------------------------------------------------------------------------
  select (select count(*) from _pg_ficha) as fichas, (select sum(antes) from _pg_ficha) as pendiente, (select count(*) from _pg_suyo) as casadas, (select count(distinct id) from _pg_suyo) as ids,
         (select count(distinct entry_id) from _pg_suyo) as asientos, count(*) filter (where queda = 0) as a_cero, sum(queda) as queda, count(*) filter (where queda > 0) as con_deuda,
         md5(string_agg(num || '=' || queda, ';' order by num collate "C", queda) filter (where queda > 0)) as cuales
    into v_x from _pg_queda;
  if v_x.fichas <> 278 or v_x.pendiente <> 284848.89 or v_x.casadas <> 278 or v_x.ids <> 278 or v_x.asientos <> 278 or v_x.a_cero <> 260 or v_x.con_deuda <> 18 or v_x.queda <> 2651.30
     or v_x.cuales <> '9f8b01b2c80630fe4eb89d3a5dedd1a2' then
    raise exception 'QBO pagos · 1100: las que salen por pagar no son las que se midieron el 22/12: %. No se toca nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from _pg_suyo s join _pg_ficha f on f.id = s.id where s.n40 <> 1 or s.total_asiento <> f.total) then
    raise exception 'QBO pagos · 1100: el asiento de una factura no tiene una sola cuenta de proveedor con su total. No se toca nada.';
  end if;
  if exists (select 1 from _pg_queda group by c40 having sum(queda) <> max(debe)) then
    raise exception 'QBO pagos · 1100: una cuenta de proveedor debe más de lo que suman sus facturas por pagar. No se toca nada.';
  end if;
  -- Ninguna otra cuenta de proveedor (400) debe algo que no sea de una factura hecha en Sumied: no se queda deuda sin factura.
  if exists (select 1 from (select l.company_account_id as c40, sum(l.credit - l.debit) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account c on c.id = l.company_account_id
                             where j.company_id = v_e and j.status = 'validado' and c.code ~ '^400' group by 1) s
              where s.saldo > 0 and s.c40 not in (select c40 from _pg_cuenta)
                and s.saldo <> (select coalesce(sum(p.pendiente), 0) from public.supplier_invoice i join public.conta_recibida_pago p on p.invoice_id = i.id
                                 where i.company_id = v_e and i.status = 'aprobada' and exists (select 1 from public.journal_line l where l.entry_id = i.journal_entry_id and l.company_account_id = s.c40))) then
    raise exception 'QBO pagos · 1100: hay una cuenta de proveedor con deuda y sin factura por pagar. No se toca nada.';
  end if;
  if exists (select 1 from public.supplier_invoice_payment p where p.invoice_id in (select id from _pg_ficha))
     or exists (select 1 from public.conta_pago_remesa_linea r where r.invoice_id in (select id from _pg_ficha) and r.removed_at is null)
     or exists (select 1 from public.bank_match_item b where b.supplier_invoice_id in (select id from _pg_ficha)) then
    raise exception 'QBO pagos · 1100: una de estas facturas ya tiene un pago, va en una remesa o está casada con el banco. No se toca nada.';
  end if;

  -- EL RESPALDO, y lo demás para ver al final que no se ha movido. ---------------------------------------------------------
  insert into public.conta_respaldo_6ukqc8_pagos (id, queda, antes) select i.id, q.queda, to_jsonb(i) from public.supplier_invoice i join _pg_queda q on q.id = i.id;
  select md5(coalesce(string_agg(md5(to_jsonb(i)::text), '' order by i.id), '')) into v_otras from public.supplier_invoice i where i.company_id = v_e and i.id not in (select id from _pg_ficha);
  select md5(coalesce(string_agg(j.id::text || coalesce(j.hash, ''), '' order by j.id), '')) || (select count(*) || '·' || coalesce(sum(v.tax_amount), 0) from public.vat_book_entry v where v.company_id = v_e)
    into v_asientos from public.journal_entry j where j.company_id = v_e;

  update public.supplier_invoice i set import_pending = q.queda, updated_at = now() from _pg_queda q where i.id = q.id;
  update public.supplier_invoice i set status = 'pagada' from _pg_queda q where i.id = q.id and q.queda = 0;
  get diagnostics v_n = row_count;
  if v_n <> 260 then raise exception 'QBO pagos · 1100: ha dado por pagadas % y no 260. No se cambia nada.', v_n; end if;

  -- LA COMPROBACIÓN. -----------------------------------------------------------------------------------------------------
  select count(*) as n, sum(c.pendiente) as pendiente into v_x
    from public.supplier_invoice i join public.conta_recibida_pago c on c.invoice_id = i.id where i.company_id = v_e and i.source = 'traida' and c.estado <> 'pagada' and c.pendiente >= 0.005;
  if v_x.n <> 18 or v_x.pendiente <> 2651.30 then
    raise exception 'QBO pagos · 1100 · comprobación: no ha quedado como se esperaba: %. No se cambia nada.', to_jsonb(v_x);
  end if;
  if exists (select 1 from public.supplier_invoice i join public.conta_respaldo_6ukqc8_pagos b on b.id = i.id
              where to_jsonb(i) - array['import_pending', 'status', 'updated_at'] <> b.antes - array['import_pending', 'status', 'updated_at']) then
    raise exception 'QBO pagos · 1100 · comprobación: ha cambiado en una factura algo que no tocaba. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(md5(to_jsonb(i)::text), '' order by i.id), '')) from public.supplier_invoice i where i.company_id = v_e and i.id not in (select id from _pg_ficha)) <> v_otras
     or (select md5(coalesce(string_agg(j.id::text || coalesce(j.hash, ''), '' order by j.id), '')) || (select count(*) || '·' || coalesce(sum(v.tax_amount), 0) from public.vat_book_entry v where v.company_id = v_e)
           from public.journal_entry j where j.company_id = v_e) <> v_asientos then
    raise exception 'QBO pagos · 1100 · comprobación: se ha movido algo que no es de estas facturas. No se cambia nada.';
  end if;

  raise notice 'QBO pagos · 1100: de 278 facturas y 284.848,89 por pagar a 18 y 2.651,30; 260 quedan pagadas.';
end $$;
