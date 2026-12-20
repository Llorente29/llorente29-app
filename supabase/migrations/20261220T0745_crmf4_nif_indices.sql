-- supabase/migrations/20261220T0745_crmf4_nif_indices.sql
--
-- Ficha v4 con datos reales (revisión 2, 20/12) · Un índice de expresión para el NIF normalizado en las dos copias de DiezREC,
-- para que casar un NIF (conta_cegid_facturas_por_nif y conta_cegid_clientes_por_nif de la 2330, y la medida 5 de
-- scripts/conta/despacho/ficha/medir_ficha.sql) no recorra la tabla entera.
--
-- SOLO AÑADE: dos índices nuevos (create index if not exists), sin tocar filas, tablas ni funciones. Nada en el camino del
-- pedido. Va DESPUÉS de la 2330 (usa conta_nif_normal). Se puede pasar dos veces.
--
-- La expresión es conta_nif_normal(nif): al crear el índice, PostgreSQL la despliega (es SQL inmutable) y guarda
-- nullif(upper(regexp_replace(coalesce(nif, ''), '[^A-Za-z0-9]', '', 'g')), ''), la misma que leen las dos funciones y la
-- medición. Un índice sobre upper(regexp_replace(nif, …)) a secas no lo usaría ninguna de las tres (sin coalesce ni nullif
-- no casa la expresión). Con account_id delante: todas filtran por la cuenta antes (regla 9).
--
-- Medido en local (base-local.sh, 200 000 facturas y 20 000 fichas inventadas), explain analyze antes y después: ver el
-- LEEME de scripts/conta/despacho/ficha.
-- Vuelta atrás: supabase/vuelta-atras/20261220T0745_crmf4_nif_indices.down.sql

create index if not exists conta_cegid_factura_nif_normal_idx
  on public.conta_cegid_factura (account_id, public.conta_nif_normal(nif));
create index if not exists conta_cegid_cliente_nif_normal_idx
  on public.conta_cegid_cliente (account_id, public.conta_nif_normal(nif));
