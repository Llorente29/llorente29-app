-- scripts/conta/despacho/indicadores/contraste_cuota_cuerpo.sql
--
-- INDCR · (IND-C1, 19/12: la cuota sale de conta_linea) El cuerpo de contraste_cuota.sql, SIN transacción: lo incluye contraste_cuota.sql (dentro de «begin
-- transaction read only … rollback») y la prueba de staging (en su ROLLBACK, con datos inventados). Solo consultas: ni
-- tablas temporales (una transacción de solo lectura no las deja crear), ni escrituras. Necesita :cuenta. Qué saca y el
-- criterio del aviso «En pruebas»: la cabecera de contraste_cuota.sql. Deja el veredicto de noviembre en la variable de
-- psql :veredicto (\gset).

\echo '== 1 · La cuota nueva por mes (2025-11 a 2026-12)'
with x as (select * from public._conta_desp_ind_facturado(:cuenta::uuid)), cli as (
  select cliente, mes, recurrente v from x where recurrente > 0
), mes as (
  select m::date mes from generate_series(date '2025-11-01', date '2026-12-01', interval '1 month') m
), t as (
  select m.mes,
         coalesce((select sum(v) from cli where cli.mes = m.mes), 0) cuota,
         coalesce((select sum(no_recurrente) from x where x.mes = m.mes), 0) no_rec,
         coalesce((select sum(diezrec) from x where x.mes = m.mes), 0) diezrec,
         coalesce((select sum(sumied) from x where x.mes = m.mes), 0) sumied
    from mes m
)
select to_char(t.mes, 'YYYY-MM') mes,
       round(t.cuota, 2) cuota,
       (select count(*) from cli where cli.mes = t.mes) clientes_cuota,
       round(t.no_rec, 2) no_recurrente,
       round(t.diezrec, 2) ingresos_diezrec,
       round(t.sumied, 2) ingresos_sumied,
       round(t.cuota, 2) casa_eur,
       round(100.0 * t.cuota / nullif(t.diezrec + t.sumied, 0), 2) pct_casa,
       round(100.0 * t.no_rec / nullif(t.diezrec + t.sumied, 0), 2) pct_sin_casar,
       (select count(*) from cli a where a.mes = t.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (t.mes - interval '1 month')::date)) altas,
       round(coalesce((select sum(a.v) from cli a where a.mes = t.mes
           and not exists (select 1 from cli b where b.cliente = a.cliente and b.mes = (t.mes - interval '1 month')::date)), 0), 2) altas_eur,
       (select count(*) from cli b where b.mes = (t.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = t.mes)) bajas,
       round(-coalesce((select sum(b.v) from cli b where b.mes = (t.mes - interval '1 month')::date
           and not exists (select 1 from cli a where a.cliente = b.cliente and a.mes = t.mes)), 0), 2) bajas_eur,
       (select count(*) from x where x.mes = t.mes and x.sin_ficha) clientes_sin_cuota,
       round(coalesce((select sum(no_recurrente) from x where x.mes = t.mes and x.sin_ficha), 0), 2) sin_cuota_eur
  from t order by t.mes;

\echo '== 2 · Las cuotas de Sumied de la cuenta (conta_linea, tipo cuota) vivas el 2026-11-01'
select count(*) lineas_vivas,
       count(*) filter (where l.suscripcion_gc_id is not null) con_suscripcion_gc,
       count(distinct l.party_id) fichas_con_cuota,
       (select count(*) from public.conta_cobro_cliente k where k.account_id = :cuenta::uuid and k.codigo_cliente is not null) fichas_con_codigo
  from public.conta_linea l
 where l.account_id = :cuenta::uuid and l.tipo = 'cuota' and l.desde <= date '2026-11-30'
   and (l.hasta is null or l.hasta >= date '2026-11-01') and (l.baja_el is null or l.baja_el >= date '2026-11-01');

\echo '== 3 · Lo facturado, de las tablas, y la diferencia con la 1 (2025-11 a 2026-12)'
with x as (select * from public._conta_desp_ind_facturado(:cuenta::uuid)), emitida as (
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
), f as (
  select mes, sum(diezrec) diezrec, sum(sumied) sumied from x group by mes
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
             - coalesce((select diezrec from f where f.mes = m.mes), 0), 2) dif_diezrec,
       round(coalesce((select sum(base) from emitida e where e.mes = m.mes), 0) - coalesce((select sumied from f where f.mes = m.mes), 0), 2) dif_sumied
  from mes m order by m.mes;

