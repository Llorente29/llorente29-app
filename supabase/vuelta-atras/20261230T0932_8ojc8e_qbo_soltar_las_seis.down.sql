-- supabase/vuelta-atras/20261230T0932_8ojc8e_qbo_soltar_las_seis.down.sql
-- Vuelta atrás de la 0932: los que la cola no haya cogido todavía, parados. Los que ya entraron en ERP10, se quedan.
update public.conta_erp10_envio
   set como = 'excel', cambiado_en = now(), motivo = 'Parada (vuelta atrás de la 20261230T0932).'
 where id in ('cc72eead-0d98-469f-91f8-9c6c2ef29b9e', '20dbd1b0-dc7f-4af5-916c-5c19615c52c9', 'eba437d5-8361-4bed-9edf-27bf981eb70a', '3e314b08-44a3-4310-9895-093860aadcbd',
              '57d5590a-c6da-488e-b0db-d661c219079b', '399b7471-0f87-48d3-a43b-5183f1a8324b')
   and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo' and erp10_documento is null and alta_pedida_en is null
   and motivo = 'Ya sale por la conexión (ESP9). Espera su turno.';
