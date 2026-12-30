-- supabase/vuelta-atras/20261230T1800_vvtwk1_ven2_ventas_en_papel.down.sql
--
-- VEN2 · Fuera la cola de ventas en papel. Lo que ya ha entrado en ERP10 y ha vuelto a los libros se queda: ERP10 no deja borrar por la conexión. El texto de sus ficheros de
-- Drive también se queda, porque sigue siendo verdad.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-venta-papel-vigilar') then perform cron.unschedule('conta-venta-papel-vigilar'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-venta-papel-despertar') then perform cron.unschedule('conta-venta-papel-despertar'); end if;
  end if;
end $$;
drop function if exists public.conta_venta_papel_despertar();
drop function if exists public.conta_venta_papel_pendientes(integer);
drop function if exists public.conta_venta_papel_vigilar();
drop function if exists public.conta_venta_papel_alta(uuid);
drop function if exists public._conta_venta_papel_mirada(uuid);
drop function if exists public.conta_venta_papel_reservar(uuid, timestamptz);
drop function if exists public.conta_venta_papel_marcar(uuid, text, text, integer, integer, boolean);
drop function if exists public._conta_venta_papel_pedir(uuid[], text, boolean);
drop table if exists public.conta_venta_papel;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
