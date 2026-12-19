-- supabase/migrations/20261219T1215_indf0_indicadores_lectura.sql
--
-- Indicadores del despacho · FASE 0 (docs/conta/despacho/indicadores_diseno_v2.md §8 «Fase 0», §5.2 y §3).
-- SOLO AÑADE: cuatro funciones nuevas, de solo lectura. No crea tablas ni columnas, no cambia ninguna función que exista
-- y no escribe en ninguna tabla. Nada en el camino del pedido. Las tablas de cobros y recibos (conta_gc_cobro,
-- conta_recibo_control, conta_deuda_anterior) se LEEN; no se tocan.
--
--   · _conta_desp_ind_cuota(cuenta): la cuota de DiezREC por cliente (empresa + código de cliente) y mes
--     (conta_cegid_factura, líneas del concepto 001 que no están marcadas `extraordinario`), lo no recurrente (concepto
--     002 o marcado `extraordinario` en conta_cegid_concepto). Interna. El panel la expande UNA sola vez y la pasa como jsonb.
--   · _conta_desp_ind_total(cuenta): el total facturado CON IVA por cliente y mes (para los días de cobro). Interna.
--   · _conta_desp_ind_mes(cuenta, mes, cuota): las cifras de un mes (C1, puente, C3, C5, ingresos de 12 meses y K2) sobre
--     la cuota ya expandida. Interna: la usa el panel para el mes, el anterior, el del año anterior y la serie.
--   · conta_desp_indicadores(cuenta, mes, coste_personal, coste_estructura, objetivo_margen): el panel del primer año
--     (C1 con su puente, C3, C5, R0, R2 «24 meses sin tocar», S1 y K2) y los avisos de concentración, días de cobro y
--     deuda de más de 60 días. Solo el administrador del despacho (son las cuentas del despacho).
--
-- Regla 9: todo filtra por account_id antes que nada, y la cuenta se comprueba (42501).
-- Sin historia no hay cero: cada cifra trae `serie` null o `falta` con lo que le falta («Sin serie todavía»).
-- Cada semáforo trae su umbral escrito (`umbral`), el mismo texto que enseña la pantalla.
-- R0: el coste lo escribe el despacho (fase 0 no guarda nada en la base: llega como parámetro).
-- Todo es del mes que se pide (p_mes): S1 mira los plazos de ese mes y la deuda se mide a su último día (a hoy, si el
-- mes no ha acabado). La deuda y los días de cobro van los dos con IVA (recibos y total de DiezREC).

create or replace function public._conta_desp_ind_cuota(p_account uuid)
returns table (cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric)
language sql stable set search_path = public as $$
  with fac as (
    select f.company_id, f.cliente, f.nombre_fiscal, f.lineas,
           date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
      from public.conta_cegid_factura f
     where f.account_id = p_account
       and f.fecha_cegid between 19000101 and 29991231
       and f.cliente is not null
       and jsonb_typeof(f.lineas) = 'array'
  ), lin as (
    select fac.cliente, fac.nombre_fiscal, fac.mes, fac.company_id,
           nullif(ltrim(coalesce(l->>'codigoConcepto', l->>'codigo', ''), '0 '), '') as cod,
           case when coalesce(l->>'base', l->>'totalLinea', l->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                then coalesce(l->>'base', l->>'totalLinea', l->>'importe')::numeric else 0 end as base
      from fac cross join lateral jsonb_array_elements(fac.lineas) l
  ), cuota as (
    -- Un cliente es su empresa de DiezREC + su código: dos empresas pueden repetir código.
    select lin.company_id, lin.cliente, max(lin.nombre_fiscal) nombre, lin.mes,
           coalesce(sum(lin.base) filter (where lin.cod = '1' and not coalesce(k.extraordinario, false)), 0) recurrente,
           coalesce(sum(lin.base) filter (where lin.cod = '2' or coalesce(k.extraordinario, false)), 0) no_recurrente
      from lin
      left join public.conta_cegid_concepto k
        on k.account_id = p_account and k.company_id = lin.company_id
       and nullif(ltrim(k.codigo, '0 '), '') = lin.cod
     group by lin.company_id, lin.cliente, lin.mes
  )
  select c.company_id || ':' || c.cliente, c.nombre, c.mes, c.recurrente, c.no_recurrente from cuota c
$$;

-- El total facturado CON IVA por cliente y mes (una fila por factura: no se expanden las líneas). Para los días de cobro.
create or replace function public._conta_desp_ind_total(p_account uuid)
returns table (cliente text, mes date, total numeric)
language sql stable set search_path = public as $$
  select f.company_id || ':' || f.cliente, date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date, coalesce(sum(f.total), 0)
    from public.conta_cegid_factura f
   where f.account_id = p_account and f.fecha_cegid between 19000101 and 29991231 and f.cliente is not null
   group by 1, 2
$$;

create or replace function public._conta_desp_ind_mes(p_account uuid, p_mes date, p_cuota jsonb)
returns jsonb language sql stable set search_path = public as $$
  with c as (select * from jsonb_to_recordset(coalesce(p_cuota, '[]'::jsonb))
               as x(cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric, total numeric)),
  m as (select date_trunc('month', p_mes)::date as m),
  hay as (select count(distinct c.mes) filter (where c.recurrente <> 0) as meses_con_cuota,
                 min(c.mes) filter (where c.recurrente <> 0) as desde from c, m where c.mes <= m.m),
  ahora as (select cliente, max(nombre) nombre, sum(recurrente) v from c, m where c.mes = m.m group by cliente having sum(recurrente) > 0),
  antes as (select cliente, sum(recurrente) v from c, m where c.mes = (m.m - interval '1 month')::date group by cliente having sum(recurrente) > 0),
  hace12 as (select cliente, sum(recurrente) v from c, m where c.mes = (m.m - interval '12 months')::date group by cliente having sum(recurrente) > 0),
  doce as (select coalesce(sum(recurrente), 0) rec, coalesce(sum(no_recurrente), 0) norec, coalesce(sum(total), 0) con_iva,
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
    'doce', (select jsonb_build_object('recurrente', rec, 'no_recurrente', norec, 'con_iva', con_iva, 'meses', meses) from doce),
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

  -- La cuota de DiezREC se expande una sola vez (las líneas de cada factura) y se pasa a cada mes como jsonb.
  select coalesce(jsonb_agg(jsonb_build_object('cliente', coalesce(q.cliente, t.cliente), 'nombre', q.nombre, 'mes', coalesce(q.mes, t.mes),
           'recurrente', coalesce(q.recurrente, 0), 'no_recurrente', coalesce(q.no_recurrente, 0), 'total', coalesce(t.total, 0))), '[]'::jsonb)
    into v_cuota
    from public._conta_desp_ind_cuota(p_account) q
    full join public._conta_desp_ind_total(p_account) t on t.cliente = q.cliente and t.mes = q.mes;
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

  -- R0: 12 meses de DiezREC (sin IVA) menos el coste escrito.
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
  -- Días de cobro: deuda viva (con IVA) ÷ facturación diaria de 12 meses de DiezREC (total, con IVA).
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
      'meses', v_m->'doce'->'meses', 'anterior', case when (v_ant->'doce'->>'meses')::int >= 12 then v_ant->'doce'->'no_recurrente' end,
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

revoke all on function public._conta_desp_ind_cuota(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_total(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_mes(uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) from public, anon;
grant execute on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) to authenticated;
