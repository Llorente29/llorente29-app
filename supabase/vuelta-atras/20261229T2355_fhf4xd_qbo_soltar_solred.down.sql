-- supabase/vuelta-atras/20261229T2355_fhf4xd_qbo_soltar_solred.down.sql
-- Vuelta atrás de la 2355: si la cola no lo ha cogido todavía, parado como estaba. Si ya entró en ERP10, se queda.
update public.conta_erp10_envio
   set intentos = 3, cambiado_en = now(), motivo = 'Signal timed out.'
 where id = 'ff7a7942-6cdd-4672-afd5-ad4757a05198' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo'
   and erp10_documento is null and motivo = 'Se vuelve a mirar: la conexión se cortó tres veces (cierre de noviembre).';
