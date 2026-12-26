-- supabase/staging/sql/20261225_ren18_tarea_guia_prueba.sql
-- SOLO STAGING. La 20261225T2100 (REN18) no crea nada donde no está el CRM del despacho. En ROLLBACK.
begin;
do $$
begin
  if exists (select 1 from public.conta_crm_tarea where id = 'bdd354ce-2c4d-42e5-90b4-1ccc334d8d88') then raise exception 'PRUEBA REN18: esta base parece la de producción. No se toca nada.'; end if;
  if exists (select 1 from public.conta_crm_tarea where id = '5e18a000-0000-4000-8000-000000000018') then raise exception 'PRUEBA REN18: ha creado la tarea en staging.'; end if;
  raise notice 'PRUEBA REN18: todo bien.';
end $$;
rollback;
