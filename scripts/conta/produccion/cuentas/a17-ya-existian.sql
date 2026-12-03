-- scripts/conta/produccion/cuentas/a17-ya-existian.sql
--
-- A17 (0910) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves, códigos y
-- números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en staging,
--      «sin la empresa de QBO»): cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra. Medido el 03/12:
--      3019858 · 2431621 · 277817 · 210420 · 100000 · 0 · true. Con la tanda: existente 331577 (+53760), pendiente 156660
--      (−53760); lo demás, igual.
--   2. «Pagos de facturas que ya existían»: cuántas facturas distintas (15 → 16) y cuánto (277817 → 331577).
--   3. El cobro de 537,60 € del 12/11 en la relación: cliente/donde/factura de cada parte (159/pendiente/sin número →
--      159/existente/2026/1/2746).
--   4. Su decisión (ninguna → paga_factura/159/1/2746) y sus Pendientes abiertos (1 → 0).
--   5. Pendientes abiertos de QBO: cuántos y cuánto (10 · 2297.80 → 9 · 1760.20).
--   6. Partes y líneas de decisiones de toda la empresa, y las líneas vivas de noviembre: no cambian.
-- Los «claims» se ponen solo para las medidas 1 a 3 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia en los minutos del ensayo y
  -- se mira antes y después de la vuelta atrás en el mismo run; lo demás solo lo cambian la tanda y los botones de «Facturar el mes»
  select 1 o, 'Relación de noviembre · cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_nueva_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || (r->>'pendiente_cent')
            || ' · ' || (r->>'suplido_recibido_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1
  select 2, 'Relación de noviembre · pagos de facturas que ya existían · facturas · céntimos',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select count(distinct p->>'factura') || ' · ' || coalesce(sum((p->>'cent')::bigint), 0)
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x,
            jsonb_array_elements(x.r->'cobros') c, jsonb_array_elements(c->'partes') p
      where p->>'que' = 'existente') else 'sin la empresa de QBO' end
  union all
  -- quieta: como la 1
  select 3, 'Relación de noviembre · el cobro de 537,60 € del 12/11 · clave=cliente/donde/factura de cada parte',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select coalesce(string_agg((c->>'clave') || '=' || coalesce(c->>'cliente', '-') || '/' || (c->>'donde') || '/' ||
              (select string_agg((p->>'que') || ':' || coalesce(p->>'factura', 'sin número') || ':' || (p->>'cent'), '+') from jsonb_array_elements(c->'partes') p), ' '), 'ninguno')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c
      where c->>'clave' = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8') else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: la decisión y el pendiente de este cobro solo los escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4 o, 'El cobro de 537,60 € del 12/11 · decisión/cliente/factura · pendientes abiertos' clave,
    coalesce((select d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.factura, '-') from public.conta_banco_decision d
               where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8'), 'sin decisión')
    || ' · ' || (select count(*) from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
                   and p.clave = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8' and p.deshecho_at is null and p.resuelto_at is null) valor
  union all
  -- quieta: Pendientes solo lo abren y lo cierran la tanda y «Dejar para después» / «Resolver», que nadie pulsa en el ensayo
  select 5, 'Pendientes abiertos de QBO · cuántos · cuánto',
    (select count(*) || ' · ' || coalesce(sum(p.importe), 0) from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null)
  union all
  -- quieta: solo las escriben las tandas y «Repartir» o «Facturar con este concepto» de «Facturar el mes», que nadie pulsa en el ensayo
  select 6, 'Partes y líneas de decisiones de la empresa · partes · huella · líneas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(p.clave || '=' || p.factura || ':' || p.cent, '|' order by p.clave, p.factura)), '-')
       from public.conta_banco_decision_parte p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
    || ' · ' ||
    (select count(*) || ' · ' || coalesce(md5(string_agg(l.clave || '#' || l.n || '=' || l.concepto || ':' || l.cent, '|' order by l.clave, l.n)), '-')
       from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 7, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
) q order by o;
