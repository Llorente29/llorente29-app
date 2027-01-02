-- Vuelta atrás de 20270102T0500_x04hbn_antes_de_noviembre: fuera la función y las marcas que puso.
delete from public.conta_gc_cobro_no_debido
 where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and fecha = date '2026-12-26' and motivo = 'Empresa cerrada: su pendiente queda fuera.';
drop function if exists public.conta_clientes_antes_de_noviembre(uuid);
