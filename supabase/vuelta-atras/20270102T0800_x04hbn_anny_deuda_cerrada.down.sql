-- Vuelta atrás de 20270102T0800_x04hbn_anny_deuda_cerrada: fuera las marcas que puso.
delete from public.conta_gc_cobro_no_debido
 where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and fecha = date '2026-12-16' and motivo = 'Anny: deuda anterior cerrada el 16/12; esto no entró en ella.';