\echo '== 4 · El mes de transición (2026-10 a 2026-12)'
with x as (select * from public._conta_desp_ind_facturado(:cuenta::uuid)), emitida as (
  select e.company_id, e.cliente, e.serie, e.mes mes_txt, to_date(e.mes || '-01', 'YYYY-MM-DD') mes, i.base
    from public.conta_factura_sumied_emitida e
    join public.customer_invoice i on i.id = e.invoice_id and i.account_id = :cuenta::uuid and i.company_id = e.company_id
   where e.account_id = :cuenta::uuid and not e.prueba and i.status = 'emitida'
), diez as (
  select f.company_id, f.cliente, f.serie, f.lineas, f.fecha_cegid,
         date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date mes, coalesce(f.base, 0) base
    from public.conta_cegid_factura f
   where f.account_id = :cuenta::uuid and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
)
select to_char(m.mes, 'YYYY-MM') mes,
       (select min(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_min_diezrec,
       (select max(extract(day from to_date(d.fecha_cegid::text, 'YYYYMMDD')))::int from diez d where d.mes = m.mes) dia_max_diezrec,
       -- Con factura en las dos fuentes el mismo mes: normal si en DiezREC le queda un extra (lo ya emitido se ha quitado
       -- por líneas: «doble» en la 3). Si son muchos, se mira.
       (select count(*) from x where x.mes = m.mes and x.diezrec > 0 and x.sumied > 0) clientes_en_las_dos,
       (select count(*) from x a where a.mes = (m.mes - interval '1 month')::date and a.recurrente > 0
           and not exists (select 1 from x b where b.cliente = a.cliente and b.mes = m.mes)) cuota_antes_y_nada_ahora
  from (select m::date mes from generate_series(date '2026-10-01', date '2026-12-01', interval '1 month') m) m order by m.mes;

\echo '== 5 · Noviembre de 2026: ¿se quita el aviso «En pruebas»? (al céntimo, lo sin ficha < 2 % y la cuota ±2 %)'
-- La cuota esperada, por otro camino: lo que cobra GoCardless (las líneas de cuota con suscripción de GoCardless, vivas en
-- noviembre, en base sin IVA) de los clientes con factura en noviembre, sin el tope de lo facturado. Comprueba que la cuota
-- está bien unida a su ficha, no solo que no se cuente dos veces: una línea sin suscripción de GoCardless deja la
-- esperada corta y da NO.
with x as (select * from public._conta_desp_ind_facturado(:cuenta::uuid)), emitida as (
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
), f as (select coalesce(sum(diezrec), 0) diezrec, coalesce(sum(sumied), 0) sumied, coalesce(sum(no_recurrente), 0) no_rec,
                  coalesce(sum(recurrente), 0) cuota, coalesce(sum(no_recurrente) filter (where sin_ficha), 0) sin_cuota
             from x where mes = date '2026-11-01'),
esperada as (
  select coalesce(sum(case when coalesce(a.precios_con_iva, true) then public.conta_linea_al_mes(l.id, date '2026-11-01') / (1 + coalesce(a.iva_pct, 21) / 100.0)
                           else public.conta_linea_al_mes(l.id, date '2026-11-01') end), 0) eur
    from public.conta_linea l
    join public.conta_cobro_cliente k on k.account_id = l.account_id and k.company_id = l.company_id and k.party_id = l.party_id and k.codigo_cliente is not null
    left join public.conta_gestoria_ajustes a on a.company_id = l.company_id
   where l.account_id = :cuenta::uuid and l.tipo = 'cuota' and l.suscripcion_gc_id is not null
     and l.desde <= date '2026-11-30' and (l.hasta is null or l.hasta >= date '2026-11-01') and (l.baja_el is null or l.baja_el >= date '2026-11-01')
     and exists (select 1 from x where x.mes = date '2026-11-01' and not x.sin_ficha and x.diezrec + x.sumied > 0
                                  and x.cliente = k.company_id || ':' || k.codigo_cliente)),
e as (select coalesce(sum(base), 0) base from emitida where mes = date '2026-11-01'),
d as (select coalesce(sum(base), 0) base from diez where mes = date '2026-11-01'),
b as (select coalesce(sum(eur), 0) eur from doble where mes = date '2026-11-01'),
v as (select round(e.base - f.sumied, 2) dif_sumied, round(d.base - b.eur - f.diezrec, 2) dif_diezrec,
             round(100.0 * f.sin_cuota / nullif(f.diezrec + f.sumied, 0), 2) pct_sin_cuota,
             round(f.cuota, 2) cuota, round(esperada.eur, 2) cuota_esperada,
             round(100.0 * (f.cuota - esperada.eur) / nullif(esperada.eur, 0), 2) pct_dif_cuota,
             round(100.0 * f.no_rec / nullif(f.diezrec + f.sumied, 0), 2) pct_sin_casar
        from f, e, d, b, esperada)
select dif_sumied, dif_diezrec, pct_sin_cuota, cuota, cuota_esperada, pct_dif_cuota,
       pct_sin_casar as pct_sin_casar_informativo,
       case when dif_sumied = 0 and dif_diezrec = 0 and pct_sin_cuota < 2 and abs(pct_dif_cuota) <= 2 then 'SÍ: se quita el aviso'
            else 'NO: el aviso se queda (' || concat_ws(', ',
                   case when dif_sumied <> 0 or dif_diezrec <> 0 then 'no cuadra al céntimo' end,
                   case when coalesce(pct_sin_cuota, 100) >= 2 then 'lo sin cuota en Sumied llega al 2 %' end,
                   case when coalesce(abs(pct_dif_cuota), 100) > 2
                        then format('la cuota se aparta de la esperada %s € (%s %%)', cuota - cuota_esperada, coalesce(pct_dif_cuota::text, 'sin esperada'))
                   end) || ')' end veredicto
  from v \gset
\echo 'dif_sumied' :dif_sumied '· dif_diezrec' :dif_diezrec '· pct_sin_cuota' :pct_sin_cuota '· cuota' :cuota '· esperada' :cuota_esperada '· pct_dif_cuota' :pct_dif_cuota '· pct_sin_casar (informativo)' :pct_sin_casar_informativo
\echo 'VEREDICTO:' :veredicto
