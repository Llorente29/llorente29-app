-- 8kzesm · Julio, 22/12 («de los mail de facturas a enviar decide tú lo mejor») · El texto del correo de factura de Anny y de QBO
-- pasa a tutear; el de QBO se despide con su nombre (la firma con logo sigue apagada). Solo esas dos filas, y solo si conservan
-- el texto de antes (por su huella): un texto que alguien haya cambiado en Ajustes no se toca. No envía nada.
update public.conta_envio_facturas_ajuste
   set cuerpo = E'Buenos días, {cliente}:\n\nTe enviamos adjunta la factura {numero}, de los servicios de {mes}.\n\nSi tienes cualquier duda sobre ella, puedes responder a este mismo correo.\n\nUn saludo,'
                || case when company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' then E'\nQBO Integrity, S.L.' else '' end,
       cambiado_at = now()
 where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and company_id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4')
   and md5(cuerpo) = 'fd7d229336d43e056c29ff61890046ef';
