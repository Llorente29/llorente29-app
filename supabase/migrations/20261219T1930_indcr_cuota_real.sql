-- supabase/migrations/20261219T1930_indcr_cuota_real.sql
-- cambia: public._conta_desp_ind_cuota(uuid) · prueba: supabase/staging/sql/20261219_indcr_cuota_real_prueba.sql
-- cambia: public._conta_desp_ind_total(uuid) · prueba: supabase/staging/sql/20261219_indcr_cuota_real_prueba.sql
-- cambia: public._conta_desp_ind_mes(uuid,date,jsonb) · prueba: supabase/staging/sql/20261219_indcr_cuota_real_prueba.sql
-- cambia: public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric) · prueba: supabase/staging/sql/20261219_indcr_cuota_real_prueba.sql
--
-- Indicadores del despacho · LA CUOTA DE VERDAD (docs/conta/despacho/indicadores_diseno_v2.md §5.2). Solo funciones de
-- LECTURA: no crea tablas ni columnas y no escribe en ninguna tabla. Nada en el camino del pedido. La facturación, la
-- emisión, los cobros y los recibos (conta_cegid_*, conta_factura_*, customer_invoice) solo se LEEN.
--
-- Los dos errores de la 1215, medidos en QBO (scripts/conta/despacho/indicadores/diagnostico_cuota.sql):
--   · el concepto 001 no es la cuota (es un servicio que se factura en bloque unos meses);
--   · desde noviembre de 2026 QBO factura desde Sumied: en DiezREC quedan 13 y 5 facturas, y noviembre salía con
--     1 cliente y 173 bajas.
-- La definición de Julio (19/12):
--   1. Cuota = lo facturado a un cliente en el mes que coincide, por código de concepto (tal cual: 0011 y 00011 son
--      dos), con los conceptos fijos de su ficha (conta_cegid_cliente.conceptos, lo que factura cada mes «Facturar el
--      mes»). El resto es no recurrente. Altas, bajas, subidas y bajadas salen de esa cuota por cliente.
--   2. Ingresos = DiezREC + las facturas emitidas desde Sumied (conta_factura_sumied_emitida con su customer_invoice,
--      'emitida' y sin la de prueba), con la misma clave de cliente (empresa:código). El concepto de cada línea de
--      Sumied es el de las líneas retiradas de Cegid de ese cliente, serie y mes (conta_cegid_incidencia), que son las
--      que emite «Facturar el mes» (conta_qbo_emitir lo comprueba al céntimo). Nada dos veces: si un cliente tiene
--      factura de Sumied de una serie y un mes, de la de DiezREC del mismo cliente, serie y mes no se cuentan las LÍNEAS
--      con un concepto de las retiradas (las que emitió Sumied); el resto (extras) se queda. El mes de las dos es el de la
--      cuota: en Sumied, el de la emisión (e.mes); en DiezREC, el de su fecha (del 15 al 31 de ese mes).
--   3. La pega (la pantalla la dice): los conceptos fijos son los de hoy, así que la cuota de meses pasados se mide con
--      los conceptos actuales de cada cliente. Un cliente sin ficha leída o con la ficha vacía (una baja de Cegid) cuenta
--      entero como no recurrente, y el panel dice cuántos son y cuánto facturan, en el mes (cuota) y en los 12 de C5.
--
--   · _conta_desp_ind_facturado(cuenta) (NUEVA, interna): por cliente y mes, la cuota, lo no recurrente, el total con
--     IVA, la base de DiezREC y la de Sumied, y si le falta la ficha.
--   · _conta_desp_ind_cuota y _conta_desp_ind_total: la misma firma, ahora leen de la nueva.
--   · _conta_desp_ind_mes y conta_desp_indicadores: la misma firma; los ingresos del mes por fuente y «cuota».
-- Regla 9: todo filtra por account_id. Vuelta atrás: del respaldo (funcion_respaldo), byte a byte.

