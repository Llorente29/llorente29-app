-- supabase/vuelta-atras/20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc.down.sql
-- GC1 · La vuelta atrás: devuelve conta_lista_clientes a su versión anterior (G04) desde la copia.
select public._restaurar_funcion('public.conta_lista_clientes(uuid)', '20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc');
