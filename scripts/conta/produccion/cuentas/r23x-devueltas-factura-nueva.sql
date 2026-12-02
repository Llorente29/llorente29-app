-- scripts/conta/produccion/cuentas/r23x-devueltas-factura-nueva.sql
--
-- R23x · 1625 y 1635 · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves,
-- códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en staging,
--      «sin la empresa de QBO»): cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra. Con la tanda:
--      medido el 02/12 (con la 1330 de la A05 ya aplicada): cobrado 30.198,58 · nueva 24.078,69 · existente 3.992,09 ·
--      pendiente 1.127,80 · suplidos 1.000,00 · diferencia 0. Con la tanda: existente 3.316,77 (−675,32 €: 84,70 + 74,60 por la
--      regla; 100,00 + 338,80 + 18,22 + 60,00 por la 1635); nueva igual (los 338,80 € del 54 pasan del 16/11 al 13/11: UNA vez);
--      pendiente 1.803,12 (+675,32); cobrado, suplidos y diferencia (0), igual.
--   2. Los cobros de la revisión de QBO del 01/12 y el del 16/11 en la relación: clave=cliente/donde/factura de cada parte.
--   3. Las decisiones de los cobros de 100,00 € (01/11), 338,80 € (13/11 y 16/11), 18,22 € (11/11) y 60,00 € (10/11): decisión/cliente/concepto/factura/quién.
--   4. Las partes y las líneas de toda la empresa: cuántas y su huella.
--   5. Las líneas mandadas de noviembre (vivas): no cambian.
-- Los «claims» se ponen solo para las medidas 1 y 2 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia en los minutos del ensayo y se
  -- mira antes y después de la vuelta atrás en el mismo run; lo demás solo lo cambian la tanda y los botones de «Facturar el mes»
  select 1 o, 'Relación de noviembre · cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_nueva_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || (r->>'pendiente_cent')
            || ' · ' || (r->>'suplido_recibido_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1
  select 2, 'Relación de noviembre · los 7 cobros de la revisión (con el del 16/11) de QBO del 01/12 · clave=cliente/donde/factura de cada parte',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select coalesce(string_agg((c->>'clave') || '=' || coalesce(c->>'cliente', '-') || '/' || (c->>'donde') || '/' ||
              (select string_agg((p->>'que') || ':' || coalesce(p->>'factura', 'sin número') || ':' || (p->>'cent'), '+' order by p->>'que', p->>'factura') from jsonb_array_elements(c->'partes') p), ' ' order by c->>'clave'), 'ninguno')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c
      where c->>'clave' in ('mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'mov:3112c543-d4c8-4b1a-9843-1c64ae15b8f2', 'mov:bd5eb5a9-cedd-4887-aedb-4fb94367a398',
                            'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'mov:b346eefb-b9ed-436c-a235-4b9d28bc7792', 'mov:e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9')) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: las decisiones de estos 4 cobros solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 3 o, 'Decisiones de los cobros de 100,00 (01/11), 338,80 (13/11 y 16/11), 18,22 (11/11) y 60,00 (10/11) · clave=decisión/cliente/concepto/factura/quién' clave,
    (select count(*) || ' · ' || coalesce(string_agg(d.clave || '=' || d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.concepto, '-') || '/' || coalesce(d.factura, '-') || '/' || coalesce(d.quien, '-'), ' ' order by d.clave), '-')
       from public.conta_banco_decision d
      where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave in ('mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'mov:b346eefb-b9ed-436c-a235-4b9d28bc7792', 'mov:e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9')) valor
  union all
  -- quieta: solo las escriben las tandas y «Repartir» o «Facturar con este concepto» de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'Partes y líneas de decisiones de la empresa · partes · huella · líneas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(p.clave || '=' || p.factura || ':' || p.cent, '|' order by p.clave, p.factura)), '-')
       from public.conta_banco_decision_parte p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
    || ' · ' ||
    (select count(*) || ' · ' || coalesce(md5(string_agg(l.clave || '#' || l.n || '=' || l.concepto || ':' || l.cent, '|' order by l.clave, l.n)), '-')
       from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  -- (la 1635 solo les cambia el cobro de origen a tres: ni cuántas, ni cuánto, ni de quién)
  select 5, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
  union all
  -- quieta: solo la 1635 las mueve; «Mandar a Cegid» no se pulsa en el ensayo
  select 6, 'Las incidencias 2, 3 y 4 del 54 · incidencia=cobro de origen (16/11 o 13/11)',
    (select coalesce(string_agg(i.incidencia || '=' || case when i.origen_clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931' then '13/11'
                                                          when i.origen_clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b' then '16/11' else '-' end, ' ' order by i.incidencia), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.cliente = 54 and i.incidencia in (2, 3, 4) and i.mes = '2026-11')
  union all
  -- quieta: Pendientes solo lo abren la 1635 y «Dejar para después», que nadie pulsa en el ensayo
  select 7, 'Pendientes abiertos de QBO · cuántos · cuánto · el de 100,00 € y el del 16/11 (tipo)',
    (select count(*) || ' · ' || coalesce(sum(p.importe), 0) || ' · ' ||
            coalesce(string_agg(case when p.clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f' then '01/11=' || p.tipo when p.clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b' then '16/11=' || p.tipo end, ' '), '-')
       from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null)
) q order by o;
