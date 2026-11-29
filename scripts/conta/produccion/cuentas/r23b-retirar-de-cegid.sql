-- scripts/conta/produccion/cuentas/r23b-retirar-de-cegid.sql
--
-- R23 · respuesta 2 · «Retirar de Cegid» (20261129T0810) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS
-- (T11). Al aplicarse no cambia ningún dato: tres columnas nuevas (vacías) en lo mandado a Cegid, una tabla nueva y una
-- función que solo lee. Corte fijo (W06): lo mandado antes del 29/11/2026 a las 10:00 de Madrid.
--   1. Por cuenta (regla 9): líneas mandadas a Cegid vivas (mandando, mandada o facturada) y su total en céntimos: lo que
--      lee la revisión de QBO; tiene que dar lo mismo después.
--   2. Tabla entera: líneas retiradas de Cegid (to_jsonb: antes de la tanda la columna no existe): ninguna.
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · mandadas vivas · céntimos' clave,
         count(*) || ' · ' || coalesce(sum(round(i.total * 100)), 0)::bigint valor
    from public.conta_cegid_incidencia i
   where i.estado in ('mandando', 'mandada', 'facturada') and i.mandada_at < timestamptz '2026-11-29 10:00:00+01'
   group by i.account_id
  union all
  select 2, 'tabla entera · retiradas de Cegid',
         -- quieta: la columna la crea esta tanda y solo la escribe conta-cegid-mandar, que aún no la usa hasta fusionar.
         count(*) filter (where to_jsonb(i)->>'retirada_at' is not null)::text
    from public.conta_cegid_incidencia i where i.mandada_at < timestamptz '2026-11-29 10:00:00+01'
) x order by o, clave;
