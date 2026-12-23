-- supabase/vuelta-atras/20261224T0410_clyhw4_mig1_cliente_a_punto.down.sql
--
-- MIG1 · Quita el cron, las funciones y la tabla, y devuelve las tres que cambiaron. Las carpetas que encontró Sumied se APAGAN, no se borran (lo leído
-- de ellas se queda), y solo se quita el ajuste de «Apuntar solo lo seguro» que encendió esta pasada y que nadie ha tocado después.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-clientes-a-punto') then perform cron.unschedule('conta-clientes-a-punto'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T0410_clyhw4_mig1_cliente_a_punto');
select public._restaurar_funcion('public._conta_drive_factura_desde_lectura(uuid,uuid,uuid)', '20261224T0410_clyhw4_mig1_cliente_a_punto');
select public._restaurar_funcion('public._conta_drive_despertar()', '20261224T0410_clyhw4_mig1_cliente_a_punto');
delete from public.company_purchase_setting s using public.conta_cliente_a_punto a
 where a.company_id = s.company_id and a.solas = 'encendida' and s.updated_by is null and s.updated_by_name = 'Sumied (cliente a punto)';
update public.conta_drive_carpeta set activa = false, cambiada_at = now(), cambiada_por = 'Vuelta atrás de MIG1' where automatica;
drop function if exists public.conta_drive_buscada(uuid, jsonb, text);
drop function if exists public.conta_drive_por_buscar(integer);
drop function if exists public.conta_clientes_a_punto(integer);
drop function if exists public._conta_a_punto_palabras(text);
drop function if exists public._conta_a_punto_desde(date);
drop table if exists public.conta_cliente_a_punto;
alter table public.conta_drive_carpeta drop column if exists automatica;
