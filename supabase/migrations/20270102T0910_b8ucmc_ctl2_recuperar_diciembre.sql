-- supabase/migrations/20270102T0910_b8ucmc_ctl2_recuperar_diciembre.sql
--
-- CTL2 · RECUPERAR LO ATRASADO. El guardado en Drive se encendió el 17/12/2026 y no miró nada anterior; y de lo posterior se dejó los ZIP, los Excel y
-- los remitentes sin cliente, sin decirlo. Aquí el control (CTL1) pasa a cuadrar desde el 1 de diciembre de 2026 (hora de Madrid). La pasada de cada
-- 5 minutos lo va haciendo sola, de 60 en 60 correos: copia lo que tiene cliente (lo ya copiado no se repite, por su contenido) y deja en la lista lo demás.
-- CAMBIA DATOS: una fecha, en las conexiones encendidas (pide «autorizo»). Vuelta atrás: 20270102T0910_b8ucmc_ctl2_recuperar_diciembre.down.sql
update public.conta_drive_conexion
   set control_desde = timestamptz '2026-11-30 23:00:00+00', control_entero_at = null
 where activa and estado = 'conectada' and control_desde > timestamptz '2026-11-30 23:00:00+00';
