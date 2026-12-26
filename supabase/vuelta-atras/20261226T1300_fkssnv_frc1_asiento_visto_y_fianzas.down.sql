-- Vuelta atrás de la 1300 (FRC1): la función como estaba (del respaldo byte a byte). La columna asiento_visto_en se quita solo si no la usa ningún envío (al
-- deshacer la tanda, antes de fusionar). OJO: después de fusionar la leen conta-erp10-cola y conta-erp10-escribir; primero se quita ese código.
select public._restaurar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas');
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_envio' and column_name = 'asiento_visto_en')
     and not exists (select 1 from public.conta_erp10_envio where asiento_visto_en is not null) then
    alter table public.conta_erp10_envio drop column asiento_visto_en;
  end if;
end $$;
