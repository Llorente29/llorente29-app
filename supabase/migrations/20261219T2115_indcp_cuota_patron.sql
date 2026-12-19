-- supabase/migrations/20261219T2115_indcp_cuota_patron.sql
-- cambia: public._conta_desp_ind_facturado(uuid) · prueba: supabase/staging/sql/20261219_indcp_cuota_patron_prueba.sql
-- cambia: public._conta_desp_ind_mes(uuid,date,jsonb) · prueba: supabase/staging/sql/20261219_indcp_cuota_patron_prueba.sql
-- cambia: public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric) · prueba: supabase/staging/sql/20261219_indcp_cuota_patron_prueba.sql
--
-- Indicadores del despacho · LA CUOTA POR FICHA O POR PATRÓN (decisión de la coordinadora, 19/12). Solo funciones de
-- LECTURA: no crea tablas ni columnas y no escribe en ninguna tabla. Nada en el camino del pedido. La facturación, la
-- emisión, los cobros y los recibos (conta_cegid_*, conta_factura_*, customer_invoice) solo se LEEN.
--
-- Por qué: el contraste de noviembre en QBO (contraste_cuota.sql de la 1930) dio lo facturado sin ficha en el 40,10 %:
-- de 2.608 clientes, solo 190 (7,3 %) tienen conceptos fijos en la ficha. La ficha sola no basta como fuente.
-- La definición (no se normaliza ningún código: 0011 y 00011 son dos conceptos):
--   · Cuota de un cliente en un mes = sus líneas facturadas en el mes (DiezREC + Sumied, como en la 1930) que son
--     (a) un concepto fijo de su ficha, si la ficha tiene alguno; o, (b) si la ficha no tiene ninguno (null o []), un
--     concepto que se le facturó en al menos 3 de los 4 meses anteriores (DiezREC + Sumied; facturado = base del mes > 0).
--     Es por cliente: a quien tiene ficha manda la ficha, y lo suyo fuera de ella es extra.
--   · Cada línea lleva su origen: 'ficha', 'patron' o 'no_recurrente', y lo no recurrente su clase:
--       extra           cliente con ficha, concepto fuera de ella (lo clasifica la ficha);
--       alta            sin ficha, cliente nuevo: su primera factura (de cualquier concepto) es del mes o de uno de los
--                       dos anteriores, y todavía no puede tener 3 de 4. UN ALTA ENTRA EN LA CUOTA CUANDO COMPLETA EL
--                       PATRÓN (al cuarto mes, como pronto); hasta entonces cuenta como no recurrente. Igual en los tres
--                       primeros meses de la historia leída: ahí todos son nuevos;
--       puntual         sin ficha, cliente que no es nuevo, concepto facturado en 0 o 1 de los 4 meses anteriores (un
--                       trámite suelto, un pico de campaña, un concepto que estrena);
--       sin_clasificar  sin ficha, ni patrón ni claramente puntual: 2 de los 4 meses anteriores, o una línea sin código
--                       de concepto que se repite (2 o más de 4). Es lo que el contraste quiere por debajo del 2 %.
--   · Las líneas: las de DiezREC, sin las que ya emitió Sumied (como en la 1930) y sin los suplidos; lo que falte para
--     la base de la factura, una línea sin código (''). Las de Sumied, las retiradas de Cegid de ese cliente, serie y
--     mes; lo que falte para la base emitida, una línea sin código. Así cuota + no recurrente = lo facturado, al céntimo.
--
--   · _conta_desp_ind_lineas(cuenta) (NUEVA, interna): por cliente, mes y concepto, la base, el total con IVA, la parte de
--     DiezREC y la de Sumied, los meses de los 4 anteriores en que se facturó, si el cliente es nuevo, el origen y la clase.
--   · _conta_desp_ind_facturado(cuenta): DROP + CREATE (regla 2: devuelve seis columnas más, la cuota y lo no
--     recurrente por origen y clase). _conta_desp_ind_cuota y _conta_desp_ind_total la leen por nombre de columna y no
--     cambian.
--   · conta_desp_indicadores: la misma firma; «cuota.origen» trae lo facturado en el mes pedido por origen y clase, y
--     «cuota.definicion» pasa a 'ficha_o_patron_3_de_4'.
--   · _conta_desp_ind_mes: la misma firma y los mismos campos; el puente y C3 cruzan los clientes con FULL JOIN en vez
--     de «not exists»: con la cuota por patrón pasan de unos 180 a unos 2.400 clientes, y crecía con el cuadrado (1,5 s
--     por mes, 14 meses por panel, medido con 2.600 clientes inventados).
--   · conta_desp_indicadores: «set jit = off». Con 2.600 clientes el JIT de PostgreSQL gastaba 2,6 s de 4,4 s en compilar
--     (inlining, optimización y emisión) para una consulta de 0,7 s; las funciones internas lo heredan.
--   · _conta_desp_ind_lineas: sus CTE grandes, «materialized»: el plan no depende de estimaciones sobre otra CTE.
-- Regla 9: todo filtra por account_id. Vuelta atrás: del respaldo (funcion_respaldo), byte a byte.

