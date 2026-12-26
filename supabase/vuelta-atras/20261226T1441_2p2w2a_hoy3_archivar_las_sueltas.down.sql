-- Vuelta atrás de 20261226T1441_2p2w2a_hoy3_archivar_las_sueltas: las tareas archivadas vuelven, pendientes, y el análisis se enciende si lo apagó esta tanda (sin retroactivo: lo de mientras
-- estuvo apagado no se analiza).
-- sin prueba con datos: la cuenta solo existe en producción. La función que devuelve las tareas sí se prueba con datos en
-- supabase/staging/sql/20261226_hoy3_sin_tareas_de_mensajes_prueba.sql, pasos 2 y 3.
do $$
declare v_n integer;
begin
  v_n := public._conta_crm_sueltas_devolver('f4e8032d-510a-4e57-914c-4b67732d8655', '2026-12-26 10:00:00.155+00');
  raise notice 'HOY3 atrás · tareas devueltas: %.', v_n;
  update public.conta_crm_analisis_ajuste set activo = true, cambiado_at = now() where id and not activo and cambiado_at = '2026-12-26 10:00:00.155+00';
end $$;
