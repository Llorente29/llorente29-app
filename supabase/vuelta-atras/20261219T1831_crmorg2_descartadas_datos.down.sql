-- supabase/vuelta-atras/20261219T1831_crmorg2_descartadas_datos.down.sql
--
-- CRMORG2 · Vuelta atrás del arreglo de datos: NO HACE NADA, a propósito. descartada_por es una columna del PR 1 que las
-- funciones antiguas ignoran, y desde la tanda las funciones nuevas la rellenan: no se puede distinguir lo que rellenó el arreglo
-- de lo que rellenaron ellas, y poner nulos lo vería todo como «descartada por el usuario» sin saberlo. Quitar la columna
-- es la vuelta atrás del PR 1. Va ANTES que la de 20261219T1830.
-- sin prueba con datos: no hace nada, a propósito (el porqué, arriba).
set local lock_timeout = '20s';
select 1;
