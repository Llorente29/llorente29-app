-- supabase/vuelta-atras/20261224T0505_yuvo75_emc7_pdf_de_las_traidas.down.sql
--
-- EMC7 · Quita el cron, devuelve las dos funciones que cambiaron y quita las nuevas y la cola. Los PDF ya guardados con su factura, y las compras que ya pasaron, se quedan.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-emitida-erp10-pdf') then perform cron.unschedule('conta-emitida-erp10-pdf'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', '20261224T0505_yuvo75_emc7_pdf_de_las_traidas');
select public._restaurar_funcion('public.conta_emitidas_a_clientes_pendientes(integer)', '20261224T0505_yuvo75_emc7_pdf_de_las_traidas');
drop function if exists public._conta_emitida_espera_a_cegid(uuid, uuid);
drop function if exists public.conta_emitida_erp10_pdf_despertar();
drop function if exists public.conta_emitida_erp10_pdf_apuntar(uuid, text, text, text, integer, text);
drop function if exists public.conta_emitida_erp10_pdf_reclamar(integer);
drop function if exists public._conta_emitida_erp10_pdf_faltan();
drop table if exists public.conta_emitida_erp10_pdf;
