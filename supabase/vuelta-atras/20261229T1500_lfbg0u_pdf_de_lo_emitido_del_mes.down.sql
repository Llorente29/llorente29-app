-- supabase/vuelta-atras/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.down.sql
--
-- Vuelta atrás de la 20261229T1500: conta_facturas_sin_pdf, desde su respaldo (sin las facturas de «Facturar el mes»). Los PDF ya
-- hechos se quedan.
select public._restaurar_funcion('public.conta_facturas_sin_pdf(integer)', '20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes');
comment on function public.conta_facturas_sin_pdf(integer) is
  'Las facturas emitidas en Sumied que esperan a su PDF para pasar a ERP10 y nadie se lo ha hecho en 10 minutos, con todo lo que pinta su PDF. La lee conta-factura-pdf-falta. Solo servicio.';
