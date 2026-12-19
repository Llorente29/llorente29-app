-- scripts/conta/produccion/cuentas/claude-project-thread-bagk4s.sql
--
-- TRA1b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 añade dos tablas y cuatro funciones y cambia el 190 (calcular y fichero) solo para quien tiene trabajadores en estimación
-- (hoy ninguno): ninguna fila de personal ni de 190 debe moverse (por cuenta, regla 9, con corte fijo).
select 'cuenta ' || c.id || ' · líneas de personal' as clave, count(p.id)::text as valor
  from public.accounts c left join public.conta_estimacion_personal p on p.account_id = c.id
                                                                       and p.creado_en < timestamptz '2026-12-19 21:00:00+01'
 group by c.id
order by 1;
