-- supabase/vuelta-atras/20261214T2245_fix2_autonoma.down.sql
--
-- FIX2 · Vuelta atrás de la 2245: la función de las actividades, desde su respaldo (vuelve a no guardar el epígrafe de ERP10);
-- fuera las dos funciones y la tabla de los meses de personal (lo traído de la 013 se va con ella: volver a importar lo trae
-- otra vez). La columna del epígrafe de ERP10 se queda si tiene algún dato (es un dato de ERP10); si no, se quita.
select public._restaurar_funcion('public.conta_importar_empresa_erp10_actividades(uuid,jsonb)', '20261214T2245_fix2_autonoma');
drop function if exists public.conta_importar_empresa_erp10_personal_meses_recuento(uuid);
drop function if exists public.conta_importar_empresa_erp10_personal_meses(uuid, jsonb);
drop table if exists public.conta_estimacion_personal_mes;
do $$ begin
  if not exists (select 1 from public.company_activity where erp10_epigrafe is not null) then
    alter table public.company_activity drop column if exists erp10_epigrafe;
  end if;
end $$;
