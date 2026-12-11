-- scripts/conta/produccion/cuentas/e9b-p5-remates.sql
--
-- E9b · paso 5 · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo estados y números
-- (T11), de la cuenta de QBO (f4e8032d…), por empresa (sus ids) y mes, de diciembre en adelante:
--   1. recibos por estado (devuelto · pagado · el resto);
--   2. devueltos con TODAS sus devueltas del mes pagadas con su dinero (_conta_cuota_devuelta_pagada) y nada arrastrado
--      sin pagar: los que la lectura de la noche pasará a pagado. Hoy (10/12, 22:40), 0;
--   3. noviembre (que no se toca): recibos · huella de estados y líneas.
-- Aplicar la tanda no cambia ningún recibo (solo cambia la función): las tres, quietas.
select clave, valor from (
  -- quieta: los recibos solo los cambia la lectura de GoCardless (de noche, o «Leer» a mano) o «Guardar» en otra vía
  select 1 o, 'Empresa ' || left(r.company_id::text, 8) || ' · ' || r.mes || ' · devuelto · pagado · resto' clave,
    count(*) filter (where r.estado = 'devuelto') || ' · ' || count(*) filter (where r.estado = 'pagado') || ' · ' || count(*) filter (where r.estado not in ('devuelto', 'pagado')) valor
    from public.conta_recibo_control r where r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.mes >= '2026-12'
    group by r.company_id, r.mes
  union all
  -- quieta: como la 1
  select 2, 'Devueltos con todas sus devueltas del mes pagadas (los que pasarán a pagado)',
    (select count(*)::text from public.conta_recibo_control r
      where r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.mes >= '2026-12' and r.estado = 'devuelto'
        and exists (select 1 from jsonb_array_elements(r.lineas) x where x->>'clase' in ('devuelto', 'sin_cargo') and not coalesce((x->>'arrastrado')::boolean, false))
        and not exists (select 1 from jsonb_array_elements(r.lineas) x
                         where x->>'clase' in ('devuelto', 'sin_cargo')
                           and (coalesce((x->>'arrastrado')::boolean, false) or not exists (select 1 from public._conta_cuota_devuelta_pagada(r.company_id, x->>'id')))))
  union all
  -- quieta: noviembre no lo toca nadie
  select 3, 'Noviembre · recibos · huella de estados y líneas',
    (select count(*) || ' · ' || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.mes = '2026-11')
) t order by o, clave;
