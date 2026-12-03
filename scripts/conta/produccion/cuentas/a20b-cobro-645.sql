-- scripts/conta/produccion/cuentas/a20b-cobro-645.sql
--
-- A20b (0200) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves, códigos y
-- números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en staging,
--      «sin la empresa de QBO»): cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra. Medido el 03/12:
--      3019858 · 2423201 · 339997 · 156660 · 100000 · 0 · true. Con la tanda, lo mismo: el cobro sigue «pendiente» (ahora del
--      645) hasta que Julio lo mande a Cegid.
--   2. El cobro de 100,00 € del 01/11 en la relación: cliente/donde (122/pendiente → 645/pendiente).
--   3. El cobro en conta_banco_cobro: estado · código de su ficha · decidido · cobro (por_confirmar · 122 · no · 0.00 →
--      casado · 645 · sí · 100.00).
--   4. Su decisión y su línea (ninguna → facturar/645/00016 · 1 × 82.6446 = 10000) y sus Pendientes abiertos (1 → 0).
--   5. Pendientes abiertos de QBO: cuántos y cuánto (9 · 1760.20 → 8 · 1660.20, si nadie resuelve otro).
--   6. Fichas de cobro con el código 645 en QBO (0 → 1) y las de la ficha del 645 en todas las empresas (1 → 2).
--   7. Lo del 122: sus líneas vivas de noviembre y sus cobros de GoCardless, con su huella: no cambian.
-- Los «claims» se ponen solo para las medidas 1 y 2 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia en los minutos del ensayo; lo
  -- demás solo lo cambian la tanda y los botones de «Facturar el mes»
  select 1 o, 'Relación de noviembre · cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_nueva_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || (r->>'pendiente_cent')
            || ' · ' || (r->>'suplido_recibido_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1
  select 2, 'Relación de noviembre · el cobro de 100,00 € del 01/11 · cliente/donde',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select coalesce(string_agg(coalesce(c->>'cliente', '-') || '/' || (c->>'donde'), ' '), 'ninguno')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c
      where c->>'clave' = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f') else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: el motor del banco solo vuelve a pasar al leer un extracto, que nadie lee durante el ensayo
  select 3 o, 'El cobro de 100,00 € del 01/11 · estado · código de su ficha · decidido · cobro' clave,
    coalesce((select b.estado || ' · ' || coalesce((select k.codigo_cliente::text from public.conta_cobro_cliente k where k.company_id = b.company_id and k.party_id = b.party_id), '-')
                     || ' · ' || case when b.decidido_en is null then 'no' else 'sí' end || ' · ' || b.cobro
                from public.conta_banco_cobro b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and b.movement_id = '20e6a7d0-c2ab-43ed-adb1-89ce04c5948f'), 'no está') valor
  union all
  -- quieta: la decisión, su línea y el pendiente de este cobro solo los escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'El cobro de 100,00 € del 01/11 · decisión/cliente/concepto · línea · pendientes abiertos',
    coalesce((select d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.concepto, '-') from public.conta_banco_decision d
               where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f'), 'sin decisión')
    || ' · ' || coalesce((select string_agg(l.cantidad || ' × ' || l.precio || ' = ' || l.cent, ' + ' order by l.n) from public.conta_banco_decision_linea l
                          where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f'), 'sin línea')
    || ' · ' || (select count(*) from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
                   and p.clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f' and p.deshecho_at is null and p.resuelto_at is null)
  union all
  -- quieta: Pendientes solo lo abren y lo cierran la tanda y «Dejar para después» / «Resolver», que nadie pulsa en el ensayo
  select 5, 'Pendientes abiertos de QBO · cuántos · cuánto',
    (select count(*) || ' · ' || coalesce(sum(p.importe), 0) from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null)
  union all
  -- quieta: las fichas de cobro solo las escriben la tanda, «Atar» y la lectura de GoCardless, que nadie lanza en el ensayo
  select 6, 'Fichas de cobro con el 645 en QBO · fichas de cobro de la ficha del 645 (todas las empresas)',
    (select count(*) from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente = 645)
    || ' · ' || (select count(*) from public.conta_cobro_cliente where party_id = 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76')
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid» y la lectura de GoCardless, que nadie lanza en el ensayo
  select 7, 'Lo del 122 en QBO · líneas vivas de noviembre (cuántas · cuánto · huella) · cobros de GoCardless de su ficha (cuántos · huella)',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(left(md5(string_agg(i.gc_cobro_id || '=' || i.total || '/' || i.estado, '|' order by i.gc_cobro_id)), 12), '-')
       from public.conta_cegid_incidencia i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.cliente = 122
        and i.estado in ('mandando', 'mandada', 'facturada'))
    || ' · ' ||
    (select count(*) || ' · ' || coalesce(left(md5(string_agg(g.gc_id || '=' || g.estado || ':' || g.importe, '|' order by g.gc_id)), 12), '-')
       from public.conta_gc_cobro g join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
       join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id
      where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and k.party_id = (select party_id from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente = 122))
) q order by o;
