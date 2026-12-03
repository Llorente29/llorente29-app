-- scripts/conta/produccion/cuentas/a17b-contasimple-54.sql
--
-- A17b (1010) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves, códigos y
-- números (T11).
--   1. La relación de noviembre de QBO (como el administrador de QBO; sin la empresa, «sin la empresa de QBO»): cobrado · nueva ·
--      existente · pendiente · suplidos · diferencia · cuadra. Medido el 03/12: 3019858 · 2425621 · 337577 · 156660 · 100000 · 0 ·
--      true. Con la tanda: nueva 2423201 (−2420), existente 339997 (+2420); lo demás, igual.
--   2. «Pagos de facturas que ya existían»: facturas distintas · céntimos (17 · 337577 → 18 · 339997).
--   3. El cobro del 13/11 del 54 en la relación: partes que/serie/factura/céntimos.
--   4. Contasimple del mes (la serie 3 que se emite): facturas · céntimos · ¿lleva la del 54? (11 · 50820 · sí → 10 · 48400 · no).
--   5. La corrección de la línea de Contasimple del 54 (ninguna → no_se_factura/ya_facturado/2026/3/123) y las revisiones vivas
--      de la serie 3 del 54 (cuántas · estado).
--   6. Las líneas vivas de noviembre y las decisiones: no cambian.
-- Los «claims» se ponen solo para las medidas 1 a 4 y se quitan al final: lo que venga después corre como antes.
select clave, valor from (select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select user_id::text from public.user_profiles where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and active and role = 'admin' order by created_at limit 1))::text, false) as x) p,
  lateral (select 'Medido como' clave, 'el administrador de QBO (relación y Contasimple)' valor) y;
select clave, valor from (
  -- quieta: lo cobrado solo crece con una lectura de GoCardless o del banco, que no cambia en los minutos del ensayo y se mira antes
  -- y después de la vuelta atrás en el mismo run; lo demás solo lo cambian la tanda y los botones de «Facturar el mes»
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
  select 3, 'Relación de noviembre · el cobro del 13/11 del 54 · que/serie/factura/céntimos de cada parte',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select coalesce(string_agg((p->>'que') || '/' || coalesce(p->>'serie', '-') || '/' || coalesce(p->>'factura', 'sin número') || '/' || (p->>'cent'), ' + '
              order by p->>'que', p->>'serie', (p->>'cent')::bigint), 'ninguno')
       from (select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') r) x, jsonb_array_elements(x.r->'cobros') c, jsonb_array_elements(c->'partes') p
      where c->>'clave' = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931') else 'sin la empresa de QBO' end
  union all
  -- quieta: Contasimple solo cambia con una lectura de GoCardless (no en minutos) o con la tanda
  select 4, 'Contasimple de noviembre (serie 3) · facturas · céntimos · lleva la del 54',
    case when exists (select 1 from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and public.belongs_to_account(c.account_id)) then
    (select (s->>'n') || ' · ' || (s->>'cent') || ' · ' || (exists (select 1 from jsonb_array_elements(s->'facturas') f where f->>'cliente' = '54'))::text
       from (select public.conta_qbo_contasimple_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11') s) x) else 'sin la empresa de QBO' end
) q order by o;
select 'Claims al acabar' clave, coalesce(nullif(set_config('request.jwt.claims', '', false), ''), 'quitados') valor;
select clave, valor from (
  -- quieta: las correcciones y revisiones del 54 solo las escriben la tanda y «Revisar las facturas», que nadie pulsa en el ensayo
  select 5 o, 'La línea de Contasimple del 54 · corrección viva · revisiones vivas de su serie 3 (cuántas · estado)' clave,
    coalesce((select c.tipo || '/' || coalesce(c.datos->>'motivo', '-') || '/' || coalesce(c.datos->>'factura', '-') from public.conta_factura_correccion c
               where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3' and c.deshecho_at is null), 'ninguna')
    || ' · ' || (select count(*) || ' · ' || coalesce(string_agg(r.estado, ','), '-') from public.conta_factura_revision r
                  where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = date '2026-11-01' and r.serie = '3' and r.cliente = 54 and r.sustituido_at is null) valor
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 6, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
  union all
  -- quieta: solo las escriben las tandas y los botones de «Facturar el mes», que nadie pulsa en el ensayo
  select 7, 'Decisiones de la empresa · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(d.clave || '=' || d.decision || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.factura, '-'), '|' order by d.clave)), '-')
       from public.conta_banco_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
) q order by o;
