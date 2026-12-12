-- scripts/conta/produccion/cuentas/e9f-recibo-al-dia.sql
--
-- E9f · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo estados y números (T11), de
-- la cuenta de QBO (f4e8032d…), por empresa (sus ids) y mes:
--   1. recibos por estado (devuelto · pagado · el resto), de diciembre en adelante;
--   2. noviembre (que no se toca): recibos · huella de estados y líneas;
--   3. los disparadores del E9f en las cinco tablas de lo pagado (cambia: 0 antes, 10 después).
-- Aplicar la tanda no cambia ningún recibo: la 1 y la 2, quietas.
select clave, valor from (
  -- quieta: aplicar no escribe en ninguna tabla de lo pagado
  select 1 o, 'Empresa ' || left(r.company_id::text, 8) || ' · ' || r.mes || ' · devuelto · pagado · resto' clave,
    count(*) filter (where r.estado = 'devuelto') || ' · ' || count(*) filter (where r.estado = 'pagado') || ' · ' || count(*) filter (where r.estado not in ('devuelto', 'pagado')) valor
    from public.conta_recibo_control r where r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.mes >= '2026-12'
    group by r.company_id, r.mes
  union all
  -- quieta: noviembre no lo toca nadie
  select 2, 'Noviembre · recibos · huella de estados y líneas',
    (select count(*) || ' · ' || md5(coalesce(string_agg(r.id::text || r.estado || r.lineas::text, '|' order by r.id), ''))
       from public.conta_recibo_control r where r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.mes = '2026-11')
  union all
  -- cambia: 0 → 10
  select 3, 'Disparadores del E9f en lo pagado', (select count(*)::text from pg_trigger where not tgisinternal and tgname like 'e9f\_recibos\_al\_dia%')
) t order by o, clave;
