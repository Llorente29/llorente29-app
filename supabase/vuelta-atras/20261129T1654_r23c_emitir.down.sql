-- supabase/vuelta-atras/20261129T1654_r23c_emitir.down.sql
-- R23 · PR 3 · Quita «Emitir» de QBO. Si Sumied ya ha emitido alguna factura de QBO, para: una factura emitida no se borra
-- (se corrige con una rectificativa, R24), y la tabla que dice de qué cliente, serie y mes salió cada una hace falta.
do $$ begin
  if exists (select 1 from public.conta_factura_sumied_emitida) then
    raise exception 'R23c: Sumied ya ha emitido facturas de QBO: una factura emitida no se borra (se corrige con una rectificativa). No se deshace.';
  end if;
end $$;
drop function if exists public.conta_qbo_emitir(uuid, text, text, jsonb, jsonb, boolean, text);
drop table if exists public.conta_factura_sumied_emitida;
drop function if exists public._conta_qbo_eur(bigint);
