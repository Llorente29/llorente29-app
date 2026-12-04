-- scripts/conta/produccion/cuentas/a21f-comparar-todo-el-ano.sql
-- A21f (0000) · LO QUE CUENTA LA TANDA. SOLO LEE.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de conta_erp10_comprobar' clave, md5((select prosrc from pg_proc where oid = 'public.conta_erp10_comprobar(uuid,date)'::regprocedure)) valor
) q order by o;
