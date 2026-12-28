-- scripts/conta/produccion/cuentas/clq1-qbo-dos-cuotas-quitadas.sql
--
-- QBO · CLQ1, dos cuotas quitadas en GoCardless · LO QUE CUENTA LA TANDA (0830), antes y después. SOLO LEE. Sin QBO (staging), 0.
--   1. De las dos, las que Sumied aún contaría en enero de 2027 (medido 27/12: 2 → 0).
--   2. Lo que GoCardless cobra por ellas, que NO cambia (medido 27/12: 0 y 0, canceladas).
--   3. Las demás cuotas de esos dos clientes que siguen abiertas, que NO cambian.
select clave, valor from (
  -- quieta: solo las cierra esta tanda (la lectura no puede, por lo que dice la migración)
  select 1 o, 'QBO: de las 2 cuotas quitadas, abiertas en enero' clave, count(*)::text valor from public.conta_linea
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and suscripcion_gc_id in ('SB01K4BEPP54Q6', 'SB01M350QDV8YXKV384BB321AJSZ') and (hasta is null or hasta >= '2027-01-01')
  union all
  -- quieta: las suscripciones solo cambian con la lectura de GoCardless
  select 2, 'QBO: esas 2 en GoCardless, activas', count(*)::text from public.conta_gc_suscripcion
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and gc_id in ('SB01K4BEPP54Q6', 'SB01M350QDV8YXKV384BB321AJSZ') and estado = 'active'
  union all
  -- quieta: solo cambian con la lectura de GoCardless o a mano
  select 3, 'QBO: las demás cuotas abiertas de esos 2 clientes', count(*)::text from public.conta_linea
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and party_id in ('8c9edc94-d3a7-41dd-8575-a45235929895', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')
     and suscripcion_gc_id not in ('SB01K4BEPP54Q6', 'SB01M350QDV8YXKV384BB321AJSZ') and hasta is null
) x order by o;
