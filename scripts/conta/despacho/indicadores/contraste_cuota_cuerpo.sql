-- scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
--
-- INDCP · El cuerpo de contraste_cuota.sql, SIN transacción: lo incluye contraste_cuota.sql (dentro de «begin
-- transaction read only … rollback») y la prueba de staging (en su ROLLBACK, con datos inventados). Solo consultas: ni
-- tablas temporales (una transacción de solo lectura no las deja crear), ni escrituras. Necesita :cuenta; el mes del
-- veredicto es :mes (por defecto, noviembre de 2026). Qué saca y los cuatro criterios: la cabecera de
-- contraste_cuota.sql. Deja el veredicto en la variable de psql :veredicto (\gset).
\if :{?mes}
\else
\set mes '''2026-11-01'''
\endif

\echo '== 1 · La cuota por mes (2025-11 a 2026-12): por origen, por clase y la estabilidad'
-- Estabilidad (criterio 4), por cliente frente al mes anterior. Explicadas: el ALTA (cuota en el mes, ninguna en el
-- anterior, y en el anterior o no se le facturó nada o tenía conceptos en espera de patrón, clase «alta») y la BAJA
-- (cuota en el anterior y nada facturado en el mes). Lo demás (subidas, bajadas y las altas y bajas sin explicar) es la
-- variación sin explicar: (cuota del mes − altas explicadas + bajas explicadas − cuota del anterior) ÷ cuota del anterior.
with l as (select * from public._conta_desp_ind_lineas(:cuenta::uuid)),
x as (
  select cliente, mes, sum(base) base, coalesce(sum(base) filter (where origen <> 'no_recurrente'), 0) cuota,
         coalesce(sum(base) filter (where clase = 'alta'), 0) alta
    from l group by cliente, mes
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
), par as (
  select m.mes, j.*
    from mes m
    cross join lateral (
      select coalesce(a.cuota, 0) ahora, coalesce(b.cuota, 0) antes, coalesce(a.base, 0) base_ahora, b.base base_antes,
             coalesce(b.alta, 0) alta_antes
        from (select * from x where x.mes = m.mes) a
        full join (select * from x where x.mes = (m.mes - interval '1 month')::date) b using (cliente)) j
), est as (
  select mes,
         sum(antes) antes, sum(ahora) ahora,
         coalesce(sum(ahora) filter (where antes = 0 and ahora > 0 and (base_antes is null or alta_antes > 0)), 0) altas_expl,
         count(*) filter (where antes = 0 and ahora > 0 and (base_antes is null or alta_antes > 0)) n_altas,
         coalesce(sum(antes) filter (where antes > 0 and base_ahora = 0), 0) bajas_expl,
         count(*) filter (where antes > 0 and base_ahora = 0) n_bajas
    from par group by mes
), t as (
  select m.mes,
         coalesce(sum(l.base) filter (where l.origen <> 'no_recurrente'), 0) cuota,
         count(distinct l.cliente) filter (where l.origen <> 'no_recurrente') clientes_cuota,
         coalesce(sum(l.base) filter (where l.clase = 'ficha'), 0) ficha,
         coalesce(sum(l.base) filter (where l.clase = 'patron'), 0) patron,
         coalesce(sum(l.base) filter (where l.clase = 'extra'), 0) extra,
         coalesce(sum(l.base) filter (where l.clase = 'alta'), 0) alta,
         coalesce(sum(l.base) filter (where l.clase = 'puntual'), 0) puntual,
         coalesce(sum(l.base) filter (where l.clase = 'sin_clasificar'), 0) sin_clasificar,
         coalesce(sum(l.base), 0) facturado
    from mes m left join l on l.mes = m.mes group by m.mes
)
select to_char(t.mes, 'YYYY-MM') mes, round(t.cuota, 2) cuota, t.clientes_cuota, round(t.ficha, 2) ficha, round(t.patron, 2) patron,
       round(t.extra, 2) extra, round(t.alta, 2) alta, round(t.puntual, 2) puntual, round(t.sin_clasificar, 2) sin_clasificar,
       round(t.facturado, 2) facturado, round(100.0 * t.sin_clasificar / nullif(t.facturado, 0), 2) pct_sin_clasificar,
       e.n_altas altas_expl, round(e.altas_expl, 2) altas_expl_eur, e.n_bajas bajas_expl, round(-e.bajas_expl, 2) bajas_expl_eur,
       round(100.0 * (e.ahora - e.altas_expl + e.bajas_expl - e.antes) / nullif(e.antes, 0), 2) pct_sin_explicar
  from t left join est e using (mes) order by t.mes;

