-- supabase/staging/sql/20261225_37z6yz_sub1_subida_para_todos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T0900 (SUB1, «para todos»), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Cambia el interruptor solo donde la traída está encendida, se puede pasar dos veces y la vuelta atrás lo deja como estaba.
-- Que con «todos» se encienda el nuevo que cumple, y no el que no cumple, lo prueba 20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql (punto 5).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table dos on commit drop as select id, row_number() over (order by id) n from public.accounts order by id limit 2;
do $$ begin if (select count(*) from dos) < 2 then raise exception 'PRUEBA SUB1: hacen falta dos cuentas de ejemplo.'; end if; end $$;
insert into public.conta_erp10_traida_libros_cuenta (account_id, modo, subida) select id, case n when 1 then 'encendido' else 'mirar' end, 'elegidas' from dos
  on conflict (account_id) do update set modo = excluded.modo, subida = excluded.subida;
\i supabase/migrations/20261225T0900_37z6yz_sub1_subida_para_todos.sql
\i supabase/migrations/20261225T0900_37z6yz_sub1_subida_para_todos.sql
do $$ begin
  if (select string_agg(c.subida, ',' order by d.n) from dos d join public.conta_erp10_traida_libros_cuenta c on c.account_id = d.id) <> 'todos,elegidas' then raise exception 'PRUEBA SUB1: solo tenía que cambiar la cuenta encendida.'; end if;
end $$;
\i supabase/vuelta-atras/20261225T0900_37z6yz_sub1_subida_para_todos.down.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_traida_libros_cuenta where subida = 'todos') then raise exception 'PRUEBA SUB1: la vuelta atrás no ha dejado «elegidas».'; end if;
  raise notice 'PRUEBA SUB1 (para todos): bien.';
end $$;
rollback;
