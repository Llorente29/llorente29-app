-- supabase/migrations/20261221T1610_pia2x2_uc1_lectura_union_clientes.sql
--
-- UC1 · Que conta_lectura pueda LEER las tres tablas de la unión de clientes del CRM y de Sumied (Julio, 21/12: «todo lo
-- que esté como cliente en Sumied tiene que estar en el CRM y al revés»). Las lee la medición de solo lectura
-- (medir-union-clientes-conta.yml, #1493), que el 21/12 a las 15:56 UTC paró al primer segundo: las tres son de diciembre
-- y ninguna migración le dio SELECT a conta_lectura (party y company ya las tenía, de la 0050 del C04r y de los agentes).
--
--   conta_despacho_empresa     las empresas del despacho y su puente a la ficha del CRM (party_id)
--   conta_crm_cliente_estado   los clientes del CRM
--   conta_crm_fuente           las fichas de Bitrix24 de cada cliente (la medición saca solo su número)
--
-- Solo SELECT, nada de escritura (la guarda 4, scripts/conta/produccion/guarda-lectura.sql, lo sigue exigiendo). Como la
-- 1218 del DM1: en staging no existe el rol conta_lectura, y entonces se dice y no se da nada. Ni tablas, ni columnas, ni
-- filas, ni funciones. Fuera del camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261221T1610_pia2x2_uc1_lectura_union_clientes.down.sql

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    raise notice 'UC1 1610: no existe el rol conta_lectura (normal en staging): no se da ningún permiso.';
    return;
  end if;
  foreach t in array array['conta_despacho_empresa', 'conta_crm_cliente_estado', 'conta_crm_fuente'] loop
    execute format('grant select on table public.%I to conta_lectura', t);
  end loop;
end $$;
