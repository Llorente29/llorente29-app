-- supabase/vuelta-atras/20261219T1530_5umk9g_sem_sin_sociedades_b.down.sql
-- SEM parte B · vuelta atrás: la función vuelve a la de la 1500 (respaldo) y se reabren las filas quitadas como sociedad.
select public._restaurar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1530_5umk9g_sem_sin_sociedades_b');
update public.conta_semaforo_autonomo set quitado_en = null, quitado_motivo = null
 where quitado_motivo = 'no_es_autonomo' and tipo_contabilidad is null and lectura is null;
