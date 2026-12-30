-- supabase/vuelta-atras/20261230T1820_nqf35m_cuatro_del_despacho.down.sql
--
-- Vuelta atrás de la 20261230T1820: las cinco funciones, desde su respaldo; lo que se dejó dicho para el PDF de la 2729 y la cuenta de gasto de la 2746. Lo que ya esté en los
-- libros se queda, y el PDF ya hecho también (una factura con su PDF no lo cambia). La columna se quita: solo la usa conta_facturas_sin_pdf.
select public._restaurar_funcion('public._conta_del_despacho_segura(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._restaurar_funcion('public._conta_del_despacho_apuntar(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._restaurar_funcion('public.conta_recibida_motivos(uuid, uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261230T1820_nqf35m_cuatro_del_despacho');
select public._restaurar_funcion('public.conta_facturas_sin_pdf(integer)', '20261230T1820_nqf35m_cuatro_del_despacho') where to_regprocedure('public.conta_facturas_sin_pdf(integer)') is not null;
alter table public.conta_emitida_erp10_pdf drop column if exists con_modelo;
delete from public.company_account_link k using public.company_account x
 where k.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and k.entity = 'supplier' and k.role = 'gasto' and k.entity_id = '16a82fdd-1e97-4dc9-98ca-c0407aa1b42b' and x.id = k.company_account_id and x.code = '62900002'
   -- Solo el que puso la 1820.
   and exists (select 1 from public.company_account_log g where g.company_id = k.company_id and g.que = 'enlace_cambiado' and g.code = '62900002' and g.done_by_name = 'Sumied (la de sus otras cinco de 2026)' and g.done_at = k.created_at);