\echo '== 2 · Las fichas de la cuenta (conta_cegid_cliente.conceptos)'
select count(*) filter (where c.conceptos is null) ficha_null,
       count(*) filter (where jsonb_typeof(c.conceptos) = 'array' and jsonb_array_length(c.conceptos) = 0) ficha_vacia,
       count(*) filter (where jsonb_typeof(c.conceptos) = 'array' and jsonb_array_length(c.conceptos) > 0) con_conceptos,
       count(*) clientes
  from public.conta_cegid_cliente c where c.account_id = :cuenta::uuid;

\echo '== 3 · Lo facturado, de las tablas, y la diferencia con las líneas (2025-11 a 2026-12) · criterio 1'
with x as (select mes, sum(diezrec) diezrec, sum(sumied) sumied, sum(base) base from public._conta_desp_ind_lineas(:cuenta::uuid) group by mes),
emitida as (
  select e.company_id, e.cliente, e.serie, e.mes mes_txt, to_date(e.mes || '-01', 'YYYY-MM-DD') mes, i.base
    from public.conta_factura_sumied_emitida e
    join public.customer_invoice i on i.id = e.invoice_id and i.account_id = :cuenta::uuid and i.company_id = e.company_id
   where e.account_id = :cuenta::uuid and not e.prueba and i.status = 'emitida'
), diez as (
  select f.company_id, f.cliente, f.serie, f.lineas, f.fecha_cegid,
         date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes, coalesce(f.base, 0) base
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
), doble as (
  select d.mes, sum(case when coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                         then coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe')::numeric else 0 end) eur
    from diez d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.lineas) = 'array' then d.lineas else '[]'::jsonb end) l
   where exists (select 1 from emitida e where e.company_id = d.company_id and e.cliente = d.cliente and e.serie = d.serie and e.mes = d.mes)
     and btrim(coalesce(l->>'codigoConcepto', l->>'codigo', '')) in (
           select btrim(r.concepto) from public.conta_cegid_incidencia r
            where r.account_id = :cuenta::uuid and r.company_id = d.company_id and r.cliente = d.cliente and r.serie = d.serie
              and r.mes = to_char(d.mes, 'YYYY-MM') and r.estado = 'mandada' and r.retirada_at is not null)
   group by d.mes
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
)
select to_char(m.mes, 'YYYY-MM') mes,
       (select count(*) from diez d where d.mes = m.mes) facturas_diezrec,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0), 2) base_diezrec,
       (select count(*) from emitida e where e.mes = m.mes) facturas_sumied,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0), 2) base_sumied,
       round(coalesce((select eur from doble where doble.mes = m.mes), 0), 2) doble,
       round(coalesce((select sum(base) from diez d where d.mes = m.mes), 0) - coalesce((select eur from doble where doble.mes = m.mes), 0)
             - coalesce((select diezrec from x where x.mes = m.mes), 0), 2) dif_diezrec,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0) - coalesce((select sumied from x where x.mes = m.mes), 0), 2) dif_sumied
  from mes m order by m.mes;

\echo '== 4 · El mes de transición (2026-10 a 2026-12)'
with x as (select cliente, mes, sum(diezrec) diezrec, sum(sumied) sumied, sum(base) filter (where origen <> 'no_recurrente') cuota
             from public._conta_desp_ind_lineas(:cuenta::uuid) group by cliente, mes),
