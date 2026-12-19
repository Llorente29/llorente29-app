-- supabase/vuelta-atras/20261219T1130_rs1_camino_por_motivo.down.sql
-- Vuelta atrás de RS1: las dos funciones, byte a byte como estaban. Las funciones y columnas nuevas quedan (no las usa nadie sin la 1130).
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261219T1130_rs1_camino_por_motivo');
select public._restaurar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261219T1130_rs1_camino_por_motivo');
