-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- ALT12 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: ningún asiento cambia, y ninguno queda sin poderse validar que antes se pudiera.
select clave, valor from (
  select 1 o, 'todas las cuentas · asientos traídos con la marca de los céntimos' clave, count(*)::text valor from public.journal_entry j
   where j.source_type = 'migrated' and j.reasons @> '[{"decision": "descuadre-de-diez"}]'::jsonb and j.created_at < timestamptz '2026-12-29 16:30:00+01'
  union all
  select 2, 'todas las cuentas · sociedades del alta', count(*)::text from public.conta_alta_sociedad s where s.codigo is not null
  union all
  select 3, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('conta_alta_sociedad_comprobar', 'conta_traer_cargar', '_conta_traer_seguir', '_conta_traer_lo_nuevo', 'conta_erp10_cambio_igualar', 'journal_entry_inalterable', 'conta_motivos_para_validar') group by p.proname
) t order by o, clave;
