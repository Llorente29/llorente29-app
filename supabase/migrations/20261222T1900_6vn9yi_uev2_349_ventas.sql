-- supabase/migrations/20261222T1900_6vn9yi_uev2_349_ventas.sql
-- cambia: public._conta_349_lineas · prueba: supabase/staging/sql/20261222_6vn9yi_uev2_349_ventas_prueba.sql
-- cambia: public.conta_impuesto_349_calcular · prueba: supabase/staging/sql/20261222_6vn9yi_uev2_349_ventas_prueba.sql
-- cambia: public.conta_impuesto_349_fichero · prueba: supabase/staging/sql/20261222_6vn9yi_uev2_349_ventas_prueba.sql
--
-- UEV2.2 · LAS VENTAS A LA UE DE UN AUTÓNOMO TRAÍDO DE ERP10, EN EL 349 (claves E/S). Tras UEV1 (20261221T1130) esas ventas van a la
-- [59] del 303; el 349 solo llevaba la [10] (compras, claves A/I) y daba error «Sumied aún no las lleva al 349».
--   a) _conta_349_lineas: también las emitidas traídas de ERP10 en la [59]. Su clave sale de la actividad de la emitida: E (entrega
--      de bienes) si es empresarial de industria (divisiones 1–4 del I.A.E.) o de comercio (61–66); S (servicios) lo demás. Medido el
--      21/12 (sonda uev): los 4 autónomos con ventas UE son de transporte, mensajería y otros servicios → S.
--   b) conta_impuesto_349_calcular: «eu_349_vs_303» compara además las ventas con la [59] (solo en estimación); «eu_349_sales» ya no
--      cuenta las traídas de ERP10 (van al 349). Las sociedades, como hasta hoy.
--   c) conta_impuesto_349_fichero: el cerrojo admite también las claves E y S.
--
-- Cambia en caliente tres funciones (misma firma, por sustitución de texto medido el 22/12 contra la base local, con las mismas
-- huellas que producción: calcular cadab4ff, líneas 2da1305a, fichero 1f84de64), con respaldo. Sin tablas ni filas. Nada en el camino
-- del pedido. Se puede pasar dos veces (si ya lleva «UEV2», no se toca).
-- Vuelta atrás: supabase/vuelta-atras/20261222T1900_6vn9yi_uev2_349_ventas.down.sql

create or replace function pg_temp.uev2_cambiar(p_firma text, p_cambios text[][])
returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'UEV2.2') > 0 then return; end if;   -- ya pasó
  -- Una versión anterior de esta misma migración (solo en staging): se parte del respaldo, la función de antes.
  if strpos(v_def, 'UEV2') > 0 then
    select r.definicion into v_def from public.funcion_respaldo r where r.firma = p_firma and r.migracion = '20261222T1900_6vn9yi_uev2_349_ventas';
    if v_def is null then raise exception 'UEV2: % ya lleva una versión anterior y no tiene respaldo: no se toca.', p_firma; end if;
  end if;
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'UEV2: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, left(p_cambios[i][1], 80), v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261222T1900_6vn9yi_uev2_349_ventas');
  execute v_def;
end $$;

-- a · las líneas: también las ventas de la [59], con su clave E/S
-- (los textos van dentro del cuerpo de una función temporal: así el análisis de la tanda no los lee como órdenes)
create or replace function pg_temp.uev2_a() returns text[] language sql as $f$ select array[
  array[$uev2$         cl.clave, cl.de_donde,$uev2$, $uev2$         case when a.book = 'issued' then cv.clave else cl.clave end, case when a.book = 'issued' then 'actividad' else cl.de_donde end,   -- UEV2.2$uev2$, '1'],
  array[$uev2$   where k.cajas[1] = '10'
   order by 3, 1;$uev2$, $uev2$    -- UEV2.2 · Una venta a la UE (emitida traída de ERP10, en la [59]): E si su actividad vende bienes (empresarial de industria,
    -- divisiones 1 a 4 del I.A.E., o de comercio, agrupaciones 61 a 66); S si presta servicios (lo demás: restauración y hospedaje
    -- 67–69, transporte, profesionales…). El epígrafe, el de ERP10; si no, el del catálogo sin la sección delante («1_6712» → 6712).
    left join lateral (select case when ca.kind = 'business'
                                    and (left(ep.n, 1) in ('1', '2', '3', '4') or left(ep.n, 2) in ('61', '62', '63', '64', '65', '66'))
                                   then 'E' else 'S' end as clave
                         from public.conta_estimacion_emitida em
                         left join public.company_activity ca on ca.id = em.actividad_id and ca.account_id = v_acc
                         cross join lateral (select regexp_replace(regexp_replace(coalesce(nullif(ca.erp10_epigrafe, ''), ca.iae_code, ''),
                                                                                  '^[0-9][_-]', ''),
                                                                   '[^0-9]', '', 'g') as n) ep
                        where a.book = 'issued' and em.id = a.source_id and em.account_id = v_acc) cv on true
   where k.cajas[1] = '10' or (k.cajas[1] = '59' and a.book = 'issued' and a.source_type = 'conta_estimacion_emitida')   -- UEV2.2: y las ventas
   order by 3, 1;$uev2$, '1']
] $f$;
select pg_temp.uev2_cambiar('public._conta_349_lineas(uuid,integer,text)', pg_temp.uev2_a());