select public._respaldar_funcion('public._conta_desp_ind_facturado(uuid)', '20261219T2115_indcp_cuota_patron');
select public._respaldar_funcion('public._conta_desp_ind_mes(uuid,date,jsonb)', '20261219T2115_indcp_cuota_patron');
select public._respaldar_funcion('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)', '20261219T2115_indcp_cuota_patron');

create function public._conta_desp_ind_lineas(p_account uuid)
returns table (company_id uuid, cliente text, nombre text, mes date, concepto text, base numeric, total numeric,
               diezrec numeric, sumied numeric, con_ficha boolean, en_ficha boolean, meses_previos int, nuevo boolean,
               origen text, clase text)
language sql stable set search_path = public as $$
  with ficha as materialized (
    -- Los conceptos fijos de cada cliente, los de hoy, tal cual (sin quitar ceros). Null o [] (lo normal en una baja de
    -- Cegid): ninguno.
    select c.company_id, c.codigo,
           coalesce(nullif(btrim(c.nombre_fiscal), ''), c.nombre_comercial) as nombre,
           coalesce((select array_agg(distinct btrim(x->>'codigoConcepto'))
                       from jsonb_array_elements(case when jsonb_typeof(c.conceptos) = 'array' then c.conceptos else '[]'::jsonb end) x
                      where nullif(btrim(x->>'codigoConcepto'), '') is not null), '{}'::text[]) as cods
      from public.conta_cegid_cliente c
     where c.account_id = p_account
  ), emitida as materialized (
    -- Las facturas emitidas desde Sumied (no la de prueba). Su mes es el de la cuota (e.mes).
    select e.company_id, e.cliente, e.serie, e.mes as mes_txt, to_date(e.mes || '-01', 'YYYY-MM-DD') as mes,
           coalesce(i.base, 0) as base, coalesce(i.total, 0) as total
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice i on i.id = e.invoice_id and i.account_id = p_account and i.company_id = e.company_id
     where e.account_id = p_account and not e.prueba and i.status = 'emitida'
  ), retirada as materialized (
    -- Las líneas retiradas de Cegid de cada cliente, serie y mes: las que emite «Facturar el mes» desde Sumied.
    select l.company_id, l.cliente, l.serie, l.mes as mes_txt, btrim(coalesce(l.concepto, '')) as cod, sum(l.base) as base
      from public.conta_cegid_incidencia l
     where l.account_id = p_account and l.estado = 'mandada' and l.retirada_at is not null
     group by l.company_id, l.cliente, l.serie, l.mes, btrim(coalesce(l.concepto, ''))
  ), ret_em as (
    -- Por factura de Sumied, lo que suman sus líneas retiradas.
    select em.company_id, em.cliente, em.serie, em.mes_txt, coalesce(sum(r.base), 0) as base
      from emitida em
      join retirada r on r.company_id = em.company_id and r.cliente = em.cliente and r.serie = em.serie and r.mes_txt = em.mes_txt
     group by em.company_id, em.cliente, em.serie, em.mes_txt
  ), sumied as (
    -- Por factura de Sumied: sus líneas retiradas y, si no suman su base, lo que falta en una línea sin código. El total
    -- con IVA, en proporción a la base.
    select em.company_id, em.cliente, em.mes, r.cod, r.base,
           case when em.base <> 0 then em.total * r.base / em.base else 0 end as total
      from emitida em
      join retirada r on r.company_id = em.company_id and r.cliente = em.cliente and r.serie = em.serie and r.mes_txt = em.mes_txt
    union all
    select em.company_id, em.cliente, em.mes, '', em.base - coalesce(x.base, 0),
           case when em.base <> 0 then em.total * (em.base - coalesce(x.base, 0)) / em.base else em.total end
      from emitida em
      left join ret_em x on x.company_id = em.company_id and x.cliente = em.cliente and x.serie = em.serie and x.mes_txt = em.mes_txt
  ), ya as (
    -- Los conceptos que ya emitió Sumied: los retirados de un cliente, serie y mes con factura de Sumied.
    select distinct r.company_id, r.cliente, r.serie, r.mes_txt, r.cod
      from retirada r
      join emitida em on em.company_id = r.company_id and em.cliente = r.cliente and em.serie = r.serie and em.mes_txt = r.mes_txt
  ), fac as materialized (
    select f.company_id, f.cliente, f.ejercicio, f.serie, f.codigo as numero, f.nombre_fiscal,
           coalesce(f.base, 0) as base, coalesce(f.total, 0) as total, f.lineas,
           date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date as mes
      from public.conta_cegid_factura f
     where f.account_id = p_account
       and f.fecha_cegid between 19000101 and 29991231
       and f.cliente is not null
  ), fac_lin as (
    -- Las líneas de cada factura de DiezREC (una fila sin línea si no tiene ninguna). «ya»: las que ya emitió Sumied (su
    -- concepto está entre las retiradas de ese cliente, serie y mes, y hay factura de Sumied), que no se cuentan dos veces.
    select fac.company_id, fac.cliente, fac.ejercicio, fac.serie, fac.numero, fac.mes, l.cod, coalesce(l.suplido, false) as suplido,
           coalesce(l.v, 0) as v, y.cod is not null as ya
      from fac
      left join lateral (
        select btrim(coalesce(x->>'codigoConcepto', x->>'codigo', '')) as cod,
               coalesce(x->>'esSuplido', 'false') = 'true' as suplido,
               case when coalesce(x->>'base', x->>'total', x->>'totalLinea', x->>'importe') ~ '^-?[0-9]+(\.[0-9]+)?$'
                    then coalesce(x->>'base', x->>'total', x->>'totalLinea', x->>'importe')::numeric else 0 end as v
          from jsonb_array_elements(case when jsonb_typeof(fac.lineas) = 'array' then fac.lineas else '[]'::jsonb end) x) l on true
      left join ya y on y.company_id = fac.company_id and y.cliente = fac.cliente and y.serie = fac.serie
                    and y.mes_txt = to_char(fac.mes, 'YYYY-MM') and y.cod = l.cod
  ), cegid1 as (
    -- Por factura (como en la 1930): lo ya emitido (dup), la base que queda (kbase), su total con IVA y lo que suman sus
    -- líneas que cuentan (ni las ya emitidas ni los suplidos). Una factura que era entera lo emitido desde Sumied no queda.
    select k.*, case when k.base <> 0 then round(k.total * k.kbase / k.base, 2) else k.total end as ktotal
      from (select fac.company_id, fac.cliente, fac.ejercicio, fac.serie, fac.numero, fac.mes, fac.nombre_fiscal, fac.base, fac.total,
                   coalesce(d.dup, 0) as dup, greatest(fac.base - coalesce(d.dup, 0), 0) as kbase, coalesce(d.cuenta, 0) as cuenta
              from fac
              left join (select company_id, cliente, ejercicio, serie, numero,
                                sum(v) filter (where ya) as dup, sum(v) filter (where not ya and not suplido and cod is not null) as cuenta
                           from fac_lin group by company_id, cliente, ejercicio, serie, numero) d
                using (company_id, cliente, ejercicio, serie, numero)) k
     where not (k.dup > 0 and k.kbase = 0)
  ), cegid as (
    -- Sus líneas que cuentan y, si no suman la base que queda, lo que falta en una línea sin código: así la suma es la
    -- base, al céntimo.
    select c.company_id, c.cliente, c.mes, c.nombre_fiscal, z.cod, z.base,
           case when c.kbase <> 0 then c.ktotal * z.base / c.kbase else c.ktotal end as total
      from cegid1 c
      join (select l.company_id, l.cliente, l.ejercicio, l.serie, l.numero, l.cod, l.v as base from fac_lin l
             where not l.ya and not l.suplido and l.cod is not null
            union all
            select c2.company_id, c2.cliente, c2.ejercicio, c2.serie, c2.numero, '', c2.kbase - c2.cuenta from cegid1 c2) z
        on z.company_id = c.company_id and z.cliente = c.cliente and z.ejercicio = c.ejercicio and z.serie = c.serie and z.numero = c.numero
  ), todo as materialized (
    select company_id, cliente, mes, max(nombre) as nombre, cod, sum(base) as base, sum(total) as total,
           sum(diezrec) as diezrec, sum(sumied) as sumied
      from (select company_id, cliente, mes, nombre_fiscal as nombre, cod, base, total, base as diezrec, 0::numeric as sumied from cegid
            union all
            select company_id, cliente, mes, null, cod, base, total, 0, base from sumied) u
     group by company_id, cliente, mes, cod
    -- Una línea sin código y a cero (la factura cuadraba con sus líneas) no es nada.
    having not (cod = '' and sum(base) = 0 and sum(total) = 0)
  ), patron as (
    -- Facturado = base del mes > 0. Los meses de los 4 anteriores en que se le facturó el concepto, y el primer mes en que
    -- se le facturó algo al cliente (de cualquier concepto).
    select t.*,
           (count(*) filter (where t.base > 0) over (partition by t.company_id, t.cliente, t.cod order by t.mes
              range between interval '4 months' preceding and interval '1 month' preceding))::int as previos,
           min(t.mes) filter (where t.base > 0) over (partition by t.company_id, t.cliente) as primero
      from todo t
  ), clas as (
    select p.*, coalesce(cardinality(f.cods), 0) > 0 as con_ficha, p.cod = any (coalesce(f.cods, '{}'::text[])) as en_ficha,
           coalesce(p.primero, p.mes) >= (p.mes - interval '2 months')::date as nuevo, f.nombre as nombre_ficha
      from patron p
      left join ficha f on f.company_id = p.company_id and f.codigo = p.cliente
  )
  select c.company_id, c.company_id || ':' || c.cliente, coalesce(c.nombre, c.nombre_ficha), c.mes, c.cod, c.base, c.total,
         c.diezrec, c.sumied, c.con_ficha, c.en_ficha, c.previos, c.nuevo,
         case when c.con_ficha and c.en_ficha then 'ficha'
              when not c.con_ficha and c.cod <> '' and c.previos >= 3 then 'patron'
              else 'no_recurrente' end,
         case when c.con_ficha and c.en_ficha then 'ficha'
              when c.con_ficha then 'extra'
              when c.cod <> '' and c.previos >= 3 then 'patron'
              when c.nuevo then 'alta'
              when c.previos <= 1 then 'puntual'
              else 'sin_clasificar' end
    from clas c
