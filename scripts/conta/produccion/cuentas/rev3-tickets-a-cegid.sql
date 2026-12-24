-- scripts/conta/produccion/cuentas/rev3-tickets-a-cegid.sql
--
-- REV3 · los tickets a Cegid, con la llave apagada · LO QUE CUENTA LA TANDA (20261225T0300), antes y después. SOLO LEE. Las cinco, iguales: la tanda no sube nada.
--   1. Recibidas guardadas en los libros cuyo IVA va al gasto (los tickets que subirían con la llave encendida).
--   2. De esas, unidas a Cegid.
--   3. De esas, en la cola de salida: 0. Si no, la llave estaría encendida.
--   4. De esas, con el aviso de que no suben solas.
--   5. Gestorías con la llave encendida: 0.
with t as materialized (
  select v.id, v.company_id from public.supplier_invoice v join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = v.id
   where v.discarded_at is null and v.vat_non_deductible and g.cambiado_en < timestamptz '2026-12-24 16:00:00+00' and public._conta_iva_al_gasto(v.id) is not null
)
select clave, valor from (
  -- quieta: corte fijo por la hora en que se guardaron
  select 1 o, 'Tickets en los libros con su IVA al gasto' clave, (select count(*) from t)::text valor
  union all
  -- quieta: corte fijo; con la llave apagada no sube ninguno
  select 2, 'De esos, unidos a Cegid', (select count(*) from t where exists (select 1 from public.conta_erp10_vinculo w where w.doc_id = t.id and w.company_id = t.company_id and w.clase = 'recibida'))::text
  union all
  -- quieta: corte fijo; con la llave apagada no sale ninguno
  select 3, 'De esos, en la cola de salida', (select count(*) from public.conta_erp10_recibidas_pendientes(50) p join t on t.id = p.invoice_id)::text
  union all
  -- quieta: corte fijo por la hora en que se guardaron
  select 4, 'De esos, con el aviso de que no suben solos', (select count(*) from public._conta_erp10_gastos_sin_entrar('0 hours') q join t on t.id = q.doc_id where q.porque like 'su IVA va al gasto y no sube sola%')::text
  union all
  -- quieta: la llave, una por gestoría; solo la cambia una tanda
  select 5, 'Gestorías con la llave encendida', (select count(*) from public.conta_erp10_traida_libros_cuenta c where (to_jsonb(c) ->> 'iva_gasto_sube_en') is not null)::text
) x order by o;
