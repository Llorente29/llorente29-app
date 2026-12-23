-- 8kzesm · Vuelta atrás: repone el texto de antes del correo de factura de Anny y QBO, solo si sigue el que puso la tanda.
update public.conta_envio_facturas_ajuste
   set cuerpo = E'Buenos días, {cliente}:\n\nLe enviamos adjunta la factura {numero}, de los servicios de {mes}.\n\nSi tiene cualquier duda sobre ella, puede responder a este mismo correo.\n\nUn saludo,',
       cambiado_at = now()
 where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and company_id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4')
   and md5(cuerpo) in ('375255b7effdc0b6a3421a6af68da6f3', 'f409ab3a96df1e266ed2808f37709010');
