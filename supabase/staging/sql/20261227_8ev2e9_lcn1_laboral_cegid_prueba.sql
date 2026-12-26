-- supabase/staging/sql/20261227_8ev2e9_lcn1_laboral_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la LCN1 (el conector del laboral de Cegid), dentro de la transacción y ROLLBACK: se pasa dos
-- veces (no duplica), tiene sus cuatro claves secretas y la vuelta atrás lo quita.
-- sin usuario: solo una fila del catálogo de conectores; no hay políticas ni funciones que dependan de quién pregunta.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LCN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261227T0200_8ev2e9_lcn1_laboral_cegid.sql
\i supabase/migrations/20261227T0200_8ev2e9_lcn1_laboral_cegid.sql
do $$
declare v record;
begin
  if (select count(*) from public.connector where code = 'erp10_laboral') <> 1 then raise exception 'PRUEBA LCN1 1: no hay exactamente un conector.'; end if;
  select * into v from public.connector where code = 'erp10_laboral';
  if (select count(*) from jsonb_array_elements(v.config_schema->'fields') f where f->>'type' = 'secret') <> 4 then
    raise exception 'PRUEBA LCN1 2: no tiene las cuatro claves secretas.';
  end if;
end $$;
\i supabase/vuelta-atras/20261227T0200_8ev2e9_lcn1_laboral_cegid.down.sql
do $$ begin
  if exists (select 1 from public.connector where code = 'erp10_laboral') then raise exception 'PRUEBA LCN1 3: la vuelta atrás no lo quita.'; end if;
end $$;
select 'PRUEBA LCN1: todo bien' as resultado;
rollback;
