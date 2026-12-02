-- supabase/vuelta-atras/20261202T1325_a05_cobros_de_antes_funciones.down.sql
--
-- Vuelta atrás de la 1325 (A05): fuera las dos funciones de los cobros de antes. Va después de la de la 1330 (que deja
-- conta_qbo_relacion_del_mes como estaba, sin usarlas).

drop function if exists public.conta_gc_cobros_de_antes(uuid, date);
drop function if exists public._conta_gc_cobros_de_antes(uuid, date);
