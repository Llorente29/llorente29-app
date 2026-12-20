-- scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- INDCR · Contraste de la cuota de los indicadores (desde conta_linea, IND-C1) con lo facturado (19/12/2026). SOLO LECTURA: todo va dentro de
-- «begin transaction read only … rollback». No saca nombres, NIF ni conceptos: solo meses, recuentos y sumas. Se lanza
-- por cuenta (regla 9), DESPUÉS del real de la 1930 (20261219T1930_indcr_cuota_real), con un usuario que pueda ejecutar
-- las funciones internas (las del panel no se dan a `authenticated`):
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/indicadores/contraste_cuota.sql
--
-- 1 · Por mes, con la definición nueva (_conta_desp_ind_facturado): cuota, clientes con cuota, no recurrente, ingresos
--     de DiezREC y de Sumied (sin IVA), qué parte de lo facturado casa con algún concepto fijo (€ y %) y qué parte no,
--     altas y bajas frente al mes anterior, y los clientes facturados sin cuota en Sumied con su importe.
-- 2 · Las cuotas de Sumied (conta_linea) vivas en noviembre: cuántas, cuántas con suscripción de GoCardless y de cuántas fichas.
-- 3 · Por mes, lo facturado leído directamente de las tablas: DiezREC (conta_cegid_factura) y lo emitido desde Sumied
--     (conta_factura_sumied_emitida + customer_invoice, 'emitida' y sin la de prueba); «doble», las líneas de DiezREC que
--     ya emitió Sumied (su concepto está entre las retiradas de ese cliente, serie y mes, y hay factura de Sumied), que la
--     1 no cuenta; y la diferencia con la 1.
-- 4 · El mes de transición (de octubre a diciembre de 2026): el día de las facturas de DiezREC (del 15 al 31: el mes de
--     su fecha es el de la cuota, como e.mes en Sumied), los clientes con factura de las DOS fuentes en el mismo mes y los
--     que tenían cuota el mes anterior y no tienen NADA facturado en el mes (ni doble ni vacío).
-- 5 · El veredicto de noviembre de 2026.
--
-- CUÁNDO SE QUITA EL AVISO «En pruebas con datos reales» (Julio y la revisión del #1401, 19/12): cuando las dos cosas
-- se cumplen en 2026-11 (la sección 5 dice SÍ):
--   a) la cuota de noviembre cuadra con lo emitido AL CÉNTIMO: dif_sumied = 0,00 y dif_diezrec = 0,00 (sección 3);
--   b) lo facturado a clientes SIN cuota en Sumied es menos del 2 % de los ingresos del mes (pct_sin_cuota);
--   c) la cuota de noviembre según la función cuadra, ±2 %, con la esperada: lo que cobra GoCardless (líneas de cuota con
--      suscripción de GoCardless, base sin IVA) de los clientes con factura en noviembre.
-- Los extras y trámites de clientes con cuota no cuentan para el umbral: pct_sin_casar (sección 1) es solo informativo.
-- El cuerpo va en contraste_cuota_cuerpo.sql (sin transacción), para que la prueba de staging lo pueda incluir con sus
-- datos inventados (supabase/staging/sql/20261219_indcr_cuota_real_prueba.sql, sección 6).
\set ON_ERROR_STOP on
begin transaction read only;
\ir contraste_cuota_cuerpo.sql
rollback;
