-- supabase/vuelta-atras/20261210T1400_f27_numerar_con_erp10_leido.down.sql
--
-- F27 · Vuelta atrás de la 1400: fuera las dos funciones nuevas (va DESPUÉS de la de la 1401, que deja de usarlas).
drop function if exists public._conta_qbo_numerar_leido(uuid, text, int);
drop function if exists public._conta_qbo_serie_rectificativas(uuid);
