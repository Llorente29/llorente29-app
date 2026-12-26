-- HOY3 · Archivar las 155 tareas atrasadas que creó Sumied solo y apagar lo que las creaba. Rama claude/project-thread-2p2w2a.
-- autorizo: 20261226T1441_2p2w2a_hoy3_archivar_las_sueltas.sql (Julio, 26/12 10:23Z, en tarjeta: «Sí, y los mensajes siguen en Hoy», a la pregunta «¿Quitar las 155 tareas atrasadas que creó Sumied solo y dejar las de Bitrix?»).
-- cambia: el estado de esas tareas y el interruptor del análisis de mensajes · prueba: supabase/staging/sql/20261226_hoy3_sin_tareas_de_mensajes_prueba.sql
--
-- Son las contadas el 26/12 a las 10:00Z: 49 «Contestar a…» y 106 sacadas de un correo. Las que ya se hayan cerrado no se tocan, y si salieran más de 155
-- se para. No borra nada: quedan canceladas, con la marca 2026-12-26 10:00:00.155Z. Donde no está esa cuenta, solo apaga el análisis.
-- El interruptor es el de siempre (TAUTO): apagado a mano, el reloj no lo vuelve a encender.
-- Solo se toca si está encendido, y lleva la misma marca en cambiado_at: así la vuelta atrás lo enciende solo si lo apagó esta tanda.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1441_2p2w2a_hoy3_archivar_las_sueltas.down.sql

do $$
declare v_n integer;
begin
  v_n := public._conta_crm_sueltas_archivar('f4e8032d-510a-4e57-914c-4b67732d8655', '2026-12-26 10:00:00+00', '2026-12-26 10:00:00.155+00');
  if v_n > 155 then raise exception 'HOY3: saldrían % tareas y Julio aprobó 155. No se archiva ninguna.', v_n; end if;
  raise notice 'HOY3 · tareas archivadas: %.', v_n;
  update public.conta_crm_analisis_ajuste set activo = false, cambiado_at = '2026-12-26 10:00:00.155+00' where id and activo;
end $$;
