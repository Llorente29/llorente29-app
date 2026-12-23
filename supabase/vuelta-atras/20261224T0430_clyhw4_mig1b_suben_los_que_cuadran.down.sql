-- supabase/vuelta-atras/20261224T0430_clyhw4_mig1b_suben_los_que_cuadran.down.sql · MIG1b: apaga la subida sola de las que encendió esta tanda y nadie ha tocado después.
update public.conta_erp10_salida_empresa set libro_sola = false, recibidas_solas = false, cambiado_en = now()
 where cambiado_por is null and cambiado_por_nombre = 'Julio, 23/12 (los que ya cuadran)';
