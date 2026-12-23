-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261223_wdpn13_cn5f_fichas_como_erp10_prueba.sql
--
-- supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
--
-- QBO · 41 FACTURAS RECIBIDAS CUYA FICHA NO DICE LO QUE DICE ERP10 (23/12). Solo la empresa de QBO. Ni nombres ni NIF aquí (T11).
-- Salen de la primera pasada entera del cuadre de cada noche.
--
-- De dónde salen:
--   · 37 con retención del 1 %: su asiento, traído de ERP10, lleva su línea de la 4751 (681,83 €), pero al traerlas en noviembre no había en
--     Sumied un tipo del 1 % y la ficha se quedó sin la retención. El tipo («estimacion_objetiva») está desde el 22/12.
--   · 4 con la fecha del asiento en vez de la suya (la 20261223T1240 las hizo desde el asiento): 2/11 de 2025 y 2/30, 2/77 y 2/248 de 2026.
--     La 2/248 dice en ERP10 01/07/2022: tiene pinta de errata, y se copia igual (Sumied es el espejo de ERP10).
--
-- Qué cambia: SOLO la ficha (supplier_invoice): la retención con su tipo y su base en 37, y la fecha en 4. Ni un asiento, ni un apunte, ni una
-- línea del libro de IVA. Lo pagado y lo pendiente no se tocan (el total de la ficha ya es el neto).
--
-- NINGÚN IMPUESTO SE MUEVE, y se comprueba aquí mismo: el 303 de los ocho trimestres de 2025 y 2026 y el 347 de los dos años, hasta el
-- 31/10/2026, apunte a apunte, antes y después. El 111 y el 190 de una sociedad salen del diario, que no se toca. Si algo se mueve, PARA.
--
-- PARA también si los recuentos o las sumas no son los medidos el 23/12, o si la retención no es el 1 % de la base al céntimo.
--
-- destruye: update en supplier_invoice. Por eso pide autorizo. Con su respaldo (conta_respaldo_wdpn13_fichas) para la vuelta atrás.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261223T1910_wdpn13_cn5f_fichas_como_erp10.down.sql

