-- supabase/vuelta-atras/20261230T1700_lfbg0u_parada_por_su_pdf.down.sql
--
-- Vuelta atrás de la 20261230T1700: conta_erp10_libro_pendientes, desde su respaldo (una parada por su PDF no vuelve sola). Lo que ya entró en
-- Cegid se queda.
select public._restaurar_funcion('public.conta_erp10_libro_pendientes(integer)', '20261230T1700_lfbg0u_parada_por_su_pdf');
comment on function public.conta_erp10_libro_pendientes(integer) is null;
