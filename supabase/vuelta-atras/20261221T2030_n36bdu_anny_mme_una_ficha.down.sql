-- supabase/vuelta-atras/20261221T2030_n36bdu_anny_mme_una_ficha.down.sql
--
-- Vuelta atrás de la 2030: deshace la junta (_conta_cliente_juntar_deshacer, todo como estaba) y vuelve a poner el control
-- anulado de diciembre, del respaldo. Va ANTES que la vuelta atrás de la 2015, que borra el respaldo.
-- sin prueba con datos: staging no tiene a Anny (la tanda sale sin tocar nada); se ensayó en producción en una transacción revertida.
set local lock_timeout = '20s';
do $$
declare r record;
begin
  if to_regclass('public.conta_qf3_respaldo') is null then return; end if;
  for r in select clave from public.conta_qf3_respaldo where tabla = 'conta_cliente_union' loop
    perform public._conta_cliente_juntar_deshacer(r.clave, 'Tanda QF3 · vuelta atrás');
  end loop;
  insert into public.conta_recibo_control
  select (jsonb_populate_record(null::public.conta_recibo_control, x.fila)).* from public.conta_qf3_respaldo x
   where x.tabla = 'conta_recibo_control' and not exists (select 1 from public.conta_recibo_control c where c.id = x.clave);
  delete from public.conta_qf3_respaldo where tabla in ('conta_cliente_union', 'conta_recibo_control');
end $$;
