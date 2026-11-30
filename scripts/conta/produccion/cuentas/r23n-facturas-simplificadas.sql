-- scripts/conta/produccion/cuentas/r23n-facturas-simplificadas.sql
--
-- R23n · tanda 3 (2230 y 2231) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa, «sin la empresa
--      de QBO»): lo cobrado (no cambia), factura nueva, existente, suplidos recibidos, pendiente, diferencia (0) y si cuadra;
--      y sus facturas.
--   2. Las líneas mandadas de noviembre (vivas): no cambian.
--   3. Las decisiones de los 4 cobros de las simplificadas y la del suplido de 1.000,00 €; la serie S; los 4 pendientes; lo
--      pagado antes de la 1/2515 y la 1/2275; las simplificadas emitidas y las facturas de la serie S: filas enteras (para que
--      la vuelta atrás deje EXACTAMENTE lo de antes); y las fichas d179c3c9 y 3570aa46 (NIF, archivada, su código, su atado, la junta y su pendiente).
-- Los «claims» se ponen solo para la medida 1 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia el ensayo (minutos) y
  -- se mira antes y después de la vuelta atrás en el mismo run; la tanda no toca cobros ni facturas
  select 1 o, 'Relación de noviembre · cobrado · nueva · existente · suplido recibido · pendiente · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_nueva_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || coalesce(r->>'suplido_recibido_cent', '-')
            || ' · ' || (r->>'pendiente_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1
  select 2, 'Relación de noviembre · facturas · total · huella cliente:total:estado:serie',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select jsonb_array_length(r->'facturas') || ' · ' || (r->>'total_facturas') || ' · ' ||
            coalesce(md5((select string_agg(coalesce(f->>'cliente', '-') || ':' || (f->>'total_cent') || ':' || coalesce(f->>'estado', '-') || ':' || coalesce(f->>'serie', '-'), '|'
                             order by f->>'cliente', f->>'total_cent', f->>'estado', f->>'serie')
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
  -- quieta: las decisiones de estos 5 cobros solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'Decisiones de los 4 cobros de las simplificadas y del suplido de 1.000,00 € · filas enteras',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(d)::text, '|' order by d.clave)), '-') from public.conta_banco_decision d
      where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave in ('mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', 'mov:5e60ed45-e594-44ce-a510-e06f2c002365',
        'tpv:2026-11-09T14:43:54Z|60.00', 'tpv:2026-11-16T20:12:04Z|96.80', 'tpv:2026-11-05T08:37:18Z|1000.00'))
  union all
  -- quieta: las series de QBO solo las escriben «Facturar con Sumied» (nadie lo enciende en el ensayo) y la tanda
  select 5, 'Series de facturas de QBO · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(s.code || ':' || s.doc_type || ':' || coalesce(s.formato, '-') || ':' || s.is_active, '|' order by s.code)), '-')
       from public.invoice_series s where s.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  union all
  -- quieta: los pendientes solo los escriben «Dejar para después», «Resolver» y «Deshacer» de «Facturar el mes», y la tanda
  select 6, 'Filas enteras · conta_factura_pendiente (los 4)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(p)::text, '|' order by p.id)), '-') from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.clave in ('mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d', 'mov:5e60ed45-e594-44ce-a510-e06f2c002365',
        'tpv:2026-11-09T14:43:54Z|60.00', 'tpv:2026-11-16T20:12:04Z|96.80'))
  union all
  -- quieta: la tabla es nueva (2230) y solo la escribe la tanda
  select 7, 'Lo pagado antes (conta_factura_pago_anterior) · cuántas · huella',
    case when to_regclass('public.conta_factura_pago_anterior') is null then 'sin la tabla' else
    (xpath('/row/v/text()', query_to_xml('select count(*) || '' · '' || coalesce(md5(string_agg(x.factura || '':'' || coalesce(x.fecha::text, ''-'') || '':'' || x.cent, ''|'' order by x.factura, x.fecha)), ''-'') v
       from public.conta_factura_pago_anterior x where x.company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''', false, true, '')))[1]::text end
  union all
  -- quieta: la tabla es nueva (2230) y solo la escribe «Emitir las simplificadas», que nadie pulsa en el ensayo
  select 8, 'Simplificadas emitidas · cuántas',
    case when to_regclass('public.conta_qbo_simplificada_emitida') is null then 'sin la tabla' else
    (xpath('/row/v/text()', query_to_xml('select count(*)::text v from public.conta_qbo_simplificada_emitida e where e.company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''', false, true, '')))[1]::text end
  union all
  -- quieta: solo las escribe «Emitir», que nadie pulsa en el ensayo
  select 9, 'Facturas de la serie S de QBO · cuántas',
    (select count(*)::text from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.series_code = 'S')
  union all
  -- quieta: las fichas, su código, su atado y sus juntas solo los cambian la ficha del cliente, «Atar» y «Juntar con…», que nadie
  -- toca en el ensayo, y la tanda
  select 10, 'Fichas d179c3c9 y 3570aa46 · NIF sí/no y archivada · filas de cobro (enteras) · atados · juntas vivas · su pendiente (entero)',
    md5(concat_ws('|',
      (select string_agg(p.id || ':' || (p.tax_id is not null) || ':' || (p.archived_at is not null), ',' order by p.id) from public.party p
        where p.id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
      (select string_agg(to_jsonb(c)::text, ',' order by c.party_id) from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and c.party_id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
      (select count(*)::text from public.conta_cegid_atado a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and a.party_id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
      (select count(*)::text from public.conta_cliente_union u where u.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and u.deshecho_at is null
        and u.kept_party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56'),
      (select to_jsonb(x)::text from public.conta_factura_pendiente x where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and x.clave = 'ficha:nif:d179c3c9-98c7-4842-85b3-bb30772cab02')))
) q order by o;
