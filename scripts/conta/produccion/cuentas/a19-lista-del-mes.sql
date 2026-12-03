-- scripts/conta/produccion/cuentas/a19-lista-del-mes.sql
--
-- A19 (0500) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, estados, formas de
-- pago y números (T11). Las columnas nuevas se leen con to_jsonb (antes de la tanda y después de deshacerla no existen).
--   1. Diciembre de QBO · recibos por estado. Medido el 03/12: anulado 0, mandado 2, previsto 214. Con la tanda: los 6 que
--      ya no tienen nada, anulados; uno nuevo con solo lo arrastrado; los 26 con algo arrastrado, devueltos.
--   2. Diciembre de QBO · clientes, líneas del mes y total del mes (sin anulados ni lo arrastrado). Con la tanda: 210
--      clientes, 335 cuotas, 2514174 céntimos (las 4 cuotas sin cliente, 36065, están en «Pendiente de revisar»).
--   3. Diciembre de QBO · por forma de pago (con la tanda, todos «gocardless»).
--   4. Diciembre de QBO · lo arrastrado: clientes, cuotas, céntimos y recargo (con la tanda: 26 · 38 · 366630 · 7600).
--   5. Noviembre de QBO, que no se toca: recibos, céntimos y la huella de sus líneas y estados.
--   6. Los recibos de diciembre de las demás empresas y su historial: no los toca la tanda.
select clave, valor from (
  -- quieta: diciembre solo lo cambia la lectura de GoCardless (de noche, o «Leer» a mano), que no corre en los minutos del ensayo
  select 1 o, 'Diciembre QBO · recibos por estado' clave,
    coalesce((select string_agg(estado || '=' || n, ' · ' order by estado) from (
      select r.estado, count(*) n from public.conta_recibo_control r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12' group by 1) x), 'ninguno') valor
  union all
  -- quieta: como la 1
  select 2, 'Diciembre QBO · clientes · cuotas del mes · céntimos del mes (sin anulados ni arrastrado)',
    (select count(*) || ' · ' || coalesce(sum((select count(*) from jsonb_array_elements(r.lineas) l where coalesce((l->>'arrastrado')::boolean, false) = false)), 0)
        || ' · ' || coalesce(sum(r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent), 0)
       from public.conta_recibo_control r
      where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12' and r.estado <> 'anulado'
        and exists (select 1 from jsonb_array_elements(r.lineas) l where coalesce((l->>'arrastrado')::boolean, false) = false))
  union all
  -- quieta: como la 1
  select 3, 'Diciembre QBO · por forma de pago (recibos sin anular)',
    coalesce((select string_agg(f || '=' || n, ' · ' order by f) from (
      select coalesce(to_jsonb(r)->>'forma_pago', 'sin decir') f, count(*) n from public.conta_recibo_control r
       where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12' and r.estado <> 'anulado' group by 1) x), 'ninguno')
  union all
  -- quieta: como la 1
  select 4, 'Diciembre QBO · arrastrado de meses anteriores · clientes · cuotas · céntimos · recargo',
    (select count(*) filter (where coalesce((to_jsonb(r)->>'arrastrado_cent')::int, 0) > 0) || ' · '
        || coalesce(sum((select count(*) from jsonb_array_elements(r.lineas) l where coalesce((l->>'arrastrado')::boolean, false) and l->>'clase' = 'devuelto')), 0) || ' · '
        || coalesce(sum(coalesce((to_jsonb(r)->>'arrastrado_cent')::int, 0)), 0) || ' · ' || coalesce(sum(coalesce((to_jsonb(r)->>'recargo_cent')::int, 0)), 0)
       from public.conta_recibo_control r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12')
  union all
  -- quieta: la lectura de GoCardless solo iguala el mes de hoy y el siguiente (diciembre y enero); noviembre no lo toca nadie
  select 5, 'Noviembre QBO · recibos · céntimos · huella de líneas y estados',
    (select count(*) || ' · ' || coalesce(sum(r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent), 0) || ' · '
        || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-11')
  union all
  -- quieta: como la 1 (la tanda solo rehace QBO)
  select 6, 'Diciembre, las demás empresas · recibos · huella',
    (select count(*) || ' · ' || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.company_id <> '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12')
  union all
  -- quieta: el historial solo crece con la lectura de GoCardless, como la 1
  select 7, 'Historial de los recibos de diciembre de QBO · apuntes',
    (select count(*)::text from public.conta_recibo_control_evento e join public.conta_recibo_control r on r.id = e.recibo_id
      where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12')
) t order by o, clave;
