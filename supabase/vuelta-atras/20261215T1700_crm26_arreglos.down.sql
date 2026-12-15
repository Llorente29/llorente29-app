-- supabase/vuelta-atras/20261215T1700_crm26_arreglos.down.sql
--
-- CRM26 · Vuelta atrás de los arreglos: las dos funciones, del respaldo que guardó la 1700.
-- sin prueba con datos: solo restaura dos funciones nuevas sin datos; el ensayo de la vuelta atrás la pasa y compara las cuentas.
select public._restaurar_funcion('public._conta_crm_campo_valor(text,jsonb,text,jsonb)', '20261215T1700_crm26_arreglos');
select public._restaurar_funcion('public.conta_crm_clientes_importar(uuid,jsonb,text,boolean)', '20261215T1700_crm26_arreglos');
