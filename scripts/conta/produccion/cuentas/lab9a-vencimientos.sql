-- scripts/conta/produccion/cuentas/lab9a-vencimientos.sql
--
-- LAB9a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda solo añade dos funciones, una tabla
-- de marcas y dos reglas: ni las cuotas, ni las fichas, ni los contratos, ni los perfiles pueden cambiar por ella.
select 'cuenta ' || a.id || ' · ' || t.que as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'líneas de cuota' que, count(*) n from public.conta_linea x where x.account_id = a.id -- quieta: la tanda no escribe cuotas
    union all select 'fichas de personal', count(*) from public.employees x where x.account_id = a.id -- quieta: la tanda no crea fichas
    union all select 'contratos', count(*) from public.lab_contrato x where x.account_id = a.id -- quieta: la tanda no toca contratos
    union all select 'perfiles', count(*) from public.user_profiles x where x.account_id = a.id -- quieta: la tanda no crea usuarios
  ) t
 order by 1;
