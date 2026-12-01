-- scripts/conta/produccion/cuentas/r23l-cobros-qbo-noviembre.sql
--
-- R23l · tanda 1 (2110 y 2111) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa de QBO, en
--      staging, «sin la empresa de QBO»): lo cobrado (no cambia), lo que va a facturas que ya existen (+907,13 € con la
--      tanda), lo pendiente (−907,13 €), la diferencia (0) y si cuadra.
--   2. Las líneas mandadas de noviembre (vivas): cuántas, cuánto y su cliente. No cambian.
--   3. Las decisiones y las partes de los 12 cobros (0 → 12 y 0 → 2 con la tanda).
--   4. Los 12 pendientes, fila entera; los códigos 195 y 726 en su ficha y las filas enteras de las dos fichas; los apuntes
--      de «Atar al N» de la tanda (para que la vuelta atrás deje EXACTAMENTE lo de antes).
-- Los «claims» se ponen solo para la medida 1 y se quitan al final: lo que venga después corre como antes.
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
  -- quieta: como la 1
  select 2, 'Relación de noviembre · facturas · total · huella cliente:total',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select jsonb_array_length(r->'facturas') || ' · ' || (r->>'total_facturas') || ' · ' ||
            coalesce(md5((select string_agg(coalesce(f->>'cliente', '-') || ':' || (f->>'total_cent') || ':' || coalesce(f->>'estado', '-'), '|' order by f->>'cliente', f->>'total_cent', f->>'estado')
                           from jsonb_array_elements(r->'facturas') f)), '-')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 3 o, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente' clave,
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada')) valor
  union all
  -- quieta: las decisiones de estos 12 cobros solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'Decisiones de los 12 cobros · cuántas · huella clave=decisión/cliente/concepto/factura',
    (select count(*) || ' · ' || coalesce(md5(string_agg(d.clave || '=' || d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.concepto, '-') || '/' || coalesce(d.factura, '-'), '|' order by d.clave)), '-')
       from public.conta_banco_decision d
      where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave in (
        'mov:fc696dc7-319d-4393-801a-9a661468c49e', 'mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'mov:b4db245c-f639-49a1-bf90-b5addae797ef',
        'mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'mov:5c44f47a-641f-41b1-901b-01652e688245',
        'mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'mov:524c9f76-5b3b-4829-930a-f52392154d50', 'mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6'))
  union all
  -- quieta: la tabla es nueva (2110) y solo la escribe la tanda
  select 5, 'Partes (lo que un cobro paga de cada factura) · cuántas · huella',
    case when to_regclass('public.conta_banco_decision_parte') is null then 'sin la tabla' else
    (xpath('/row/v/text()', query_to_xml('select count(*) || '' · '' || coalesce(md5(string_agg(p.clave || ''='' || p.factura || '':'' || p.cent, ''|'' order by p.clave, p.factura)), ''-'') v
       from public.conta_banco_decision_parte p where p.company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''', false, true, '')))[1]::text end
  union all
  -- quieta: los pendientes solo los escriben «Dejar para después», «Resolver» y «Deshacer» de «Facturar el mes», y la tanda
  select 6, 'Filas enteras · conta_factura_pendiente (los 12)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(p)::text, '|' order by p.id)), '-') from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.clave in (
        'mov:fc696dc7-319d-4393-801a-9a661468c49e', 'mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'mov:b4db245c-f639-49a1-bf90-b5addae797ef',
        'mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'mov:5c44f47a-641f-41b1-901b-01652e688245',
        'mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'mov:524c9f76-5b3b-4829-930a-f52392154d50', 'mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6'))
  union all
  -- quieta: el código de cliente solo lo escribe «Atar al N» (una persona) y la tanda
  select 7, 'Códigos de Cegid 195 y 726 · en qué ficha',
    (select coalesce(string_agg(c.codigo_cliente || '=' || c.party_id, ' ' order by c.codigo_cliente), 'ninguno')
       from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (195, 726))
  union all
  -- quieta: el casado de GoCardless de estas dos fichas solo lo cambia la lectura de la noche (03:00) o una persona
  select 8, 'Filas enteras · conta_cobro_cliente (las 2 fichas)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(c)::text, '|' order by c.party_id)), '-') from public.conta_cobro_cliente c
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.party_id in ('88b0db26-418d-4efe-8af4-4ee27af75276', 'b5961a44-6230-418a-9ef4-68c260cfcdb6'))
  union all
  -- quieta: solo las escriben «Atar al N» y la tanda
  select 9, 'Apuntes de «Atar al N» de la tanda',
    (select count(*)::text from public.conta_cegid_atado a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.quien = 'QBO vía Julio (30/11, R23l)')
) q order by o;
