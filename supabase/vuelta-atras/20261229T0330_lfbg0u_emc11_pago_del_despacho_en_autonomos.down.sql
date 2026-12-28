-- supabase/vuelta-atras/20261229T0330_lfbg0u_emc11_pago_del_despacho_en_autonomos.down.sql
-- EMC11 · vuelta atrás: se quitan los pagos que puso este pase y siguen como él los dejó (los que cambió una persona se quedan), y fuera el cron, las tres funciones y la tabla.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-pagos') then perform cron.unschedule('conta-del-despacho-pagos'); end if;
  end if;
end $$;
do $$ begin
  if to_regclass('public.conta_emitida_a_cliente_pago') is not null then
    update public.conta_estimacion_grupo g set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null
      from public.conta_emitida_a_cliente_pago p
     where p.estado = 'puesto' and g.documento = 'recibida' and g.documento_id = p.recibida_id
       and g.cobro_fecha = p.fecha and g.cobro_importe = p.importe and g.cobro_datos = p.datos and g.cobro_medio is not distinct from p.medio;
  end if;
end $$;
drop function if exists public.conta_del_despacho_pagos_poner(integer);
drop function if exists public._conta_del_despacho_pago_abierto(uuid, date);
drop function if exists public._conta_emitida_como_se_cobro(uuid);
drop table if exists public.conta_emitida_a_cliente_pago;
