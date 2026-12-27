-- scripts/conta/produccion/cuentas/alt1b-pagas-previsible.sql
--
-- ALT1b (base) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9). La tanda no toca ninguna fila: solo añade columnas y reemplaza dos funciones.
select 'cuenta ' || a.id || ' · ' || t.tabla as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'employees' tabla, count(*) n from public.employees x where x.account_id = a.id -- quieta: solo se escribe a mano (altas o importación de un administrador)
    union all select 'lab_contrato', count(*) from public.lab_contrato x where x.account_id = a.id -- quieta: solo se escribe a mano (la ficha o la importación de un administrador)
    union all select 'lab_contrato_condicion', count(*) from public.lab_contrato_condicion x where x.account_id = a.id -- quieta: solo se escribe a mano (la ficha o la importación de un administrador)
    union all select 'user_profiles', count(*) from public.user_profiles x where x.account_id = a.id -- quieta: solo se escribe a mano (dar o quitar un acceso)
  ) t
 order by 1;
