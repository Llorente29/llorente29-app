-- supabase/migrations/20261205T0940_k13r_eje_plataforma.sql
-- cambia: public.conta_eje_analitico · prueba: supabase/staging/sql/20261205_k13r_recibida_calcada_prueba.sql
--
-- K13r · La plataforma, eje de la analítica como el local y la marca (Julio, 05/12: «Local, Marca y Plataforma aparecen
-- en Contrapartida/s solo cuando la empresa los tiene encendidos, y vienen apagados»; se encienden en Definiciones ›
-- Analítica, el sitio de ERP10 en Definiciones › Parámetros).
--
-- Solo AMPLÍA la regla de lo que admite conta_eje_analitico.eje: de ('local', 'marca') a ('local', 'marca', 'plataforma').
-- No escribe ninguna fila: sin fila, el eje está apagado (S01), así que la plataforma sale apagada en todas las empresas.
-- La plataforma de cada línea de gasto sigue guardándose donde hoy (supplier_invoice_expense_dato.channel_id, K11a).
-- La regla de antes se quita y la nueva, con el mismo nombre, se pone en la misma orden (y la misma transacción).
-- Nada en el camino del pedido: ningún pedido lee ni escribe los ejes de la contabilidad.
-- Vuelta atrás: supabase/vuelta-atras/20261205T0940_k13r_eje_plataforma.down.sql

alter table public.conta_eje_analitico drop constraint if exists conta_eje_analitico_eje_check,
  add constraint conta_eje_analitico_eje_check check (eje in ('local', 'marca', 'plataforma'));
comment on table public.conta_eje_analitico is
  'S01 (17/10): los ejes de analítica de cada empresa (local → journal_line.location_id, marca → journal_line.brand_id; K13r, 05/12: plataforma → la plataforma de cada línea de gasto de la recibida). Sin fila = apagado: ni se pide ni se enseña, pero lo guardado se queda.';
