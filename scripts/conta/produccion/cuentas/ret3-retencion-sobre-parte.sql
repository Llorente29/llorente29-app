-- scripts/conta/produccion/cuentas/ret3-retencion-sobre-parte.sql
--
-- RET3 · la retención sobre parte de la base · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
--   1. Compras llegadas del despacho cuya base de retención no da lo retenido: 4 antes, 0 después.
--   2. Lo retenido en las compras llegadas del despacho: igual. Solo cambia la base.
--   3. Paradas por una retención sin medir que se vuelven a intentar en la próxima hora: 0 antes, las que haya después (5 el 26/12).
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Compras del despacho con la base de su retención mal' clave, (select count(*) from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id join public.withholding_rate w on w.id = v.withholding_rate_id
     where v.created_at < timestamptz '2026-12-26 06:00:00+00' and coalesce(v.withholding_amount, 0) <> 0 and abs(abs(v.withholding_base) * w.rate / 100 - v.withholding_amount) > 0.02)::text valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'Retenido en las compras del despacho (céntimos)', (select coalesce(round(sum(v.withholding_amount) * 100), 0)::bigint from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id where v.created_at < timestamptz '2026-12-26 06:00:00+00')::text
  union all
  -- quieta: solo baja al subirlas, y no antes de una hora de la tanda
  select 3, 'Paradas por su retención que se reintentan ya', (select count(*) from public.conta_erp10_recibida_cola q where q.estado = 'parada' and q.ultimo_error like 'Lleva una retención del %' and q.cambiado_en < now() - interval '22 hours 30 minutes' and q.cambiado_en > now() - interval '23 hours 30 minutes')::text
) x order by o;
