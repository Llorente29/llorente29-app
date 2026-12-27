-- scripts/conta/produccion/cuentas/lse1c-centros-por-empresa.sql
--
-- LSE1c · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda no mueve ni una fila.
select 'cuenta ' || a.id || ' · ' || t.tabla as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'locations' tabla, count(*) n from public.locations x where x.account_id = a.id -- quieta: un centro solo lo crea un administrador a mano
    union all select 'employees', count(*) from public.employees x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, nóminas o importación de un administrador)
    union all select 'employees con centro', count(*) from public.employees x where x.account_id = a.id and x.location_id is not null -- quieta: igual que employees
  ) t
 order by 1;
