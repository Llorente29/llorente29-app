-- Vuelta atrás de LAB9a: quita las dos funciones, su clasificación, sus dos reglas y lo marcado como visto (solo marcas y notas).
-- Si el despacho ya ha apuntado algo, para: esas notas no se borran sin copiarlas antes.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_vencimiento_visto') is not null and exists (select 1 from public.lab_vencimiento_visto) then
    raise exception 'LAB9a: hay vencimientos marcados como vistos. Cópialos antes de deshacer.';
  end if;
end $$;
drop function if exists public.lab_vencimientos(date, date);
drop function if exists public.lab_vencimiento_marcar(text, date, text, boolean);
drop table if exists public.lab_vencimiento_visto;
delete from public.lab_regla where clave in ('encadenado_max_meses', 'encadenado_ventana_meses');
delete from public.conta_acceso_recurso where tipo = 'rpc' and recurso in ('lab_vencimientos', 'lab_vencimiento_marcar');
