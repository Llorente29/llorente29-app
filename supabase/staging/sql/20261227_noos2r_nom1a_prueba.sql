-- supabase/staging/sql/20261227_noos2r_nom1a_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0900 (NOM1a · tipos, topes y salario mínimo) y de su vuelta atrás. Todo en ROLLBACK, sin un dato de nadie.
-- Se puede pasar aunque la migración ya esté puesta. Necesita la ALT1a (20261227T0800).
\set ON_ERROR_STOP 1
begin;
create temp table antes on commit drop as select count(*) n from public.lab_regla;
\i supabase/vuelta-atras/20261227T0900_noos2r_nom1a_cotizacion.down.sql
create temp table ajenas on commit drop as select * from public.lab_regla;
\i supabase/migrations/20261227T0900_noos2r_nom1a_cotizacion.sql
create temp table primera on commit drop as select count(*) n from public.lab_regla;
\i supabase/migrations/20261227T0900_noos2r_nom1a_cotizacion.sql

create function pg_temp.v(p_clave text, p_fecha date, p_ambito jsonb default '{}') returns numeric language sql stable as $$
  select public._lab_regla_valor(p_clave, p_ambito, p_fecha) $$;
create function pg_temp.es(que text, hay anyelement, debe anyelement) returns void language plpgsql as $$
begin if hay is distinct from debe then raise exception 'NOM1a · %: sale % y debe ser %', que, hay, debe; end if; end $$;

