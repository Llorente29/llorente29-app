-- scripts/conta/produccion/cuentas/tla1-traida-libros.sql
--
-- TLA1 (0010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0010 añade tres tablas, funciones y dos crons: no toca filas que existan. Lo que el botón «Traer de ERP10» escribe en los libros de los autónomos no debe
-- moverse al aplicarla (por cuenta, regla 9). Con corte de fecha: el alta en bloque puede estar metiendo lo suyo a la vez.
select 'cuenta ' || c.id || ' · documentos de ERP10 en los libros' as clave, count(k.*)::text as valor
  from public.accounts c left join public.conta_estimacion_erp10 k on k.account_id = c.id and k.traida_en < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · emitidas de estimación', count(x.id)::text
  from public.accounts c left join public.conta_estimacion_emitida x on x.account_id = c.id and x.creado_en < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · otros ingresos y gastos', count(m.id)::text
  from public.accounts c left join public.conta_otro_movimiento m on m.account_id = c.id and m.creado_en < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · bienes de inversión', count(b.id)::text
  from public.accounts c left join public.conta_estimacion_bien b on b.account_id = c.id and b.creado_en < timestamptz '2026-12-22 12:00:00+01' group by c.id
order by 1;
