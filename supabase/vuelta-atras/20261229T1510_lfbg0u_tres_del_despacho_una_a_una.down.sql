-- supabase/vuelta-atras/20261229T1510_lfbg0u_tres_del_despacho_una_a_una.down.sql
--
-- Vuelta atrás de la 20261229T1510: las dos funciones, desde su respaldo; la unión de la ficha vieja del 1057, deshecha; y la 2026/3/150, si no se ha apuntado aún,
-- otra vez por mirar. Lo que ya esté en los libros se queda.
select public._restaurar_funcion('public.conta_emitidas_a_clientes_pendientes(integer)', '20261229T1510_lfbg0u_tres_del_despacho_una_a_una');
select public._restaurar_funcion('public._conta_del_despacho_segura(uuid)', '20261229T1510_lfbg0u_tres_del_despacho_una_a_una');
delete from public.conta_union_codigo_mano where fila_id = '0ec21108-3345-43d9-91d6-6e5f29a6c554' and party_ahora = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea';
update public.supplier_invoice set not_duplicate_confirmed_at = null, not_duplicate_confirmed_by_name = null
 where id = '87f9d101-64a8-4d5c-bc31-b261382e647b' and status = 'en_revision' and not_duplicate_confirmed_by_name like 'Sumied (mirada el 29/12:%';
