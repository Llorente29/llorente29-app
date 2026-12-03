-- supabase/vuelta-atras/20261202T1615_a12_anny_direccion_cegid.down.sql
--
-- Vuelta atrás de la 1615 (A12): cada ficha con la dirección que tenía. Cada parte vuelve a lo de antes solo si sigue con
-- el valor que puso la 1615 (si alguien la ha cambiado después, manda lo suyo). La fila de customer_fiscal que creó la 1615
-- se quita si sigue sin nada más que lo de la 1615. Fuera los cambios apuntados de su lote y, después, la tabla de respaldo.

create temp table _a12_nuevo on commit drop as
select c.party_id, c.campo, c.valor_nuevo
  from public.conta_cliente_dato_cambio c join public.conta_respaldo_a12_direccion r on r.party_id = c.party_id and r.lote = c.lote
 where c.hecho_por_nombre = 'Julio (02/12, A12)';

update public.customer_fiscal f set
  fiscal_street = case when exists (select 1 from _a12_nuevo n where n.party_id = f.party_id and n.campo = 'calle' and n.valor_nuevo is not distinct from f.fiscal_street) then r.fiscal_street else f.fiscal_street end,
  fiscal_postal_code = case when exists (select 1 from _a12_nuevo n where n.party_id = f.party_id and n.campo = 'cp' and n.valor_nuevo is not distinct from f.fiscal_postal_code) then r.fiscal_postal_code else f.fiscal_postal_code end,
  fiscal_city = case when exists (select 1 from _a12_nuevo n where n.party_id = f.party_id and n.campo = 'ciudad' and n.valor_nuevo is not distinct from f.fiscal_city) then r.fiscal_city else f.fiscal_city end,
  fiscal_province = case when exists (select 1 from _a12_nuevo n where n.party_id = f.party_id and n.campo = 'provincia' and n.valor_nuevo is not distinct from f.fiscal_province) then r.fiscal_province else f.fiscal_province end,
  ciudad_confirmada_at = case when f.ciudad_confirmada_por = 'Julio (02/12, A12)' then r.ciudad_confirmada_at else f.ciudad_confirmada_at end,
  ciudad_confirmada_por = case when f.ciudad_confirmada_por = 'Julio (02/12, A12)' then r.ciudad_confirmada_por else f.ciudad_confirmada_por end,
  updated_at = now()
  from public.conta_respaldo_a12_direccion r
 where f.party_id = r.party_id;

delete from public.customer_fiscal f using public.conta_respaldo_a12_direccion r
 where f.party_id = r.party_id and not r.habia_fila
   and f.fiscal_street is null and f.fiscal_postal_code is null and f.fiscal_city is null and f.fiscal_province is null
   and f.legal_name is null and f.email is null and f.phone is null and f.notes is null;

delete from public.conta_cliente_dato_cambio c using public.conta_respaldo_a12_direccion r
 where c.party_id = r.party_id and c.lote = r.lote and c.hecho_por_nombre = 'Julio (02/12, A12)';

drop table if exists public.conta_respaldo_a12_direccion;
