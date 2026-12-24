-- scripts/conta/produccion/cuentas/emc8-emc9-del-despacho-a-sus-clientes.sql
--
-- EMC8 y EMC9 · las facturas del despacho en los libros de sus clientes · LO QUE CUENTA LA TANDA (1100 y 1105), antes y después. SOLO LEE.
--   1. Facturas del despacho por revisar en su cliente que Sumied no guarda sola porque se parecen a otra (medido 24/12: 56 → 14, las que ya se ven en su Cegid).
--   2. Las mismas, que la regla da por seguras (sube lo que baja la 1).
--   3. Facturas del despacho pendientes de pasar a una empresa que lleva sus libros en otra cuenta (0 → las del grupo Piripiri y Foodint).
--   4. Facturas en los gastos de los clientes enlazadas a dos emitidas, o emitidas enlazadas a dos (0 siempre).
with por as materialized (
  select v.id, public._conta_estimacion_recibida_segura(v.id) r
    from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id
   where e.creado_en < timestamptz '2026-12-24 09:30:00+00' and v.status in ('en_revision', 'aprobada') and v.discarded_at is null
     and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
)
select clave, valor from (
  -- quieta: corte fijo por el día en que se enlazaron
  select 1 o, 'Del despacho, paradas por parecerse a otra' clave, (select count(*) from por where r ->> 'motivo' like 'Se parece%')::text valor
  union all
  -- quieta: corte fijo por el día en que se enlazaron
  select 2, 'Del despacho, seguras para guardarse solas', (select count(*) from por where (r ->> 'segura')::boolean)::text
  union all
  -- quieta: las de otra cuenta solo salen de la lista al pasar, y no pasan hasta aplicar
  select 3, 'Del despacho, por pasar a empresas de otra cuenta', (select count(*) from public.conta_emitidas_a_clientes_pendientes(50) p join public.customer_invoice i on i.id = p.emitida_id where p.account_id <> i.account_id)::text
  union all
  -- quieta: no puede haber ninguna
  select 4, 'Recibidas enlazadas a más de una emitida', (select count(*) from (select recibida_id from public.conta_emitida_a_cliente where recibida_id is not null and estado in ('nueva', 'pdf_puesto', 'ya_estaba') group by 1 having count(*) > 1) x)::text
) x order by o;
