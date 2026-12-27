-- scripts/conta/produccion/cuentas/lab9b-decidir.sql
--
-- LAB9b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda añade funciones y dos columnas vacías y cambia
-- cómo se lee un contrato al calcular el mes: ni las cuotas, ni las fichas, ni los contratos, ni los perfiles pueden cambiar por ella.
select 'cuenta ' || a.id || ' · ' || t.que as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'líneas de cuota' que, count(*) n from public.conta_linea x where x.account_id = a.id -- quieta: la tanda no escribe cuotas
    union all select 'fichas de personal activas', count(*) from public.employees x where x.account_id = a.id and x.active -- quieta: la tanda no da bajas
    union all select 'contratos abiertos', count(*) from public.lab_contrato x where x.account_id = a.id and x.fecha_baja is null -- quieta: la tanda no toca contratos
    union all select 'perfiles', count(*) from public.user_profiles x where x.account_id = a.id -- quieta: la tanda no crea usuarios
  ) t
 order by 1;
