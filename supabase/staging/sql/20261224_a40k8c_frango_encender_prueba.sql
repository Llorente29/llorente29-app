-- supabase/staging/sql/20261224_a40k8c_frango_encender_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T0400 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de Frango, ni
-- ella ni su vuelta atrás tocan la salida de ninguna otra. Lo demás (las guardas y lo que espera) lo mira el ensayo de producción.
-- sin usuario: la 0400 es un dato que se pone como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA a40k8c: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table a40_salida as select * from public.conta_erp10_salida_empresa;
\i supabase/migrations/20261224T0400_a40k8c_frango_encender_salida.sql
\i supabase/vuelta-atras/20261224T0400_a40k8c_frango_encender_salida.down.sql
do $$ begin
  if exists (select 1 from ((table public.conta_erp10_salida_empresa except table a40_salida) union all (table a40_salida except table public.conta_erp10_salida_empresa)) x) then
    raise exception 'PRUEBA a40k8c: ha cambiado la salida de otra empresa.';
  end if;
  raise notice 'PRUEBA a40k8c · encender · OK';
end $$;
rollback;