select public._respaldar_funcion('public._conta_desp_ind_cuota(uuid)', '20261219T1930_indcr_cuota_real');
select public._respaldar_funcion('public._conta_desp_ind_total(uuid)', '20261219T1930_indcr_cuota_real');
select public._respaldar_funcion('public._conta_desp_ind_mes(uuid,date,jsonb)', '20261219T1930_indcr_cuota_real');
select public._respaldar_funcion('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)', '20261219T1930_indcr_cuota_real');

create function public._conta_desp_ind_facturado(p_account uuid)
returns table (cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric, total numeric,
               diezrec numeric, sumied numeric, sin_ficha boolean)
language sql stable set search_path = public as $$
  with ficha as (
    -- Los conceptos fijos de cada cliente, los de hoy. Sin ficha leída (null) o con la ficha vacía ([], lo normal en una
    -- baja de Cegid), no tiene ninguno: sin_ficha.
    select c.company_id, c.codigo,
           coalesce(nullif(btrim(c.nombre_fiscal), ''), c.nombre_comercial) as nombre,
           coalesce((select array_agg(distinct btrim(x->>'codigoConcepto'))
                       from jsonb_array_elements(case when jsonb_typeof(c.conceptos) = 'array' then c.conceptos else '[]'::jsonb end) x
                      where nullif(btrim(x->>'codigoConcepto'), '') is not null), '{}'::text[]) as cods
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
  ), sumied as (
    -- Cuota de una factura de Sumied: sus líneas retiradas con un concepto fijo de la ficha, sin pasar de su base.
    select em.company_id, em.cliente, em.mes, em.base, em.total,
           least(em.base, coalesce((select sum(r.base) from retirada r
                                     where r.company_id = em.company_id and r.cliente = em.cliente and r.serie = em.serie
                                       and r.mes_txt = em.mes_txt and r.cod = any (coalesce(f.cods, '{}'::text[]))), 0)) as rec
      from emitida em
      left join ficha f on f.company_id = em.company_id and f.codigo = em.cliente
  ), fac as (
    select f.company_id, f.cliente, f.serie, f.nombre_fiscal, coalesce(f.base, 0) as base, coalesce(f.total, 0) as total, f.lineas,
           date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
      from public.conta_cegid_factura f
     where f.account_id = p_account
       and f.fecha_cegid between 19000101 and 29991231
       and f.cliente is not null
  ), cegid0 as (
    -- Por factura de DiezREC: «dup», sus líneas que ya emitió Sumied (su concepto está entre las retiradas de ese cliente,
    -- serie y mes, y hay factura de Sumied): no se cuentan dos veces; el resto de la factura (extras) se queda. Y «rec»,
    -- sus líneas con un concepto fijo de la ficha (sin suplidos ni las ya emitidas).
    select fac.company_id, fac.cliente, fac.nombre_fiscal, fac.mes, fac.base, fac.total, x.dup, x.rec
      from fac
      left join ficha f on f.company_id = fac.company_id and f.codigo = fac.cliente
      left join lateral (
        select array_agg(r.cod) as cods from retirada r
         where r.company_id = fac.company_id and r.cliente = fac.cliente and r.serie = fac.serie and r.mes_txt = to_char(fac.mes, 'YYYY-MM')
           and exists (select 1 from emitida em where em.company_id = fac.company_id and em.cliente = fac.cliente
                                                  and em.serie = fac.serie and em.mes = fac.mes)) ya on true
      cross join lateral (
        select coalesce(sum(z.v) filter (where z.cod = any (coalesce(ya.cods, '{}'::text[]))), 0) as dup,
               coalesce(sum(z.v) filter (where z.cod = any (coalesce(f.cods, '{}'::text[])) and not z.suplido
                                           and not z.cod = any (coalesce(ya.cods, '{}'::text[]))), 0) as rec
          from (select btrim(coalesce(l->>'codigoConcepto', l->>'codigo', '')) as cod,
                       coalesce(l->>'esSuplido', 'false') = 'true' as suplido,
                       case when coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                            then coalesce(l->>'base', l->>'total', l->>'totalLinea', l->>'importe')::numeric else 0 end as v
                  from jsonb_array_elements(case when jsonb_typeof(fac.lineas) = 'array' then fac.lineas else '[]'::jsonb end) l) z
      ) x
  ), cegid as (
    select c.company_id, c.cliente, c.nombre_fiscal, c.mes, k.base, least(k.base, c.rec) as rec,
           case when c.base <> 0 then round(c.total * k.base / c.base, 2) else c.total end as total
      from cegid0 c
      cross join lateral (select greatest(c.base - c.dup, 0) as base) k
     -- Una factura de DiezREC que era entera lo emitido desde Sumied no queda.
     where not (c.dup > 0 and k.base = 0)
  ), todo as (
    select company_id, cliente, nombre_fiscal as nombre, mes, rec, base, total, base as diezrec, 0::numeric as sumied from cegid
    union all
    select company_id, cliente, null, mes, rec, base, total, 0, base from sumied
  )
  select t.company_id || ':' || t.cliente, coalesce(max(t.nombre), max(f.nombre)), t.mes,
         sum(t.rec), sum(t.base) - sum(t.rec), sum(t.total), sum(t.diezrec), sum(t.sumied),
         coalesce(bool_or(cardinality(f.cods) = 0), true)
    from todo t
    left join ficha f on f.company_id = t.company_id and f.codigo = t.cliente
   group by t.company_id, t.cliente, t.mes
