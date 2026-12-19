-- supabase/vuelta-atras/20261219T1215_indf0_indicadores_lectura.down.sql
--
-- IND0 · Vuelta atrás de la 1215: fuera las cuatro funciones de lectura de los indicadores. No hay datos que devolver.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
drop function if exists public.conta_desp_indicadores(uuid, date, numeric, numeric, numeric);
drop function if exists public._conta_desp_ind_mes(uuid, date, jsonb);
-- La primera versión de esta rama (dos parámetros) llegó a staging de verdad (W05, «solo añade»): la vuelta atrás también
-- la quita, para que staging quede como antes de la rama. En producción no existe: no hace nada.
drop function if exists public._conta_desp_ind_mes(uuid, date);
drop function if exists public._conta_desp_ind_total(uuid);
drop function if exists public._conta_desp_ind_cuota(uuid);
