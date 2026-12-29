-- scripts/conta/produccion/cuentas/sus5-suspension-sola.sql
--
-- SUS5 · El recobro entero, solo (20261229T1430) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1430 añade columnas nulas y funciones y cambia cuatro funciones: no escribe ninguna fila, no enciende nada y no manda nada.
-- Por cuenta (regla 9; también las que tienen cero).
-- quieta: el recobro automático solo lo enciende un administrador.
select 'cuenta ' || c.id || ' · empresas con el recobro solo encendido' as clave, count(a.company_id) filter (where a.avisos_solos)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: los avisos enviados antes de la tanda.
select 'cuenta ' || c.id || ' · avisos enviados', count(v.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso v on v.account_id = c.id and v.estado = 'enviado' and v.creado_at < timestamptz '2026-12-29 14:00:00+01'
 group by c.id
union all
-- quieta: las suspensiones de antes de la tanda.
select 'cuenta ' || c.id || ' · suspensiones', count(s.id)::text
  from public.accounts c
  left join public.conta_recobro_suspension s on s.account_id = c.id and s.creado_at < timestamptz '2026-12-29 14:00:00+01'
 group by c.id
 order by 1;
