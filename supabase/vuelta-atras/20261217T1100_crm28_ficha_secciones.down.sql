-- supabase/vuelta-atras/20261217T1100_crm28_ficha_secciones.down.sql
--
-- CRM28 · Vuelta atrás de la ficha F2: fuera lo que añade la 1100 (las dos funciones nuevas de la ficha, «ver» un dato
-- delicado con su tabla de apuntes, y la sección de un campo con su función, su catálogo y su columna). La 1400 no se toca.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
drop function if exists public.conta_crm_dato_ver(uuid, uuid, text);
drop table if exists public.conta_crm_dato_ver_apunte;
drop function if exists public.conta_crm_ficha_datos(uuid, uuid);
drop function if exists public.conta_crm_ficha_campos(uuid);
drop function if exists public.conta_crm_cliente_campo_seccion(uuid, uuid, text);
drop table if exists public.conta_crm_cliente_seccion_defecto;
alter table public.conta_crm_atributo drop column if exists seccion;
