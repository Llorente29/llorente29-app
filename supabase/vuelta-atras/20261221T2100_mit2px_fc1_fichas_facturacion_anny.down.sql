-- supabase/vuelta-atras/20261221T2100_mit2px_fc1_fichas_facturacion_anny.down.sql
--
-- Vuelta atrás de la 2100 (FC1): cada dato que rellenó vuelve a estar vacío, solo si sigue con el valor que puso (si alguien
-- lo ha cambiado después, manda lo suyo). La fila de customer_fiscal que creó se quita si no queda nada en ella. Fuera lo
-- apuntado de su lote y, después, la tabla de respaldo.
create temp table _fc1_n on commit drop as
select c.party_id, c.campo, c.valor_nuevo from public.conta_cliente_dato_cambio c join public.conta_respaldo_fc1_ficha r on r.party_id = c.party_id and r.lote = c.lote;

update public.customer_fiscal f
   set legal_name = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'nombre' and n.valor_nuevo = f.legal_name) then null else f.legal_name end,
       entity_kind = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'tipo' and n.valor_nuevo = f.entity_kind) then null else f.entity_kind end,
       fiscal_street = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'calle' and n.valor_nuevo = f.fiscal_street) then null else f.fiscal_street end,
       fiscal_postal_code = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'cp' and n.valor_nuevo = f.fiscal_postal_code) then null else f.fiscal_postal_code end,
       fiscal_city = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'ciudad' and n.valor_nuevo = f.fiscal_city) then null else f.fiscal_city end,
       fiscal_province = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'provincia' and n.valor_nuevo = f.fiscal_province) then null else f.fiscal_province end,
       email = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'correo' and n.valor_nuevo = f.email) then null else f.email end,
       phone = case when exists (select 1 from _fc1_n n where n.party_id = f.party_id and n.campo = 'telefono' and n.valor_nuevo = f.phone) then null else f.phone end,
       tax_id_type = case when exists (select 1 from _fc1_n n join public.party p on p.id = n.party_id where n.party_id = f.party_id and n.campo = 'nif' and n.valor_nuevo = p.tax_id) then r.tax_id_type else f.tax_id_type end,
       updated_at = now()
  from public.conta_respaldo_fc1_ficha r where f.party_id = r.party_id;

update public.party p set tax_id = null, updated_at = now() from _fc1_n n where n.party_id = p.id and n.campo = 'nif' and n.valor_nuevo = p.tax_id;

delete from public.customer_fiscal f using public.conta_respaldo_fc1_ficha r
 where f.party_id = r.party_id and not r.habia_fila
   and num_nonnulls(f.legal_name, f.entity_kind, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, f.phone, f.notes, f.iban, f.trade_name, f.payment_method, f.withholding_rate_id, f.website, f.sepa_mandate_ref) = 0;

delete from public.conta_cliente_dato_cambio c using public.conta_respaldo_fc1_ficha r where c.party_id = r.party_id and c.lote = r.lote;

drop table if exists public.conta_respaldo_fc1_ficha;
