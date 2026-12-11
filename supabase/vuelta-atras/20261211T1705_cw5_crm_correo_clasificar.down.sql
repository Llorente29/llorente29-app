-- supabase/vuelta-atras/20261211T1705_cw5_crm_correo_clasificar.down.sql
--
-- CW5 · La vuelta atrás de «Por clasificar»: deja el correo como lo dejó la CW4. Los buzones en «clasificar» pasan a
-- «ignorar» (lo prudente: no crea nada), se quitan los bloqueados, las columnas y funciones nuevas, y las dos cambiadas
-- vuelven a su texto de la CW4. La limpieza NO se deshace sola: los prospectos archivados se recuperan uno a uno con
-- conta_crm_recuperar durante 30 días, y las conversaciones sin ficha se quedan en la bandeja.

update public.conta_crm_canal_buzon set desconocidos = 'ignorar' where desconocidos = 'clasificar';
alter table public.conta_crm_canal_buzon drop constraint if exists conta_crm_canal_buzon_desconocidos_check;
alter table public.conta_crm_canal_buzon add constraint conta_crm_canal_buzon_desconocidos_check
  check (desconocidos is null or desconocidos in ('ignorar', 'prospecto'));

drop function if exists public.conta_crm_canal_bloqueo_borrar(uuid);
drop function if exists public.conta_crm_canal_clasificar(uuid, text, uuid);

-- Las dos de la CW4, como eran: del respaldo que guardó la 1705 (antes de quitar lo que usan las nuevas).
select public._restaurar_funcion('public.conta_crm_canal_correo_apuntar(uuid,jsonb)', '20261211T1705_cw5_crm_correo_clasificar');
select public._restaurar_funcion('public.conta_crm_canal_buzon_ajustar(uuid,text)', '20261211T1705_cw5_crm_correo_clasificar');

drop function if exists public._conta_crm_canal_cw5_limpiar(timestamptz);
drop function if exists public._conta_crm_canal_correo_fuera(uuid, text, text[]);
drop function if exists public._conta_crm_canal_cliente(uuid, text);
drop function if exists public._conta_crm_canal_correo_de_serie(text);
drop function if exists public._conta_crm_canal_correo_encaja(text, text);
drop table if exists public.conta_crm_canal_correo_bloqueo;
drop index if exists public.conta_crm_canal_conversacion_sin_ficha;
alter table public.conta_crm_canal_conversacion drop column if exists cliente_party_id;
alter table public.conta_crm_canal_conversacion drop column if exists cliente_nombre;
