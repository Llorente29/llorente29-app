-- scripts/conta/produccion/cuentas/lse1a-trabajador-por-empresa.sql
--
-- LSE1a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por cuenta (regla 9): filas de las tablas de personal. La tanda solo añade
-- una columna y la rellena: no debe mover ni una fila, ni de las que ve el administrador. Antes y después tienen que dar lo mismo.
select 'cuenta ' || a.id || ' · ' || t.tabla as clave, t.n::text as valor
  from public.accounts a
  cross join lateral (
    select 'employees' tabla, count(*) n from public.employees x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_persona', count(*) from public.lab_persona x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_contrato', count(*) from public.lab_contrato x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_contrato_condicion', count(*) from public.lab_contrato_condicion x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_persona_concepto', count(*) from public.lab_persona_concepto x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_modelo_145', count(*) from public.lab_modelo_145 x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_cambio', count(*) from public.lab_cambio x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'payroll_cost', count(*) from public.payroll_cost x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'payroll_inbox', count(*) from public.payroll_inbox x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_import_lote', count(*) from public.lab_import_lote x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
    union all select 'lab_centro_local', count(*) from public.lab_centro_local x where x.account_id = a.id -- quieta: solo se escribe a mano (altas, subida de nóminas o importación de un administrador), nunca por un proceso automático; en una cuenta con trabajadores no pasa en los minutos del ensayo
  ) t
 order by 1;
