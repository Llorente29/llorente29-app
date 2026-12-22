-- supabase/vuelta-atras/20261223T1300_1udvoo_esp7b_con_permiso.down.sql
-- ESP7b · Nadie puede decir que sí a lo que se consulta por su fecha, y lo que ya se había dicho y no se ha hecho se olvida. Lo ya igualado se queda, con su copia.
-- Sin ese sí, las funciones de la 1300 hacen lo mismo que las de la 0030: no hace falta volver a ponerlas.
create or replace function public._conta_erp10_cambio_con_permiso(p_cambio public.conta_erp10_cambio)
returns boolean
language sql
immutable
set search_path = public
as $$ select false $$;
revoke all on function public._conta_erp10_cambio_con_permiso(public.conta_erp10_cambio) from public, anon, authenticated;
grant execute on function public._conta_erp10_cambio_con_permiso(public.conta_erp10_cambio) to service_role;
update public.conta_erp10_cambio set pedido_en = null, pedido_por = null where estado in ('visto', 'consultar') and not se_puede and pedido_en is not null;
