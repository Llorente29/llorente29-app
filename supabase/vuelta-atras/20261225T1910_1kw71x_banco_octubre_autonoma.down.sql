-- supabase/vuelta-atras/20261225T1910_1kw71x_banco_octubre_autonoma.down.sql
-- Vuelta atrás de la 20261225T1910: esos movimientos vuelven a estar sin revisar, sin sus comisiones, y las dos recibidas sin la marca de pagado.
-- Un movimiento que después haya tocado una persona se deja como está. Los libros no los tocó la 1910: no hay nada que quitar de ellos.
do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; r record;
begin
  if to_regclass('public.conta_respaldo_1kw71x_banco') is null then return; end if;
  for r in select x.* from public.conta_respaldo_1kw71x_banco x
            where not exists (select 1 from public.conta_banco_revision v where v.movement_id = x.movement_id and (v.quien is not null or v.cuando > x.at + interval '1 minute'))
              and not exists (select 1 from public.conta_banco_comision c where c.movement_id = x.movement_id and (c.estado in ('aprobado', 'apartado') or c.quien is not null)) loop
    delete from public.conta_banco_comision where movement_id = r.movement_id and company_id = v_e and estado in ('por_aprobar', 'en_factura');
    if r.pago is not null and exists (select 1 from public.conta_banco_revision where movement_id = r.movement_id and company_id = v_e and cobro_puesto) then
      update public.conta_estimacion_grupo g set cobro_fecha = (r.pago ->> 'cobro_fecha')::date, cobro_medio = r.pago ->> 'cobro_medio',
             cobro_importe = (r.pago ->> 'cobro_importe')::numeric, cobro_datos = r.pago ->> 'cobro_datos'
       where g.id = (r.pago ->> 'id')::uuid and g.company_id = v_e;
    end if;
    delete from public.conta_banco_revision where movement_id = r.movement_id and company_id = v_e;
  end loop;
end $$;
drop table if exists public.conta_respaldo_1kw71x_banco;
