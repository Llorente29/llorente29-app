-- scripts/conta/produccion/cuentas/rs3-semaforo-suspension.sql
--
-- RS3 · Semáforo antes de suspender (20261222T1910) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1910 solo añade (columnas nulas, una tabla vacía, funciones y un disparador apagado): no se mueve ningún ajuste ni suspensión.
-- Por cuenta (regla 9; también las que tienen cero).
-- quieta: el ajuste del recobro solo lo cambia un administrador; la 1910 no escribe ninguna fila.
select 'cuenta ' || c.id || ' · ajustes del recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: las suspensiones de antes de la tanda.
select 'cuenta ' || c.id || ' · suspensiones', count(s.id)::text
  from public.accounts c
  left join public.conta_recobro_suspension s on s.account_id = c.id and s.creado_at < timestamptz '2026-12-22 19:00:00+01'
 group by c.id
 order by 1;
