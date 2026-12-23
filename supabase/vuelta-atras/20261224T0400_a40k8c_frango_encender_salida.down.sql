-- supabase/vuelta-atras/20261224T0400_a40k8c_frango_encender_salida.down.sql
-- La vuelta atrás de la 20261224T0400: la salida de Frango a ERP10, apagada otra vez. Lo que ya haya entrado en Cegid se queda; lo demás, espera.
update public.conta_erp10_salida_empresa set encendida = false, cambiado_en = now(), cambiado_por_nombre = 'Claude (encargo de Julio, 23/12)'
 where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and encendida;
