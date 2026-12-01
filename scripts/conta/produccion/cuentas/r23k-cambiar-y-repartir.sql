-- scripts/conta/produccion/cuentas/r23k-cambiar-y-repartir.sql
--
-- R23k · «Cambiar el cliente» y «Repartir un cobro» (2010) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y
-- después. SOLO LEE. Solo números y huellas (T11). La 2010 no cambia ninguna fila: la relación de noviembre de QBO tiene
-- que salir IGUAL con la relación nueva (no hay ningún cobro repartido todavía), y las líneas mandadas, igual.
-- La relación se lee como el administrador de QBO (como g04-indices.sql y r23j-decisiones-noviembre.sql); los «claims»
-- se quitan al final.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (solo la relación)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado de noviembre solo crece con una lectura de GoCardless o del banco, que no cambia el ensayo (minutos)
  select 1 o, 'Relación de noviembre · cobrado · nueva · existente · pendiente · diferencia (céntimos)' clave,
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (r->>'cobrado_cent') || ' · ' || (r->>'con_factura_nueva_cent') || ' · ' || (r->>'con_factura_existente_cent') || ' · ' || (r->>'pendiente_cent') || ' · ' || (r->>'diferencia_cent')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end valor
  union all
  -- quieta: como la 1
  select 2, 'Relación de noviembre · huella de los cobros y las facturas',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select md5(coalesce((select string_agg((c->>'clave') || ':' || (c->>'importe_cent') || ':' || (c->>'nueva_cent') || ':' || (c->>'existente_cent') || ':' || (c->>'pendiente_cent'), '|' order by c->>'clave')
                           from jsonb_array_elements(r->'cobros') c), '') || '#' ||
                coalesce((select string_agg(coalesce(f->>'cliente', '-') || ':' || (f->>'total_cent') || ':' || coalesce(f->>'estado', '-'), '|' order by f->>'cliente', f->>'total_cent', f->>'estado')
                           from jsonb_array_elements(r->'facturas') f), ''))
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer», «Retirar de Cegid» y los dos botones nuevos, que nadie pulsa durante el ensayo
  select 3 o, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · repartidas' clave,
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || count(*) filter (where i.gc_cobro_id like '%:reparto')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada')) valor
) q order by o;
