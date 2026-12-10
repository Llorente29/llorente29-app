-- scripts/conta/produccion/cuentas/a19b-cuota-devuelta.sql
--
-- A19b · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, estados y números
-- (T11). Las dos empresas con recibos de verdad: QBO (58e574ec…) y la segunda (dc43e21d…); la de ejemplo (de000000…), aparte.
--   1. Por empresa y mes (2026-11 a 2027-01): recibos vivos (sin anular) · devuelto vivo · arrastrado vivo · recargo vivo ·
--      anulados · anulados con alguna cifra o línea · céntimos que quedan en anulados. Con la tanda: «anulados con cifras»
--      y «céntimos en anulados» a 0; lo arrastrado sube con las cuotas que la A19 daba por pagadas sin estarlo.
--   2. Por empresa: las cuotas devueltas de meses anteriores que los recibos dan por «pagadas por GoCardless» (cuotas ·
--      céntimos). Con la tanda: 0 (ninguna está pagada por un cargo suyo: medido el 10/12).
--   3. Noviembre (que no se toca): recibos · céntimos · huella de líneas y estados, de las tres empresas.
select clave, valor from (
  -- quieta: los recibos de diciembre y enero solo los cambia la lectura de GoCardless (de noche, o «Leer» a mano)
  select 1 o, 'Mes ' || m.mes || ' · ' || e.nombre || ' · vivos · devuelto · arrastrado · recargo · anulados · anulados con cifras · céntimos en anulados' clave,
    (select count(*) filter (where r.estado <> 'anulado') || ' · '
        || coalesce(sum(r.devuelto_cent) filter (where r.estado <> 'anulado'), 0) || ' · '
        || coalesce(sum(coalesce(r.arrastrado_cent, 0)) filter (where r.estado <> 'anulado'), 0) || ' · '
        || coalesce(sum(coalesce(r.recargo_cent, 0)) filter (where r.estado <> 'anulado'), 0) || ' · '
        || count(*) filter (where r.estado = 'anulado') || ' · '
        || count(*) filter (where r.estado = 'anulado' and (r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0) > 0
                                                             or jsonb_array_length(r.lineas) > 0)) || ' · '
        || coalesce(sum(r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0)) filter (where r.estado = 'anulado'), 0)
       from public.conta_recibo_control r where r.company_id = e.id and r.mes = m.mes) valor
    from (values ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO'), ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'segunda'), ('de000000-0000-4000-8000-0000000000a9'::uuid, 'ejemplo')) e(id, nombre),
         (values ('2026-11'), ('2026-12'), ('2027-01')) m(mes)
  union all
  -- quieta: como la 1
  select 2, 'Arrastradas dadas por pagadas por GoCardless · ' || e.nombre || ' · por mes (cuotas · céntimos)',
    coalesce((select string_agg(x.mes || '=' || x.n || ' · ' || x.cent, ' | ' order by x.mes) from (
      select r.mes, count(*) n, sum((l->>'cent')::int) cent from public.conta_recibo_control r, jsonb_array_elements(r.lineas) l
       where r.company_id = e.id and coalesce((l->>'arrastrado')::boolean, false) and l->>'clase' = 'pagado' and l->>'pagado_via' = 'gocardless' group by r.mes) x), 'ninguna')
    from (values ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO'), ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'segunda'), ('de000000-0000-4000-8000-0000000000a9'::uuid, 'ejemplo')) e(id, nombre)
  union all
  -- quieta: la lectura de GoCardless solo iguala el mes de hoy y el siguiente; noviembre no lo toca nadie
  select 3, 'Noviembre · recibos · céntimos · huella de líneas y estados (las tres empresas)',
    (select count(*) || ' · ' || coalesce(sum(r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent), 0) || ' · '
        || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.mes = '2026-11')
) t order by o, clave;
