-- scripts/conta/produccion/cuentas/a19c-anulada-no-es-deuda.sql
--
-- A19c · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, estados y números
-- (T11). Las dos empresas con recibos de verdad: QBO (58e574ec…) y la segunda (dc43e21d…); la de ejemplo (de000000…), aparte.
--   1. Por empresa y mes (2026-12 y 2027-01): recibos vivos · devuelto vivo · vivos «sin cargo» · anulados · líneas
--      «cancelled» que no son «anulada» · líneas «anulada». Con la tanda: las «cancelled» que no son anuladas, a 0; en la
--      segunda empresa, diciembre baja 7.115 céntimos de devuelto y 1 «sin cargo» (el caso del 10/12), y 2 líneas anuladas.
--   2. Anulados con alguna cifra (todas las empresas y meses): 0 antes y después.
--   3. Noviembre (que no se toca): recibos · céntimos · huella de líneas y estados, de las tres empresas.
select clave, valor from (
  -- quieta: los recibos de diciembre y enero solo los cambia la lectura de GoCardless (de noche, o «Leer» a mano)
  select 1 o, 'Mes ' || m.mes || ' · ' || e.nombre || ' · vivos · devuelto vivo · vivos sin cargo · anulados · líneas cancelled no anuladas · líneas anuladas' clave,
    (select count(*) filter (where r.estado <> 'anulado') || ' · '
        || coalesce(sum(r.devuelto_cent) filter (where r.estado <> 'anulado'), 0) || ' · '
        || count(*) filter (where r.estado <> 'anulado' and r.sin_cargo) || ' · '
        || count(*) filter (where r.estado = 'anulado') || ' · '
        || coalesce(sum((select count(*) from jsonb_array_elements(r.lineas) l where l->>'estado_gc' = 'cancelled' and l->>'clase' <> 'anulada')), 0) || ' · '
        || coalesce(sum((select count(*) from jsonb_array_elements(r.lineas) l where l->>'clase' = 'anulada')), 0)
       from public.conta_recibo_control r where r.company_id = e.id and r.mes = m.mes) valor
    from (values ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO'), ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'segunda'), ('de000000-0000-4000-8000-0000000000a9'::uuid, 'ejemplo')) e(id, nombre),
         (values ('2026-12'), ('2027-01')) m(mes)
  union all
  -- quieta: como la 1
  select 2, 'Anulados con alguna cifra (todas las empresas y meses)',
    (select count(*)::text from public.conta_recibo_control
      where estado = 'anulado' and (previsto_cent + mandado_cent + cobrado_cent + devuelto_cent + coalesce(arrastrado_cent, 0) + coalesce(recargo_cent, 0) > 0 or sin_cargo))
  union all
  -- quieta: la lectura de GoCardless solo iguala el mes de hoy y el siguiente; noviembre no lo toca nadie
  select 3, 'Noviembre · recibos · céntimos · huella de líneas y estados (las tres empresas)',
    (select count(*) || ' · ' || coalesce(sum(r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent), 0) || ' · '
        || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.mes = '2026-11')
) t order by o, clave;
