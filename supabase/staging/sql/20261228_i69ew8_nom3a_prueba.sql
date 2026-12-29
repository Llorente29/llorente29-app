-- supabase/staging/sql/20261228_i69ew8_nom3a_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1000 (NOM3a · los importes de la retención del IRPF) y de su vuelta atrás. Todo en ROLLBACK, sin un dato de nadie.
-- Se puede pasar aunque la migración ya esté puesta. Necesita la ALT1a (20261227T0800). El cálculo se prueba aparte: tests/unit/nomina/irpf.test.ts.
\set ON_ERROR_STOP 1
begin;
\i supabase/vuelta-atras/20261228T1000_i69ew8_nom3a_retencion.down.sql
create temp table ajenas on commit drop as select * from public.lab_regla;
\i supabase/migrations/20261228T1000_i69ew8_nom3a_retencion.sql
create temp table primera on commit drop as select count(*) n from public.lab_regla;
\i supabase/migrations/20261228T1000_i69ew8_nom3a_retencion.sql

create function pg_temp.v(p_clave text, p_fecha date, p_ambito jsonb default '{}') returns numeric language sql stable as $$
  select public._lab_regla_valor(p_clave, p_ambito, p_fecha) $$;
create function pg_temp.es(que text, hay anyelement, debe anyelement) returns void language plpgsql as $$
begin if hay is distinct from debe then raise exception 'NOM3a · %: sale % y debe ser %', que, hay, debe; end if; end $$;

do $$
declare x record;
begin
  perform pg_temp.es('no había ninguna antes', (select count(*) from ajenas where clave like 'irpf%'), 0::bigint);
  perform pg_temp.es('pasarla dos veces no repite', (select count(*) from public.lab_regla), (select n from primera));
  perform pg_temp.es('filas nuevas', (select count(*) from public.lab_regla) - (select count(*) from ajenas), 126::bigint);
  perform pg_temp.es('las demás, igual', (select count(*) from (select * from ajenas except select * from public.lab_regla) q), 0::bigint);

  -- Cada día de los dos años hay un valor de cada cosa y uno solo; fuera de ellos, ninguno
  for x in select * from (values (date '2026-01-01', 61), (date '2026-09-09', 61), (date '2026-09-10', 61), (date '2026-12-31', 61), (date '2027-01-01', 64), (date '2027-12-31', 64),
                                 (date '2025-12-31', 0), (date '2028-01-01', 0)) t(dia, hay) loop
    perform pg_temp.es('reglas del ' || x.dia, (select count(*) from public.lab_regla r where r.clave like 'irpf%' and x.dia between r.desde and r.hasta), x.hay::bigint);
    perform pg_temp.es('sin repetir el ' || x.dia, (select count(distinct (r.clave, r.ambito)) from public.lab_regla r where r.clave like 'irpf%' and x.dia between r.desde and r.hasta), x.hay::bigint);
  end loop;

  -- La Palma y la rebaja del salario mínimo, que son lo que cambia
  perform pg_temp.es('La Palma, antes', pg_temp.v('irpf_territorio', '2026-09-09', '{"donde":"la_palma"}'), 100::numeric);
  perform pg_temp.es('La Palma, después', pg_temp.v('irpf_territorio', '2026-09-10', '{"donde":"la_palma"}'), 40::numeric);
  perform pg_temp.es('La Palma, 2027', pg_temp.v('irpf_territorio', '2027-01-01', '{"donde":"la_palma"}'), 100::numeric);
  perform pg_temp.es('Ceuta y Melilla', pg_temp.v('irpf_territorio', '2027-01-01', '{"donde":"ceuta_melilla"}'), 40::numeric);
  perform pg_temp.es('sin contrastar, solo una', (select string_agg(clave || ' ' || desde, ',') from public.lab_regla where clave like 'irpf%' and estado <> 'publicado'), 'irpf_territorio 2027-01-01');
  perform pg_temp.es('rebaja en 2026', pg_temp.v('irpf_salario_minimo_hasta', '2026-12-31'), 0::numeric);
  perform pg_temp.es('la rebaja entera llega al salario mínimo', pg_temp.v('irpf_salario_minimo_entera', '2027-01-01'), pg_temp.v('salario_minimo_anio', '2027-01-01'));
  perform pg_temp.es('la rebaja se acaba en su límite', round(pg_temp.v('irpf_salario_minimo_cuantia', '2027-01-01')
    - pg_temp.v('irpf_salario_minimo_baja', '2027-01-01') / 100 * (pg_temp.v('irpf_salario_minimo_hasta', '2027-01-01') - pg_temp.v('irpf_salario_minimo_entera', '2027-01-01')), 2), 0::numeric);
  perform pg_temp.es('dos hijos, situación 2', pg_temp.v('irpf_sin_retencion', '2026-06-01', '{"hijos":2,"situacion":2}'), 19262::numeric);
end $$;

-- Quien tiene sesión las lee, sin sesión no
set local role authenticated;
do $$ begin
  if (select count(*) from public.lab_regla_en(date '2027-06-01') where clave = 'irpf_escala_tipo') <> 6 then raise exception 'NOM3a · quien tiene sesión no lee las reglas'; end if;
end $$;
reset role;

-- La vuelta atrás deja lo que no es suyo, igual
\i supabase/vuelta-atras/20261228T1000_i69ew8_nom3a_retencion.down.sql
do $$ begin
  if exists ((select * from public.lab_regla except select * from ajenas) union all (select * from ajenas except select * from public.lab_regla)) then
    raise exception 'NOM3a · la vuelta atrás no ha dejado las demás reglas como estaban'; end if;
end $$;
select 'NOM3a · prueba en verde' as resultado;
rollback;
