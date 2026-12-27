-- scripts/conta/produccion/cuentas/por1a-cerrojo.sql
--
-- POR1a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda no mueve ni una fila:
-- quién entra hoy (Folvy y el despacho) tiene que seguir entrando igual.
select 'cuenta ' || a.id || ' · ' || t.que as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'perfiles' que, count(*) n from public.user_profiles x where x.account_id = a.id -- quieta: un perfil solo lo crea un administrador a mano
    union all select 'perfiles activos', count(*) from public.user_profiles x where x.account_id = a.id and x.active -- quieta: solo se activa o desactiva a mano
    union all select 'perfiles activos con ficha', count(*) from public.user_profiles x where x.account_id = a.id and x.active and x.employee_id is not null -- quieta: igual que la anterior
  ) t
 order by 1;
