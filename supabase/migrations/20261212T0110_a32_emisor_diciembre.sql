-- supabase/migrations/20261212T0110_a32_emisor_diciembre.sql
--
-- A32 · El emisor de diciembre (Julio, 06/12) · 3 de 3: «EMITIR LO NUEVO» DEL MES, TANTAS VECES COMO HAGA FALTA.
-- Decisiones de Julio (06/12): (1) un cliente ya facturado en diciembre que paga algo más ese mes lleva OTRA factura de diciembre
-- al cobrarse; (2) en ERP10 todo sigue igual; (4) la pantalla se decide luego. Reglas de QBO: lo cobrado en el mes lleva factura
-- de ese mes; se emite varias veces en el mes (lo que se cobra o se resuelve después); lo ya emitido no se vuelve a revisar.
-- DESDE DICIEMBRE DE 2026 (_conta_qbo_sin_cegid: el mes «2026-12» y los siguientes). Noviembre y antes, exactamente como estaban:
--   · No se pide «retirar de Cegid lo mandado» (conta_factura_sumied_mes): es resto del plan Cegid. Las líneas del mes valen
--     retiradas o no (_conta_qbo_cobrado_de).
--   · No se pide otra vez el visto bueno de QBO del mes entero (conta_factura_visto_bueno) para emitir: lo que se emite es lo que
--     la persona confirma en pantalla («Vas a emitir N facturas … por X €»), guardado en el trabajo (conta_qbo_emision.plan, n, cent).
--   · Un cliente puede tener varias facturas del mismo mes y serie (la clave nueva es de la 0100). Lo que la base impide siempre: un
--     cobro en dos facturas (conta_gc_cobro_factura, clave (empresa, cobro)) y, al emitir, un cobro que ya tiene factura.
--   · El trabajo de emitir sabe qué facturas son SUYAS por sus cobros, no por el cliente (_conta_qbo_emision_quedan,
--     _conta_qbo_emision_hechas, conta_qbo_emision_avance): un segundo trabajo del mes no cuenta lo del primero. Medido en
--     producción el 06/12 con los dos trabajos de noviembre: por cobros da lo mismo que por cliente (58+1 y 203+10, 0 por emitir).
--   · Lo de diciembre se emite también en enero (hasta el día 15, la regla del A20a), con fecha 31/12/2026 y la numeración de
--     2026: el año de la numeración es el del mes que se factura (conta_qbo_emitir, conta_qbo_simplificadas_emitir y el Cegid
--     leído de conta_qbo_emision_pedir). «Una factura de la serie con fecha posterior» se mira dentro del mismo ejercicio
--     (_conta_qbo_fecha_emision): la 2027/1/1 de enero no para lo de diciembre (otra numeración).
--   · «Revisar las facturas»: una línea (cobro) ya facturada no se corrige ni se le marca suplido; lo nuevo de un cliente ya
--     facturado sí se revisa (_conta_qbo_ya_emitida). Hasta noviembre, como era (por cliente).
--   · «Cobros y facturas del mes»: lo por emitir es lo que no tiene factura, aunque el cliente ya tenga otra (conta_qbo_relacion_del_mes).
--     Medido el 06/12: en noviembre no hay ninguna línea así (0), así que noviembre sale igual de las dos formas.
-- LA FECHA DE LA FACTURA (Julio, 06/12, 11:13, decisión 2), desde diciembre de 2026: la fecha de su cobro, no el día en que se
-- emite; si junta varios cobros, la del último (_conta_qbo_fecha_de_cobros). Límite legal: en cada serie los números van en el
-- mismo orden que las fechas. Si la fecha del cobro es anterior a la de la última factura de esa serie y ejercicio (de Sumied o
-- de Cegid, _conta_qbo_ultima_fecha_serie), la factura lleva la fecha de esa última (_conta_qbo_fecha_factura); la pantalla lo
-- dice antes de confirmar (conta_qbo_fechas_del_lote). Dentro de una emisión, cada serie se numera por fecha de cobro ascendente
-- (_conta_qbo_por_fecha, al pedir). La fecha de un cobro: GoCardless, su día de cobro (uno de antes pagado en una remesa del
-- mes, el día que llegó la remesa); banco, el del movimiento; tarjeta, el del pago (_conta_qbo_fecha_del_cobro). Siempre dentro del
-- mes que se factura y nunca después de hoy ni del último día del mes (_conta_qbo_fecha_emision, A20a: hasta el día 15 del mes
-- siguiente; lo de diciembre emitido en enero, con la fecha de su cobro, siempre ≤ 31/12/2026, y la numeración de 2026). También
-- las simplificadas (serie S): cada una, la de su cobro. Hasta noviembre, como era: el último día del mes o el día en que se emite.
-- «Cambiar el cliente» y «Repartir un cobro» (decisión 3): repartir no parte una línea ya facturada, y la parte nueva de una línea
-- apuntada solo en Sumied (la 0105) nace igual, sin ir a Cegid (_conta_qbo_partir_linea).
-- Funciones nuevas: _conta_qbo_hoy (el día de hoy en Madrid, en un solo sitio), _conta_qbo_sin_cegid (desde qué mes) y las de la
-- fecha: _conta_qbo_fecha_del_cobro, _conta_qbo_fecha_de_cobros, _conta_qbo_ultima_fecha_serie, _conta_qbo_fecha_factura,
-- _conta_qbo_por_fecha y conta_qbo_fechas_del_lote (la que lee la pantalla).
-- No escribe en ninguna fila de datos (solo los respaldos de las funciones). Nada en el camino del pedido. No toca tablas de Folvy.
--
-- cambia: public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_relacion_del_mes(uuid,date) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_fecha_emision(uuid,text,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_cobrado_de(uuid,text,text,int,text[],boolean) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_ya_emitida() · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_emision_quedan(conta_qbo_emision,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_emision_hechas(conta_qbo_emision) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_emision_avance(uuid,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql

set local lock_timeout = '3s';

select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_fecha_emision(uuid,text,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_cobrado_de(uuid,text,text,int,text[],boolean)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_ya_emitida()', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_emision_quedan(public.conta_qbo_emision,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_emision_hechas(public.conta_qbo_emision)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_emision_avance(uuid,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)', '20261212T0110_a32_emisor_diciembre');

-- 1 · Hoy (Madrid) y desde qué mes, en un solo sitio -----------------------------------------------------------------------------
create or replace function public._conta_qbo_hoy()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Madrid')::date
$$;
comment on function public._conta_qbo_hoy() is
  'A32 · El día de hoy en Madrid, el que usan la fecha y el año de las facturas de «Facturar el mes» (un solo sitio).';
revoke all on function public._conta_qbo_hoy() from public, anon, authenticated;

create or replace function public._conta_qbo_sin_cegid(p_mes text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_mes >= '2026-12', false)
$$;
comment on function public._conta_qbo_sin_cegid(text) is
  'A32 (Julio, 06/12) · Desde diciembre de 2026 («2026-12» y siguientes), «Facturar el mes» emite sin el plan Cegid: sin retirar de Cegid, sin visto bueno del mes entero, «Emitir lo nuevo» varias veces y varias facturas de un cliente en el mes. Hasta noviembre, false: como era.';
revoke all on function public._conta_qbo_sin_cegid(text) from public, anon, authenticated;

-- 2 · La fecha con que se emite el mes M en una serie (A20a), con «fecha posterior» dentro del mismo ejercicio ------------------
create or replace function public._conta_qbo_fecha_emision(p_company uuid, p_mes text, p_serie text)
returns date language plpgsql stable security definer set search_path = public as $fecha$
declare
  v_hoy date := public._conta_qbo_hoy();
  v_ini date; v_fin date; v_limite date; v_fecha date; v_num text; v_dia date;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month' - interval '1 day')::date;
  v_limite := (v_ini + interval '1 month' + interval '15 days')::date;   -- el día 16 del mes siguiente
  if v_hoy >= v_limite then
    raise exception 'Desde el %, lo de % ya no se factura con fecha de %: va a %.', to_char(v_limite, 'DD/MM/YYYY'),
      public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  if v_hoy < v_ini then
    raise exception '% aún no ha empezado: sus facturas no se emiten todavía.', initcap(public._conta_qbo_mes_palabras(v_ini)) using errcode = '23514', hint = 'fecha';
  end if;
  v_fecha := least(v_hoy, v_fin);
  -- Una factura de la serie con fecha posterior: la de Sumied (emitida o anulada) o la de Cegid (leída).
  -- A32 · Dentro del mismo ejercicio (cada año lleva su numeración): en enero, la 2027/1/1 no para lo de diciembre de 2026.
  select i.number_text, i.issue_date into v_num, v_dia from public.customer_invoice i
   where i.company_id = p_company and i.series_code = p_serie and i.status <> 'borrador' and i.issue_date > v_fecha
     and i.fiscal_year = extract(year from v_fecha)::int
   order by i.issue_date, i.number limit 1;
  if v_num is null then
    select f.ejercicio || '/' || f.serie || '/' || f.codigo, to_date(f.fecha_cegid::text, 'YYYYMMDD') into v_num, v_dia from public.conta_cegid_factura f
     where f.company_id = p_company and f.serie = p_serie and f.fecha_cegid > to_char(v_fecha, 'YYYYMMDD')::bigint
       and f.ejercicio = extract(year from v_fecha)::int
     order by f.fecha_cegid, f.codigo limit 1;
  end if;
  if v_num is not null then
    raise exception 'En la serie % ya hay una factura con fecha % (la %): lo de % ya no se factura con fecha de %, va a %.', p_serie,
      to_char(v_dia, 'DD/MM/YYYY'), v_num, public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  return v_fecha;
end $fecha$;

-- 2b · La fecha de la factura = la de su cobro (Julio, 06/12, decisión 2), desde diciembre de 2026 -----------------------------------
-- La fecha de UN cobro de la factura (su clave, la de la línea): si la línea del mes viene del banco o de la tarjeta, su origen
-- manda (un recibo devuelto pagado por el banco, el día del banco). GoCardless: su día de cobro; uno de antes pagado en una remesa
-- del mes (_conta_gc_cobros_de_antes), el día que llegó la remesa. Sin fecha conocida, null (no se emite: lo dice quien llama).
create or replace function public._conta_qbo_fecha_del_cobro(p_company uuid, p_mes text, p_clave text)
returns date language plpgsql stable security definer set search_path = public as $$
declare v_ini date := (p_mes || '-01')::date; v_origen text; v_k text; v_f date;
begin
  select i.origen_clave into v_origen from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.mes = p_mes and i.gc_cobro_id = p_clave and i.estado in ('mandando', 'mandada', 'facturada') limit 1;
  v_k := regexp_replace(coalesce(v_origen, p_clave), '(:(recargo|reparto|l\d+))+$', '');
  if v_k like 'tpv:%' then
    if substr(v_k, 5) ~ '^\d{4}-\d{2}-\d{2}T' then
      v_f := (split_part(substr(v_k, 5), '|', 1)::timestamptz at time zone 'Europe/Madrid')::date;
    end if;
  elsif v_k like 'mov:%' then
    if substr(v_k, 5) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select max(b.fecha) into v_f from public.conta_banco_cobro b where b.company_id = p_company and b.movement_id = substr(v_k, 5)::uuid;
    end if;
  else
    select case when g.fecha >= v_ini then g.fecha else coalesce(p.llegada, g.fecha) end into v_f
      from public.conta_gc_cobro g left join public.conta_gc_payout p on p.company_id = g.company_id and p.gc_id = g.payout_gc_id
     where g.company_id = p_company and g.gc_id = v_k;
  end if;
  return v_f;
end $$;
revoke all on function public._conta_qbo_fecha_del_cobro(uuid,text,text) from public, anon, authenticated;

-- La de una factura que junta varios cobros: la del último. Si alguno no tiene fecha, null.
create or replace function public._conta_qbo_fecha_de_cobros(p_company uuid, p_mes text, p_cobros text[])
returns date language sql stable security definer set search_path = public as $$
  select case when count(*) = 0 or bool_or(f is null) then null else max(f) end
    from (select public._conta_qbo_fecha_del_cobro(p_company, p_mes, c) f from unnest(p_cobros) c) x
$$;
revoke all on function public._conta_qbo_fecha_de_cobros(uuid,text,text[]) from public, anon, authenticated;

-- La fecha de la última factura de la serie en ese ejercicio: la de Sumied (emitida o anulada) o la de Cegid (leída), la mayor.
create or replace function public._conta_qbo_ultima_fecha_serie(p_company uuid, p_serie text, p_anio int)
returns date language sql stable security definer set search_path = public as $$
  select nullif(greatest(
    coalesce((select max(i.issue_date) from public.customer_invoice i
               where i.company_id = p_company and i.series_code = p_serie and i.status <> 'borrador' and i.fiscal_year = p_anio), date '0001-01-01'),
    coalesce((select to_date(max(f.fecha_cegid)::text, 'YYYYMMDD') from public.conta_cegid_factura f
               where f.company_id = p_company and f.serie = p_serie and f.ejercicio = p_anio and f.fecha_cegid is not null), date '0001-01-01')),
    date '0001-01-01')
$$;
revoke all on function public._conta_qbo_ultima_fecha_serie(uuid,text,int) from public, anon, authenticated;

-- La fecha con que sale una factura del mes `p_mes` en la serie `p_serie` cuyo último cobro es del `p_fecha_cobro`: la del cobro,
-- dentro del mes y nunca después de lo que deja el A20a (hoy o el último día del mes; desde el día 16 del mes siguiente, nada); y
-- si hay en la serie una factura de ese ejercicio con fecha posterior, la de esa última (los números, en el orden de las fechas).
create or replace function public._conta_qbo_fecha_factura(p_company uuid, p_mes text, p_serie text, p_fecha_cobro date)
returns date language plpgsql stable security definer set search_path = public as $$
declare v_tope date; v_f date; v_ult date;
begin
  v_tope := public._conta_qbo_fecha_emision(p_company, p_mes, p_serie);
  if p_fecha_cobro is null then
    raise exception 'No se sabe la fecha de algún cobro de esta factura de la serie %: no se emite.', p_serie using errcode = '23514', hint = 'fecha';
  end if;
  v_f := least(v_tope, greatest(p_fecha_cobro, (p_mes || '-01')::date));
  v_ult := public._conta_qbo_ultima_fecha_serie(p_company, p_serie, extract(year from v_f)::int);
  return greatest(v_f, coalesce(v_ult, v_f));
end $$;
revoke all on function public._conta_qbo_fecha_factura(uuid,text,text,date) from public, anon, authenticated;

-- Las facturas de una serie, por la fecha de su cobro (ascendente; a igual fecha, como venían): así se numeran.
create or replace function public._conta_qbo_por_fecha(p_company uuid, p_mes text, p_facturas jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when jsonb_typeof(p_facturas) <> 'array' then p_facturas else
    (select coalesce(jsonb_agg(f order by public._conta_qbo_fecha_de_cobros(p_company, p_mes, array(select jsonb_array_elements_text(f->'cobros'))) nulls last, o), '[]'::jsonb)
       from jsonb_array_elements(p_facturas) with ordinality x(f, o)) end
$$;
revoke all on function public._conta_qbo_por_fecha(uuid,text,jsonb) from public, anon, authenticated;

-- Lo que dice la pantalla antes de confirmar «Emitir lo nuevo»: por serie, de qué fecha a qué fecha salen y cuántas llevan la fecha
-- de la última factura de la serie y no la de su cobro (y cuál es). La serie 1, la de la pantalla; la 3, la que arma la base.
create or replace function public.conta_qbo_fechas_del_lote(p_company uuid, p_mes text, p_serie1 jsonb, p_contasimple boolean default true)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_series jsonb := '[]'::jsonb; v_lotes jsonb := '[]'::jsonb; s jsonb; v_ult date; v_tope date; v_r record; v_ini date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not public._conta_qbo_sin_cegid(p_mes) then raise exception 'Hasta noviembre de 2026, las facturas llevan la fecha del mes, no la de su cobro.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  if jsonb_typeof(p_serie1->'facturas') = 'array' and jsonb_array_length(p_serie1->'facturas') > 0 then
    v_lotes := v_lotes || jsonb_build_object('serie', '1', 'facturas', p_serie1->'facturas');
  end if;
  if p_contasimple then
    v_lotes := v_lotes || jsonb_build_object('serie', '3', 'facturas', coalesce(public.conta_qbo_contasimple_del_mes(p_company, p_mes)->'facturas', '[]'::jsonb));
  end if;
  for s in select * from jsonb_array_elements(v_lotes) where jsonb_array_length(value->'facturas') > 0 loop
    v_tope := public._conta_qbo_fecha_emision(p_company, p_mes, s->>'serie');
    v_ult := public._conta_qbo_ultima_fecha_serie(p_company, s->>'serie', left(p_mes, 4)::int);
    select count(*) n, count(*) filter (where c is null) sin, count(*) filter (where least(v_tope, greatest(c, v_ini)) < v_ult) arrastradas,
           min(greatest(least(v_tope, greatest(c, v_ini)), coalesce(v_ult, v_ini))) desde, max(greatest(least(v_tope, greatest(c, v_ini)), coalesce(v_ult, v_ini))) hasta
      into v_r
      from (select public._conta_qbo_fecha_de_cobros(p_company, p_mes, array(select jsonb_array_elements_text(f->'cobros'))) c
              from jsonb_array_elements(s->'facturas') f) x;
    if v_r.sin > 0 then
      raise exception 'No se sabe la fecha del cobro de % % de la serie %: no se emite.', v_r.sin, case when v_r.sin = 1 then 'factura' else 'facturas' end, s->>'serie'
        using errcode = '23514', hint = 'fecha';
    end if;
    v_series := v_series || jsonb_build_object('serie', s->>'serie', 'n', v_r.n, 'desde', v_r.desde, 'hasta', v_r.hasta,
      'arrastradas', v_r.arrastradas, 'ultima', v_ult);
  end loop;
  return jsonb_build_object('series', v_series);
end $$;
comment on function public.conta_qbo_fechas_del_lote(uuid,text,jsonb,boolean) is
  'A32 (Julio, 06/12) · Antes de confirmar «Emitir lo nuevo»: por serie, de qué fecha a qué fecha salen las facturas (la de su cobro) y cuántas llevan la de la última factura de la serie porque su cobro es anterior. Solo lee.';
revoke all on function public.conta_qbo_fechas_del_lote(uuid,text,jsonb,boolean) from public, anon;
grant execute on function public.conta_qbo_fechas_del_lote(uuid,text,jsonb,boolean) to authenticated;

-- 3 · Los cobros de una factura: desde diciembre, la línea del mes vale retirada de Cegid o no -----------------------------------
create or replace function public._conta_qbo_cobrado_de(p_company uuid, p_mes text, p_serie text, p_cliente int, p_cobros text[], p_seco boolean)
returns table (n int, cent bigint) language sql stable security definer set search_path = public as $$
  select (coalesce(a.n, 0) + coalesce(b.n, 0))::int, coalesce(a.cent, 0) + coalesce(b.cent, 0)
    from (select count(*) n, sum(round(i.total * 100))::bigint cent from public.conta_cegid_incidencia i
           where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada'
             -- A32 · Desde diciembre de 2026, sin «retirar de Cegid».
             and (i.retirada_at is not null or p_seco or public._conta_qbo_sin_cegid(p_mes))
             and i.cliente = p_cliente and i.serie = p_serie and i.gc_cobro_id = any (p_cobros)) a,
         (select count(*) n, sum(k.cent)::bigint cent from public._conta_qbo_contasimple_cobros(p_company, p_mes) k
           where p_serie = '3' and k.porque is null and k.cliente = p_cliente and k.gc_id = any (p_cobros)) b
$$;

-- 4 · Lo ya emitido no se cambia: hasta noviembre, por cliente; desde diciembre, por línea (cobro) --------------------------------
create or replace function public._conta_qbo_ya_emitida() returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text; v_clave text;
begin
  -- A32 · Desde diciembre de 2026 un cliente puede tener varias facturas del mes: lo que no se toca es una línea ya facturada. Lo
  -- nuevo de ese cliente (su revisión, sus correcciones y suplidos) sí, para la factura siguiente.
  if public._conta_qbo_sin_cegid(to_char(new.mes, 'YYYY-MM')) then
    v_clave := to_jsonb(new)->>'clave';
    if v_clave is not null then
      select i.number_text into v_num from public.conta_gc_cobro_factura cf join public.customer_invoice i on i.id = cf.invoice_id
       where cf.company_id = new.company_id and cf.gc_id = v_clave limit 1;
      if v_num is not null then
        raise exception 'Esa línea ya está en una factura emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
      end if;
    end if;
    return new;
  end if;
  select i.number_text into v_num from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
   where m.company_id = new.company_id and m.mes = to_char(new.mes, 'YYYY-MM') and m.serie = new.serie and m.cliente = new.cliente limit 1;
  if v_num is not null then
    raise exception 'La factura de este cliente ya está emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
  end if;
  return new;
end $$;

-- 5 · El trabajo de emitir: sus facturas son las de SUS cobros (no las del cliente) -----------------------------------------------
create or replace function public._conta_qbo_emision_quedan(p_e public.conta_qbo_emision, p_serie text)
returns jsonb language sql stable security definer set search_path = public as $$
  -- A32 · Una factura del lote queda por emitir si ninguno de sus cobros tiene factura (se emite entera o nada).
  select coalesce(jsonb_agg(f order by o), '[]'::jsonb)
    from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') with ordinality x(f, o)
   where s->>'serie' = p_serie
     and not exists (select 1 from public.conta_gc_cobro_factura cf
                      where cf.company_id = p_e.company_id and cf.gc_id in (select jsonb_array_elements_text(f->'cobros')))
$$;

create or replace function public._conta_qbo_emision_hechas(p_e public.conta_qbo_emision)
returns int language sql stable security definer set search_path = public as $$
  -- A32 · Las del lote emitidas: con sus cobros en una factura de ese mes y serie (no la de prueba).
  select count(*)::int from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') f
   where exists (select 1 from public.conta_gc_cobro_factura cf join public.conta_factura_sumied_emitida m on m.invoice_id = cf.invoice_id
                  where cf.company_id = p_e.company_id and cf.gc_id in (select jsonb_array_elements_text(f->'cobros'))
                    and m.company_id = p_e.company_id and m.mes = p_e.mes and m.serie = s->>'serie' and not m.prueba)
$$;

create or replace function public.conta_qbo_emision_avance(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; e public.conta_qbo_emision; v_series jsonb := '[]'::jsonb; s jsonb; v_r record; v_hechas int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into e from public.conta_qbo_emision where company_id = p_company and mes = p_mes order by pedido_en desc limit 1;
  if e.id is null then return jsonb_build_object('estado', 'nada'); end if;
  for s in select * from jsonb_array_elements(e.plan->'series') loop
    -- A32 · Las facturas de ESTE trabajo: las que llevan sus cobros (un segundo trabajo del mes no cuenta lo del primero).
    select count(*) n, min(i.number) primera, max(i.number) ultima, min(i.fiscal_year) anio, coalesce(sum(round(i.total * 100)), 0) cent into v_r
      from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
     where m.company_id = p_company and m.mes = p_mes and m.serie = s->>'serie' and not m.prueba
       and exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = m.company_id and cf.invoice_id = m.invoice_id
                     and cf.gc_id in (select jsonb_array_elements_text(x->'cobros') from jsonb_array_elements(s->'facturas') x));
    v_hechas := v_hechas + v_r.n;
    v_series := v_series || jsonb_build_object('serie', s->>'serie', 'n', jsonb_array_length(s->'facturas'), 'hechas', v_r.n, 'cent', v_r.cent,
      'primera', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.primera end,
      'ultima', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.ultima end);
  end loop;
  return jsonb_build_object('id', e.id,
    'estado', case when e.estado = 'pedido' and e.comprobado is null then 'comprobando' when e.estado = 'pedido' then 'emitiendo' else e.estado end,
    'n', e.n, 'cent', e.cent, 'hechas', v_hechas, 'series', v_series, 'texto', e.mensaje, 'motivo', e.motivo,
    'pedido_en', e.pedido_en, 'terminado_en', e.terminado_en, 'segundos', e.segundos, 'por', e.quien_nombre);
end $$;

-- 5 · Las cuatro grandes (y _conta_qbo_partir_linea), con el cambio medido sobre su texto de producción (como la A21b): cada trozo que cambia tiene que estar
--     una sola vez; si no, no se toca nada y para. Si la función ya lleva «A32» (se pasa otra vez), se deja.
do $cambios$
declare
  v_cambios constant text[][] := array[
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$v_hoy date := (now() at time zone 'Europe/Madrid')::date;$a$,
          $a$v_hoy date := public._conta_qbo_hoy();$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  v_fecha date;
begin$a$,
          $a$  v_fecha date;
  -- A32 (Julio, 06/12) · Desde diciembre de 2026, la de cada factura: la de su cobro (_conta_qbo_fecha_factura).
  v_fecha_f date;
begin$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;$a$,
          $a$    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- A32 (Julio, 06/12) · Desde diciembre de 2026 la factura lleva la fecha de su cobro: sin saberla, no se emite.
    if public._conta_qbo_sin_cegid(p_mes) and public._conta_qbo_fecha_de_cobros(p_company, p_mes, v_cobros) is null then
      raise exception 'No se sabe la fecha de algún cobro de la factura del cliente %: no se emite.', v_cli using errcode = '23514', hint = 'fecha';
    end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha, 'serie', p_serie,$a$,
          $a$    -- A32 (Julio, 06/12) · Desde diciembre de 2026, la fecha de su cobro (la del último, si junta varios); si es anterior a la de la
    -- última factura de la serie, la de esa última (los números, en el orden de las fechas). Hasta noviembre, la del mes (A20a).
    v_fecha_f := case when public._conta_qbo_sin_cegid(p_mes)
                      then public._conta_qbo_fecha_factura(p_company, p_mes, p_serie,
                             public._conta_qbo_fecha_de_cobros(p_company, p_mes, array(select jsonb_array_elements_text(v_x->'cobros'))))
                      else v_fecha end;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha_f, 'serie', p_serie,$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$'numero', v_numero, 'fecha', v_fecha, 'total_cent', round(v_total * 100)$a$,
          $a$'numero', v_numero, 'fecha', v_fecha_f, 'total_cent', round(v_total * 100)$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026, el año de la numeración es el del mes que se factura, que es el de la fecha de
  -- la factura (_conta_qbo_fecha_emision): lo de diciembre de 2026 se emite también en enero de 2027 (hasta el 15), con fecha
  -- 31/12/2026 y la numeración de 2026. Hasta noviembre, como era: el año de hoy tiene que ser el del mes.
  if public._conta_qbo_sin_cegid(p_mes) then
    v_anio := left(p_mes, 4)::int;
  else
    v_anio := extract(year from v_hoy)::int;
    if v_anio <> left(p_mes, 4)::int then
      raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
    end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;$a$,
          $a$  -- A32 · Dos emisiones del mismo mes se esperan (el cerrojo del mes, haya o no fila de Cegid).
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:' || p_company::text || ':' || p_mes, 0));
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  -- A32 (Julio, 06/12) · Desde diciembre de 2026, no: retirar de Cegid es resto del plan Cegid. Hasta noviembre, como era.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
    if v_seco then null;
    elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
    if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
      raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
    end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;$a$,
          $a$  -- A32 · Desde diciembre de 2026, «Emitir lo nuevo» no pide otra vez el visto bueno de todo el mes (lo ya emitido no se vuelve a
  -- revisar): lo que se emite es lo que la persona confirma en pantalla (cuántas y por cuánto), guardado en el trabajo.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    if (v_plan->>'vb_id')::uuid <> v_vb.id then$a$,
          $a$    if not public._conta_qbo_sin_cegid(p_mes) and (v_plan->>'vb_id')::uuid <> v_vb.id then$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;$a$,
          $a$    -- A32 (Julio, 06/12) · Desde diciembre de 2026, un cliente ya facturado en el mes que paga algo más lleva OTRA factura del mes:
    -- lo que no puede es facturarse dos veces un cobro (abajo, y la clave de conta_gc_cobro_factura). Hasta noviembre, una.
    if not public._conta_qbo_sin_cegid(p_mes)
       and exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)$a$,
          $a$        format(case when public._conta_qbo_sin_cegid(p_mes) then 'una línea de %s, de ese cliente y de la serie %s'
                    else 'una línea retirada de Cegid de %s, de ese cliente y de la serie %s' end, p_mes, p_serie)$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya$a$,
          $a$  -- A32 · Desde diciembre de 2026, sin visto bueno del mes entero: no se compara (lo confirmado es el lote que se pide).
  if not p_prueba and v_trabajo is null and not public._conta_qbo_sin_cegid(p_mes) then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
  if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026 no se pide retirar nada de Cegid (resto del plan Cegid). Hasta noviembre, como era.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
    if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
      raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
    end if;
  end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;$a$,
          $a$    -- A32 · Desde diciembre de 2026, «Emitir lo nuevo»: sin visto bueno del mes entero (lo ya emitido no se vuelve a revisar).
    if not public._conta_qbo_sin_cegid(p_mes) then
      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
      if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;
    end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
        perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      end if;$a$,
          $a$      -- A32 · Desde diciembre de 2026, sin visto bueno del mes entero: la serie 3 va con lo que se confirma en pantalla.
      v_vb := null;
      if not public._conta_qbo_sin_cegid(p_mes) then
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
        if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
          perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
          select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
        end if;
      end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$    v_series := v_series || jsonb_build_object('serie', '1', 'facturas', p_serie1->'facturas',$a$,
          $a$    -- A32 (Julio, 06/12) · Desde diciembre de 2026, por la fecha de su cobro: así se numeran (los números, en el orden de las fechas).
    v_series := v_series || jsonb_build_object('serie', '1', 'facturas',
      case when public._conta_qbo_sin_cegid(p_mes) then public._conta_qbo_por_fecha(p_company, p_mes, p_serie1->'facturas') else p_serie1->'facturas' end,$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$      v_series := v_series || jsonb_build_object('serie', '3', 'facturas', v_cs->'facturas',$a$,
          $a$      -- A32 · Desde diciembre de 2026, también por la fecha de su cobro.
      v_series := v_series || jsonb_build_object('serie', '3', 'facturas',
        case when public._conta_qbo_sin_cegid(p_mes) then public._conta_qbo_por_fecha(p_company, p_mes, v_cs->'facturas') else v_cs->'facturas' end,$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$  v_anio := extract(year from (now() at time zone 'Europe/Madrid'))::int;$a$,
          $a$  -- A32 · Desde diciembre de 2026, el ejercicio de la numeración es el del mes (lo de diciembre, también en enero).
  v_anio := case when public._conta_qbo_sin_cegid(p_mes) then left(p_mes, 4)::int else extract(year from (now() at time zone 'Europe/Madrid'))::int end;$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$v_hoy date := (now() at time zone 'Europe/Madrid')::date;$a$,
          $a$v_hoy date := public._conta_qbo_hoy();$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$  v_fecha date;
begin$a$,
          $a$  v_fecha date;
  -- A32 (Julio, 06/12) · Desde diciembre de 2026, la de cada simplificada: la de su cobro (_conta_qbo_fecha_factura).
  v_fecha_f date;
begin$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha, 'serie', 'S'),$a$,
          $a$    -- A32 (Julio, 06/12) · Desde diciembre de 2026, la fecha de su cobro (van en el orden de los cobros); si es anterior a la de la
    -- última simplificada, la de esa última. Hasta noviembre, la del mes (A20a).
    v_fecha_f := case when public._conta_qbo_sin_cegid(p_mes) then public._conta_qbo_fecha_factura(p_company, p_mes, 'S', s.fecha) else v_fecha end;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha_f, 'serie', 'S'),$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$'numero', v_numero, 'fecha', v_fecha, 'total_cent', s.cent$a$,
          $a$'numero', v_numero, 'fecha', v_fecha_f, 'total_cent', s.cent$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026, el año de la numeración es el del mes que se factura, que es el de la fecha de
  -- la factura (_conta_qbo_fecha_emision): lo de diciembre de 2026 se emite también en enero de 2027 (hasta el 15), con fecha
  -- 31/12/2026 y la numeración de 2026. Hasta noviembre, como era: el año de hoy tiene que ser el del mes.
  if public._conta_qbo_sin_cegid(p_mes) then
    v_anio := left(p_mes, 4)::int;
  else
    v_anio := extract(year from v_hoy)::int;
    if v_anio <> left(p_mes, 4)::int then
      raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
    end if;
  end if;$a$],
    array['public.conta_qbo_relacion_del_mes(uuid,date)',
          $a$       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)$a$,
          $a$       and (public._conta_qbo_sin_cegid(v_m) or not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente))$a$],
    array['public.conta_qbo_relacion_del_mes(uuid,date)',
          $a$               and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = p_company and e.mes = v_m and e.serie = '3' and e.cliente = k.cliente)) x$a$,
          $a$               and (public._conta_qbo_sin_cegid(v_m) or not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = p_company and e.mes = v_m and e.serie = '3' and e.cliente = k.cliente))) x$a$],
    array['public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)',
          $a$  if v_l.gc_cobro_id like '%:reparto' then$a$,
          $a$  -- A32 (Julio, 06/12) · Lo ya facturado no se reparte (el cliente puede tener otra factura del mes: lo suyo sin factura, sí).
  if exists (select 1 from public.conta_gc_cobro_factura where company_id = v_l.company_id and gc_id = v_l.gc_cobro_id) then
    raise exception 'Esa línea ya está en una factura emitida: no se reparte. Para corregirla, se hace una rectificativa.' using errcode = '23514';
  end if;
  if v_l.gc_cobro_id like '%:reparto' then$a$],
    array['public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)',
          $a$parte, retirada_at, retirada_por)
  values ($a$,
          $a$parte, retirada_at, retirada_por, solo_sumied)
  values ($a$],
    array['public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)',
          $a$case when v_l.retirada_at is null then 'mandando' else 'mandada' end, p_quien, now(), v_l.movement_id, v_l.origen_clave, v_l.parte, v_l.retirada_at, v_l.retirada_por)$a$,
          $a$case when v_l.retirada_at is null and not v_l.solo_sumied then 'mandando' else 'mandada' end, p_quien, now(), v_l.movement_id, v_l.origen_clave, v_l.parte, v_l.retirada_at, v_l.retirada_por,
          -- A32 · La parte del otro cliente de una línea apuntada solo en Sumied nace igual: viva y sin ir a Cegid.
          v_l.solo_sumied)$a$]
  ];
  v_def text; v_firma text; v_n int;