diez as (
  select date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes, f.fecha_cegid
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
)
select to_char(m.mes, 'YYYY-MM') mes,
       (select min(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_min_diezrec,
       (select max(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_max_diezrec,
       (select count(*) from x where x.mes = m.mes and x.diezrec > 0 and x.sumied > 0) clientes_en_las_dos,
       (select count(*) from x a where a.mes = (m.mes - interval '1 month')::date and a.cuota > 0
           and not exists (select 1 from x b where b.cliente = a.cliente and b.mes = m.mes)) cuota_antes_y_nada_ahora
  from (select m::date mes from generate_series(date '2026-10-01', date '2026-12-01', interval '1 month') m) m order by m.mes;

\echo '== 5 · Criterio 2 · prueba hacia atrás en el mes del veredicto: los clientes con ficha, su cuota por la ficha y solo por el patrón'
-- Los clientes con conceptos en la ficha facturados en el mes. Cuota por la ficha: sus líneas con un concepto de la
-- ficha. Solo por el patrón: sus líneas con código facturado en 3 de los 4 meses anteriores (lo que diría la regla (b)
-- si no tuvieran ficha). Coinciden: la misma cuota al céntimo (y, aparte, a ±2 %).
with l as (select * from public._conta_desp_ind_lineas(:cuenta::uuid) where mes = :mes::date and con_ficha),
c as (select cliente, coalesce(sum(base) filter (where en_ficha), 0) por_ficha,
             coalesce(sum(base) filter (where concepto <> '' and meses_previos >= 3), 0) por_patron
        from l group by cliente)
select count(*) clientes_con_ficha, round(sum(por_ficha), 2) cuota_ficha, round(sum(por_patron), 2) cuota_patron,
       round(100.0 * (sum(por_patron) - sum(por_ficha)) / nullif(sum(por_ficha), 0), 2) pct_dif_agregada,
       count(*) filter (where round(por_patron, 2) = round(por_ficha, 2)) coinciden,
       round(100.0 * count(*) filter (where round(por_patron, 2) = round(por_ficha, 2)) / nullif(count(*), 0), 1) pct_coinciden,
       round(100.0 * count(*) filter (where abs(por_patron - por_ficha) <= 0.02 * abs(por_ficha)) / nullif(count(*), 0), 1) pct_coinciden_2pct
  from c;

\echo '== 6 · El veredicto del mes: ¿se quita el aviso «En pruebas»?'
-- 1 · al céntimo: dif_sumied = 0 y dif_diezrec = 0 (como la 3);
-- 2 · la cuota por el patrón de los clientes con ficha, ±2 % de la de su ficha (la 5);
-- 3 · lo sin clasificar (clientes sin ficha, ni patrón ni claramente puntual) < 2 % de lo facturado en el mes;
-- 4 · la variación sin explicar de la cuota frente al mes anterior, dentro de ±5 % (la 1).
with l as (select * from public._conta_desp_ind_lineas(:cuenta::uuid)),
emitida as (
  select e.company_id, e.cliente, e.serie, to_date(e.mes || '-01', 'YYYY-MM-DD') mes, i.base
    from public.conta_factura_sumied_emitida e
    join public.customer_invoice i on i.id = e.invoice_id and i.account_id = :cuenta::uuid and i.company_id = e.company_id
   where e.account_id = :cuenta::uuid and not e.prueba and i.status = 'emitida'
), diez as (
  select f.company_id, f.cliente, f.serie, f.lineas, date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes,
         coalesce(f.base, 0) base
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
), doble as (
  select coalesce(sum(case when coalesce(z->>'base', z->>'total', z->>'totalLinea', z->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                           then coalesce(z->>'base', z->>'total', z->>'totalLinea', z->>'importe')::numeric else 0 end), 0) eur
    from diez d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.lineas) = 'array' then d.lineas else '[]'::jsonb end) z
   where d.mes = :mes::date
     and exists (select 1 from emitida e where e.company_id = d.company_id and e.cliente = d.cliente and e.serie = d.serie and e.mes = d.mes)
     and btrim(coalesce(z->>'codigoConcepto', z->>'codigo', '')) in (
           select btrim(r.concepto) from public.conta_cegid_incidencia r
            where r.account_id = :cuenta::uuid and r.company_id = d.company_id and r.cliente = d.cliente and r.serie = d.serie
              and r.mes = to_char(d.mes, 'YYYY-MM') and r.estado = 'mandada' and r.retirada_at is not null)
), f as (
  select coalesce(sum(diezrec), 0) diezrec, coalesce(sum(sumied), 0) sumied, coalesce(sum(base), 0) facturado,
         coalesce(sum(base) filter (where clase = 'sin_clasificar'), 0) sin_clasificar
    from l where mes = :mes::date
), atras as (
  select coalesce(sum(por_ficha), 0) ficha, coalesce(sum(por_patron), 0) patron, count(*) n,
         count(*) filter (where round(por_patron, 2) = round(por_ficha, 2)) iguales
    from (select cliente, coalesce(sum(base) filter (where en_ficha), 0) por_ficha,
                 coalesce(sum(base) filter (where concepto <> '' and meses_previos >= 3), 0) por_patron
            from l where mes = :mes::date and con_ficha group by cliente) c
), x as (
  select cliente, mes, sum(base) base, coalesce(sum(base) filter (where origen <> 'no_recurrente'), 0) cuota,
         coalesce(sum(base) filter (where clase = 'alta'), 0) alta
    from l where mes in (:mes::date, (:mes::date - interval '1 month')::date) group by cliente, mes
), par as (
  select coalesce(a.cuota, 0) ahora, coalesce(b.cuota, 0) antes, coalesce(a.base, 0) base_ahora, b.base base_antes, coalesce(b.alta, 0) alta_antes
    from (select * from x where mes = :mes::date) a
    full join (select * from x where mes = (:mes::date - interval '1 month')::date) b using (cliente)
), est as (
  select coalesce(sum(antes), 0) antes, coalesce(sum(ahora), 0) ahora,
         coalesce(sum(ahora) filter (where antes = 0 and ahora > 0 and (base_antes is null or alta_antes > 0)), 0) altas,
         coalesce(sum(antes) filter (where antes > 0 and base_ahora = 0), 0) bajas
    from par
), e as (select coalesce(sum(base), 0) base from emitida where mes = :mes::date),
d as (select coalesce(sum(base), 0) base from diez where mes = :mes::date),
v as (select round(e.base - f.sumied, 2) dif_sumied, round(d.base - doble.eur - f.diezrec, 2) dif_diezrec,
             round(100.0 * (atras.patron - atras.ficha) / nullif(atras.ficha, 0), 2) pct_atras,
             round(100.0 * atras.iguales / nullif(atras.n, 0), 1) pct_coinciden,
             round(100.0 * f.sin_clasificar / nullif(f.facturado, 0), 2) pct_sin_clasificar,
             round(100.0 * (est.ahora - est.altas + est.bajas - est.antes) / nullif(est.antes, 0), 2) pct_sin_explicar,
             round(est.ahora, 2) cuota, round(est.antes, 2) cuota_anterior
        from f, e, d, doble, atras, est)
select to_char(:mes::date, 'YYYY-MM') mes_veredicto, dif_sumied, dif_diezrec, pct_atras, pct_coinciden, pct_sin_clasificar,
       pct_sin_explicar, cuota, cuota_anterior,
       case when dif_sumied = 0 and dif_diezrec = 0 and abs(pct_atras) <= 2 and pct_sin_clasificar < 2 and abs(pct_sin_explicar) <= 5
            then 'SÍ: se quita el aviso'
            else 'NO: el aviso se queda (' || concat_ws(', ',
                   case when dif_sumied <> 0 or dif_diezrec <> 0 then 'no cuadra al céntimo' end,
                   case when coalesce(abs(pct_atras), 100) > 2
                        then format('el patrón se aparta de la ficha %s %%', coalesce(pct_atras::text, 'sin clientes con ficha')) end,
                   case when coalesce(pct_sin_clasificar, 100) >= 2 then format('lo sin clasificar llega al 2 %% (%s %%)', pct_sin_clasificar) end,
                   case when coalesce(abs(pct_sin_explicar), 100) > 5
                        then format('la cuota varía sin explicar %s %%', coalesce(pct_sin_explicar::text, 'sin mes anterior')) end
                   ) || ')' end veredicto
  from v \gset
\echo 'mes' :mes_veredicto '· dif_sumied' :dif_sumied '· dif_diezrec' :dif_diezrec '· patrón frente a ficha' :pct_atras '% (coinciden' :pct_coinciden '%) · sin clasificar' :pct_sin_clasificar '% · sin explicar' :pct_sin_explicar '% · cuota' :cuota '· anterior' :cuota_anterior
\echo 'VEREDICTO:' :veredicto
