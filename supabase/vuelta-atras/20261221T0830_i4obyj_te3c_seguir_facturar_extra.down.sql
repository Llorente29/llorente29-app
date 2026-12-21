-- Vuelta atrás de TE3c: quita las cinco funciones nuevas. Se niega si hay notas extra ya facturadas (sus facturas y asientos se quedan, sin quien los siga).
do $$ begin
  if exists (select 1 from public.conta_extra_nota where invoice_id is not null) then
    raise exception 'TE3c vuelta atrás: hay notas extra ya facturadas. No se quita el seguimiento.';
  end if;
end $$;
drop function if exists public.conta_envio_factura_extra_empezar(uuid);
drop function if exists public.conta_extra_nota_seguir(uuid);
drop function if exists public._conta_extra_nota_devolver(uuid);
drop function if exists public._conta_extra_nota_facturar(uuid);
drop function if exists public._conta_extra_nota_tarea_devuelta(uuid);
