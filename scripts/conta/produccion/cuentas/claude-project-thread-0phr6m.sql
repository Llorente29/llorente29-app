-- scripts/conta/produccion/cuentas/claude-project-thread-0phr6m.sql
--
-- SYN2 (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1800 solo añade; ninguna factura ni salida apuntada debe moverse. Con corte de fecha fijo (lo anterior a hoy) y por cuenta (regla 9);
-- las dos primeras filas salen siempre, aunque no haya ninguna salida (staging).
select 'todas · salidas' as clave, count(*)::text as valor from public.conta_erp10_libro_salida s where s.creado_en < timestamptz '2026-12-17 18:00:00+01'
union all
select 'todas · salidas_factura', count(*)::text from public.conta_erp10_libro_salida_factura f where f.creado_en < timestamptz '2026-12-17 18:00:00+01'
union all
select 'cuenta ' || s.account_id || ' · salidas', count(*)::text from public.conta_erp10_libro_salida s where s.creado_en < timestamptz '2026-12-17 18:00:00+01' group by s.account_id
union all
select 'cuenta ' || f.account_id || ' · salidas_factura', count(*)::text from public.conta_erp10_libro_salida_factura f where f.creado_en < timestamptz '2026-12-17 18:00:00+01' group by f.account_id;
