-- Vuelta atrás de CTL2: se vuelve a cuadrar solo desde el 2 de enero de 2027. Lo que ya se copió a Drive se queda.
update public.conta_drive_conexion set control_desde = timestamptz '2027-01-01 23:00:00+00' where control_desde = timestamptz '2026-11-30 23:00:00+00';
