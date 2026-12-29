-- supabase/vuelta-atras/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.down.sql
-- Vuelta atrás de la 0045: los que la cola no haya cogido todavía, parados como estaban. Los que ya entraron en ERP10, se quedan.
update public.conta_erp10_envio
   set intentos = 3, cambiado_en = now(), motivo = 'Signal timed out.'
 where id in ('e8c7752b-42b7-4080-943b-8631e711b9c8', '971f5ada-fbef-46d2-b74b-9a808966957f', 'a7a7b2b3-e179-4602-86d3-f5e06bbc764e', 'f05c3445-c1cc-4463-af91-b4478664061f',
              '7c471953-29f1-4949-9dca-e7315e115e31', '6251b626-7f57-44e1-82d9-cd9b8796aff7', '0e7d637f-b508-4717-9b08-574552cce6c4', '99658099-0229-443a-81c5-6f9f485ec753')
   and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo' and erp10_documento is null
   and motivo = 'Se vuelve a mirar: la conexión se cortó tres veces (cierre de diciembre).';
