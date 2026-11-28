-- supabase/vuelta-atras/20261128T1756_r23_facturar_con_sumied.down.sql
-- R23 · PR 1 · Quita el interruptor «Facturar con Sumied» y sus funciones. Si alguna empresa lo tiene encendido, para: apagarlo
-- es decir que vuelve a facturar Cegid, y eso lo decide una persona, no una vuelta atrás. Las series y los contadores que puso
-- al encender se quedan: son la numeración de facturas que ya pueden estar emitidas.
do $$ begin
  if exists (select 1 from public.conta_gestoria_ajustes where factura_sumied_desde is not null) then
    raise exception 'R23: hay empresas con «Facturar con Sumied» encendido: apágalo antes en su ficha. No se deshace.';
  end if;
end $$;
drop function if exists public.conta_facturar_con_sumied(uuid, boolean, date, text);
drop function if exists public.conta_numeracion_sumied(uuid, int);
drop function if exists public._conta_cegid_ultimo(uuid, int, text);
alter table public.conta_gestoria_ajustes drop column if exists factura_sumied_por;
alter table public.conta_gestoria_ajustes drop column if exists factura_sumied_at;
alter table public.conta_gestoria_ajustes drop column if exists factura_sumied_desde;
