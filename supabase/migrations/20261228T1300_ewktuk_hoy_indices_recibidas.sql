-- supabase/migrations/20261228T1300_ewktuk_hoy_indices_recibidas.sql
--
-- TIEMPOS (28/12) · «Hoy» del despacho: conta_hoy_empresas daba 4 + 4 errores 500 a los 8 s (peor 8,2 s). Medido en producción (pg_stat_statements): 1.557 llamadas,
-- media 2,8 s, máxima 7,9 s, ~385.000 bloques leídos por llamada (20 empresas cada una). Causa: por cada empresa, conta_documentos_recibidos lee de
-- supplier_invoice «las de la empresa O las sin sociedad» (company_id = X or company_id is null). El único índice por empresa de esa tabla es PARCIAL
-- (supplier_invoice_empresa, solo company_id no nulo), así que Postgres no puede usarlo con ese OR y recorre las ~48.000 facturas de la cuenta entera para
-- quedarse con las de UNA empresa (~65 ms por empresa, medido con EXPLAIN ANALYZE; 22.358 filas leídas para devolver 0).
--
-- Arreglo: el índice que falta para el otro brazo del OR (las sin sociedad: hoy 1 fila de 49.836). Con él, Postgres combina los dos índices (BitmapOr) y lee solo
-- las filas de la empresa. Probado en una base local con la misma forma de datos: de recorrido completo (5,9 ms) a BitmapOr (0,2 ms).
-- El resultado de cada consulta es idéntico: un índice no cambia qué filas hay, solo cómo se encuentran.
--
-- cambia: nada (solo AÑADE un índice parcial, de una fila) · prueba: supabase/staging/sql/20261228_ewktuk_hoy_indices_recibidas_prueba.sql
-- No toca ningún dato ni ninguna función. Nada en el camino del pedido.

create index if not exists supplier_invoice_sin_sociedad on public.supplier_invoice (account_id) where company_id is null;
comment on index public.supplier_invoice_sin_sociedad is
  '28/12 · Las facturas recibidas aún sin sociedad. Con supplier_invoice_empresa permite el BitmapOr de «company_id = X or company_id is null» (conta_documentos_recibidos, conta_hoy_empresas).';
