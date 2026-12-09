-- scripts/conta/produccion/cuentas/qbo-2918-a-sazz.sql
--
-- QBO · La 2918 al cliente 894 (20261217T1000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo ids, códigos, números y huellas md5 (T11: ni nombres ni NIF).
--   1. La 2918: su ficha (id), md5 de su cliente guardado, su huella (no cambia), su PDF (sí o no).
--   2. Sus tres asientos: su tercero, la 430 de cada uno y md5 de sus conceptos.
--   3. Las dos 430: cuántos apuntes y su saldo (la 902 pierde 242 − 242 = 0 de saldo y 3 apuntes; la 894 los gana).
--   4. La cadena de huellas de QBO: eslabones que no cuadran (10 antes, los de la A21b; 0 con la tanda).
--   5. GoCardless: a qué ficha está cada uno de los dos clientes, por quién, y el elegido de cada ficha.
--   6. Las cuotas: a qué ficha están las 3 líneas y las 2 tarifas.
select clave, valor from (
  -- quieta: la 2918 ya está emitida; solo la cambia esta tanda
  select 1 o, '2918 · ficha · md5 cliente · huella · PDF' clave,
    coalesce((select party_id || ' · ' || md5(customer::text) || ' · ' || hash || ' · ' || case when pdf_path is null then 'sin PDF' else 'con PDF' end
                from public.customer_invoice where id = '4f406236-2dbd-4e91-89e4-667e614166a2'), 'sin la empresa de QBO') valor
  union all
  -- quieta: los tres asientos están validados; solo los cambia esta tanda
  select 2, 'asiento ' || e.series || '/' || e.number || ' · tercero · 430 · md5 conceptos',
    e.party_id || ' · ' || coalesce((select string_agg(a.code, ',' order by l.position) from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                      where l.entry_id = e.id and a.code like '430%'), '-')
    || ' · ' || md5(e.concept || coalesce((select string_agg(coalesce(l.concept, ''), '|' order by l.position) from public.journal_line l where l.entry_id = e.id), ''))
    from public.journal_entry e
   where e.id in ('6a400d06-4c93-4686-bd68-fe4ea545ed29', '757004cd-022a-48e7-bfc8-aec9927042b7', '4e422b11-961e-4d69-835b-f9b89722dfb6')
  union all
  select 3, 'subcuenta ' || a.code || ' · apuntes · saldo',
    count(l.id) || ' · ' || coalesce(sum(l.debit - l.credit), 0)
    from public.company_account a left join public.journal_line l on l.company_account_id = a.id
         and l.entry_id in (select e.id from public.journal_entry e where e.company_id = a.company_id and e.created_at < timestamptz '2026-12-10 00:00:00+01')
   where a.id in ('a39fb6eb-22bf-4dea-98fa-6172a2d8cf33', '7e883530-37d7-4e45-a532-1db842b336d1')
   group by a.code
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 4, 'QBO · eslabones de la cadena que no cuadran',
    case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
         then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
  union all
  -- quieta: la lectura de GoCardless no pisa lo de una persona; antes de la tanda casa por el correo lo mismo cada noche
  select 5, 'GoCardless ' || g.gc_id || ' · ficha · casado por · enlace',
    g.party_id || ' · ' || coalesce(g.casado_por, '-') || ' · '
    || coalesce((select e.por || '/' || e.estado from public.conta_gc_enlace e where e.company_id = g.company_id and e.gc_cliente_id = g.gc_id), '-')
    from public.conta_gc_cliente g
   where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.gc_id in ('CU01KW2B6DP6TB', 'CU01KW26T7E6ZR')
  union all
  -- quieta: como la 5
  select 6, 'elegido de la ficha ' || x.p, coalesce((select gc_cliente_id || ' · ' || por from public.conta_gc_enlace_elegido
                                                     where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and party_id = x.p::uuid), 'ninguno')
    from (values ('b46b4abc-0055-41f9-9082-a4d3f62efe38'), ('cf8d0b0c-9207-4a64-b465-69b744551479')) x(p)
  union all
  -- quieta: como la 5
  select 7, 'código y cliente de GoCardless de la ficha ' || c.party_id, coalesce(c.codigo_cliente::text, '-') || ' · ' || coalesce(c.gc_cliente_id, '-') || ' · ' || coalesce(c.gc_casado_por, '-')
    from public.conta_cobro_cliente c
   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.party_id in ('b46b4abc-0055-41f9-9082-a4d3f62efe38', 'cf8d0b0c-9207-4a64-b465-69b744551479')
  union all
  -- quieta: las 3 líneas son fijas; solo las cambia esta tanda
  select 8, 'cuotas · línea ' || l.id || ' · ficha', l.party_id::text
    from public.conta_linea l where l.id in ('fe8dda13-cbf8-47ca-8d6a-aef0e32c75cb', '6d989834-f6fe-4474-8071-047bef01a362', 'eb1cd1dc-f0c6-4adc-b7a0-062e2ed6e42b')
  union all
  -- quieta: las 2 tarifas son fijas; solo las cambia esta tanda
  select 9, 'cuotas · tarifa ' || t.id || ' · ficha', t.party_id::text
    from public.conta_tarifa t where t.id in ('2e5d8289-82b3-431d-8452-1690ab53bc9b', '1cfc8478-fff3-4375-8438-1a11513f5a46')
) t order by o, clave;
