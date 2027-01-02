-- Vuelta atrás de CTL3: solo quita la función de lectura.
drop function if exists public._conta_drive_control_resumen(uuid, timestamptz);
