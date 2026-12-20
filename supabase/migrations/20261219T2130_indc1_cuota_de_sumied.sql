-- supabase/migrations/20261219T2130_indc1_cuota_de_sumied.sql
-- cambia: public._conta_desp_ind_facturado(uuid) · prueba: supabase/staging/sql/20261219_indc1_cuota_de_sumied_prueba.sql
--
-- IND-C1 · La cuota de Indicadores sale de las cuotas de Sumied (conta_linea = GoCardless), no de los conceptos de la
-- ficha de DiezREC (decisión de Julio 19/12 21:06: «ha de coincidir en conceptos y cantidades con GoCardless»).
-- Especificación: /mnt/project-files/indicadores/cuota_desde_sumied_especificacion.md. Solo cambia el CUERPO de una
-- función interna de LECTURA, con la misma firma y las mismas columnas (por eso no hace falta DROP): las demás (cuota,
-- total, mes y el panel) siguen leyendo de ella y la pantalla no cambia de forma. No crea tablas ni columnas ni escribe.
-- Nada en el camino del pedido; la facturación, la emisión y los cobros solo se LEEN.
--
--   · Cuota de un cliente y mes = suma de conta_linea_al_mes(línea, mes) de sus cuotas (tipo 'cuota') vivas ese mes (la
--     vara de _conta_cobro_comprobar_filas: desde ≤ fin de mes, hasta null o ≥ inicio, baja_el null o ≥ inicio), pasada a
--     BASE sin IVA con precios_con_iva / iva_pct de la empresa (como CB1), con tope en lo facturado (base) de ese mes
--     (least); el resto es no recurrente. Las anuales cuentan 1/12 cada mes (decisión de Julio 19/12, como el MRR de los
--     líderes): su cargo entero (conta_linea_al_mes, en su mes de cargo) entre 12 en cada mes vivo.
--   · Cliente = el código de cliente de la factura (el mismo que Facturar el mes), unido a su party por
--     conta_cobro_cliente.codigo_cliente. Es la misma clave empresa:código de antes.
--   · «sin_ficha» pasa a ser «sin cuota en Sumied»: facturado ese mes y sin ninguna cuota viva.
--   · Meses pasados: las cuotas de hoy con su «desde» (la pantalla lo dice).
--   · Lo de DiezREC + Sumied sin contar dos veces (las líneas ya emitidas desde Sumied) es igual que en la 1930.
-- Regla 9: todo filtra por account_id. Vuelta atrás: del respaldo (funcion_respaldo), byte a byte.

select public._respaldar_funcion('public._conta_desp_ind_facturado(uuid)', '20261219T2130_indc1_cuota_de_sumied');

create or replace function public._conta_desp_ind_facturado(p_account uuid)
returns table (cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric, total numeric,
               diezrec numeric, sumied numeric, sin_ficha boolean)
