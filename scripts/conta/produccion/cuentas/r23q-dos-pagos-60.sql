-- scripts/conta/produccion/cuentas/r23q-dos-pagos-60.sql
--
-- R23q (2330) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, claves, códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en
--      staging, «sin la empresa de QBO»): lo cobrado, lo que va a facturas que ya existen, lo pendiente, la diferencia (0) y
--      si cuadra. No cambia con la tanda: los 120,00 € ya iban a «factura que ya existe», sin número.
--   2. Los dos pagos de 60,00 € del 03/11 en la relación: su cliente y la factura de cada parte (sin número → 1/2737 y 1/2738
--      con la tanda).
--   3. Las líneas mandadas de noviembre (vivas): no cambian.
--   4. Las decisiones de los dos pagos (0 → 2 con la tanda) y las partes de toda la empresa (no cambian).
-- Los «claims» se ponen solo para las medidas 1 y 2 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia el ensayo (minutos) y
  -- se mira antes y después de la vuelta atrás en el mismo run; la tanda no toca cobros, líneas ni facturas
  select 1 o, 'Relación de noviembre · cobrado · existente · pendiente · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || (r->>'pendiente_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1; solo la cambian la tanda (la factura de cada pago) y una decisión de «Facturar el mes» sobre estos dos
  select 2, 'Relación de noviembre · los 2 pagos de 60,00 € del 03/11 · clave=cliente/donde/factura de cada parte',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select coalesce(string_agg((c->>'clave') || '=' || coalesce(c->>'cliente', '-') || '/' || (c->>'donde') || '/' ||
              (select string_agg(coalesce(p->>'factura', 'sin número'), '+') from jsonb_array_elements(c->'partes') p), ' ' order by c->>'clave'), 'ninguno')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c
      where c->>'clave' in ('tpv:2026-11-03T14:14:23Z|60.00', 'tpv:2026-11-03T15:55:30Z|60.00')) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 3 o, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente' clave,
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada')) valor
  union all
  -- quieta: las decisiones de estos 2 pagos solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'Decisiones de los 2 pagos · cuántas · clave=decisión/cliente/factura',
    (select count(*) || ' · ' || coalesce(string_agg(d.clave || '=' || d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.factura, '-'), ' ' order by d.clave), '-')
       from public.conta_banco_decision d
      where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave in ('tpv:2026-11-03T14:14:23Z|60.00', 'tpv:2026-11-03T15:55:30Z|60.00'))
  union all
  -- quieta: solo las escriben las tandas y «Repartir» de «Facturar el mes», que nadie pulsa en el ensayo
  select 5, 'Partes (lo que un cobro paga de cada factura) · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(p.clave || '=' || p.factura || ':' || p.cent, '|' order by p.clave, p.factura)), '-')
       from public.conta_banco_decision_parte p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  union all
  -- quieta: la lectura del CRM (Bitrix24) los reescribe, pero no cambia nada de lo que se mira aquí en minutos
  select 6, 'Los 2 pagos con tarjeta · clave=negociación/etapa/estado/con ficha',
    (select coalesce(string_agg(public._conta_qbo_clave_tpv(t.pagado_en, t.importe) || '=' || coalesce(t.crm_id, '-') || '/' || coalesce(t.etapa, '-') || '/' || coalesce(t.estado, '-') || '/' || (t.party_id is not null)::text,
              ' ' order by t.pagado_en), 'ninguno')
       from public.conta_banco_cobro_tarjeta t
      where t.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) in ('tpv:2026-11-03T14:14:23Z|60.00', 'tpv:2026-11-03T15:55:30Z|60.00'))
) q order by o;
