-- supabase/vuelta-atras/20261221T1610_pia2x2_uc1_lectura_union_clientes.down.sql
-- Vuelta atrás de la 1610 (UC1): conta_lectura deja de leer las tres tablas. Antes de la 1610 no tenía SELECT en ninguna
-- (la medición paró por eso el 21/12), así que quitarlo deja todo como estaba.
do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    raise notice 'UC1 1610 vuelta atrás: no existe el rol conta_lectura: no hay permisos que quitar.';
    return;
  end if;
  foreach t in array array['conta_despacho_empresa', 'conta_crm_cliente_estado', 'conta_crm_fuente'] loop
    execute format('revoke select on table public.%I from conta_lectura', t);
  end loop;
end $$;
