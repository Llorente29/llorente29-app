-- X36 · vuelta atrás de 20261129T1955: el freno y su recuento desde su respaldo (los del X33), y fuera lo nuevo: las
-- funciones del plan, preparar, la relación, el cuadre y lo del mes, la tabla de los asientos de cobro y los dos ajustes.
-- Los asientos de cobro ya preparados y los cobros ya apuntados en sus facturas se quedan (son asientos y cobros de
-- verdad, y se anulan o se quitan a mano si hace falta): por eso la tabla solo se quita si no tiene ninguna fila.
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261129T1955_x36_sumied_a_erp10');
select public._restaurar_funcion('public.conta_erp10_facturas_fuera_del_mes(uuid,date)', '20261129T1955_x36_sumied_a_erp10');
drop function if exists public.conta_x36_del_mes(uuid, date);
drop function if exists public._conta_x36_cuadra(uuid, date);
drop function if exists public._conta_x36_lo_del_mes(uuid, date);
drop function if exists public._conta_x36_relacion(uuid, date);
drop function if exists public.conta_x36_cobros_preparar(uuid, date, text);
drop function if exists public._conta_x36_cobros_plan(uuid, date);
drop function if exists public._conta_x36_cuenta_cliente(uuid, uuid);
do $$ begin
  if to_regclass('public.conta_erp10_cobro_asiento') is not null then
    if exists (select 1 from public.conta_erp10_cobro_asiento) then
      raise exception 'X36 · vuelta atrás: conta_erp10_cobro_asiento tiene asientos de cobro preparados. No se borra: míralos antes.';
    end if;
    drop table public.conta_erp10_cobro_asiento;
  end if;
end $$;
alter table public.conta_gestoria_ajustes drop column if exists cuenta_pendiente_aplicar;
alter table public.conta_gestoria_ajustes drop column if exists cuenta_tpv;
