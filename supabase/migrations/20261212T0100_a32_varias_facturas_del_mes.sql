-- supabase/migrations/20261212T0100_a32_varias_facturas_del_mes.sql
--
-- A32 · El emisor de diciembre (Julio, 06/12) · 1 de 2: LA CLAVE DE LAS FACTURAS EMITIDAS DE «FACTURAR EL MES».
-- Decisión de Julio: si un cliente ya facturado en diciembre paga algo más ese mes, lleva OTRA factura de diciembre al cobrarse.
-- Hasta hoy, conta_factura_sumied_emitida tenía como clave (empresa, mes, serie, cliente): una sola factura por cliente, serie y
-- mes, y la base no dejaba apuntar la segunda. Desde esta tanda:
--   · la clave es la factura (invoice_id), que ya era única: cada fila es una factura emitida, y un cliente puede tener varias
--     del mismo mes y serie;
--   · un índice (empresa, mes, serie, cliente), sin ser único, para lo que busca por cliente (el envío, la salida a ERP10…);
--   · lo que la base sigue impidiendo, igual que antes: un cobro en dos facturas (conta_gc_cobro_factura, clave (empresa,
--     cobro), no cambia) y una factura apuntada dos veces (la clave nueva).
-- No cambia ninguna fila: las 272 de noviembre siguen igual (una por cliente, serie y mes). Que noviembre siga con una factura
-- por cliente lo dice conta_qbo_emitir (la 0110), no la clave.
-- Tabla pequeña (272 filas el 06/12): el índice nuevo se construye al momento. Candado corto: si no lo coge en 3 s, para.
--
-- cambia: public.conta_factura_sumied_emitida · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261212T0100_a32_varias_facturas_del_mes.down.sql (solo si ningún cliente tiene aún dos
-- facturas del mismo mes y serie: si las tiene, para y lo dice; no se borra ninguna factura).

set local lock_timeout = '3s';

alter table public.conta_factura_sumied_emitida drop constraint conta_factura_sumied_emitida_pkey;
alter table public.conta_factura_sumied_emitida drop constraint conta_factura_sumied_emitida_invoice_id_key;
alter table public.conta_factura_sumied_emitida add constraint conta_factura_sumied_emitida_pkey primary key (invoice_id);
create index conta_factura_sumied_emitida_cliente on public.conta_factura_sumied_emitida (company_id, mes, serie, cliente);

comment on table public.conta_factura_sumied_emitida is
  'R23 · Cada factura emitida por Sumied desde «Facturar el mes» (QBO y la autónoma): su mes, serie y cliente, y lo que pinta su PDF. A32 (06/12): la clave es la factura; desde diciembre de 2026 un cliente puede tener varias del mismo mes y serie (una por emisión de «Emitir lo nuevo»). Un cobro nunca está en dos (conta_gc_cobro_factura).';
