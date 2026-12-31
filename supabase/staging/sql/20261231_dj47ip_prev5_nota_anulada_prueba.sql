-- supabase/staging/sql/20261231_dj47ip_prev5_nota_anulada_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de PREV5 (20261231T1900). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11).
-- Seis clientes con la nota de enero anulada (menos Alfa): Beta, con un trabajo extra «con la cuota», queda fuera; Gamma, con un cargo suelto, y Delta, con un
-- extra aparte, siguen contando; Épsilon está en «este mes no» sin anular y sale con su motivo de siempre; Zeta, con su suscripción activa, sigue.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PREV5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare
  a uuid := 'd5a50000-0000-4000-8000-000000000001'; e uuid := 'd5a50000-0000-4000-8000-000000000002'; adm uuid := 'd5a50000-0000-4000-8000-0000000000a1';
  p uuid; n int; j jsonb; v text; nombres text[] := array['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba PREV5', 'prueba-prev5');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba PREV5', 'self_employed');
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', adm, 'authenticated', 'authenticated', 'prev5-adm@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (adm, a, 'admin', true, 'Administradora PREV5');
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (e, a, 'real');
  for n in 1..6 loop
    p := ('d5a50000-0000-4000-8000-0000000000b' || n)::uuid;
    insert into public.party (id, account_id, name, tax_id) values (p, a, nombres[n] || ' Inventada SL', 'B0000005' || n);
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (e, 'CUP5' || n, a, 'Pagador ' || n, p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, 'CUP5' || n, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MDP5' || n, a, 'CUP5' || n, 'active', now(), '1234');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, 'CUP5' || n) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
    insert into public.conta_recibo (id, account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision, numero, emitida_at)
      values (('d5a50000-0000-4000-8000-0000000000c' || n)::uuid, a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', '[]', 6360, 6360, 'aprobado', case when n <> 5 then 'NC-2027-9000' || n end, case when n <> 5 then now() end);
  end loop;
  insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, plazo, plazos, forma, medio, estado_aprobacion) values
    (a, e, 'd5a50000-0000-4000-8000-0000000000b2', '2027-01', 'Gestión inventada', 6000, 21, 1260, 15, 900, 6360, 1, 1, 'cuota', 'domiciliacion', 'no_hace_falta'),
    (a, e, 'd5a50000-0000-4000-8000-0000000000b4', '2027-01', 'Escrito inventado', 10000, 21, 2100, 0, 0, 12100, 1, 1, 'aparte', 'domiciliacion', 'no_hace_falta');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, descripcion) values (e, 'PMP53', a, 'MDP53', 'pending_submission', date '2027-01-04', 53.00, 'Suelto inventado');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, intervalo, cada, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
    values (e, 'SBP56', a, 'CUP56', 'MDP56', 'Cuota', 63.60, 'monthly', 1, 'active', 63.60, 63.60, date '2027-01-04');
  -- 1 · Con todas las notas vivas, nadie está fuera.
  if exists (select 1 from public._conta_cobro_fuera_del_mes(e, '2027-01')) then raise exception 'PRUEBA PREV5 · 1.'; end if;
  -- 2 · Se anulan todas menos la de Alfa y la de Épsilon, que se deja en «este mes no».
  update public.conta_recibo set estado = 'cancelado', decision = 'este_mes_no', anulada_motivo = 'Baja inventada' where company_id = e and right(party_id::text, 1) not in ('1', '5');
  update public.conta_recibo set decision = 'este_mes_no' where company_id = e and right(party_id::text, 1) = '5';
  select string_agg(right(o_party::text, 1) || '=' || o_motivo, '|' order by o_party) into v from public._conta_cobro_fuera_del_mes(e, '2027-01');
  if v is distinct from '2=su nota NC-2027-90002 está anulada|5=su nota está en «este mes no»' then raise exception 'PRUEBA PREV5 · 2: %', v; end if;
  -- 3 · Lo ve el servidor del cobro, y el trabajo extra sigue guardado.
  j := public.conta_cobro_todo_del_mes(e, '2027-01');
  if jsonb_array_length(j->'fuera') <> 2 or j->'fuera'->0->>'cliente' <> 'Beta Inventada SL' then raise exception 'PRUEBA PREV5 · 3: %', j->'fuera'; end if;
  if (select count(*) from public.conta_cargo_extra where company_id = e and anulado_at is null) <> 2 then raise exception 'PRUEBA PREV5 · 3b.'; end if;
  -- 4 · Otro mes no se entera.
  if exists (select 1 from public._conta_cobro_fuera_del_mes(e, '2027-02')) then raise exception 'PRUEBA PREV5 · 4.'; end if;
  -- 5 · Dejado fuera a mano: manda su motivo.
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo) values (a, e, 'd5a50000-0000-4000-8000-0000000000b2', '2027-01', 'Motivo a mano');
  if (select o_motivo from public._conta_cobro_fuera_del_mes(e, '2027-01') where right(o_party::text, 1) = '2') <> 'Motivo a mano' then raise exception 'PRUEBA PREV5 · 5.'; end if;
  if has_function_privilege('authenticated', 'public._conta_cobro_fuera_del_mes(uuid,text)', 'execute') then raise exception 'PRUEBA PREV5 · 6: permisos.'; end if;
end $$;
rollback;
select 'PRUEBA PREV5: todo en verde' as resultado;
