-- supabase/vuelta-atras/20261130T1700_r23h2_aplicar_en_segundo_plano.down.sql
--
-- R23h2 · La vuelta atrás: conta_clientes_datos_aplicar como la dejó el R23h (desde su respaldo); fuera el cron, el trabajo,
-- el pedido y sus funciones. Lo ya escrito en las fichas se queda, con su apunte en conta_cliente_dato_cambio (su lote es el
-- id del pedido: si hay que deshacer algo, se saca antes de aquí con su valor de antes).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-clientes-datos-aplicar') then perform cron.unschedule('conta-clientes-datos-aplicar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_clientes_datos_aplicar(uuid,integer)', '20261130T1700_r23h2_aplicar_en_segundo_plano');
drop function if exists public.conta_clientes_datos_aplicar_trabajar(uuid);
drop function if exists public.conta_clientes_datos_aplicar_seguir(uuid);
drop function if exists public.conta_clientes_datos_aplicar_pedir(uuid, int, text);
drop function if exists public.conta_clientes_datos_aplicar_avance(uuid);
drop function if exists public._conta_n_es(bigint);
drop function if exists public._conta_cliente_dato_en_ficha(uuid, uuid, text);
drop table if exists public.conta_cliente_datos_aplicacion;
