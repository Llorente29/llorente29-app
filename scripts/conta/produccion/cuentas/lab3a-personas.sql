-- scripts/conta/produccion/cuentas/lab3a-personas.sql
--
-- LAB3a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda solo añade una función de
-- lectura: ni las cuotas ni las fichas de personal pueden cambiar por ella.
select 'cuenta ' || a.id || ' · ' || t.que as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'líneas de cuota' que, count(*) n from public.conta_linea x where x.account_id = a.id -- quieta: la tanda no escribe cuotas
    union all select 'fichas de personal', count(*) from public.employees x where x.account_id = a.id -- quieta: la tanda no crea fichas
    union all select 'perfiles', count(*) from public.user_profiles x where x.account_id = a.id -- quieta: la tanda no crea usuarios
  ) t
 order by 1;
