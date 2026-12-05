-- supabase/vuelta-atras/20261211T1000_a02_eliminar_empresa.down.sql
-- A02 · vuelta atrás de la 1000: las tres guardas, desde su respaldo; las funciones nuevas, fuera. La tabla
-- conta_empresa_eliminada se queda si ya tiene filas (es la constancia de lo eliminado); vacía, se quita.
select public._restaurar_funcion('public.journal_entry_inalterable()', '20261211T1000_a02_eliminar_empresa');
select public._restaurar_funcion('public.journal_line_inalterable()', '20261211T1000_a02_eliminar_empresa');
select public._restaurar_funcion('public._conta_iva_candado_libro()', '20261211T1000_a02_eliminar_empresa');
drop function if exists public.conta_empresa_eliminar(uuid, text);
drop function if exists public.conta_empresa_eliminar_ver(uuid);
drop function if exists public._conta_empresa_por_que_no_eliminar(uuid);
drop function if exists public._conta_empresa_filas(uuid);
drop function if exists public._conta_empresa_eliminando(uuid);
do $$ begin
  if to_regclass('public.conta_empresa_eliminada') is not null and not exists (select 1 from public.conta_empresa_eliminada) then
    drop table public.conta_empresa_eliminada;
  end if;
end $$;
