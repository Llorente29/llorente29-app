-- supabase/vuelta-atras/20261210T2329_k14f_paga_facturas_columna.down.sql
--
-- K14f · Vuelta atrás de la 20261210T2329: fuera la columna paga_facturas. Va después de deshacer la 2331 y la 2330. Con
-- el front y las funciones nuevas ya publicados, «Facturar el mes» PARA al no poder leerla (mejor que facturar dos veces).
alter table public.conta_banco_cobro drop column if exists paga_facturas;