$$;

-- Las dos de la 1215, con la misma firma: leen de la nueva.
create or replace function public._conta_desp_ind_cuota(p_account uuid)
returns table (cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric)
language sql stable set search_path = public as $$
  select x.cliente, x.nombre, x.mes, x.recurrente, x.no_recurrente from public._conta_desp_ind_facturado(p_account) x
$$;

create or replace function public._conta_desp_ind_total(p_account uuid)
returns table (cliente text, mes date, total numeric)
language sql stable set search_path = public as $$
  select x.cliente, x.mes, x.total from public._conta_desp_ind_facturado(p_account) x
$$;

create or replace function public._conta_desp_ind_mes(p_account uuid, p_mes date, p_cuota jsonb)
returns jsonb language sql stable set search_path = public as $$
  with c as (select * from jsonb_to_recordset(coalesce(p_cuota, '[]'::jsonb))
               as x(cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric, total numeric,
                     diezrec numeric, sumied numeric, sin_ficha boolean)),
  m as (select date_trunc('month', p_mes)::date as m),
  hay as (select count(distinct c.mes) filter (where c.recurrente <> 0) as meses_con_cuota,
                 min(c.mes) filter (where c.recurrente <> 0) as desde from c, m where c.mes <= m.m),
  ahora as (select cliente, max(nombre) nombre, sum(recurrente) v from c, m where c.mes = m.m group by cliente having sum(recurrente) > 0),
  antes as (select cliente, sum(recurrente) v from c, m where c.mes = (m.m - interval '1 month')::date group by cliente having sum(recurrente) > 0),
  hace12 as (select cliente, sum(recurrente) v from c, m where c.mes = (m.m - interval '12 months')::date group by cliente having sum(recurrente) > 0),
  -- Lo facturado en el mes, por fuente (sin IVA), y los clientes facturados sin ficha (null o vacía): cuántos y cuánto,
  -- que va entero a no recurrente.
  ingresos as (select coalesce(sum(diezrec), 0) diezrec, coalesce(sum(sumied), 0) sumied, count(distinct cliente) clientes,
                      count(distinct cliente) filter (where sin_ficha) sin_ficha,
                      coalesce(sum(no_recurrente) filter (where sin_ficha), 0) sin_ficha_eur
                 from c, m where c.mes = m.m),
  doce as (select coalesce(sum(recurrente), 0) rec, coalesce(sum(no_recurrente), 0) norec, coalesce(sum(total), 0) con_iva,
                  count(distinct cliente) filter (where sin_ficha) sin_ficha, coalesce(sum(no_recurrente) filter (where sin_ficha), 0) sin_ficha_eur,
                  count(distinct mes) filter (where recurrente <> 0 or no_recurrente <> 0) meses
             from c, m where c.mes > (m.m - interval '12 months')::date and c.mes <= m.m),
  gc as (select coalesce(sum(g.importe) filter (where g.estado not in ('cancelled', 'pending_customer_approval', 'pending_submission', 'customer_approval_denied')), 0) cargado,
                coalesce(sum(g.importe) filter (where g.estado in ('failed', 'charged_back') or g.devuelto_el is not null), 0) devuelto,
                count(*) filter (where g.estado in ('failed', 'charged_back') or g.devuelto_el is not null) n_dev,
                count(*) n
           from public.conta_gc_cobro g, m
          where g.account_id = p_account and date_trunc('month', g.fecha)::date = m.m)
  -- Sin dato, la clave no está (jsonb_strip_nulls): quien la lee recibe un NULL de SQL, no un null de JSON.
  select jsonb_strip_nulls(jsonb_build_object(
    'mes', (select m from m),
    'meses_con_cuota', (select meses_con_cuota from hay),
    'cuota_desde', (select desde from hay),
    'c1', case when exists (select 1 from ahora) then (select sum(v) from ahora) end,
    'c1_clientes', (select count(*) from ahora),
    'puente', case when exists (select 1 from ahora) and exists (select 1 from antes) then jsonb_build_object(
        'altas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(a.v), 0)) from ahora a where not exists (select 1 from antes b where b.cliente = a.cliente)),
        'subidas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(a.v - b.v), 0)) from ahora a join antes b using (cliente) where a.v > b.v),
        'bajadas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(a.v - b.v), 0)) from ahora a join antes b using (cliente) where a.v < b.v),
        'bajas', (select jsonb_build_object('n', count(*), 'eur', -coalesce(sum(b.v), 0)) from antes b where not exists (select 1 from ahora a where a.cliente = b.cliente))) end,
    'c3', case when exists (select 1 from hace12) and exists (select 1 from ahora) then jsonb_build_object(
        'perdidos', (select count(*) from hace12 h where not exists (select 1 from ahora a where a.cliente = h.cliente)),
        'base', (select count(*) from hace12),
        'eur', (select coalesce(sum(h.v), 0) from hace12 h where not exists (select 1 from ahora a where a.cliente = h.cliente)),
        'eur_base', (select sum(v) from hace12)) end,
    'doce', (select jsonb_build_object('recurrente', rec, 'no_recurrente', norec, 'con_iva', con_iva, 'meses', meses,
                                       'sin_ficha', sin_ficha, 'sin_ficha_eur', sin_ficha_eur) from doce),
    'ingresos', (select jsonb_build_object('diezrec', diezrec, 'sumied', sumied, 'clientes', clientes, 'sin_ficha', sin_ficha,
                                           'sin_ficha_eur', sin_ficha_eur) from ingresos),
    'k2', case when (select n from gc) > 0 then (select jsonb_build_object('cargado', cargado, 'devuelto', devuelto, 'recibos', n_dev, 'cobros', n) from gc) end,
    'top', (select coalesce(jsonb_agg(jsonb_build_object('cliente', t.cliente, 'nombre', t.nombre, 'eur', t.v) order by t.v desc), '[]'::jsonb)
              from (select * from ahora order by v desc limit 10) t)
  ))
