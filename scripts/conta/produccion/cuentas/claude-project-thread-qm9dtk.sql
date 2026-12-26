-- scripts/conta/produccion/cuentas/claude-project-thread-qm9dtk.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9): la tanda no toca ninguna fila, así que tienen que dar lo mismo.
select 'cuenta ' || a.id || ' · manager_locations' as clave,
       (select count(*) from public.manager_locations ml join public.user_profiles up on up.id = ml.user_profile_id where up.account_id = a.id)::text as valor -- quieta: solo la escribe un administrador a mano (Usuarios o alta de un responsable)
  from public.accounts a
 order by 1;
