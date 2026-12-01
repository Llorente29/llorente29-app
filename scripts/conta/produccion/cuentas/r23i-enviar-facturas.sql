-- scripts/conta/produccion/cuentas/r23i-enviar-facturas.sql
--
-- R23i · Enviar las facturas (20261130T2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11). Al
-- aplicarse no cambia ningún dato: añade dos tablas (vacías) y funciones. Corte fijo (W06): antes del 30/11/2026 a las
-- 20:00 de Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas y cuántas tienen ya fecha de envío: no cambia al aplicar.
--   2. Empresas con el envío encendido y envíos apuntados: 0 antes y 0 después (aplicar no enciende nada).
--   3. R23s · Empresas con el Gmail conectado: 0 antes y 0 después (conectar lo hace una persona, con Google).
select clave, valor from (
  select 'cuenta ' || i.account_id || ' · facturas de venta emitidas · con fecha de envío' clave,
         count(*)::text || ' · ' || count(*) filter (where i.sent_at is not null)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-30 20:00:00+01'
   group by i.account_id
  union all
  select 'envío de facturas · empresas encendidas · envíos apuntados',
         -- quieta: las dos tablas las crea esta tanda, vacías y con el interruptor apagado en todas las empresas; sin
         -- encender (un administrador, a mano) nadie puede escribir en ellas, así que no crecen a mitad del ensayo.
         case when to_regclass('public.conta_envio_facturas_ajuste') is null then '0 · 0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_envio_facturas_ajuste where encendido', false, true, '')))[1]::text
                   || ' · ' || (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_factura_envio', false, true, '')))[1]::text end
  union all
  select 'envío de facturas · empresas con el Gmail conectado',
         case when to_regclass('public.conta_envio_gmail') is null then '0'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_envio_gmail where estado <> ''sin_conectar''', false, true, '')))[1]::text end
) x order by clave;
