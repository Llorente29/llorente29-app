-- scripts/conta/produccion/cuentas/claude-project-thread-0o3657.sql
--
-- TRA1a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2000 solo añade dos funciones: ninguna fila de personal debe moverse (por cuenta, regla 9, con corte fijo).
select 'cuenta ' || c.id || ' · líneas de personal' as clave, count(p.id)::text as valor
  from public.accounts c left join public.conta_estimacion_personal p on p.account_id = c.id
                                                                       and p.creado_en < timestamptz '2026-12-19 20:00:00+01'
 group by c.id
order by 1;
