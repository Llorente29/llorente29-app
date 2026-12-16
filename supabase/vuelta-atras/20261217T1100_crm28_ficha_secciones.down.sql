-- supabase/vuelta-atras/20261217T1100_crm28_ficha_secciones.down.sql
--
-- CRM28 · Vuelta atrás de la ficha F2: las dos funciones como las dejó la 1400 (del respaldo que guardó la 1100) y fuera
-- lo que añade: «ver» un dato delicado (función y tabla de apuntes), la sección de un campo (función, catálogo y columna).
-- sin prueba con datos: solo restaura dos funciones y quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
select public._restaurar_funcion('public.conta_crm_cliente_campos(uuid)', '20261217T1100_crm28_ficha_secciones');
select public._restaurar_funcion('public.conta_crm_cliente_datos(uuid,uuid)', '20261217T1100_crm28_ficha_secciones');
drop function if exists public.conta_crm_dato_ver(uuid, uuid, text);
drop table if exists public.conta_crm_dato_ver_apunte;
drop function if exists public.conta_crm_cliente_campo_seccion(uuid, uuid, text);
drop table if exists public.conta_crm_cliente_seccion_defecto;
alter table public.conta_crm_atributo drop column if exists seccion;
