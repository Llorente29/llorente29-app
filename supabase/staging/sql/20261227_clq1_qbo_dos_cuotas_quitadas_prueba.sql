-- supabase/staging/sql/20261227_clq1_qbo_dos_cuotas_quitadas_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261227T0830 (CLQ1). Todo en una transacción con ROLLBACK. Aquí se montan las dos cuotas con sus ids, en una
-- empresa inventada con el id de QBO, y se comprueba la tanda, que repetirla no hace nada, la guarda y la vuelta atrás.
-- sin usuario: es una tanda de datos y no la ejecuta ningún usuario.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655'))
     or exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA clq1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; s uuid;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, v_acc, 'Prueba CLQ1, S.L.', 'Prueba CLQ1', 'B00000271');
  insert into public.party (id, account_id, name) values ('8c9edc94-d3a7-41dd-8575-a45235929895', v_acc, 'Cliente CLQ1 uno'), ('3570aa46-5aa7-4c95-a1b0-cfea608e1b56', v_acc, 'Cliente CLQ1 dos');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (v_acc, e, 'clq1', 'Servicio CLQ1', 'fijo_mes') returning id into s;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (e, 'CUCLQ1', v_acc, 'Cliente GoCardless CLQ1');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, estado) values
    (e, 'SB01K4BEPP54Q6', v_acc, 'CUCLQ1', 'UNO', 24.20, 'cancelled'), (e, 'SB01M350QDV8YXKV384BB321AJSZ', v_acc, 'CUCLQ1', 'DOS', 12.10, 'cancelled');
  insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, tipo, origen, periodo, desde, importe_propio, suscripcion_gc_id, created_by_name) values
    ('df8ad7af-98cc-4702-9624-3a93e301d28e', v_acc, e, '8c9edc94-d3a7-41dd-8575-a45235929895', s, 'cuota', 'gocardless', 'mes', '2025-10-01', null, 'SB01K4BEPP54Q6', 'GoCardless'),
    ('29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf', v_acc, e, '3570aa46-5aa7-4c95-a1b0-cfea608e1b56', s, 'cuota', 'gocardless', 'mes', '2027-01-01', 12.10, 'SB01M350QDV8YXKV384BB321AJSZ', 'GoCardless');
end $$;
create temp table _clq1 on commit drop as select id, to_jsonb(l) f from public.conta_linea l where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';

-- 1 · La guarda: con la suscripción activa, para.
savepoint guarda;
update public.conta_gc_suscripcion set estado = 'active' where gc_id = 'SB01K4BEPP54Q6' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\set ON_ERROR_STOP off
\i supabase/migrations/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.sql
\set clq1_error :ERROR
\set ON_ERROR_STOP on
rollback to savepoint guarda;
select set_config('clq1.error', :'clq1_error', true);
do $$ begin if current_setting('clq1.error') <> 'true' then raise exception 'PRUEBA clq1 · 1: con una suscripción activa la tanda no para.'; end if; end $$;

-- 2 · La tanda, y repetida.
\i supabase/migrations/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.sql
\i supabase/migrations/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.sql
do $$ begin
  if (select hasta from public.conta_linea where id = 'df8ad7af-98cc-4702-9624-3a93e301d28e') is distinct from '2026-12-01'::date
     or exists (select 1 from public.conta_linea where id = '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf') then raise exception 'PRUEBA clq1 · 2: las dos cuotas no quedan quitadas.'; end if;
  raise notice 'PRUEBA clq1 · 2: una cerrada en diciembre y la otra, quitada; repetida, no hace nada.';
end $$;

-- 3 · La vuelta atrás, igual que antes.
\i supabase/vuelta-atras/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.down.sql
do $$ begin
  if exists (select 1 from _clq1 a full join (select id, to_jsonb(l) f from public.conta_linea l where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') b using (id)
              where a.f is distinct from b.f) then raise exception 'PRUEBA clq1 · 3: la vuelta atrás no las deja como estaban.'; end if;
  raise notice 'PRUEBA clq1 · 3: la vuelta atrás, bien.';
end $$;

-- 4 · Aplicada otra vez después de deshacerla. (En la misma transacción now() no cambia: se atrasa lo guardado la primera vez.)
update public.conta_gestoria_cambio set cuando = cuando - interval '1 minute' where registro_id = '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf';
\i supabase/migrations/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.sql
do $$ begin
  if exists (select 1 from public.conta_linea where id = '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf') then raise exception 'PRUEBA clq1 · 4: tras deshacerla no se puede volver a aplicar.'; end if;
  raise notice 'PRUEBA clq1 · 4: tras deshacerla, se vuelve a aplicar.';
end $$;
rollback;
