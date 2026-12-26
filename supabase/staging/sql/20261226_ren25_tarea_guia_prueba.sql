-- supabase/staging/sql/20261226_ren25_tarea_guia_prueba.sql
-- SOLO STAGING. La 20261226T0830 (REN25) no crea ni cambia nada donde no está la tarea de la guía. En ROLLBACK.
begin;
do $$
begin
  if exists (select 1 from public.conta_crm_tarea where id = 'bdd354ce-2c4d-42e5-90b4-1ccc334d8d88') then raise exception 'PRUEBA REN25: esta base parece la de producción. No se toca nada.'; end if;
  if exists (select 1 from public.conta_crm_tarea where id = '5e18a000-0000-4000-8000-000000000018') then raise exception 'PRUEBA REN25: hay una tarea que en staging no tiene que estar.'; end if;
  raise notice 'PRUEBA REN25: todo bien.';
end $$;
rollback;
