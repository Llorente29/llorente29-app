-- supabase/vuelta-atras/20261130T2200_r23m_juntar_fichas_de_cliente.down.sql
--
-- R23m · La vuelta atrás de la 2200: fuera «Juntar con…» (sus funciones) y su rastro. Si hay alguna junta sin deshacer,
-- PARA: primero se deshacen (con conta_cliente_juntar_deshacer, o la vuelta atrás de su tanda), para no perder cómo estaban.
do $$
begin
  if to_regclass('public.conta_cliente_union') is not null and exists (select 1 from public.conta_cliente_union where deshecho_at is null) then
    raise exception 'R23m · 2200 vuelta atrás: hay fichas juntadas sin deshacer. Deshazlas antes (su rastro es lo único que dice cómo estaban). PARA.';
  end if;
end $$;
drop function if exists public.conta_cliente_juntar_deshacer(uuid);
drop function if exists public.conta_cliente_juntar(uuid, uuid, uuid);
drop function if exists public.conta_cliente_juntar_ver(uuid, uuid, uuid);
drop function if exists public.conta_cliente_juntar_buscar(uuid, uuid, text);
drop function if exists public._conta_cliente_juntar_puede(uuid);
drop function if exists public._conta_cliente_juntar_deshacer(uuid, text);
drop function if exists public._conta_cliente_juntar(uuid, uuid, uuid, text, text, boolean);
drop function if exists public._conta_cliente_juntar_cual(uuid, uuid, uuid);
drop function if exists public._conta_cliente_union_huella(uuid, uuid);
drop function if exists public._conta_cliente_union_con_clave();
drop function if exists public._conta_cliente_union_mover();
drop function if exists public._conta_cliente_union_que(text);
drop function if exists public._conta_tabla_clave(text, text);
drop function if exists public._conta_tabla_columnas(text, text);
drop function if exists public._conta_cliente_contabilidad(uuid);
drop table if exists public.conta_cliente_union;
