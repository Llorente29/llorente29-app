-- supabase/vuelta-atras/20261210T0300_a31_devuelto_despues.down.sql
-- A31 · vuelta atrás de la 0300: las tres funciones, desde su respaldo; el disparador, sus dos funciones nuevas y la
-- columna devuelto_el, fuera. Los asientos ya preparados y los cobros en negativo de las facturas se quedan.
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261210T0300_a31_devuelto_despues');
select public._restaurar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261210T0300_a31_devuelto_despues');
select public._restaurar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261210T0300_a31_devuelto_despues');
drop trigger if exists a31_conta_gc_cobro_devuelto_el on public.conta_gc_cobro;
drop function if exists public._conta_gc_cobro_devuelto_el();
drop function if exists public._conta_gc_cobrado_al(text, date, date);
alter table public.conta_gc_cobro drop column if exists devuelto_el;