-- b · el cálculo: las ventas contra la [59]; «eu_349_sales» sin las traídas de ERP10
-- (los textos van dentro del cuerpo de una función temporal: así el análisis de la tanda no los lee como órdenes)
create or replace function pg_temp.uev2_b() returns text[] language sql as $f$ select array[
  array[$uev2$v_sin_enlace jsonb; v_sin_enlace_neg int;$uev2$, $uev2$v_sin_enlace jsonb; v_sin_enlace_neg int;
  v_ventas numeric; v_59 numeric; v_59_otras numeric; v_lib jsonb; v_ok boolean; v_mira59 boolean;   -- UEV2.2$uev2$, '1'],
  array[$uev2$  -- a) Contra la [10] del 303: el presentado si lo hay; si no, lo que da el libro ahora.
  select (sum(x.base)) into v_suma from public._conta_349_lineas(p_company, p_year, p_period) x;   -- operadores y abonos de otro periodo
  v_suma := coalesce(v_suma, 0);
  select tb.value, 'presentado' into v_303, v_de
    from public.tax_return t join public.tax_return_box tb on tb.tax_return_id = t.id and tb.box = '10'
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period = p_period and t.sequence = 1
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') limit 1;
  if v_303 is null then
    v_de := 'del libro, aún sin presentar';
    v_303 := coalesce((public.conta_impuesto_303_desde_libro(p_company, p_year, p_period) -> 'casillas' ->> '10')::numeric, 0);
  end if;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_vs_303', case when abs(v_suma - v_303) >= 0.005 then 'error' else 'ok' end,
          case when abs(v_suma - v_303) >= 0.005
               then 'No cuadra con el 303: suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' € y la [10] del 303 del ' || p_period || ' (' || v_de || ') es ' || translate(to_char(v_303, e), ',.', '.,') || ' €.'
               else 'Suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' €, lo mismo que la [10] del 303 del ' || p_period || ' (' || v_de || ').' end,
          jsonb_build_object('suma', v_suma, 'casilla_10', v_303, 'del', v_de));$uev2$, $uev2$  -- a) Contra la [10] del 303: el presentado si lo hay; si no, lo que da el libro ahora.
  -- UEV2.2 · Y las ventas (E/S, emitidas traídas de ERP10) contra la [59], en la misma comprobación (solo un autónomo en estimación).
  select (sum(x.base)) into v_suma from public._conta_349_lineas(p_company, p_year, p_period) x
   where x.tipo_doc is distinct from 'conta_estimacion_emitida';   -- operadores y abonos de otro periodo (compras: la [10])
  v_suma := coalesce(v_suma, 0);
  select coalesce(sum(x.base), 0) into v_ventas from public._conta_349_lineas(p_company, p_year, p_period) x
   where x.tipo_doc = 'conta_estimacion_emitida';
  select tb.value, 'presentado' into v_303, v_de
    from public.tax_return t join public.tax_return_box tb on tb.tax_return_id = t.id and tb.box = '10'
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period = p_period and t.sequence = 1
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') limit 1;
  if v_303 is not null then
    select tb.value into v_59
      from public.tax_return t join public.tax_return_box tb on tb.tax_return_id = t.id and tb.box = '59'
     where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period = p_period and t.sequence = 1
       and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') limit 1;
  else
    v_de := 'del libro, aún sin presentar';
    v_lib := public.conta_impuesto_303_desde_libro(p_company, p_year, p_period) -> 'casillas';
    v_303 := coalesce((v_lib ->> '10')::numeric, 0);
    v_59 := (v_lib ->> '59')::numeric;
  end if;
  -- De la [59] se quita lo que no es traído de ERP10 (p. ej. facturas emitidas en Sumied): eso aún no va al 349 y ya lo dice
  -- «eu_349_sales»; así la comparación es la de las ventas que sí lleva.
  select coalesce(sum(x.tax_base), 0) into v_59_otras
    from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) x cross join lateral public.conta_impuesto_303_cajas(x) k
   where k.cajas[1] = '59' and x.source_type is distinct from 'conta_estimacion_emitida';
  v_59 := coalesce(v_59, 0) - v_59_otras;
  -- Solo en estimación se mira la [59]: en una sociedad las ventas a la UE aún no van al 349 (lo dice «eu_349_sales»).
  v_mira59 := coalesce(public._conta_303_estimacion(p_company), false);
  v_ok := abs(v_suma - v_303) < 0.005 and (not v_mira59 or abs(v_ventas - v_59) < 0.005);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'eu_349_vs_303', case when not v_ok then 'error' else 'ok' end,
          case when abs(v_suma - v_303) >= 0.005
               then 'No cuadra con el 303: suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' € y la [10] del 303 del ' || p_period || ' (' || v_de || ') es ' || translate(to_char(v_303, e), ',.', '.,') || ' €.'
               when v_mira59 and abs(v_ventas - v_59) >= 0.005
               then 'No cuadra con el 303: las ventas a la UE suman ' || translate(to_char(v_ventas, e), ',.', '.,') || ' € y la [59] del 303 del ' || p_period || ' (' || v_de || ')' || case when v_59_otras <> 0 then ', sin lo que no viene de ERP10,' else '' end || ' es ' || translate(to_char(v_59, e), ',.', '.,') || ' €.'
               else 'Suma ' || translate(to_char(v_suma, e), ',.', '.,') || ' €, lo mismo que la [10] del 303 del ' || p_period || ' (' || v_de || ')'
                    || case when v_mira59 and v_ventas <> 0 then '; y las ventas a la UE, ' || translate(to_char(v_ventas, e), ',.', '.,') || ' €, lo mismo que la [59]' else '' end || '.' end,
          jsonb_build_object('suma', v_suma, 'casilla_10', v_303, 'ventas', v_ventas, 'casilla_59', v_59 + v_59_otras, 'casilla_59_otras', v_59_otras, 'del', v_de));$uev2$, '1'],
  array[$uev2$   where k.cajas[1] = '59'
      or (k.cajas[1] in ('120', '122')$uev2$, $uev2$   where (k.cajas[1] = '59' and x.source_type is distinct from 'conta_estimacion_emitida')   -- UEV2.2: las traídas de ERP10 ya van al 349
      or (k.cajas[1] in ('120', '122')$uev2$, '1']
] $f$;
select pg_temp.uev2_cambiar('public.conta_impuesto_349_calcular(uuid,integer,text)', pg_temp.uev2_b());

-- c · el fichero: claves E y S
-- (los textos van dentro del cuerpo de una función temporal: así el análisis de la tanda no los lee como órdenes)
create or replace function pg_temp.uev2_c() returns text[] language sql as $f$ select array[
  array[$uev2$coalesce(l.frozen ->> 'clave', '') not in ('A', 'I'));$uev2$, $uev2$coalesce(l.frozen ->> 'clave', '') not in ('A', 'I', 'E', 'S'));   -- UEV2.2: y las ventas (E/S)$uev2$, '1']
] $f$;
select pg_temp.uev2_cambiar('public.conta_impuesto_349_fichero(uuid,uuid)', pg_temp.uev2_c());

do $$ begin
  if strpos(pg_get_functiondef('public._conta_349_lineas(uuid,integer,text)'::regprocedure), 'UEV2.2') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_349_calcular(uuid,integer,text)'::regprocedure), 'UEV2.2') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_349_fichero(uuid,uuid)'::regprocedure), 'UEV2.2') = 0 then
    raise exception 'UEV2: alguna función no ha quedado cambiada.';
  end if;
end $$;
