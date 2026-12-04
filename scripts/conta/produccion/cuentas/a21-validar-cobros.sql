-- scripts/conta/produccion/cuentas/a21-validar-cobros.sql
-- A21 (2000) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo añade una función: lo que cuenta es si está.
select clave, valor from (
  -- quieta: solo la crea esta tanda
  select 1 o, 'conta_x36_cobros_validar' clave,
         case when to_regprocedure('public.conta_x36_cobros_validar(uuid,date,text,text)') is null then 'no está' else 'está' end valor
) q order by o;
