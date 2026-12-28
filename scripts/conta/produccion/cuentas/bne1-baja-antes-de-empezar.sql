-- scripts/conta/produccion/cuentas/bne1-baja-antes-de-empezar.sql
--
-- BNE1 · LO QUE CUENTA LA TANDA (1900), antes y después. SOLO LEE. La tanda solo cambia una función: ninguna cuota se mueve.
select clave, valor from (
  select 1 o, 'la baja quita la cuota que no ha empezado' clave, (pg_get_functiondef('public.conta_gestoria_baja_linea(uuid,date)'::regprocedure) like '%v_no_empieza%')::text valor
  union all
  -- quieta: solo cambian con la lectura de GoCardless o a mano
  select 2, 'cuotas abiertas en enero de 2027 (todas las empresas)', count(*)::text from public.conta_linea where desde <= '2027-01-31' and (hasta is null or hasta >= '2027-01-01')
) x order by o;
