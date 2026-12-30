-- supabase/staging/sql/20261230_cobsa1_cobros_sin_apuntar_aviso_prueba.sql
--
-- COBSA1: avisa solo de cobros sin asiento y de más de un día; uno por despacho; cada cobro una sola vez; no avisa de los apuntados ni de los de ayer.
-- Todo inventado, en ROLLBACK.
begin;
\i supabase/migrations/20261230T0800_cobsa1_cobros_sin_apuntar_aviso.sql
set local session_replication_role = replica;
do $$
declare a uuid := gen_random_uuid(); e uuid := gen_random_uuid(); r jsonb; n0 int; n1 int; hoy constant date := date '2026-12-30';
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta inventada', 'cobsa-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Inventada Prueba', 'B00000002');
  insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, pendiente) values
    (e, a, 'cobro', 'PM1', hoy - 5, 100.00, array['Sin factura atada']),
    (e, a, 'cobro', 'PM2', hoy - 3, 50.50, array['El cliente no tiene su 430']),
    (e, a, 'cobro', 'PM3', hoy - 1, 20.00, array['Sin factura atada']),   -- de ayer: aún no
    (e, a, 'devolucion', 'PM4', hoy - 9, 10.00, array['Sin factura atada']);  -- no es cobro
  select count(*) into n0 from public.system_alert_queue where kind = 'cobros_sin_apuntar' and account_id = a;
  r := public.conta_gc_cobros_sin_apuntar_avisar(hoy);
  select count(*) into n1 from public.system_alert_queue where kind = 'cobros_sin_apuntar' and account_id = a;
  if (r->>'correos')::int <> 1 or (r->>'cobros_avisados')::int <> 2 or n1 - n0 <> 1 then raise exception 'COBSA1 · 1: esperaba 1 correo con 2 cobros: %', r; end if;
  if (select count(*) from public.conta_gc_cobro_aviso where company_id = e) <> 2 then raise exception 'COBSA1 · 2: debía marcar 2'; end if;
  r := public.conta_gc_cobros_sin_apuntar_avisar(hoy);
  if (r->>'correos')::int <> 0 then raise exception 'COBSA1 · 3: segunda pasada no debe avisar: %', r; end if;
  r := public.conta_gc_cobros_sin_apuntar_avisar(hoy + 1);   -- mañana el de ayer ya cuenta
  if (r->>'correos')::int <> 1 or (r->>'cobros_avisados')::int <> 1 then raise exception 'COBSA1 · 4: esperaba 1 con 1 cobro: %', r; end if;
  raise notice 'COBSA1 · todo bien';
end $$;
rollback;
