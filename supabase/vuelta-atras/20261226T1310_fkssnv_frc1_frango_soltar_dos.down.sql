-- Vuelta atrás de la 1310 (FRC1): los que la cola todavía no ha cogido vuelven a estar parados, como estaban. Los que ya han entrado en ERP10 se quedan.
update public.conta_erp10_envio v
   set intentos = case v.clase when 'recibida' then 3 else 1 end, como = case v.clase when 'recibida' then 'sola' else 'excel' end, cambiado_en = now(),
       motivo = case v.clase
         when 'recibida' then 'Lleva retención y es de las primeras de esta sociedad: no sale sola. Sácala con «Salida a ERP10» (la primera, sola), compruébala en el paso 3 y después saca las demás con el botón; las siguientes ya saldrán solas.'
         else 'Es una factura y no tiene su registro de IVA: no sale hasta que lo tenga.' end
 where v.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and v.estado = 'no_pudo' and v.alta_pedida_en is null
   and v.motivo = 'FRC1 · Se vuelve a mirar: ya puede salir por la conexión.'
   and v.id in ('01b03ecb-bdcc-40cd-b889-c5ba5e6f8e7a', '50ae030c-a8a5-46b7-bfbd-9b5876b8733a');
