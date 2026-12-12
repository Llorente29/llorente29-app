-- supabase/staging/sql/20261210_e2_serie_borrado_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261210T0400 (E2), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Con la cuenta D de las semillas (su empresa con plan y su administrador):
--   1. Descartar una recibida con su propuesta de asiento: la propuesta se va con ella; con el asiento validado, no.
--   2. La serie: un asiento validado sale en conta_serie_documentos con su número y, si salió, con el de ERP10.
--   3. El Borrado: sin «borrar» o sin motivo, no; en ERP10, no (y dice qué hacer); validado → anulado con su
--      contraasiento y registrado; deshacer → vuelve validado con número nuevo. Una propuesta se borra y vuelve igual.
--   4. La vuelta atrás: como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261210T0400_e2_serie_borrado.sql

create temp table _e2 on commit drop as
select 'c01d0000-0000-4000-8000-00000000000d'::uuid a, 'c01d0000-0000-4000-8000-0000000000d2'::uuid e,
       null::uuid y, null::uuid c1, null::uuid c2;
do $$
declare v_a uuid := (select a from _e2); v_e uuid := (select e from _e2); v_y uuid;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_a) then raise exception 'PRUEBA E2: falta la empresa de la cuenta D.'; end if;
  select id into v_y from public.fiscal_year where company_id = v_e and date '2026-11-20' between starts_on and ends_on;
  if v_y is null then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status)
    values (v_a, v_e, '2026', '2026-01-01', '2026-12-31', 'open') returning id into v_y;
  end if;
  update _e2 set y = v_y,
    c1 = (select id from public.company_account where company_id = v_e and code like '629%' order by code limit 1),
    c2 = (select id from public.company_account where company_id = v_e and code like '572%' order by code limit 1);
  if (select c1 from _e2) is null or (select c2 from _e2) is null then raise exception 'PRUEBA E2: el plan de D no tiene 629 o 572.'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);

-- 1 · Descartar una recibida con su propuesta.
do $$
declare x record; v_r jsonb;
begin
  select * into x from _e2;
  insert into public.supplier_invoice (id, account_id, company_id, status, invoice_number, invoice_date, grand_total)
  values ('e2000000-0000-4000-8000-0000000000f1', x.a, x.e, 'aprobada', 'E2-TICKET-1', '2026-11-24', 1.20);
  -- Una propuesta lleva su confianza y su porqué (journal_entry_propuesta_con_porque, C04).
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, status, confidence, reason)
  values ('e2000000-0000-4000-8000-0000000000a1', x.a, x.e, x.y, 2, '2026-11-24', 'Ticket E2', 'supplier_invoice', 'e2000000-0000-4000-8000-0000000000f1', 'propuesto', 'probable', 'Prueba E2: la propuesta de la recibida');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  values (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a1', 1, x.c1, 1.20, 0), (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a1', 2, x.c2, 0, 1.20);
  v_r := public.conta_factura_descartar('e2000000-0000-4000-8000-0000000000f1', 'Ticket sin nuestro nombre: va como gasto desde el banco', 'prueba E2');
  if (v_r->>'propuestas_descartadas')::int <> 1 then raise exception 'PRUEBA E2 · 1: la propuesta no se descartó (%).', v_r; end if;
  if exists (select 1 from public.journal_entry where id = 'e2000000-0000-4000-8000-0000000000a1') then raise exception 'PRUEBA E2 · 1: la propuesta sigue.'; end if;
  if (select status from public.supplier_invoice where id = 'e2000000-0000-4000-8000-0000000000f1') <> 'descartada' then raise exception 'PRUEBA E2 · 1: la factura no está descartada.'; end if;
  raise notice 'PRUEBA E2 · 1: la recibida se descarta con su propuesta. OK';
end $$;

