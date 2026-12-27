-- scripts/conta/produccion/cuentas/recnov-qbo-1qnhb9.sql
--
-- QBO · recibos repetidos de noviembre · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
with r as (
  -- quieta: los recibos de QBO solo los escribe la igualada (lectura diaria de GoCardless y banco); noviembre ya no lo toca
  select * from public.conta_recibo_control where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
), n as (
  select * from r where mes = '2026-11' and estado <> 'anulado'
), d as (
  select x ->> 'id' as k from n cross join lateral jsonb_array_elements(n.lineas) x group by 1 having count(distinct n.id) > 1
)
select clave, valor from (
  select 1 as o, 'recibos de noviembre sin anular' as clave, count(*)::text as valor from n
  union all select 2, 'cobrado en noviembre', (coalesce(sum(cobrado_cent), 0) / 100.0)::numeric(14,2)::text from n
  union all select 3, 'en curso en noviembre', (coalesce(sum(mandado_cent), 0) / 100.0)::numeric(14,2)::text from n
  union all select 4, 'devuelto en noviembre', (coalesce(sum(devuelto_cent), 0) / 100.0)::numeric(14,2)::text from n
  union all select 5, 'cuotas en dos recibos', count(*)::text from d
  union all select 6, 'recibos de otros meses, cobrado', (coalesce(sum(cobrado_cent), 0) / 100.0)::numeric(14,2)::text from r where mes <> '2026-11'
  union all select 7, 'facturas de QBO anteriores al 27/12', count(*)::text || ' · ' || coalesce(sum(total), 0)::numeric(14,2)::text
      from public.customer_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and created_at < '2026-12-27'
  -- quieta: el reparto de cobros del banco solo crece al casar un movimiento; de madrugada no lo hace nadie
  union all select 8, 'cobros del banco repartidos', count(*)::text || ' · ' || coalesce(sum(importe), 0)::numeric(14,2)::text
      from public.conta_banco_cobro_recibo where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
) z order by o;
