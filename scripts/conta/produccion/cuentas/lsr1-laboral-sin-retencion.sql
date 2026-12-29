-- scripts/conta/produccion/cuentas/lsr1-laboral-sin-retencion.sql
--
-- Anny · LSR1, gestión laboral sin retención · LO QUE CUENTA LA TANDA (1045), antes y después. SOLO LEE. Sin la empresa (staging), 0.
--   1. Cuotas de gestión laboral con la base sacada con retención (medido 29/12: 15 → 0).
--   2. Céntimos que se cobran en enero de 2027 por todas las cuotas de Anny: NO cambia.
--   3. Céntimos de retención de enero de 2027: baja lo de esas 15.
select clave, valor from (
  -- quieta: estas cuotas no cambian solas
  select 1 o, 'Anny: laboral con la base sacada con retención' clave, (select count(*) from public.conta_linea x
    where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and x.servicio_id = 'befa09d6-2797-4f31-a31a-b911414c535b' and x.importe_propio in (11.41, 22.83, 91.32))::text valor
  union all
  -- quieta: las cuotas solo cambian a mano o con la lectura de GoCardless de madrugada
  select 2, 'Anny: lo que se cobra en enero, en céntimos', (select coalesce(sum((public._conta_gc_cargo_esperado(x.id, date '2027-01-01') ->> 'cent')::bigint), 0) from public.conta_linea x where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')::text
  union all
  -- quieta: igual que la 2
  select 3, 'Anny: la retención de enero, en céntimos', (select coalesce(sum((public._conta_gc_cargo_esperado(x.id, date '2027-01-01') ->> 'ret_cent')::bigint), 0) from public.conta_linea x where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')::text
) x order by o;