begin
  for i in 1 .. array_length(v_cambios, 1) loop
    if v_firma is distinct from v_cambios[i][1] then
      if v_def is not null then execute v_def; end if;
      v_firma := v_cambios[i][1];
      v_def := pg_get_functiondef(v_firma::regprocedure);
      if strpos(v_def, 'A32') > 0 then raise exception 'A32: % ya lleva la A32: no se pasa dos veces.', v_firma; end if;
    end if;
    v_n := (length(v_def) - length(replace(v_def, v_cambios[i][2], ''))) / length(v_cambios[i][2]);
    if v_n <> 1 then raise exception 'A32: % no es la medida (% veces el trozo %, y era 1): no se toca nada.', v_firma, v_n, i; end if;
    v_def := replace(v_def, v_cambios[i][2], v_cambios[i][3]);
  end loop;
  execute v_def;
end $cambios$;

-- 6 · Comprobado al acabar: las cuatro grandes llevan la A32 y noviembre sigue pidiendo lo de antes en su texto.
do $$
begin
  if strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure), '_conta_qbo_sin_cegid(v_m)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'Antes de emitir, se retira de Cegid lo mandado') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), '''fecha'', v_fecha_f, ''serie'', p_serie') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), '''fecha'', v_fecha_f, ''serie'', ''S''') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), '_conta_qbo_por_fecha(p_company, p_mes, p_serie1->''facturas'')') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), '_conta_qbo_por_fecha(p_company, p_mes, v_cs->''facturas'')') = 0
     or strpos(pg_get_functiondef('public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)'::regprocedure), 'v_l.solo_sumied)') = 0 then
    raise exception 'A32: las funciones no han quedado como se esperaba: no se aplica nada.';
  end if;
end $$;