$$;

create or replace function public.conta_desp_indicadores(
  p_account uuid, p_mes date default null, p_coste_personal numeric default null,
  p_coste_estructura numeric default null, p_objetivo_margen numeric default 25)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_mes date := date_trunc('month', coalesce(p_mes, ((now() at time zone 'Europe/Madrid')::date - interval '1 month')::date))::date;
  v_m jsonb; v_ant jsonb; v_anio jsonb;
  v_serie jsonb := '[]'::jsonb; v_x jsonb; i int;
  v_c1 numeric; v_c1a numeric; v_c1y numeric; v_crec numeric;
  v_ing numeric; v_coste numeric; v_margen numeric; v_r2 jsonb; v_s1 jsonb; v_deuda jsonb; v_dias numeric; v_conc jsonb;
  v_top1 numeric; v_top10 numeric; v_meses int; v_cuota jsonb; v_corte date;
begin
  if p_account is null or not coalesce(p_account = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if not public.current_user_es_admin_de(p_account) then
    raise exception 'Los indicadores del despacho los ve su administrador.' using errcode = '42501';
  end if;
  if p_coste_personal < 0 or p_coste_estructura < 0 then
    raise exception 'El coste no puede ser negativo.' using errcode = '22023';
  end if;

  -- Lo facturado (DiezREC + Sumied), con la cuota por los conceptos fijos de cada ficha, se lee una sola vez y se pasa
  -- a cada mes como jsonb.
  select coalesce(jsonb_agg(jsonb_build_object('cliente', q.cliente, 'nombre', q.nombre, 'mes', q.mes,
           'recurrente', q.recurrente, 'no_recurrente', q.no_recurrente, 'total', q.total,
           'diezrec', q.diezrec, 'sumied', q.sumied, 'sin_ficha', q.sin_ficha)), '[]'::jsonb)
    into v_cuota
    from public._conta_desp_ind_facturado(p_account) q;
  -- El corte de la deuda: el último día del mes pedido, o hoy si el mes no ha acabado.
  v_corte := least(v_hoy, ((v_mes + interval '1 month')::date - 1));

  v_m := public._conta_desp_ind_mes(p_account, v_mes, v_cuota);
  v_ant := public._conta_desp_ind_mes(p_account, (v_mes - interval '1 month')::date, v_cuota);
  v_anio := public._conta_desp_ind_mes(p_account, (v_mes - interval '12 months')::date, v_cuota);
  v_meses := coalesce((v_m->>'meses_con_cuota')::int, 0);

  -- Serie de 13 meses (de hace 12 al mes): solo los meses con dato; sin dato, null (la pantalla no dibuja un cero).
  for i in reverse 12..0 loop
    v_x := case when i = 0 then v_m when i = 1 then v_ant when i = 12 then v_anio
                else public._conta_desp_ind_mes(p_account, (v_mes - make_interval(months => i))::date, v_cuota) end;
    v_serie := v_serie || jsonb_build_object(
      'mes', (v_mes - make_interval(months => i))::date,
      'c1', v_x->'c1',
      'c3', case when v_x->'c3' is not null then round(100.0 * (v_x->'c3'->>'perdidos')::numeric / nullif((v_x->'c3'->>'base')::numeric, 0), 1) end,
      'c5', case when (v_x->'doce'->>'meses')::int >= 12 then v_x->'doce'->'no_recurrente' end,
      'k2', case when v_x->'k2' is not null then round(100.0 * (v_x->'k2'->>'devuelto')::numeric / nullif((v_x->'k2'->>'cargado')::numeric, 0), 1) end);
  end loop;

  v_c1 := (v_m->>'c1')::numeric; v_c1a := (v_ant->>'c1')::numeric; v_c1y := (v_anio->>'c1')::numeric;
  v_crec := case when v_c1y > 0 then round(100.0 * (v_c1 - v_c1y) / v_c1y, 1) end;

  -- R0: 12 meses facturados (DiezREC + Sumied, sin IVA) menos el coste escrito.
  if (v_m->'doce'->>'meses')::int >= 12 then
    v_ing := (v_m->'doce'->>'recurrente')::numeric + (v_m->'doce'->>'no_recurrente')::numeric;
  end if;
  v_coste := case when p_coste_personal is not null and p_coste_estructura is not null then p_coste_personal + p_coste_estructura end;
  v_margen := case when v_ing > 0 and v_coste is not null then round(100.0 * (v_ing - v_coste) / v_ing, 1) end;

  -- R2, variante «24 meses sin tocar» (sin IPC hasta la fase 1): clientes con cuota en el mes cuya cuota mensual no ha
  -- cambiado en los últimos 24 meses facturados. Hace falta que DiezREC cubra 24 meses.
  if (v_m->>'cuota_desde')::date <= (v_mes - interval '23 months')::date then
    with c as (select x.cliente, x.mes, x.recurrente from jsonb_to_recordset(v_cuota) as x(cliente text, mes date, recurrente numeric)
                where x.recurrente > 0 and x.mes <= v_mes),
    hoy as (select cliente, recurrente v from c where mes = v_mes),
    cambio as (select c.cliente, max(c.mes) filter (where c.recurrente is distinct from c.prev) ultimo
                 from (select cliente, mes, recurrente, lag(recurrente) over (partition by cliente order by mes) prev from c) c
                where c.prev is not null group by c.cliente),
    primera as (select cliente, min(mes) desde from c group by cliente)
    select jsonb_build_object(
      'sin_revisar', count(*) filter (where p.desde <= (v_mes - interval '23 months')::date and (k.ultimo is null or k.ultimo <= (v_mes - interval '24 months')::date)),
      'clientes', count(*),
      'eur_mes', coalesce(sum(h.v) filter (where p.desde <= (v_mes - interval '23 months')::date and (k.ultimo is null or k.ultimo <= (v_mes - interval '24 months')::date)), 0))
      into v_r2
      from hoy h join primera p using (cliente) left join cambio k using (cliente);
  end if;

  -- S1: los plazos que vencen en el mes pedido. Plazo = due_date (o due_date_direct_debit si se domicilia). Vale
  -- filed_at con aeat_csv. «Vencida sin presentar» y «por venir» se miden a hoy (lo que falta, falta hoy).
  with r as (
    select coalesce(case when t.payment_mode = 'direct_debit' then t.due_date_direct_debit end, t.due_date) plazo,
           t.aeat_csv, (t.filed_at at time zone 'Europe/Madrid')::date presentada
      from public.tax_return t
     where t.account_id = p_account and t.status <> 'not_required'
  )
  select jsonb_build_object(
    'mes', v_mes,
    'vencen', count(*),
    'en_plazo', count(*) filter (where aeat_csv is not null and presentada <= plazo),
    'fuera_de_plazo', count(*) filter (where presentada > plazo),
    'sin_justificante', count(*) filter (where presentada is not null and aeat_csv is null and presentada <= plazo),
    'vencidas_sin_presentar', count(*) filter (where presentada is null and plazo < v_hoy),
    'por_venir', count(*) filter (where presentada is null and plazo >= v_hoy),
    'desde', (select min((t.created_at at time zone 'Europe/Madrid')::date) from public.tax_return t where t.account_id = p_account),
    -- Mes incompleto: los modelos entraron en Sumied después de empezar el mes pedido (o no hay ninguno).
    'incompleto', coalesce((select min((t.created_at at time zone 'Europe/Madrid')::date) from public.tax_return t where t.account_id = p_account) > v_mes, true))
    into v_s1
    from r where plazo >= v_mes and plazo < (v_mes + interval '1 month')::date;

  -- Deuda viva al corte (con IVA: los recibos son cargos de GoCardless). Un recibo está vivo al corte si su cargo es de
  -- antes y no se había cobrado (sin cobrado_el, o cobrado después del corte). Sus días cuentan desde que se devolvió
  -- (devuelto_el) o, si no, desde el primer cargo de sus líneas (lineas[].fecha). Sin ninguna de las dos (un «previsto», o
  -- uno que no se llegó a mandar) no cuenta: no hay cargo.
  -- Más la deuda anterior a Sumied que seguía viva al corte, desde su origen.
  with rec as (
    -- Solo lo que se ha cargado: un recibo «previsto» o sin fecha de cargo no es deuda todavía.
    select r.party_id, coalesce(nullif(r.mandado_cent, 0), r.previsto_cent) cent,
           coalesce(r.devuelto_el,
                    (select min((l->>'fecha')::date) from jsonb_array_elements(r.lineas) l where l->>'fecha' ~ '^\d{4}-\d{2}-\d{2}')) origen
      from public.conta_recibo_control r
     where r.account_id = p_account and not r.sin_cargo
       and r.estado in ('devuelto', 'reclamado', 'mandado', 'cobrado', 'pagado')
       and (r.cobrado_el is null or r.cobrado_el > v_corte)
       and not (r.estado in ('cobrado', 'pagado') and r.cobrado_el is null)
  ), ant as (
    select d.party_id, d.cent, d.origen from public.conta_deuda_anterior d
     where d.account_id = p_account and d.creado_at::date <= v_corte and (d.quitada_at is null or d.quitada_at::date > v_corte)
  ), todo as (select * from rec where cent > 0 and origen is not null and origen <= v_corte union all select * from ant where cent > 0 and origen <= v_corte)
  select jsonb_build_object(
    'corte', v_corte,
    'mas_60_cent', coalesce(sum(cent) filter (where origen < v_corte - 60), 0),
    'mas_60_clientes', count(distinct party_id) filter (where origen < v_corte - 60),
    'viva_cent', coalesce(sum(cent), 0))
    into v_deuda from todo;
  -- Días de cobro: deuda viva (con IVA) ÷ facturación diaria de 12 meses (DiezREC + Sumied, total con IVA).
  if (v_m->'doce'->>'meses')::int >= 12 and (v_m->'doce'->>'con_iva')::numeric > 0 then
    v_dias := round((v_deuda->>'viva_cent')::numeric / 100 / ((v_m->'doce'->>'con_iva')::numeric / 365), 1);
  end if;

  -- Concentración: un cliente > 5 % de C1, o los diez mayores > 30 %.
  if v_c1 > 0 then
    select max((t->>'eur')::numeric), sum((t->>'eur')::numeric) into v_top1, v_top10 from jsonb_array_elements(v_m->'top') t;
    v_conc := jsonb_build_object('top1_pct', round(100.0 * v_top1 / v_c1, 1), 'top10_pct', round(100.0 * v_top10 / v_c1, 1),
      'mayores', (select jsonb_agg(t || jsonb_build_object('pct', round(100.0 * (t->>'eur')::numeric / v_c1, 1))) from jsonb_array_elements(v_m->'top') t),
      'salta', (100.0 * v_top1 / v_c1 > 5 or 100.0 * v_top10 / v_c1 > 30));
  end if;

  return jsonb_build_object(
    'mes', v_mes, 'calculado_at', now(), 'meses_de_historia', v_meses, 'historia_desde', v_m->'cuota_desde',
    'serie', v_serie,
    -- Cómo se mide la cuota y lo facturado del mes por fuente (la pantalla dice la pega en una línea).
    'cuota', jsonb_build_object('definicion', 'conceptos_fijos_de_hoy',
      'ingresos_mes', v_m->'ingresos', 'sin_ficha', coalesce((v_m->'ingresos'->>'sin_ficha')::int, 0),
      'sin_ficha_eur', coalesce((v_m->'ingresos'->>'sin_ficha_eur')::numeric, 0)),
    'c1', jsonb_build_object('valor', v_c1, 'clientes', v_m->'c1_clientes', 'anterior', v_c1a, 'anio_anterior', v_c1y,
      'crec_anual_pct', v_crec, 'puente', v_m->'puente',
      'estado', case when v_crec is null then null when v_crec >= 8 then 'bien' when v_crec >= 0 then 'vigilar' else 'fuera' end,
      'umbral', 'En objetivo con ≥ +8 % al año · vigilar entre 0 y +8 % · fuera si baja'),
    'c3', jsonb_build_object('valor', case when v_m->'c3' is not null then round(100.0 * (v_m->'c3'->>'perdidos')::numeric / nullif((v_m->'c3'->>'base')::numeric, 0), 1) end,
      'detalle', v_m->'c3', 'anterior', v_ant->'c3', 'anio_anterior', v_anio->'c3',
      'falta', case when v_m->'c3' is null then 'Hace falta la cuota de hace 12 meses (DiezREC del ejercicio anterior)' end,
      'umbral', 'En objetivo ≤ 10 % · vigilar hasta 12,5 % · fuera por encima'),
    'c5', jsonb_build_object('valor', case when (v_m->'doce'->>'meses')::int >= 12 then (v_m->'doce'->>'no_recurrente')::numeric end,
      'pct_ingresos', case when v_ing > 0 then round(100.0 * (v_m->'doce'->>'no_recurrente')::numeric / v_ing, 1) end,
      'meses', v_m->'doce'->'meses',
      -- Lo que no casa por falta de ficha (null o vacía) va entero aquí: se dice, para que no infle C5 en silencio.
      'sin_ficha', jsonb_build_object('clientes', coalesce((v_m->'doce'->>'sin_ficha')::int, 0), 'eur', coalesce((v_m->'doce'->>'sin_ficha_eur')::numeric, 0)),
      'anterior', case when (v_ant->'doce'->>'meses')::int >= 12 then v_ant->'doce'->'no_recurrente' end,
      'anio_anterior', case when (v_anio->'doce'->>'meses')::int >= 12 then v_anio->'doce'->'no_recurrente' end,
      'falta', case when (v_m->'doce'->>'meses')::int < 12 then format('Hacen falta 12 meses de DiezREC (hay %s)', v_m->'doce'->>'meses') end,
      'umbral', 'Sin objetivo de nivel · aviso si pasa del 25 % de los ingresos'),
    'r0', jsonb_build_object('ingresos', v_ing, 'coste', v_coste, 'margen', case when v_coste is not null then v_ing - v_coste end,
      'pct', v_margen, 'objetivo', p_objetivo_margen,
      'estado', case when v_margen is null then null when v_margen >= p_objetivo_margen then 'bien'
                     when v_margen >= 0.8 * p_objetivo_margen then 'vigilar' else 'fuera' end,
      'falta', case when v_ing is null then format('Hacen falta 12 meses de DiezREC (hay %s)', v_m->'doce'->>'meses')
                    when v_coste is null then 'Falta el coste de 12 meses: personal y estructura' end,
      'umbral', format('En objetivo ≥ %s %% · vigilar desde el %s %% · fuera por debajo',
        replace(trim_scale(p_objetivo_margen)::text, '.', ','), replace(trim_scale(round(0.8 * p_objetivo_margen, 1))::text, '.', ','))),
    'r2', jsonb_build_object('valor', v_r2->'sin_revisar', 'clientes', v_r2->'clientes', 'eur_mes', v_r2->'eur_mes',
      'pct', case when (v_r2->>'clientes')::numeric > 0 then round(100.0 * (v_r2->>'sin_revisar')::numeric / (v_r2->>'clientes')::numeric, 1) end,
      'variante', '24 meses sin tocar (el IPC llega en la fase 1)',
      'falta', case when v_r2 is null then format('Hacen falta 24 meses de DiezREC (hay %s)', v_meses) end,
      'umbral', 'En objetivo < 10 % de los clientes · vigilar hasta el 20 % · fuera por encima'),
    's1', v_s1 || jsonb_build_object('umbral', 'En objetivo: todas con justificante en plazo · fuera: alguna vencida sin presentar o fuera de plazo'),
    'k2', jsonb_build_object('valor', case when v_m->'k2' is not null then round(100.0 * (v_m->'k2'->>'devuelto')::numeric / nullif((v_m->'k2'->>'cargado')::numeric, 0), 1) end,
      'detalle', v_m->'k2', 'anterior', v_ant->'k2', 'anio_anterior', v_anio->'k2',
      'falta', case when v_m->'k2' is null then 'Sin cobros de GoCardless en el mes' end,
      'umbral', 'En objetivo < 2 % · vigilar hasta el 3 % · fuera por encima'),
    'avisos', jsonb_build_object(
      'concentracion', coalesce(v_conc, '{}'::jsonb) || jsonb_build_object('umbral', 'Un cliente > 5 % de la cuota, o los diez mayores > 30 %'),
      'deuda_60', v_deuda || jsonb_build_object('salta', (v_deuda->>'mas_60_cent')::numeric > 0, 'umbral', 'Cualquier importe con más de 60 días'),
      'dias_cobro', jsonb_build_object('dias', v_dias, 'salta', v_dias > 20, 'umbral', 'Deuda viva de más de 20 días de facturación (los dos con IVA)'))
  );
end $$;

revoke all on function public._conta_desp_ind_facturado(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_cuota(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_total(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_mes(uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) from public, anon;
grant execute on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) to authenticated;
