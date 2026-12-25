-- scripts/conta/produccion/cuentas/claude-project-thread-c47bxi.sql
--
-- REN14 a REN18 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Las dos primeras tienen que salir igual. Las de REN18 pasan de 0 a: 1 tarea, 11 pasos, 2 personas del despacho y 1 copia. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · rentas abiertas antes del 25/12/2026' clave, count(*)::text valor from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 2, 'tabla entera · personas de una renta de antes del 25/12/2026', count(*)::text from public.conta_renta_persona where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 3, 'REN18 · tarea de la guía', (select count(*) from public.conta_crm_tarea where id = '5e18a000-0000-4000-8000-000000000018')::text
    -- quieta: mira una sola tarea, por su número, que solo crea esta tanda
  union all select 4, 'REN18 · sus pasos', (select count(*) from public.conta_crm_tarea_punto where tarea_id = '5e18a000-0000-4000-8000-000000000018')::text
    -- quieta: mira una sola tarea, por su número, que solo crea esta tanda
  union all select 5, 'REN18 · quien la lleva y quien colabora', ((select count(*) from public.conta_crm_tarea where id = '5e18a000-0000-4000-8000-000000000018') + (select count(*) from public.conta_crm_tarea_persona where tarea_id = '5e18a000-0000-4000-8000-000000000018'))::text
    -- quieta: mira una sola tarea, por su número, que solo crea esta tanda
  union all select 6, 'REN18 · su copia con Bitrix24', (select count(*) from public.conta_crm_tarea_espejo where tarea_id = '5e18a000-0000-4000-8000-000000000018')::text
    -- quieta: mira una sola tarea, por su número, que solo crea esta tanda
) t order by o, clave;
