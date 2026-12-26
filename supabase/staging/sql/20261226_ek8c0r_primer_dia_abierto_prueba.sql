-- supabase/staging/sql/20261226_ek8c0r_primer_dia_abierto_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1410 (ek8c0r), que el ensayo pone delante en la misma sesión. En una transacción con ROLLBACK: staging no cambia.
-- conta_primer_dia_abierto da lo mismo que la de antes (la del respaldo, con otro nombre) en hasta 4 empresas (la de antes tarda, y la tanda tiene tablas cogidas hasta el ROLLBACK) con ejercicio y 9 fechas de cada una: al
-- empezar, en medio y al final de sus ejercicios, y fuera de ellos; con lo importado cortando el ejercicio, y sin fecha.
-- sin usuario: se comparan las dos funciones sobre las mismas filas; quién ve qué lo prueba 20261226_ek8c0r_permiso_una_vez_prueba.sql.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DIA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_primer_dia_abierto(uuid,date)'::regprocedure), 'TIEMPOS (26/12)') = 0 then
    raise exception 'PRUEBA DIA: falta la 20261226T1410 delante.';
  end if;
end $$;
set local statement_timeout = '180s';
do $$ declare v text; begin
  select definicion into v from public.funcion_respaldo
   where firma = 'public.conta_primer_dia_abierto(uuid,date)' and migracion = '20261226T1410_ek8c0r_primer_dia_abierto_para_al_encontrarlo';
  if v is null or strpos(v, 'TIEMPOS (26/12)') > 0 then raise exception 'PRUEBA DIA: el respaldo no guarda la de antes.'; end if;
  execute replace(v, 'FUNCTION public.conta_primer_dia_abierto(', 'FUNCTION pg_temp.dia_antes(');
end $$;

-- Las empresas con más ejercicios; a la mitad se les pone luego un corte de lo importado, para que alguna fecha salte.
create temp table e on commit drop as
  select company_id, min(starts_on) a, max(ends_on) z from public.fiscal_year group by 1 order by count(*) desc, 1 limit 4;
create function pg_temp.comparar(p_que text) returns int language plpgsql as $f$ declare v text; n int; begin
  with f as (select e.company_id c, x.d from e cross join lateral (values (a - 500), (a - 30), (a), (a + 45), (a + 200), (z - 1), (z), (z + 1), (null::date)) x(d)),
  r as (select c, d, pg_temp.dia_antes(c, d) antes, public.conta_primer_dia_abierto(c, d) ahora from f)
  select count(*) filter (where ahora is not null), string_agg(format('%s el %s: antes %s, ahora %s', c, d, antes, ahora), '; ') filter (where antes is distinct from ahora) into n, v from r;
  if v is not null then raise exception 'PRUEBA DIA (%): no da lo mismo: %', p_que, left(v, 600); end if;
  if n = 0 then raise exception 'PRUEBA DIA (%): no encuentra ningún día abierto: no se ha comparado nada.', p_que; end if;
  return n;
end $f$;
select pg_temp.comparar('como están') as con_dia;
do $$ begin
  update public.fiscal_year set origin = 'mixed', origin_program = 'Prueba', imported_until = starts_on + 100 where company_id in (select company_id from e order by company_id limit 2) and status = 'open';
exception when others then raise exception 'PRUEBA DIA: no he podido poner el corte: %', sqlerrm;
end $$;
select pg_temp.comparar('con el corte de lo importado en medio') as con_dia;
-- La vuelta atrás la deja como estaba (_restaurar_funcion compara la huella y falla si no).
\i supabase/vuelta-atras/20261226T1410_ek8c0r_primer_dia_abierto_para_al_encontrarlo.down.sql
do $$ begin
  raise notice 'PRUEBA DIA: bien. Da lo mismo que la de antes, y la vuelta atrás la deja como estaba.';
end $$;
rollback;
