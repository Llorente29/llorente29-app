-- scripts/conta/produccion/cuentas/r23m-suplido-recibido-y-lineas.sql
--
-- R23m · tanda 2 (2120 y 2121) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (como el administrador de QBO; sin la empresa, «sin la empresa
--      de QBO»): lo cobrado (no cambia), existente, suplidos recibidos, pendiente, diferencia (0) y si cuadra.
--   2. Las líneas mandadas de noviembre (vivas): no cambian.
--   3. Las decisiones de los 5 cobros, sus líneas y sus partes; la corrección de la línea de 1.000,00 €; las 555 de QBO y los
--      asientos propuestos de la serie 4 de noviembre; el cliente de GoCardless CU01K9K6J6H4XA, su enlace y la ficha 725; y
--      los 7 pendientes, fila entera (para que la vuelta atrás deje EXACTAMENTE lo de antes).
-- Los «claims» se ponen solo para la medida 1 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia el ensayo (minutos) y
  -- se mira antes y después de la vuelta atrás en el mismo run; la tanda no toca cobros ni facturas
  select 1 o, 'Relación de noviembre · cobrado · existente · suplido recibido · pendiente · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || coalesce(r->>'suplido_recibido_cent', '-') || ' · ' || (r->>'pendiente_cent')
            || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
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
  -- quieta: las decisiones de estos 5 cobros solo las escriben la tanda y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 4, 'Decisiones de los 5 cobros · filas enteras',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(d)::text, '|' order by d.clave)), '-') from public.conta_banco_decision d
      where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.clave in ('mov:f813b716-33c5-482d-b48a-faca4487b379', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b',
        'mov:18cc8780-5a26-4d97-af0b-894098c74d70', 'mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f'))
  union all
  -- quieta: la tabla es nueva (2120) y solo la escribe la tanda
  select 5, 'Líneas de decisiones · cuántas · huella',
    case when to_regclass('public.conta_banco_decision_linea') is null then 'sin la tabla' else
    (xpath('/row/v/text()', query_to_xml('select count(*) || '' · '' || coalesce(md5(string_agg(l.clave || '':'' || l.n || '':'' || l.concepto || '':'' || l.cent, ''|'' order by l.clave, l.n)), ''-'') v
       from public.conta_banco_decision_linea l where l.company_id = ''58e574ec-012a-4483-9f5b-3501cc023ba4''', false, true, '')))[1]::text end
  union all
  -- quieta: solo las escriben las tandas del R23l y el R23m
  select 6, 'Partes (pagos a facturas que ya existen) · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(p.clave || '=' || p.factura || ':' || p.cent, '|' order by p.clave, p.factura)), '-')
       from public.conta_banco_decision_parte p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  union all
  -- quieta: las correcciones de esta línea solo las escriben «Corregir» en «Revisar las facturas» (nadie en el ensayo) y la tanda
  select 7, 'Correcciones de la línea de 1.000,00 € · filas enteras',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by x.id)), '-') from public.conta_factura_correccion x
      where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and x.clave = 'tpv:2026-11-05T08:37:18Z|1000.00')
  union all
  -- quieta: las 555 solo las abren la emisión (no en el ensayo), una persona en el plan contable y la tanda
  select 8, 'Cuentas 555 de QBO · cuántas · huella código=nombre',
    (select count(*) || ' · ' || coalesce(md5(string_agg(a.code || '=' || a.name, '|' order by a.code)), '-') from public.company_account a
      where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.code like '555%')
  union all
  -- quieta: los asientos propuestos de cobros de QBO solo los escriben la preparación de GoCardless (no en el ensayo) y la tanda
  select 9, 'Asientos propuestos de cobros (serie 4) de QBO de noviembre · cuántos',
    (select count(*)::text from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.series = 4 and e.status = 'propuesto'
        and e.entry_date >= '2026-11-01' and e.entry_date < '2026-12-01')
  union all
  -- quieta: el casado solo lo cambia la lectura de GoCardless de la noche (03:00) o una persona en la ficha
  select 10, 'GoCardless CU01K9K6J6H4XA · enlace, cliente y ficha 725 · filas enteras',
    md5(concat_ws('|',
      (select to_jsonb(e)::text from public.conta_gc_enlace e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.gc_cliente_id = 'CU01K9K6J6H4XA'),
      (select to_jsonb(g)::text from public.conta_gc_cliente g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.gc_id = 'CU01K9K6J6H4XA'),
      (select to_jsonb(c)::text from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.party_id = '7ea5b89a-924c-4c3a-9426-99a4e606f278'),
      (select count(*)::text from public.conta_gestoria_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.gc_cliente_id = 'CU01K9K6J6H4XA')))
  union all
  -- quieta: los pendientes solo los escriben «Dejar para después», «Resolver» y «Deshacer» de «Facturar el mes», y la tanda
  select 11, 'Filas enteras · conta_factura_pendiente (los 7)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(p)::text, '|' order by p.id)), '-') from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.clave in ('mov:f813b716-33c5-482d-b48a-faca4487b379', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b',
        'mov:18cc8780-5a26-4d97-af0b-894098c74d70', 'mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f',
        'gc:PM01XYP11R4M1T7ANT4WW2CPFGXZ', 'gc:PM01XYC330ZR0EDJR0J58B92GYAD'))
) q order by o;
