-- TER1 · vuelta atrás: fuera lo nuevo. Las pantallas, sin estas funciones, vuelven a la lista de toda la cuenta. No se pierde ninguna ficha: la tabla
-- solo dice desde qué empresa se dio de alta un cliente.
drop function if exists public.conta_venta_cliente_en_empresa(uuid, uuid, boolean);
drop function if exists public.conta_venta_cliente_buscar(uuid, text, integer);
drop function if exists public.conta_venta_clientes_de_empresa(uuid);
drop function if exists public._conta_venta_terceros_de(uuid);
drop function if exists public._conta_venta_cliente_puede(uuid);
drop table if exists public.conta_venta_cliente_empresa;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
