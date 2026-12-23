-- EMC1 · vuelta atrás: quita el cron, las funciones y las tablas. Solo si no ha pasado ninguna factura (con filas, las recibidas se quedarían sin
-- su origen: entonces se descartan antes en Compras).
do $$ begin
  if exists (select 1 from public.conta_emitida_a_cliente where estado in ('nueva', 'pdf_puesto')) then raise exception 'EMC1: ya hay facturas pasadas; no se quita.'; end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-emitidas-a-clientes') then perform cron.unschedule('conta-emitidas-a-clientes'); end if;
  end if;
end $$;
drop function public.conta_emitidas_a_clientes_despertar();
drop function public.conta_emitida_a_cliente_apuntar(uuid, uuid, text, integer, text);
drop function public.conta_emitidas_a_clientes_pendientes(integer);
drop function public._conta_numero_final(text);
drop table public.conta_emitida_a_cliente;
drop table public.conta_emisor_a_clientes;
