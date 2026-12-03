-- scripts/conta/produccion/cuentas/a20d-cobro-874.sql
--
-- A20d (0400) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves, códigos y
-- números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en staging,
--      «sin la empresa de QBO»): cobrado · nueva · existente · pendiente · suplidos · diferencia · cuadra. Medido el 03/12:
--      3019858 · 2423201 · 339997 · 156660 · 100000 · 0 · true. Con la tanda, lo mismo.
--   2. Los cobros en «pendiente» de la relación que el plan del banco deja listos para «Añadir N cobros a las facturas» (su
--      decisión de facturar sale al céntimo: con líneas, que suman lo cobrado con su cantidad y su precio como Cegid; sin
--      líneas, con una base de céntimos al 21 %) y los que no: cuántos · cuánto (listos 6 · 147980 y sin salir 1 · 8680 →
--      listos 7 · 156660 y sin salir 0 · 0). Lo que no sale es la diferencia de «Facturar el mes».
--   3. Los dos cobros en conta_banco_cobro: estado · código de su ficha · decidido · cobro (sin_cliente · - · no · 0.00 →
--      casado · 874 · sí · 86.80; y lo mismo con el 1273 y 629.20).
--   4. La decisión del 874: decisión/cliente/concepto · texto · línea (facturar/874/00010 · - · sin línea →
--      facturar/874/00010 · Servicios… · 1.000 × 71.7355 = 8680).
--   5. Las 4 líneas del 1273 (cuántas · cuánto · huella): no cambian.
--   6. Fichas de cobro con el 874 y con el 1273 en QBO (0 · 0 → 1 · 1); las de la ficha del 874 en todas las empresas (1 → 2).
--   7. Lo del 723 y el 726 (sus cobros de noviembre y sus fichas de cobro en QBO, con su huella): no cambian.
--   8. Pendientes abiertos de QBO: cuántos y cuánto (no cambian).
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
  -- quieta: como la 1; las decisiones y sus líneas solo las escriben la tanda y los botones de «Facturar el mes»
  select 2, 'Relación de noviembre · cobros pendientes que salen listos · cuántos · cuánto · los que no salen · cuántos · cuánto',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select 'listos ' || count(*) filter (where s.sale) || ' · ' || coalesce(sum(s.cent) filter (where s.sale), 0)
            || ' · sin salir ' || count(*) filter (where not s.sale) || ' · ' || coalesce(sum(s.cent) filter (where not s.sale), 0)
       from (select (c->>'pendiente_cent')::bigint cent,
                    case when exists (select 1 from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = c->>'clave')
                      then (select (public._conta_cifras_como_cegid(jsonb_agg(jsonb_build_object('concepto', l.concepto, 'texto', l.texto, 'cantidad', l.cantidad, 'precio', l.precio,
                                      'retencion', coalesce(l.retencion, false)) order by l.n))->>'total_cent')::bigint = (c->>'pendiente_cent')::bigint
                              and bool_and(l.precio is not null and l.cantidad is not null)
                              and sum(l.cent) = (c->>'pendiente_cent')::bigint
                              from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = c->>'clave')
                      else exists (select 1 from generate_series(floor((c->>'pendiente_cent')::numeric / 1.21)::int - 1, ceil((c->>'pendiente_cent')::numeric / 1.21)::int + 1) b
                                    where round(b * 1.21) = (c->>'pendiente_cent')::bigint) end sale
               from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c
              where c->>'donde' = 'pendiente' and c->>'clave' like 'mov:%') s) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: el motor del banco solo vuelve a pasar al leer un extracto, que nadie lee durante el ensayo
  select 3 o, 'Los cobros de 86,80 € del 29/11 y 629,20 € del 28/11 · estado · código de su ficha · decidido · cobro' clave,
    coalesce((select string_agg(b.estado || ' · ' || coalesce((select k.codigo_cliente::text from public.conta_cobro_cliente k where k.company_id = b.company_id and k.party_id = b.party_id), '-')
                     || ' · ' || case when b.decidido_en is null then 'no' else 'sí' end || ' · ' || b.cobro, ' | ' order by b.fecha desc)
                from public.conta_banco_cobro b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
                 and b.movement_id in ('b400ea61-00ca-461a-ad6e-9e58d135f4a0', '11f66ee7-a01f-481f-8aae-63c772d1c089')), 'no están') valor
  union all
  -- quieta: la decisión y su línea solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'La decisión del cobro de 86,80 € · decisión/cliente/concepto · texto · línea',
    coalesce((select d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.concepto, '-') || ' · ' || coalesce(d.texto, '-') from public.conta_banco_decision d
               where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave = 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0'), 'sin decisión')
    || ' · ' || coalesce((select string_agg(l.cantidad || ' × ' || l.precio || ' = ' || l.cent, ' + ' order by l.n) from public.conta_banco_decision_linea l
                          where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0'), 'sin línea')
  union all
  -- quieta: como la 4
  select 5, 'Las líneas del 1273 · cuántas · cuánto · huella',
    (select count(*) || ' · ' || coalesce(sum(l.cent), 0) || ' · ' || coalesce(left(md5(string_agg(concat_ws('/', l.n, l.concepto, l.texto, l.cent, l.cantidad, l.precio, l.retencion), '|' order by l.n)), 12), '-')
       from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089')
  union all
  -- quieta: las fichas de cobro solo las escriben la tanda, «Atar» y la lectura de GoCardless, que nadie lanza en el ensayo
  select 6, 'Fichas de cobro con el 874 · con el 1273 en QBO · fichas de cobro de la ficha del 874 (todas las empresas)',
    (select count(*) from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente = 874)
    || ' · ' || (select count(*) from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente = 1273)
    || ' · ' || (select count(*) from public.conta_cobro_cliente where party_id = '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1')
  union all
  -- quieta: como la 3 y la 6
  select 7, 'Lo del 723 y el 726 en QBO · cobros de noviembre con su decisión (cuántos · huella) · sus fichas de cobro (cuántas · huella)',
    (select count(*) || ' · ' || coalesce(left(md5(string_agg(b.movement_id || '=' || b.estado || '/' || coalesce(b.party_id::text, '-') || '/' || b.cobro, '|' order by b.movement_id)), 12), '-')
       from public.conta_banco_cobro b join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
      where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and b.mes = date '2026-11-01' and d.cliente in (723, 726))
    || ' · ' ||
    (select count(*) || ' · ' || coalesce(left(md5(string_agg(k.party_id || '=' || k.codigo_cliente || '/' || k.updated_at, '|' order by k.codigo_cliente)), 12), '-')
       from public.conta_cobro_cliente k where k.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and k.codigo_cliente in (723, 726))
  union all
  -- quieta: Pendientes solo lo abren y lo cierran la tanda y «Dejar para después» / «Resolver», que nadie pulsa en el ensayo
  select 8, 'Pendientes abiertos de QBO · cuántos · cuánto',
    (select count(*) || ' · ' || coalesce(sum(p.importe), 0) from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null)
) q order by o;
