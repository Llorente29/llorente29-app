-- supabase/vuelta-atras/20261221T1900_pia2x2_uc2_unir_clientes.down.sql
-- Vuelta atrás de la 1900 (UC2): quita los dos disparadores, las cinco funciones y el registro. Va después de la de la 1910
-- (que lee el registro). Antes de la 1900 nada de esto existía.
drop trigger if exists conta_despacho_empresa_union on public.conta_despacho_empresa;
drop trigger if exists conta_crm_cliente_estado_union on public.conta_crm_cliente_estado;
drop function if exists public._conta_unir_clientes(uuid, text);
drop function if exists public._conta_union_tras_fila();
drop function if exists public._conta_union_tras_cliente();
drop function if exists public._conta_union_desde_cliente(uuid, uuid, text);
drop function if exists public._conta_union_desde_fila(uuid, text, text);
drop table if exists public.conta_union_cliente_log;