-- 2 y 3 · La serie y el Borrado de un validado.
do $$
declare x record; v_r jsonb; v_n int; v_l jsonb; v_b uuid; v_ok boolean;
begin
  select * into x from _e2;
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status)
  values ('e2000000-0000-4000-8000-0000000000a2', x.a, x.e, x.y, 4, '2026-11-25', 'Asiento E2', 'manual', 'borrador');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  values (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a2', 1, x.c1, 10, 0), (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a2', 2, x.c2, 0, 10);
  perform public.journal_entry_validar('e2000000-0000-4000-8000-0000000000a2', 'prueba E2');
  select number into v_n from public.journal_entry where id = 'e2000000-0000-4000-8000-0000000000a2';
  v_l := public.conta_serie_documentos(x.e, 4::smallint, 2026, null, null, v_n, v_n);
  if jsonb_array_length(v_l) <> 1 or (v_l->0->>'numero')::int <> v_n then raise exception 'PRUEBA E2 · 2: la serie no lo trae (%).', v_l; end if;
  raise notice 'PRUEBA E2 · 2: la serie lo trae con su número %. OK', v_n;

  v_ok := false;
  begin perform public.conta_asiento_borrar('e2000000-0000-4000-8000-0000000000a2', 'x', 'no', 'prueba E2'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E2 · 3: borra sin escribir «borrar».'; end if;
  v_ok := false;
  begin perform public.conta_asiento_borrar('e2000000-0000-4000-8000-0000000000a2', '  ', 'borrar', 'prueba E2'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E2 · 3: borra sin motivo.'; end if;

  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_serie, erp10_documento)
  values (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a2', 'asiento', 'en_erp10', 4, 999);
  if public.conta_asiento_por_que_no_borrar('e2000000-0000-4000-8000-0000000000a2') not like 'Ya está en ERP10 (4/999)%' then
    raise exception 'PRUEBA E2 · 3: en ERP10 no lo para (%).', public.conta_asiento_por_que_no_borrar('e2000000-0000-4000-8000-0000000000a2'); end if;
  v_l := public.conta_serie_documentos(x.e, 4::smallint, 2026, null, null, v_n, v_n);
  if (v_l->0->>'erp10_documento')::int <> 999 then raise exception 'PRUEBA E2 · 2: sin el número de ERP10 (%).', v_l; end if;
  delete from public.conta_erp10_envio where entry_id = 'e2000000-0000-4000-8000-0000000000a2';

  v_r := public.conta_asiento_borrar('e2000000-0000-4000-8000-0000000000a2', 'Repetido', 'borrar', 'prueba E2');
  if v_r->>'que' <> 'anulado' or (select status from public.journal_entry where id = 'e2000000-0000-4000-8000-0000000000a2') <> 'anulado' then
    raise exception 'PRUEBA E2 · 3: no queda anulado (%).', v_r; end if;
  v_b := (v_r->>'borrado')::uuid;
  if not exists (select 1 from public.conta_documento_borrado where id = v_b and borrado_por_nombre = 'prueba E2' and motivo = 'Repetido') then
    raise exception 'PRUEBA E2 · 3: sin su registro.'; end if;
  v_r := public.conta_documento_borrado_deshacer(v_b, 'prueba E2');
  if (select status from public.journal_entry where id = (v_r->>'asiento')::uuid) <> 'validado' then raise exception 'PRUEBA E2 · 3: deshacer no lo deja validado.'; end if;
  if (select sum(debit) from public.journal_line where entry_id = (v_r->>'asiento')::uuid) <> 10 then raise exception 'PRUEBA E2 · 3: deshacer no copia sus líneas.'; end if;
  raise notice 'PRUEBA E2 · 3: borrar un validado lo anula con su contraasiento, y deshacer lo rehace. OK';

  -- Una propuesta: se borra y vuelve igual (mismo id).
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values ('e2000000-0000-4000-8000-0000000000a3', x.a, x.e, x.y, 4, '2026-11-26', 'Propuesta E2', 'manual', 'propuesto', 'probable', 'Prueba E2: una propuesta que se borra');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  values (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a3', 1, x.c1, 5, 0), (x.a, x.e, 'e2000000-0000-4000-8000-0000000000a3', 2, x.c2, 0, 5);
  v_r := public.conta_asiento_borrar('e2000000-0000-4000-8000-0000000000a3', 'No va', 'borrar', 'prueba E2');
  if exists (select 1 from public.journal_entry where id = 'e2000000-0000-4000-8000-0000000000a3') then raise exception 'PRUEBA E2 · 3: la propuesta sigue.'; end if;
  perform public.conta_documento_borrado_deshacer((v_r->>'borrado')::uuid, 'prueba E2');
  if (select count(*) from public.journal_line where entry_id = 'e2000000-0000-4000-8000-0000000000a3') <> 2 then raise exception 'PRUEBA E2 · 3: la propuesta no vuelve con sus líneas.'; end if;
  raise notice 'PRUEBA E2 · 3: una propuesta se borra y vuelve igual. OK';
end $$;
select set_config('request.jwt.claims', '', true);

-- 4 · La vuelta atrás.
\i supabase/vuelta-atras/20261210T0400_e2_serie_borrado.down.sql
do $$ begin
  if to_regclass('public.conta_documento_borrado') is not null or to_regprocedure('public.conta_asiento_borrar(uuid,text,text,text)') is not null then
    raise exception 'PRUEBA E2 · 4: la vuelta atrás deja cosas.'; end if;
  raise notice 'PRUEBA E2 · 4: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
