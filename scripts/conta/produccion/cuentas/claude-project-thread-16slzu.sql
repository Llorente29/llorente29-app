-- scripts/conta/produccion/cuentas/claude-project-thread-16slzu.sql
--
-- A1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda solo añade tablas vacías y funciones: ni las fichas, ni los
-- contratos, ni las empresas, ni los perfiles pueden cambiar por ella. Con corte fijo, para que el trabajo del día no la mueva.
select 'cuenta ' || a.id || ' · ' || t.que as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'fichas de personal' que, count(*) n from public.employees x where x.account_id = a.id and x.created_at < timestamptz '2027-01-02 09:00:00+00' -- quieta: la tanda no crea fichas
    union all select 'contratos', count(*) from public.lab_contrato x where x.account_id = a.id and x.created_at < timestamptz '2027-01-02 09:00:00+00' -- quieta: la tanda no toca contratos
    union all select 'empresas', count(*) from public.company x where x.account_id = a.id and x.created_at < timestamptz '2027-01-02 09:00:00+00' -- quieta: la tanda no crea empresas
  ) t
 where a.created_at < timestamptz '2027-01-02 09:00:00+00'
 order by 1;
