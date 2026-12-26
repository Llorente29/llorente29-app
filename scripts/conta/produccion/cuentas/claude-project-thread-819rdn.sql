-- scripts/conta/produccion/cuentas/claude-project-thread-819rdn.sql
--
-- REP1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo números. La 1910 cambia lo que se debe en QBO; lo demás, quieto.
select clave, valor from (
  select 1 o, 'QBO · devueltas de nov. y dic. sin pagar · cuotas' clave, count(*)::text valor from public.conta_gc_cobro g -- quieta: solo la mueven las lecturas de noche
   where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.fecha between date '2026-11-01' and date '2026-12-26' and g.estado in ('failed', 'charged_back')
     and not exists (select 1 from public._conta_cuota_devuelta_pagada(g.company_id, g.gc_id))
  union all select 2, 'QBO · devueltas de nov. y dic. sin pagar · euros', coalesce(sum(g.importe), 0)::text from public.conta_gc_cobro g -- quieta: como la anterior
   where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.fecha between date '2026-11-01' and date '2026-12-26' and g.estado in ('failed', 'charged_back')
     and not exists (select 1 from public._conta_cuota_devuelta_pagada(g.company_id, g.gc_id))
  union all select 3, 'las demás · devueltas de nov. y dic. sin pagar · euros', coalesce(sum(g.importe), 0)::text from public.conta_gc_cobro g -- quieta: como la anterior
   where g.company_id <> '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.fecha between date '2026-11-01' and date '2026-12-26' and g.estado in ('failed', 'charged_back')
     and not exists (select 1 from public._conta_cuota_devuelta_pagada(g.company_id, g.gc_id))
  union all select 4, 'recibos que paga el banco', count(*)::text from public.conta_banco_cobro_recibo -- quieta: solo la mueve la pasada de K14, después de una lectura
  union all select 5, 'avisos de impagado', count(*)::text from public.conta_recobro_aviso where creado_at < timestamptz '2026-12-26 19:00:00+01'
  union all select 6, 'facturas emitidas de QBO', count(*)::text from public.customer_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and created_at < timestamptz '2026-12-26 19:00:00+01'
) x order by o;
