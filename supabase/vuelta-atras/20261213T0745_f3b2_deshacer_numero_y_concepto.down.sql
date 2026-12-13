-- supabase/vuelta-atras/20261213T0745_f3b2_deshacer_numero_y_concepto.down.sql
--
-- F3b-2 · Vuelta atrás de la 0745: conta_clientes_numerar_deshacer y _conta_clientes_lote_quitar vuelven a como estaban (desde su
-- respaldo de la 0745) y fuera las dos funciones nuevas. No hay filas que devolver: lo que se deshizo con ellas (números quitados,
-- líneas deshechas, elecciones de concepto quitadas) queda apuntado como cualquier otro «Deshacer». Antes, que la pantalla deje de
-- llamar a conta_gc_concepto_deshacer.
select public._restaurar_funcion('public.conta_clientes_numerar_deshacer(uuid,uuid)', '20261213T0745_f3b2_deshacer_numero_y_concepto');
select public._restaurar_funcion('public._conta_clientes_lote_quitar(uuid,uuid,text)', '20261213T0745_f3b2_deshacer_numero_y_concepto');
drop function if exists public.conta_gc_concepto_deshacer(uuid, text, text, text);
drop function if exists public._conta_cliente_numero_usado(uuid, uuid, integer, timestamptz);
