-- supabase/vuelta-atras/20261230T0931_8ojc8e_qbo_soltar_la_primera.down.sql
-- Vuelta atrás de la 0931: si la cola no lo ha cogido todavía, parado como estaba. Si ya entró en ERP10, se queda.
update public.conta_erp10_envio
   set como = 'excel', cambiado_en = now(), motivo = 'Es intracomunitaria, y por aquí todavía no sale. Sácala con el Excel.'
 where id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo' and erp10_documento is null and alta_pedida_en is null
   and motivo = 'Ya sale por la conexión (ESP9). Espera su turno.';
