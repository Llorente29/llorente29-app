-- supabase/vuelta-atras/20261214T1236_crm19_ausencias_reparto.down.sql
--
-- CRM19 · Vuelta atrás de la 1236: las cuatro funciones como estaban (del respaldo que guardó la 1236, byte a byte).
-- Después va la de la 1235.
select public._restaurar_funcion('public._conta_crm_cola_gente(uuid)', '20261214T1236_crm19_ausencias_reparto');
select public._restaurar_funcion('public._conta_crm_cola_repartir(uuid,boolean)', '20261214T1236_crm19_ausencias_reparto');
select public._restaurar_funcion('public._conta_crm_avisar(uuid,uuid,text,text,uuid,uuid)', '20261214T1236_crm19_ausencias_reparto');
select public._restaurar_funcion('public._conta_crm_mi_gente(text)', '20261214T1236_crm19_ausencias_reparto');
