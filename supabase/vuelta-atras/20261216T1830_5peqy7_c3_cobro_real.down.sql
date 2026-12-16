-- supabase/vuelta-atras/20261216T1830_5peqy7_c3_cobro_real.down.sql
--
-- C3 · La vuelta atrás de la 1830: las dos funciones vuelven a las de antes desde su respaldo (byte a byte); fuera las
-- funciones nuevas. Si alguna empresa tiene clave de cobro guardada o el cobro real encendido, se apaga y se borra su
-- secreto antes de quitar las columnas (sin la columna, nadie sabría que la clave sigue en Vault). El registro y los días
-- de cargo se van con sus tablas: los días se pueden volver a sacar de las suscripciones mientras no estén pausadas.
select public._restaurar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261216T1830_5peqy7_c3_cobro_real');
select public._restaurar_funcion('public.conta_pantalla_cobro(uuid,uuid,text)', '20261216T1830_5peqy7_c3_cobro_real');
drop function if exists public.conta_cobro_unido(uuid, text, text, date, text, text, uuid, text);
drop function if exists public.conta_gocardless_secreto_cobro(uuid);
drop function if exists public.conta_cobro_real_estado(uuid);
drop function if exists public.conta_cobro_real_poner(uuid, boolean, text);
drop function if exists public.conta_gocardless_quitar_clave_cobro(uuid, text);
drop function if exists public.conta_gocardless_guardar_clave_cobro(uuid, text, text);
drop function if exists public._conta_cobro_real_apuntar(uuid, text, text);
delete from vault.secrets where id in (select cobro_token_ref from public.conta_cobro_gocardless where cobro_token_ref is not null);
alter table public.conta_cobro_gocardless drop column if exists cobro_token_ref, drop column if exists cobro_token_at,
  drop column if exists cobro_token_por_name, drop column if exists cobro_real, drop column if exists cobro_real_at,
  drop column if exists cobro_real_por_name;
drop table if exists public.conta_cobro_dia_cargo;
drop table if exists public.conta_cobro_real_registro;
