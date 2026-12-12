-- supabase/vuelta-atras/20261210T1700_e9b3b_recibos_al_guardar.down.sql
--
-- E9b · paso 3 · Vuelta atrás de la 20261210T1700: fuera conta_recibos_control_rehacer. No toca datos: los recibos que
-- rehizo son los mismos que rehace la lectura de cada noche con conta_recibos_control_igualar. Después, «Guardar» en
-- «Cobrado por otra vía» casa igual, pero avisa de que no ha podido rehacer los recibos (hasta la noche).
drop function if exists public.conta_recibos_control_rehacer(uuid, text);
