-- supabase/vuelta-atras/20261225T1710_sbek8j_banco_anny_4t.down.sql
-- Vuelta atrás de la 20261225T1710: la revisión, las comisiones y la marca de pagado de esos movimientos, como las guardó el respaldo.
-- Un movimiento que después haya tocado una persona se deja como está. Los libros no los tocó la 1710: no hay nada que quitar de ellos.
do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; r record;
begin
  if to_regclass('public.conta_respaldo_sbek8j_banco') is null then return; end if;
  for r in select x.* from public.conta_respaldo_sbek8j_banco x
            where x.paso <> 'comision'
              and not exists (select 1 from public.conta_banco_revision v where v.movement_id = x.movement_id and (v.quien is not null or v.cuando > x.at + interval '1 minute'))
              and not exists (select 1 from public.conta_banco_comision c where c.movement_id = x.movement_id and (c.estado in ('aprobado', 'apartado') or c.quien is not null)) loop
    delete from public.conta_banco_comision where movement_id = r.movement_id and company_id = v_e and estado in ('por_aprobar', 'en_factura');
    delete from public.conta_banco_revision where movement_id = r.movement_id and company_id = v_e;
    if r.revision is not null then insert into public.conta_banco_revision select * from jsonb_populate_record(null::public.conta_banco_revision, r.revision); end if;
    if r.pago is not null then
      update public.conta_estimacion_grupo g set cobro_fecha = (r.pago ->> 'cobro_fecha')::date, cobro_medio = r.pago ->> 'cobro_medio',
             cobro_importe = (r.pago ->> 'cobro_importe')::numeric, cobro_datos = r.pago ->> 'cobro_datos'
       where g.id = (r.pago ->> 'id')::uuid and g.company_id = v_e and g.cobro_fecha is null;
    end if;
  end loop;
  update public.conta_banco_comision c set estado = x.comision ->> 'estado', factura_id = (x.comision ->> 'factura_id')::uuid
    from public.conta_respaldo_sbek8j_banco x where x.paso = 'comision' and c.movement_id = x.movement_id and c.company_id = v_e and c.estado in ('por_aprobar', 'en_factura');
end $$;
drop table if exists public.conta_respaldo_sbek8j_banco;
