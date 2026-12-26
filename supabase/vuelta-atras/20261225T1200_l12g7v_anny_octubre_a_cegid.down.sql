-- supabase/vuelta-atras/20261225T1200_l12g7v_anny_octubre_a_cegid.down.sql
--
-- La salida de Anny a Cegid vuelve a empezar el 01/11/2026. Lo que ya haya subido se queda en Cegid (la conexión no deja borrar): se quita allí a mano.
update public.conta_erp10_salida_empresa
   set desde = date '2026-11-01', cambiado_en = now(), cambiado_por_nombre = 'Claude (vuelta atrás)'
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and desde = date '2026-10-01';
