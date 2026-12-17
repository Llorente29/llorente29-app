-- SYN2: quita el cron, las funciones, la tabla de la cola y el interruptor (no toca ninguna factura ni salida ya apuntada).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-erp10-libro-despertar') then
    perform cron.unschedule('conta-erp10-libro-despertar'); end if;
end $$;
drop function if exists public.conta_erp10_libro_despertar();
drop function if exists public.conta_erp10_libro_apuntar_sola(uuid, date, jsonb);
drop function if exists public.conta_erp10_libro_cola_marcar(uuid, text, text);
drop function if exists public.conta_erp10_libro_pendientes(integer);
drop function if exists public.conta_erp10_libro_sola_poner(uuid, boolean);
drop table if exists public.conta_erp10_libro_cola;
alter table public.conta_erp10_salida_empresa drop column if exists libro_sola;