create table if not exists public.conta_respaldo_wdpn13_fichas (
  invoice_id uuid primary key,
  que        text not null check (que in ('retencion', 'fecha')),
  antes      jsonb not null,
  despues    jsonb not null,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_wdpn13_fichas is
  'QBO · 41 facturas recibidas (23/12): la retención o la fecha que tenía la ficha antes de la 20261223T1910, y la que se le puso: para la vuelta atrás.';
alter table public.conta_respaldo_wdpn13_fichas enable row level security;
revoke all on public.conta_respaldo_wdpn13_fichas from public, anon, authenticated;

-- El candado de lo que trae solo de ERP10 (ESP6): que no entre una factura a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e    constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc  constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_tope constant date := '2026-10-31';
  v_tipo uuid; v_x record; v_n int; v_antes jsonb; v_despues jsonb; v_otras text; v_paso int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO fichas · 1910: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_wdpn13_fichas) then
    raise exception 'QBO fichas · 1910: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  select id into v_tipo from public.withholding_rate where account_id is null and code = 'estimacion_objetiva' and rate = 1 and filed_in = '111';
  if v_tipo is null then raise exception 'QBO fichas · 1910: no encuentro el tipo de retención del 1 %%. No se toca nada.'; end if;
  if public._conta_303_estimacion(v_e) then raise exception 'QBO fichas · 1910: la empresa sale en estimación: su 111 saldría de las fichas. No se toca nada.'; end if;

  -- Las 37: traídas, vivas, sin retención en la ficha y con ella en su asiento.
  create temp table _cn5f_ret on commit drop as
  select i.id, i.tax_base_total as base, sum(l.credit - l.debit) as ret, min(i.grand_total) as total, min(coalesce(i.tax_total, 0)) as cuota
    from public.supplier_invoice i
    join public.journal_entry j on j.id = i.journal_entry_id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id
    join public.company_account a on a.id = l.company_account_id and a.code like '4751%'
   where i.company_id = v_e and i.source = 'traida' and i.discarded_at is null and coalesce(i.withholding_amount, 0) = 0 and j.entry_date <= v_tope
   group by i.id, i.tax_base_total having sum(l.credit - l.debit) <> 0;
  select count(*) n, sum(ret) ret, count(*) filter (where round(base * 0.01, 2) = ret and base + cuota - ret = total) bien into v_x from _cn5f_ret;
  if (v_x.n, v_x.ret, v_x.bien) is distinct from (37::bigint, 681.83::numeric, 37::bigint) then
    raise exception 'QBO fichas · 1910: las de retención no son las medidas el 23/12: %. No se toca nada.', to_jsonb(v_x);
  end if;

  -- Las 4, por su clave de ERP10.
  create temp table _cn5f_fecha on commit drop as
  select i.id, i.invoice_date as antes, d.fecha
    from (values ('2025', '11', date '2025-01-01', date '2024-11-30'), ('2026', '30', date '2026-01-01', date '2025-12-25'),
                 ('2026', '77', date '2026-03-16', date '2025-11-13'), ('2026', '248', date '2026-07-01', date '2022-07-01')) d(anio, numero, antes, fecha)
    join public.journal_entry j on j.company_id = v_e and j.external_year = d.anio and j.external_series = '2' and j.external_number = d.numero
                               and j.status = 'validado' and j.entry_date = d.antes
    join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = v_e and i.source = 'traida' and i.discarded_at is null and i.invoice_date = d.antes;
  select count(*) into v_n from _cn5f_fecha;
  if v_n <> 4 then raise exception 'QBO fichas · 1910: las de la fecha no son las 4 medidas el 23/12: %. No se toca nada.', v_n; end if;
  if exists (select 1 from _cn5f_ret join _cn5f_fecha using (id)) then raise exception 'QBO fichas · 1910: una factura está en las dos listas. No se toca nada.'; end if;

  -- Lo demás de estas fichas, que no se tiene que mover.
  select md5(string_agg((to_jsonb(i) - array['withholding_rate_id', 'withholding_base', 'withholding_amount', 'invoice_date', 'updated_at'])::text, '|' order by i.id))
    into v_otras from public.supplier_invoice i where i.id in (select id from _cn5f_ret union all select id from _cn5f_fecha);

  -- El 303 y el 347, antes (paso 1) y después (paso 2).
  for v_paso in 1..2 loop
    select jsonb_object_agg(z.k, z.v) into v_despues from (
      select '303 ' || y || ' ' || p as k, (select count(*) || ' ' || coalesce(sum(x.tax_amount), 0) || ' ' || md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), ''))
                                              from public.conta_impuesto_303_apuntes(v_e, y, p) x where coalesce(x.received_date, x.issue_date) <= v_tope) as v
        from generate_series(2025, 2026) y, unnest(array['1T', '2T', '3T', '4T']) p
      union all
      select '347 ' || y, (select count(*) || ' ' || coalesce(sum(x.total), 0) || ' ' || md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), ''))
                             from public._conta_347_clasificados(v_e, y) x where x.dia <= v_tope)
        from generate_series(2025, 2026) y) z;
    exit when v_paso = 2;
    v_antes := v_despues;

    insert into public.conta_respaldo_wdpn13_fichas (invoice_id, que, antes, despues)
    select i.id, 'retencion', jsonb_build_object('withholding_rate_id', i.withholding_rate_id, 'withholding_base', i.withholding_base, 'withholding_amount', i.withholding_amount),
           jsonb_build_object('withholding_rate_id', v_tipo, 'withholding_base', r.base, 'withholding_amount', r.ret)
      from _cn5f_ret r join public.supplier_invoice i on i.id = r.id
    union all
    select f.id, 'fecha', jsonb_build_object('invoice_date', f.antes), jsonb_build_object('invoice_date', f.fecha) from _cn5f_fecha f;

    update public.supplier_invoice i set withholding_rate_id = v_tipo, withholding_base = r.base, withholding_amount = r.ret from _cn5f_ret r where r.id = i.id;
    get diagnostics v_n = row_count;
    if v_n <> 37 then raise exception 'QBO fichas · 1910: retención en % de 37. No se cambia nada.', v_n; end if;
    -- Sin volver a buscar su liquidación de comisiones por cambiar la fecha: está pagada y casada.
    perform set_config('s01i.sin_buscar', 'si', true);
    update public.supplier_invoice i set invoice_date = f.fecha from _cn5f_fecha f where f.id = i.id;
    get diagnostics v_n = row_count;
    perform set_config('s01i.sin_buscar', '', true);
    if v_n <> 4 then raise exception 'QBO fichas · 1910: fecha en % de 4. No se cambia nada.', v_n; end if;
  end loop;

  if v_antes is distinct from v_despues then
    raise exception 'QBO fichas · 1910 · comprobación: se ha movido un impuesto: antes %, después %. No se cambia nada.', v_antes, v_despues;
  end if;
  if v_otras is distinct from (select md5(string_agg((to_jsonb(i) - array['withholding_rate_id', 'withholding_base', 'withholding_amount', 'invoice_date', 'updated_at'])::text, '|' order by i.id))
                                 from public.supplier_invoice i where i.id in (select id from _cn5f_ret union all select id from _cn5f_fecha)) then
    raise exception 'QBO fichas · 1910 · comprobación: se ha movido otra cosa de estas facturas. No se cambia nada.';
  end if;
  raise notice 'QBO fichas · 1910: 41 facturas como en ERP10: 37 con su retención (681.83) y 4 con su fecha. 303 y 347 sin moverse: %', v_despues;
end $$;
