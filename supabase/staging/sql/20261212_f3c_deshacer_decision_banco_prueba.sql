-- supabase/staging/sql/20261212_f3c_deshacer_decision_banco_prueba.sql
--
-- SOLO STAGING. Prueba del F3c-1 (20261212T1505_f3c_deshacer_decision_banco): public.conta_banco_decision_deshacer(uuid,text).
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), como su usuario. Las
-- decisiones y las claves son inventadas (T11), dentro de la transacción. Por sus caminos:
--   1. Una decisión «facturar» sin nada antes: se deshace y la fila desaparece.
--   2. Una decisión que pisó otra («antes»): vuelve la de antes.
--   3. Mandada a Cegid o ya facturada en Sumied: no se deshace, con su frase.
--   4. Una factura simplificada no se deshace aquí (tiene su propio deshacer).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA F3c-1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_decision_deshacer(uuid,text)') is null then raise exception 'PRUEBA F3c-1 · 0: falta la 1505 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA F3c-1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, quien, antes)
select c.id, c.account_id, x.clave, x.decision, x.concepto, x.cliente, x.texto, 'Prueba', x.antes::jsonb
  from public.company c, (values
    ('mov:00000000-0000-4000-8000-00000000f301', 'facturar', '0039', 1, null, null),
    ('mov:00000000-0000-4000-8000-00000000f302', 'facturar', '0022', 2, null, '{"decision":"no_es_cobro","concepto":null,"cliente":null,"texto":null,"factura":null}'),
    ('mov:00000000-0000-4000-8000-00000000f303', 'facturar', '0039', 3, null, null),
    ('mov:00000000-0000-4000-8000-00000000f304', 'simplificada', null, null, 'Trámite de prueba', null)) x(clave, decision, concepto, cliente, texto, antes)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
select c.id, c.account_id, 'mov:00000000-0000-4000-8000-00000000f303', (select i.id from public.customer_invoice i where i.company_id = c.id and not exists (select 1 from public.conta_gc_cobro_factura g where g.invoice_id = i.id) limit 1)
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3' and exists (select 1 from public.customer_invoice i where i.company_id = c.id and not exists (select 1 from public.conta_gc_cobro_factura g where g.invoice_id = i.id));
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb; e text;
begin
  r := public.conta_banco_decision_deshacer('c0e20000-0000-4000-8000-0000000000e3', 'mov:00000000-0000-4000-8000-00000000f301');
  if exists (select 1 from public.conta_banco_decision where clave = 'mov:00000000-0000-4000-8000-00000000f301') then raise exception 'PRUEBA F3c-1 · 1: la decisión sigue'; end if;
  raise notice 'PRUEBA F3c-1 · 1: %', r->>'frase';
  r := public.conta_banco_decision_deshacer('c0e20000-0000-4000-8000-0000000000e3', 'mov:00000000-0000-4000-8000-00000000f302');
  if (select decision from public.conta_banco_decision where clave = 'mov:00000000-0000-4000-8000-00000000f302') <> 'no_es_cobro' then raise exception 'PRUEBA F3c-1 · 2: no volvió la de antes'; end if;
  raise notice 'PRUEBA F3c-1 · 2: %', r->>'frase';
  if exists (select 1 from public.conta_gc_cobro_factura where gc_id = 'mov:00000000-0000-4000-8000-00000000f303') then
    begin perform public.conta_banco_decision_deshacer('c0e20000-0000-4000-8000-0000000000e3', 'mov:00000000-0000-4000-8000-00000000f303'); raise exception 'PRUEBA F3c-1 · 3: deshizo una ya facturada';
    exception when sqlstate '55000' then get stacked diagnostics e = message_text; raise notice 'PRUEBA F3c-1 · 3: %', e; end;
  else raise notice 'PRUEBA F3c-1 · 3: staging no tiene facturas en la gestoría del núcleo; no se prueba aquí.'; end if;
  begin perform public.conta_banco_decision_deshacer('c0e20000-0000-4000-8000-0000000000e3', 'mov:00000000-0000-4000-8000-00000000f304'); raise exception 'PRUEBA F3c-1 · 4: deshizo una simplificada';
  exception when sqlstate '22023' then get stacked diagnostics e = message_text; raise notice 'PRUEBA F3c-1 · 4: %', e; end;
end $$;
rollback;
