-- scripts/conta/produccion/cuentas/c7b3-cargo-extra.sql
--
-- C7b PR 3 · Añadir cargo (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 solo añade (tabla, funciones y dos disparadores que salen sin tocar la fila si el cliente no tiene cargos extra): no cambia
-- ninguna fila. Se mide, por cuenta (regla 9; también las que tienen cero), que las notas de cargo, sus líneas y sus importes no se mueven.
-- quieta: las notas de cargo (recibos) preparadas hasta antes de la tanda (con corte de fecha: el cobro sigue escribiendo).
select 'cuenta ' || c.id || ' · notas de cargo (recibos)' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
-- quieta: lo que suman las notas (si el disparador tocase una nota sin cargos, esta cifra se movería).
select 'cuenta ' || c.id || ' · suma de las notas (cent)', coalesce(sum(r.total_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · lo que se cobra de las notas (cent)', coalesce(sum(r.cobrar_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · líneas de las notas', coalesce(sum(jsonb_array_length(r.lineas)), 0)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
 order by 1;