$$;

drop function public._conta_desp_ind_facturado(uuid);
create function public._conta_desp_ind_facturado(p_account uuid)
returns table (cliente text, nombre text, mes date, recurrente numeric, no_recurrente numeric, total numeric,
               diezrec numeric, sumied numeric, sin_ficha boolean,
               ficha numeric, patron numeric, extra numeric, alta numeric, puntual numeric, sin_clasificar numeric)
language sql stable set search_path = public as $$
  -- Por cliente y mes, de sus líneas: la cuota (ficha + patrón), lo no recurrente y cada origen y clase.
  select l.cliente, max(l.nombre), l.mes,
         coalesce(sum(l.base) filter (where l.origen <> 'no_recurrente'), 0),
         coalesce(sum(l.base) filter (where l.origen = 'no_recurrente'), 0),
         sum(l.total), sum(l.diezrec), sum(l.sumied), not bool_or(l.con_ficha),
         coalesce(sum(l.base) filter (where l.clase = 'ficha'), 0),
         coalesce(sum(l.base) filter (where l.clase = 'patron'), 0),
         coalesce(sum(l.base) filter (where l.clase = 'extra'), 0),
         coalesce(sum(l.base) filter (where l.clase = 'alta'), 0),
         coalesce(sum(l.base) filter (where l.clase = 'puntual'), 0),
         coalesce(sum(l.base) filter (where l.clase = 'sin_clasificar'), 0)
    from public._conta_desp_ind_lineas(p_account) l
   group by l.cliente, l.mes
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
  -- INDCP: cliente a cliente con FULL JOIN (va por hash o merge, nunca en bucle): con la cuota por patrón son miles de
  -- clientes, y los «not exists» de antes crecían con el cuadrado.
  par as (select a.v av, b.v bv from ahora a full join antes b using (cliente)),
  p12 as (select h.v hv, a.v av from hace12 h full join ahora a using (cliente)),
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
        'altas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(av), 0)) from par where bv is null),
        'subidas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(av - bv), 0)) from par where av > bv),
        'bajadas', (select jsonb_build_object('n', count(*), 'eur', coalesce(sum(av - bv), 0)) from par where av < bv),
        'bajas', (select jsonb_build_object('n', count(*), 'eur', -coalesce(sum(bv), 0)) from par where av is null)) end,
    'c3', case when exists (select 1 from hace12) and exists (select 1 from ahora) then jsonb_build_object(
        'perdidos', (select count(*) from p12 where hv is not null and av is null),
        'base', (select count(*) from hace12),
        'eur', (select coalesce(sum(hv), 0) from p12 where hv is not null and av is null),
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
returns jsonb language plpgsql stable security definer set search_path = public set jit = off as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_mes date := date_trunc('month', coalesce(p_mes, ((now() at time zone 'Europe/Madrid')::date - interval '1 month')::date))::date;
  v_m jsonb; v_ant jsonb; v_anio jsonb;
  v_serie jsonb := '[]'::jsonb; v_x jsonb; i int;
  v_c1 numeric; v_c1a numeric; v_c1y numeric; v_crec numeric;
  v_ing numeric; v_coste numeric; v_margen numeric; v_r2 jsonb; v_s1 jsonb; v_deuda jsonb; v_dias numeric; v_conc jsonb;
  v_top1 numeric; v_top10 numeric; v_meses int; v_cuota jsonb; v_corte date; v_origen jsonb;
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

  -- Lo facturado (DiezREC + Sumied), con la cuota por la ficha o por el patrón de 3 de 4 meses, se lee una sola vez y
  -- se pasa a cada mes como jsonb.
  select coalesce(jsonb_agg(jsonb_build_object('cliente', q.cliente, 'nombre', q.nombre, 'mes', q.mes,
           'recurrente', q.recurrente, 'no_recurrente', q.no_recurrente, 'total', q.total,
           'diezrec', q.diezrec, 'sumied', q.sumied, 'sin_ficha', q.sin_ficha)), '[]'::jsonb),
         -- Lo facturado en el mes pedido por origen y clase, en la misma lectura.
         jsonb_build_object('ficha', coalesce(sum(q.ficha) filter (where q.mes = v_mes), 0),
           'patron', coalesce(sum(q.patron) filter (where q.mes = v_mes), 0), 'extra', coalesce(sum(q.extra) filter (where q.mes = v_mes), 0),
           'alta', coalesce(sum(q.alta) filter (where q.mes = v_mes), 0), 'puntual', coalesce(sum(q.puntual) filter (where q.mes = v_mes), 0),
           'sin_clasificar', coalesce(sum(q.sin_clasificar) filter (where q.mes = v_mes), 0))
    into v_cuota, v_origen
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
    'cuota', jsonb_build_object('definicion', 'ficha_o_patron_3_de_4',
      'ingresos_mes', v_m->'ingresos', 'origen', v_origen, 'sin_ficha', coalesce((v_m->'ingresos'->>'sin_ficha')::int, 0),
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
      -- Lo no recurrente de los clientes sin ficha (null o vacía; fuera de su patrón): se dice, para que no infle C5 en silencio.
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

revoke all on function public._conta_desp_ind_lineas(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_facturado(uuid) from public, anon, authenticated;
revoke all on function public._conta_desp_ind_mes(uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) from public, anon;
grant execute on function public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric) to authenticated;
