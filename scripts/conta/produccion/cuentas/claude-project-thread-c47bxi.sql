-- scripts/conta/produccion/cuentas/claude-project-thread-c47bxi.sql
--
-- REN14 a REN20 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Las tres tienen que salir igual. De TABLA ENTERA, con corte.
select clave, valor from (
  select 1 o, 'tabla entera · rentas abiertas antes del 25/12/2026' clave, count(*)::text valor from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 2, 'tabla entera · personas de una renta de antes del 25/12/2026', count(*)::text from public.conta_renta_persona where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 3, 'tabla entera · rentas presentadas antes del 25/12/2026', count(*)::text from public.conta_renta_declaracion where presentada_at < timestamptz '2026-12-25 00:00:00+01'
) t order by o, clave;
