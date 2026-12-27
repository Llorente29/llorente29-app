-- supabase/vuelta-atras/20261227T0700_duc8e9_ped1_pedir_facturas_sale.down.sql
--
-- PED1 · «Pedir la factura» vuelve a guardar el correo sin mandarlo. Se niega si ya ha salido alguno: se perdería por dónde fue.
set local lock_timeout = '20s';
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_peticion' and column_name = 'mensaje_id')
     and exists (select 1 from public.conta_banco_peticion where mensaje_id is not null) then
    raise exception 'PED1: ya han salido peticiones de facturas; la vuelta atrás borraría por dónde. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('conta-banco-pedir-recordatorios', 'conta-banco-respuestas');
  end if;
end $$;
select public._restaurar_funcion('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', '20261227T0700_duc8e9');
drop function if exists public._conta_banco_respuestas_despertar();
drop function if exists public.conta_banco_respuesta_apuntar(uuid, text, jsonb, text);
drop function if exists public.conta_banco_respuesta_llegada(uuid, jsonb);
drop function if exists public.conta_banco_respuestas_tomar(integer);
drop function if exists public._conta_banco_respuestas_hay(timestamptz);
drop function if exists public.conta_banco_pedir_pasada(timestamptz);
drop function if exists public._conta_banco_pedir_faltan(uuid);
drop function if exists public.conta_banco_pedir_encender(uuid, boolean);
drop function if exists public.conta_banco_pedir_como(uuid);
drop function if exists public._conta_banco_pedir_contesto(uuid);
drop function if exists public._conta_banco_pedir_soltar(uuid, uuid[]);
drop function if exists public._conta_banco_pedir_mandar(uuid);
drop function if exists public._conta_banco_pedir_encolar(uuid, text, text, text, public.conta_crm_canal_buzon, uuid, text);
drop function if exists public._conta_banco_pedir_buzon(uuid, uuid);
drop function if exists public.conta_banco_hilo_apuntar(uuid, jsonb);
drop function if exists public.conta_banco_hilos_tomar();
drop function if exists public._conta_banco_hilos_propios(timestamptz);
drop function if exists public._conta_banco_pedir_propias(uuid);
drop table if exists public.conta_banco_respuesta;
drop table if exists public.conta_banco_pedir_ajuste;
drop index if exists public.conta_banco_peticion_mensaje;
alter table public.conta_banco_peticion drop column if exists mensaje_id, drop column if exists recordatorio_mensaje_id, drop column if exists recordatorio_fallo,
  drop column if exists lineas, drop column if exists saludo, drop column if exists firma, drop column if exists cuenta_texto, drop column if exists hilo_mirado_at;
