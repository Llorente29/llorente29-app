-- scripts/conta/produccion/cuentas/r23j-decisiones-noviembre.sql
--
-- R23j · Las decisiones de QBO del 30/11 (1910) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, códigos y números (T11).
--   1. La relación de cobros y facturas de noviembre de QBO (sin la empresa de QBO, en staging, «sin la empresa de QBO») (conta_qbo_relacion_del_mes, leída como el administrador de
--      QBO, como g04-indices.sql): lo cobrado, la diferencia, si cuadra y las facturas (número, total y cliente:total).
--      La 1910 no toca líneas, cobros ni facturas: tiene que salir igual con la tanda y después.
--   2. Las líneas mandadas de noviembre (vivas): cuántas, cuánto y su cliente. No cambian.
--   3. Los cinco códigos de Cegid: a qué ficha (0 → 5 con la tanda).
--   4. Los cinco clientes de GoCardless: a qué ficha, por quién, y la fila entera de cada tabla que toca (para que la vuelta
--      atrás deje EXACTAMENTE lo de antes, con sus fechas).
-- Los «claims» se ponen solo para la medida 1 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia el ensayo (minutos) y
  -- se mira antes y después de la vuelta atrás en el mismo run; la 1910 no toca cobros, líneas ni facturas
  select 1 o, 'Relación de noviembre · cobrado · diferencia · cuadra (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'diferencia_cent') || ' · ' || (r->>'cuadra')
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
  -- quieta: el código de cliente solo lo escribe «Atar al N» (una persona) y la 1910
  select 4, 'Códigos de Cegid 749, 800, 821, 826 y 508 · en qué ficha',
    (select coalesce(string_agg(c.codigo_cliente || '=' || c.party_id, ' ' order by c.codigo_cliente), 'ninguno')
       from public.conta_cobro_cliente c
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (749, 800, 821, 826, 508))
  union all
  -- quieta: el casado solo lo cambia la lectura de GoCardless de la noche (03:00) o una persona en la ficha
  select 5, 'Clientes de GoCardless · a qué código · por quién',
    (select coalesce(string_agg(g.gc_id || '=' || coalesce((select c.codigo_cliente::text from public.conta_cobro_cliente c where c.company_id = g.company_id and c.party_id = g.party_id), '-')
                       || '/' || coalesce(g.casado_por, '-'), ' ' order by g.gc_id), 'ninguno')
       from public.conta_gc_cliente g
      where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and g.gc_id in ('CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'))
  union all
  -- quieta: como la 5
  select 6, 'Filas enteras · conta_gc_cliente (los 5)',
    (select coalesce(md5(string_agg(to_jsonb(g)::text, '|' order by g.gc_id)), '-') from public.conta_gc_cliente g
      where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and g.gc_id in ('CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'))
  union all
  -- quieta: como la 5
  select 7, 'Filas enteras · conta_gc_enlace (los 5)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(e)::text, '|' order by e.gc_cliente_id)), '-') from public.conta_gc_enlace e
      where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and e.gc_cliente_id in ('CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'))
  union all
  -- quieta: como la 5
  select 8, 'Filas enteras · conta_cobro_cliente (las 11 fichas)',
    (select count(*) || ' · ' || coalesce(md5(string_agg(to_jsonb(c)::text, '|' order by c.party_id)), '-') from public.conta_cobro_cliente c
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.party_id in (
        'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79', '1e19ccb2-549b-40b2-9660-77f1eb9973ea', '66b5622b-21b1-42f4-bcec-6576dc061253', 'b9bd9b9c-2682-4486-84f0-de1561f0a512',
        '814ff88d-5a6c-41e0-b8ef-0a98a20694c8', '67551484-bac4-4c61-8daa-a40b075cadd2', 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc', '3a603a26-8a7e-4996-81c6-295ad2079012',
        '74602ca5-4e01-4013-b736-b4ca0a6ce012', 'a9f70f1c-e22a-408c-90b0-c2e3cac78563', 'f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'))
  union all
  -- quieta: como la 5
  select 9, 'Mandatos de Sumied de los 5 · a qué ficha',
    (select count(*) || ' · ' || coalesce(md5(string_agg(cm.id || '=' || cm.party_id, '|' order by cm.id)), '-')
       from public.conta_mandato cm join public.conta_gc_mandato gm on gm.company_id = cm.company_id and gm.gc_id = cm.gc_mandato_id
      where cm.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
        and gm.gc_cliente_id in ('CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'))
  union all
  -- quieta: solo las escriben una persona en la ficha y la 1910
  select 10, 'Decisiones de enlace de los 5 · atados a mano de la 1910',
    (select count(*) from public.conta_gestoria_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.tipo = 'enlace'
        and d.gc_cliente_id in ('CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'))::text || ' · ' ||
    (select count(*) from public.conta_cegid_atado a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.quien = 'QBO vía Julio (30/11)')::text
) q order by o;
