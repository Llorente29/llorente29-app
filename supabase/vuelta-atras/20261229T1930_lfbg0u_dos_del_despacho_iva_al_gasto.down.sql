-- supabase/vuelta-atras/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.down.sql
-- Quita lo que guardó la 20261229T1930 de esas dos facturas. Las facturas no cambiaron.
delete from public.conta_estimacion_erp10_tipo t using public.conta_estimacion_erp10 x
 where x.documento_id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and x.tipo = 'recibida' and x.como = 'casada'
   and t.company_id = x.company_id and t.ejercicio = x.ejercicio and t.actividad = x.actividad and t.numero = x.numero;
delete from public.conta_estimacion_erp10 x
 where x.documento_id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and x.tipo = 'recibida' and x.como = 'casada';
