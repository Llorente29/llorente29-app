-- scripts/conta/produccion/cuentas/igualgc-anny-enero.sql
--
-- Anny · enero de 2027 igual que GoCardless · LO QUE CUENTA LA TANDA (2305), antes y después. SOLO LEE.
-- Cada medida es lo que FALTA: después, 0. Sin Anny (staging), 0 antes y después.
--   1. Cuotas de Anny vivas en enero, atadas a una suscripción activa, que no cobrarían al céntimo lo de GoCardless (medido 19/12 23:10Z: 92 → 0).
--   2. La diferencia, en euros, entre lo que cobraría Sumied por esas cuotas y lo de GoCardless (en valor absoluto; medido 19/12 23:10Z: 411,28 → 0).
with k as (
  select su.importe * 100 as t,
         case when x.periodo = 'anio' then coalesce(x.importe_propio, 0) else coalesce(public.conta_linea_al_mes(x.id, date '2027-01-01'), 0) end as b,
         case when coalesce(s.sin_retencion, false) then 0 else coalesce((select w.rate from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
                                                                          where f.party_id = x.party_id and w.code in ('profesional', 'profesional_inicio')), 0) end as ret
    from public.conta_linea x
    join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id and su.estado = 'active'
    left join public.conta_servicio s on s.id = x.servicio_id
   where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01')
), c as (select t, round(b * 100) + round(b * 21) - round(b * ret) as cobra from k)
select clave, valor from (
  -- quieta: las cuotas de Anny y sus suscripciones no cambian hasta el cobro del 4/01; la lectura nocturna ya iguala en la misma vara (#1413)
  select 1 o, 'Cuotas de Anny en enero que no cobran lo de GoCardless' clave, (select count(*) from c where cobra <> t)::text valor
  union all
  -- quieta: igual que la 1
  select 2, 'Diferencia de enero de Anny con GoCardless (euros)', (select coalesce(sum(abs(cobra - t)), 0) / 100 from c)::text
) x order by o;
