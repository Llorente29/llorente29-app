-- supabase/vuelta-atras/20261212T2130_f3b1_numerar_clientes.down.sql
--
-- F3b-1 · Vuelta atrás de la 2130: quita las funciones de numerar y su registro. Los números ya dados se quedan en las fichas
-- (conta_cobro_cliente.codigo_cliente): para quitarlos, antes conta_clientes_numerar_deshacer de cada tanda. Si el registro
-- tiene filas, PARA: borrarlo sería perder quién dio cada número.
do $$ begin
  if to_regclass('public.conta_cliente_numeracion') is not null and exists (select 1 from public.conta_cliente_numeracion) then
    raise exception 'conta_cliente_numeracion tiene números apuntados: deshaz antes cada tanda (conta_clientes_numerar_deshacer) o guarda el registro.';
  end if;
end $$;
drop function if exists public.conta_clientes_numerar_deshacer(uuid, uuid);
drop function if exists public.conta_clientes_numerar(uuid);
drop function if exists public.conta_clientes_numeracion(uuid);
drop function if exists public._conta_cliente_numerar_uno(uuid, uuid, uuid, text);
drop function if exists public._conta_cliente_clase(uuid, uuid);
drop function if exists public._conta_cliente_siguiente(uuid);
drop function if exists public._conta_cliente_cifras(uuid);
drop function if exists public._conta_nif_a_un_paso(text, text);
drop table if exists public.conta_cliente_numeracion;
drop table if exists public.conta_cegid_numero_no_cuenta;
