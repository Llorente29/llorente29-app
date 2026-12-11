-- supabase/migrations/20261210T2329_k14f_paga_facturas_columna.sql
--
-- K14f (10/12) · SI EL COBRO YA TIENE FACTURA, PAGA ESA FACTURA · 1 de 3: la columna. AÑADE conta_banco_cobro.paga_facturas
-- (admite nulos): las facturas ya hechas que paga cada entrada del banco, en Sumied o en ERP10 («2026/1/2746»). La
-- escribe el motor de lo cobrado por el banco (K14, _shared/cobro/porBanco.ts) desde la 20261210T2330; la leen «Facturar
-- el mes» (para no volver a facturar ese cobro) y «Recibos y cobros» (para decir «Paga la factura …»).
-- Solo añade; se puede pasar dos veces. No cambia ninguna fila ni el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T2329_k14f_paga_facturas_columna.down.sql

alter table public.conta_banco_cobro add column if not exists paga_facturas text[];
comment on column public.conta_banco_cobro.paga_facturas is 'K14f · Las facturas ya hechas que paga esta entrada («2026/1/2746»), en Sumied o en ERP10. Con alguna, no hay cobro del mes (cobro = 0): no se vuelve a facturar, y sus recibos son solo los que cubre la factura. La escribe el motor.';
