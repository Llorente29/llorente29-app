-- supabase/vuelta-atras/20261212T0100_a32_varias_facturas_del_mes.down.sql
--
-- A32 · Vuelta atrás de la 0100: la clave de antes (empresa, mes, serie, cliente) y la factura única. Solo si ningún cliente
-- tiene ya dos facturas del mismo mes y serie: si las tiene, PARA y lo dice (las facturas emitidas no se borran nunca; volver
-- atrás entonces es otra decisión).

set local lock_timeout = '3s';

do $$
declare v_n int;
begin
  select count(*) into v_n from (select 1 from public.conta_factura_sumied_emitida group by company_id, mes, serie, cliente having count(*) > 1) x;
  if v_n > 0 then
    raise exception 'A32 · No se vuelve atrás la clave: % clientes ya tienen dos facturas del mismo mes y serie. Las facturas emitidas no se borran.', v_n
      using errcode = '23505';
  end if;
end $$;

drop index if exists public.conta_factura_sumied_emitida_cliente;
alter table public.conta_factura_sumied_emitida drop constraint conta_factura_sumied_emitida_pkey;
alter table public.conta_factura_sumied_emitida add constraint conta_factura_sumied_emitida_pkey primary key (company_id, mes, serie, cliente);
alter table public.conta_factura_sumied_emitida add constraint conta_factura_sumied_emitida_invoice_id_key unique (invoice_id);

comment on table public.conta_factura_sumied_emitida is
  'R23 · La factura de Sumied que salió de cada cliente, serie y mes de la revisión de QBO (y si fue la de prueba). La lista de QBO lee de aquí su número y su fecha. Solo la escribe conta_qbo_emitir.';
