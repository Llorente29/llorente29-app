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
  -- Lo que no sale de otra cifra, escrito aquí otra vez y leído en el artículo de cada orden: 2023, 2024, 2025, 2026 y 2027
  for x in select * from (values
    ('tope_max_mes', '{}', '{4495.50,4720.50,4909.50,5101.20,5341.20}'), ('tope_min_mes', '{}', '{1260.00,1323.00,1381.20,1424.40,1500.30}'),
    ('tope_min_hora', '{}', '{7.59,7.97,8.32,8.58,9.04}'),
    ('base_min_mes', '{"grupo":1}', '{1759.50,1847.40,1929.00,1989.30,2095.20}'), ('base_min_mes', '{"grupo":2}', '{1459.20,1532.10,1599.60,1649.70,1737.60}'),
    ('base_min_mes', '{"grupo":3}', '{1269.30,1332.90,1391.70,1435.20,1511.70}'), ('base_min_mes', '{"grupo":7}', '{1260.00,1323.00,1381.20,1424.40,1500.30}'),
    ('desempleo', '{"contrato":"temporal","paga":"empresa"}', '{6.70,6.70,6.70,6.70,6.70}'), ('desempleo', '{"contrato":"temporal","paga":"trabajador"}', '{1.60,1.60,1.60,1.60,1.60}'),
    ('horas_extra', '{"tipo":"fuerza_mayor","paga":"empresa"}', '{12,12,12,12,12}'), ('horas_extra', '{"tipo":"fuerza_mayor","paga":"trabajador"}', '{2,2,2,2,2}'),
    ('horas_extra', '{"tipo":"resto","paga":"empresa"}', '{23.60,23.60,23.60,23.60,23.60}'), ('horas_extra', '{"tipo":"resto","paga":"trabajador"}', '{4.70,4.70,4.70,4.70,4.70}'),
    ('solidaridad', '{"tramo":1,"paga":"empresa"}', '{NULL,NULL,0.77,0.96,1.15}'), ('solidaridad', '{"tramo":1,"paga":"trabajador"}', '{NULL,NULL,0.15,0.19,0.23}'),
    ('solidaridad', '{"tramo":2,"paga":"empresa"}', '{NULL,NULL,0.83,1.04,1.25}'), ('solidaridad', '{"tramo":2,"paga":"trabajador"}', '{NULL,NULL,0.17,0.21,0.25}'),
    ('solidaridad', '{"tramo":3,"paga":"empresa"}', '{NULL,NULL,0.98,1.22,1.46}'), ('solidaridad', '{"tramo":3,"paga":"trabajador"}', '{NULL,NULL,0.19,0.24,0.29}'),
    ('contrato_corto', '{"paga":"empresa"}', '{29.74,31.22,32.60,33.62,35.41}'),
    ('formativo', '{"contingencia":"comunes","paga":"empresa"}', '{51.06,53.61,55.97,57.72,60.80}'), ('formativo', '{"contingencia":"comunes","paga":"trabajador"}', '{10.18,10.69,11.16,11.51,12.12}'),
    ('formativo', '{"contingencia":"accidentes","paga":"empresa"}', '{7.03,7.38,7.71,7.95,8.37}'), ('formativo', '{"contingencia":"garantia_salarial","paga":"empresa"}', '{3.88,4.07,4.25,4.38,4.61}'),
    ('formativo', '{"contingencia":"formacion","paga":"empresa"}', '{1.90,2.00,2.09,2.16,2.28}'), ('formativo', '{"contingencia":"formacion","paga":"trabajador"}', '{0.25,0.26,0.27,0.28,0.29}'),
    ('salario_minimo_mes', '{}', '{1080,1134,1184,1221,1286}')) t(clave, ambito, debe) loop
    perform pg_temp.es(x.clave || ' ' || x.ambito || ', de 2023 a 2027',
      (select array_agg(pg_temp.v(x.clave, make_date(y, 7, 1), x.ambito::jsonb) order by y) from generate_series(2023, 2027) y), x.debe::numeric[]);
  end loop;
  for a in 2023..2027 loop  -- los grupos 4, 5 y 6 llevan la misma mínima que el 7, y del 8 al 11 la misma por hora
    perform pg_temp.es('mínimas iguales ' || a, (select count(*) from public.lab_regla_en(make_date(a, 7, 1)) r
      where (r.clave = 'base_min_mes' and (r.ambito ->> 'grupo')::int between 4 and 6 and r.valor = pg_temp.v('tope_min_mes', r.desde))
         or (r.clave = 'base_min_hora' and (r.ambito ->> 'grupo')::int between 8 and 11 and r.valor = pg_temp.v('tope_min_hora', r.desde))), 7::bigint);
  end loop;
  perform pg_temp.es('solidaridad antes de 2025', (select count(*) from public.lab_regla_en(date '2024-12-31') where clave like 'solidaridad%'), 0::bigint);
  perform pg_temp.es('2028 no hereda 2027', (select count(*) from public.lab_regla_en(date '2028-01-01') where clave in ('comunes', 'tope_max_mes', 'salario_minimo_mes')), 0::bigint);

  -- Accidentes: hostelería 1,50 en las dos tarifas, cada una en su fecha, y las dos partes siempre juntas
  perform pg_temp.es('hostelería 2026', (select sum(valor) from public.lab_regla_en(date '2026-01-01') where clave = 'accidentes' and ambito ->> 'cnae' = '56'), 1.50);
  perform pg_temp.es('hostelería 2025', (select sum(valor) from public.lab_regla_en(date '2025-12-31') where clave = 'accidentes' and ambito ->> 'cnae' = '56'), 1.50);
  perform pg_temp.es('accidentes 2026', (select count(*) from public.lab_regla_en(date '2026-06-01') where clave = 'accidentes'), 356::bigint);
  perform pg_temp.es('accidentes 2024', (select count(*) from public.lab_regla_en(date '2024-06-01') where clave = 'accidentes'), 328::bigint);
  -- Una docena larga, incapacidad temporal e invalidez y muerte, y una huella de cada tarifa entera: si alguien cambia una cifra, se entera
  for x in select * from (values ('2025', '0113', 1.00, 1.00), ('2025', '0322', 3.05, 3.20), ('2025', '107', 1.05, 0.90), ('2025', '43', 3.35, 3.35), ('2025', '4690', 1.80, 1.55),
      ('2025', '47', 0.95, 0.70), ('2025', '494', 2.00, 1.70), ('2025', '5330', 1.00, 1.05), ('2025', '55', 0.80, 0.70), ('2025', '69', 0.80, 0.70), ('2025', '9531', 2.45, 2.00),
      ('2025', '9621', 0.80, 0.70), ('2009', '452', 2.45, 2.00), ('2009', '56', 0.80, 0.70), ('2009', '9602', 0.80, 0.70)) t(version, cnae, it, ims) loop
    perform pg_temp.es('actividad ' || x.cnae || ' de la CNAE-' || x.version, (select array_agg(valor order by ambito ->> 'contingencia') from public.lab_regla
      where clave = 'accidentes' and ambito ->> 'cnae_version' = x.version and ambito ->> 'cnae' = x.cnae and not ambito ? 'trabajo'), array[x.it, x.ims]);
  end loop;
  for x in select * from (values ('2009', '10ebaf4ec5c41bf91f6744bdd71e54f6'), ('2025', '9d0b21b298ee1e0ca6a181e2411caaf1')) t(version, huella) loop
    perform pg_temp.es('la tarifa entera de la CNAE-' || x.version, (select md5(string_agg(concat_ws('|', c, ambito ->> 'trabajo', ambito ->> 'contingencia', valor), ' '
        order by c collate "C", ambito ->> 'trabajo' collate "C" nulls first, ambito ->> 'contingencia' collate "C"))
      from public.lab_regla, lateral (select coalesce(ambito ->> 'cnae', ambito ->> 'ocupacion') c) k where clave = 'accidentes' and ambito ->> 'cnae_version' = x.version), x.huella);
  end loop;
  perform pg_temp.es('una parte de accidentes sin la otra', (select count(*) from (select ambito - 'contingencia', desde from public.lab_regla where clave = 'accidentes' group by 1, 2 having count(*) <> 2) z), 0::bigint);

  -- De dónde sale cada valor
  perform pg_temp.es('sin norma, artículo o enlace', (select count(*) from public.lab_regla where id not in (select id from ajenas) and (norma = '' or articulo is null or enlace is null)), 0::bigint);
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