language sql stable set search_path = public as $$
  with ficha as (
    -- Solo el nombre de cada cliente (la ficha de DiezREC ya no decide la cuota).
    select c.company_id, c.codigo,
           coalesce(nullif(btrim(c.nombre_fiscal), ''), c.nombre_comercial) as nombre
      from public.conta_cegid_cliente c
     where c.account_id = p_account
  ), emitida as (
    -- Las facturas emitidas desde Sumied (no la de prueba), con la clave de cliente de DiezREC. Su mes es el de la cuota
    -- (e.mes); el de DiezREC, el de su fecha, que va del 15 al 31 del mismo mes: los dos son el mes de la cuota.
    select e.company_id, e.cliente, e.serie, e.mes as mes_txt, to_date(e.mes || '-01', 'YYYY-MM-DD') as mes,
           coalesce(i.base, 0) as base, coalesce(i.total, 0) as total
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice i on i.id = e.invoice_id and i.account_id = p_account and i.company_id = e.company_id
     where e.account_id = p_account and not e.prueba and i.status = 'emitida'
  ), retirada as (
    -- Las líneas retiradas de Cegid de cada cliente, serie y mes: las que emite «Facturar el mes» desde Sumied.
    select l.company_id, l.cliente, l.serie, l.mes as mes_txt, btrim(l.concepto) as cod, sum(l.base) as base
      from public.conta_cegid_incidencia l
     where l.account_id = p_account and l.estado = 'mandada' and l.retirada_at is not null
     group by l.company_id, l.cliente, l.serie, l.mes, btrim(l.concepto)
  ), fac as (
    select f.company_id, f.cliente, f.serie, f.nombre_fiscal, coalesce(f.base, 0) as base, coalesce(f.total, 0) as total, f.lineas,
           date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
      from public.conta_cegid_factura f
     where f.account_id = p_account
       and f.fecha_cegid between 19000101 and 29991231
       and f.cliente is not null
  ), cegid0 as (
    -- Por factura de DiezREC: «dup», sus líneas que ya emitió Sumied (su concepto está entre las retiradas de ese cliente,
    -- serie y mes, y hay factura de Sumied): no se cuentan dos veces; el resto (extras) se queda.
    select fac.company_id, fac.cliente, fac.nombre_fiscal, fac.mes, fac.base, fac.total, x.dup
      from fac
      left join lateral (
        select array_agg(r.cod) as cods from retirada r
         where r.company_id = fac.company_id and r.cliente = fac.cliente and r.serie = fac.serie and r.mes_txt = to_char(fac.mes, 'YYYY-MM')
           and exists (select 1 from emitida em where em.company_id = fac.company_id and em.cliente = fac.cliente
                                                  and em.serie = fac.serie and em.mes = fac.mes)) ya on true
      cross join lateral (
        select coalesce(sum(z.v) filter (where z.cod = any (coalesce(ya.cods, '{}'::text[]))), 0) as dup
          from (select btrim(coalesce(l->>'codigoConcepto', l->>'codigo', '')) as cod,
                       case when coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                            then coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe')::numeric else 0 end as v
                  from jsonb_array_elements(case when jsonb_typeof(fac.lineas) = 'array' then fac.lineas else '[]'::jsonb end) l) z
      ) x
  ), cegid as (
    select c.company_id, c.cliente, c.nombre_fiscal, c.mes, k.base,
           case when c.base <> 0 then round(c.total * k.base / c.base, 2) else c.total end as total
      from cegid0 c
      cross join lateral (select greatest(c.base - c.dup, 0) as base) k
     -- Una factura de DiezREC que era entera lo emitido desde Sumied no queda.
     where not (c.dup > 0 and k.base = 0)
  ), todo as (
    select company_id, cliente, nombre_fiscal as nombre, mes, base, total, base as diezrec, 0::numeric as sumied from cegid
    union all
    select company_id, cliente, null, mes, base, total, 0, base from emitida
  ), fm as (
    -- Lo facturado por cliente y mes.
    select t.company_id, t.cliente, t.mes, max(t.nombre) as nombre, sum(t.base) as base, sum(t.total) as total,
           sum(t.diezrec) as diezrec, sum(t.sumied) as sumied
      from todo t group by t.company_id, t.cliente, t.mes
  ), cuota as (
    -- IND-C1 · La cuota de Sumied (= GoCardless): sus líneas vivas ese mes, en base sin IVA. El código de cliente se une a
    -- su ficha (party) por conta_cobro_cliente. Una línea 'suelto' (un trabajo fuera de la cuota) no es cuota.
    select b.company_id, b.cliente, b.mes,
           round(sum(case when coalesce(a.precios_con_iva, true) then v.al_mes / (1 + coalesce(a.iva_pct, 21) / 100.0) else v.al_mes end), 2) as cuota
      from fm b
      join public.conta_cobro_cliente k on k.account_id = p_account and k.company_id = b.company_id and k.codigo_cliente = b.cliente
      join public.conta_linea x on x.account_id = p_account and x.company_id = k.company_id and x.party_id = k.party_id and x.tipo = 'cuota'
                               and x.desde <= (b.mes + interval '1 month - 1 day')::date
                               and (x.hasta is null or x.hasta >= b.mes) and (x.baja_el is null or x.baja_el >= b.mes)
      left join public.conta_gestoria_ajustes a on a.company_id = b.company_id and a.account_id = p_account
      -- Una cuota anual (de la línea, o de su tarifa si la línea no lleva importe propio) cuenta 1/12 cada mes viva: su cargo
      -- entero, el de su último mes de cargo, entre 12 (el MRR de los líderes). Las demás, lo de ese mes.
      cross join lateral (
        select case when x.periodo = 'anio' or (x.importe_propio is null and coalesce((
                    select t.periodo from public.conta_tarifa t
                     where t.company_id = x.company_id and t.servicio_id = x.servicio_id and (t.party_id = x.party_id or t.party_id is null)
                       and t.desde <= b.mes and (t.hasta is null or t.hasta >= b.mes)
                     order by (t.party_id is null), t.desde desc limit 1), '') = 'anio')
                    then coalesce(public.conta_linea_al_mes(x.id, make_date(
                           (extract(year from b.mes) - case when extract(month from x.desde) > extract(month from b.mes) then 1 else 0 end)::int,
                           extract(month from x.desde)::int, 1)), 0) / 12.0
                    else coalesce(public.conta_linea_al_mes(x.id, b.mes), 0) end as al_mes) v
     group by b.company_id, b.cliente, b.mes
  )
  select m.company_id || ':' || m.cliente, coalesce(m.nombre, f.nombre), m.mes,
         greatest(least(m.base, coalesce(q.cuota, 0)), 0), m.base - greatest(least(m.base, coalesce(q.cuota, 0)), 0), m.total, m.diezrec, m.sumied,
         coalesce(q.cuota, 0) <= 0
    from fm m
    left join cuota q on q.company_id = m.company_id and q.cliente = m.cliente and q.mes = m.mes
    left join ficha f on f.company_id = m.company_id and f.codigo = m.cliente
$$;
