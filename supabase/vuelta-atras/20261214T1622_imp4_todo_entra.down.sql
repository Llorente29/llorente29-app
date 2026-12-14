-- supabase/vuelta-atras/20261214T1622_imp4_todo_entra.down.sql
--
-- IMP4 · Vuelta atrás de la 1622: las dos funciones de traer de ERP10, desde su respaldo (las del GRP1: vuelven a no traer las
-- emitidas con suplido repartido, los gastos de una actividad de baja ni los de 0 €; lo ya traído se queda). El CHECK de las
-- líneas vuelve a «importe <> 0»: si para entonces hay líneas de 0 € (las traídas a 0 €), no se puede y PARA, diciendo cuántas
-- (no se borra nada traído). La columna del suplido se queda si tiene algún suplido (es un dato); si no, se quita.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T1622_imp4_todo_entra');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T1622_imp4_todo_entra');
do $$
declare n int;
begin
  select count(*) into n from public.conta_otro_movimiento_linea where importe = 0;
  if n > 0 then
    raise exception 'Vuelta atrás del IMP4: hay % líneas de otros gastos o ingresos a 0 € (traídas de ERP10 a 0 €); el CHECK de antes no las admite. Quita antes esos documentos.', n;
  end if;
  alter table public.conta_otro_movimiento_linea drop constraint if exists conta_otro_movimiento_linea_importe_check;
  alter table public.conta_otro_movimiento_linea add constraint conta_otro_movimiento_linea_importe_check check (importe <> 0);
  if not exists (select 1 from public.conta_estimacion_emitida where suplido is not null) then
    alter table public.conta_estimacion_emitida drop column if exists suplido;
  end if;
end $$;
