-- Vuelta atrás de DSP1. Las carpetas que se encendieron compartiendo la de arriba se apagan (sin la función nueva no se
-- pueden leer); lo que ya trajeron se queda. El aviso del tope, como estaba.
update public.conta_drive_carpeta set activa = false, cambiada_at = now(), cambiada_por = 'Vuelta atrás DSP1' where madre_compartida is not null and activa;
drop function if exists public.conta_drive_carpetas_poner(uuid, text, jsonb, date, text);
select public._restaurar_funcion('public._conta_drive_avisar()', '20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho');
alter table public.conta_drive_carpeta drop column if exists madre_compartida;
