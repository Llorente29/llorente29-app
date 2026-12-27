-- scripts/conta/produccion/cuentas/lse1p-perfil-laboral.sql
--
-- LSE1p · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda no mueve ni una fila de datos,
-- ni da ni quita ningún perfil.
select 'cuenta ' || a.id || ' · ' || t.tabla as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'perfiles con límites' tabla, count(*) n from public.conta_acceso x where x.account_id = a.id and x.perfil <> 'administrador' -- quieta: solo lo cambia un administrador a mano
    union all select 'employees', count(*) from public.employees x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, nóminas o importación de un administrador)
  ) t
 order by 1;