do $$
declare a int; f date; g int; x record;
begin
  perform pg_temp.es('pasarla dos veces no repite', (select count(*) from public.lab_regla), (select n from primera));

  -- El cuadro de la especificación: lo que paga cada parte, sin accidentes, con contrato indefinido
  for x in select * from (values (2023, 6.45, 30.40), (2024, 6.47, 30.48), (2025, 6.48, 30.57), (2026, 6.50, 30.65), (2027, 6.52, 30.73)) t(anio, trabajador, empresa) loop
    f := make_date(x.anio, 12, 15);
    perform pg_temp.es('trabajador ' || x.anio, pg_temp.v('comunes', f, '{"paga":"trabajador"}') + pg_temp.v('equidad', f, '{"paga":"trabajador"}')
      + pg_temp.v('desempleo', f, '{"paga":"trabajador","contrato":"indefinido"}') + pg_temp.v('formacion', f, '{"paga":"trabajador"}'), x.trabajador);
    perform pg_temp.es('empresa ' || x.anio, pg_temp.v('comunes', f, '{"paga":"empresa"}') + pg_temp.v('equidad', f, '{"paga":"empresa"}')
      + pg_temp.v('desempleo', f, '{"paga":"empresa","contrato":"indefinido"}') + pg_temp.v('formacion', f, '{"paga":"empresa"}')
      + pg_temp.v('garantia_salarial', f, '{"paga":"empresa"}'), x.empresa);
  end loop;

  -- Todos los años tienen las mismas claves, y el 1 de enero no vale lo de diciembre
  for a in 2023..2027 loop
    f := make_date(a, 1, 1);
    perform pg_temp.es('claves anuales de ' || a, (select count(*) from public.lab_regla_en(f) r where r.hasta = make_date(a, 12, 31) and r.desde = f and r.clave <> 'accidentes'),
      (case when a >= 2025 then 59 else 51 end)::bigint);
    -- El salario mínimo contra las bases: la mínima es el salario mínimo más un sexto, redondeado a la baja o igual (nunca más de 0,20 € por debajo)
    if pg_temp.v('salario_minimo_mes', f) * 7 / 6 - pg_temp.v('base_min_mes', f, '{"grupo":7}') not between 0 and 0.20 then
      raise exception 'NOM1a · la base mínima de % no cuadra con el salario mínimo', a; end if;
    perform pg_temp.es('14 pagas ' || a, pg_temp.v('salario_minimo_mes', f) * 14, pg_temp.v('salario_minimo_anio', f));
    perform pg_temp.es('salario mínimo por día ' || a, round(pg_temp.v('salario_minimo_mes', f) / 30, 2), pg_temp.v('salario_minimo_dia', f));
    perform pg_temp.es('tope por día ' || a, round(pg_temp.v('tope_max_mes', f) / 30, 2), pg_temp.v('tope_max_dia', f));
    for g in 8..11 loop
      perform pg_temp.es('mínima por día ' || a, pg_temp.v('base_min_dia', f, jsonb_build_object('grupo', g)), round(pg_temp.v('base_min_mes', f, '{"grupo":7}') / 30, 2));
    end loop;
    for g in 1..7 loop  -- 166 horas al mes
      perform pg_temp.es('mínima por hora ' || a || ' grupo ' || g, pg_temp.v('base_min_hora', f, jsonb_build_object('grupo', g)), round(pg_temp.v('base_min_mes', f, jsonb_build_object('grupo', g)) / 166, 2));
    end loop;
    if a >= 2025 then
      perform pg_temp.es('primer tramo ' || a, pg_temp.v('solidaridad_hasta', f, '{"tramo":1}'), round(pg_temp.v('tope_max_mes', f) * 1.1, 2));
      perform pg_temp.es('segundo tramo ' || a, pg_temp.v('solidaridad_hasta', f, '{"tramo":2}'), round(pg_temp.v('tope_max_mes', f) * 1.5, 2));
    end if;
  end loop;
  perform pg_temp.es('solidaridad antes de 2025', (select count(*) from public.lab_regla_en(date '2024-12-31') where clave like 'solidaridad%'), 0::bigint);
  perform pg_temp.es('2028 no hereda 2027', (select count(*) from public.lab_regla_en(date '2028-01-01') where clave in ('comunes', 'tope_max_mes', 'salario_minimo_mes')), 0::bigint);

  -- Accidentes: hostelería 1,50 en las dos tarifas, cada una en su fecha, y las dos partes siempre juntas
  perform pg_temp.es('hostelería 2026', (select sum(valor) from public.lab_regla_en(date '2026-01-01') where clave = 'accidentes' and ambito ->> 'cnae' = '56'), 1.50);
  perform pg_temp.es('hostelería 2025', (select sum(valor) from public.lab_regla_en(date '2025-12-31') where clave = 'accidentes' and ambito ->> 'cnae' = '56'), 1.50);
  perform pg_temp.es('accidentes 2026', (select count(*) from public.lab_regla_en(date '2026-06-01') where clave = 'accidentes'), 356::bigint);
  perform pg_temp.es('accidentes 2024', (select count(*) from public.lab_regla_en(date '2024-06-01') where clave = 'accidentes'), 328::bigint);
  perform pg_temp.es('una parte de accidentes sin la otra', (select count(*) from (select ambito - 'contingencia', desde from public.lab_regla where clave = 'accidentes' group by 1, 2 having count(*) <> 2) z), 0::bigint);

  -- De dónde sale cada valor
  perform pg_temp.es('sin norma, artículo o enlace', (select count(*) from public.lab_regla where consultado = '2026-12-27' and (clave in ('comunes','accidentes','formativo','solidaridad','equidad') or clave like 'tope%' or clave like 'base%' or clave like 'salario%') and (articulo is null or enlace is null)), 0::bigint);
  perform pg_temp.es('lo de 2027 que está publicado', (select string_agg(distinct clave, ', ' order by clave) from public.lab_regla where desde = '2027-01-01' and estado = 'publicado'),
    'equidad, salario_minimo_anio, salario_minimo_dia, salario_minimo_mes');

  -- Dos valores a la vez, no
  begin
    insert into public.lab_regla (clave, ambito, valor, unidad, desde, norma, consultado, estado) values ('comunes', '{"paga":"empresa"}', 1, 'pct', '2026-06-01', 'prueba', '2026-12-27', 'publicado');
    raise exception 'NOM1a · ha dejado poner dos valores a la vez';
  exception when sqlstate '23P01' then null; end;
end $$;

-- Quien tiene sesión lee (por la política, no solo por el permiso) y no escribe; sin sesión, nada
set local role authenticated;
do $$ begin
  if (select count(*) from public.lab_regla_en(date '2026-06-01') where clave = 'comunes') <> 2 then raise exception 'NOM1a · quien tiene sesión no lee las reglas'; end if;
end $$;
reset role;
do $$ begin
  if not has_table_privilege('authenticated', 'public.lab_regla', 'select') or has_table_privilege('authenticated', 'public.lab_regla', 'insert,update,delete')
     or has_table_privilege('anon', 'public.lab_regla', 'select') then raise exception 'NOM1a · permisos de lab_regla'; end if;
end $$;

-- La vuelta atrás deja lo que no es suyo, igual
\i supabase/vuelta-atras/20261227T0900_noos2r_nom1a_cotizacion.down.sql
do $$ begin
  if exists ((select * from public.lab_regla except select * from ajenas) union all (select * from ajenas except select * from public.lab_regla)) then
    raise exception 'NOM1a · la vuelta atrás no ha dejado las demás reglas como estaban'; end if;
end $$;
select 'NOM1a · prueba en verde' as resultado;
rollback;
