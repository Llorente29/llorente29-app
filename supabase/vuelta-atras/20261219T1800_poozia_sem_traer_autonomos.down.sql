-- supabase/vuelta-atras/20261219T1800_poozia_sem_traer_autonomos.down.sql
-- SEM · vuelta atrás: la función vuelve a la de la parte B (respaldo). No toca filas.
select public._restaurar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1800_poozia_sem_traer_autonomos');
