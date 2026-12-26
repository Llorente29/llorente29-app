-- supabase/staging/sql/20261226_150p72_hoy_por_cuenta_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261226T1200_150p72_hoy_por_cuenta: public.conta_hoy_empresas(uuid,
-- uuid[], timestamptz) y su interna public._conta_hoy_facturas(uuid, uuid[], timestamptz). Todo en una transacción con
-- ROLLBACK, con las cuentas de prueba de las semillas y lo que cambian estas líneas; ningún dato de verdad.
--
--   1 · La misma vara (regla 31): empresa a empresa, lo mismo que conta_pendientes y conta_pasadas_solas, con lo que hay.
--   2 · Lo mismo con facturas en todos sus estados (con duda, descartada, anulada, sin sociedad, fuera de los 12 meses, sin
--       proveedor), asientos propuestos y en borrador, y cambios de sociedad hechos por Sumied y por una persona.
--   3 · Una persona de otra cuenta: 42501. Y una empresa de otra cuenta, pedida desde la mía, no sale.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA HOY: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_hoy_empresas(uuid,uuid[],timestamptz)') is null then raise exception 'PRUEBA HOY · 0: falta la 1200 delante.'; end if;
end $$;

create function pg_temp.comparar(p_que text, p_cuenta uuid, p_desde timestamptz) returns void language plpgsql as $f$
declare
  ids uuid[]; t0 timestamptz := clock_timestamp(); t1 timestamptz; t2 timestamptz;
  r jsonb; c uuid; a jsonb; b jsonb; s int; total int := 0; v text; k text;
begin
  select array_agg(id) into ids from public.company where account_id = p_cuenta;
  r := public.conta_hoy_empresas(p_cuenta, ids, p_desde);
  t1 := clock_timestamp();
  if (select count(*) from jsonb_object_keys(r)) <> cardinality(ids) then raise exception 'PRUEBA HOY · %: faltan empresas', p_que; end if;
  foreach c in array ids loop
    a := r -> c::text -> 'pendientes'; b := public.conta_pendientes(c);
    foreach k in array array['facturas_para_mirar', 'facturas_por_aclarar', 'asientos_por_validar', 'bancos_confirmar', 'bancos_aclarar'] loop
      if a -> k is distinct from b -> k then raise exception 'PRUEBA HOY · %: % da % y conta_pendientes %', p_que, k, a -> k, b -> k; end if;
      if jsonb_typeof(a -> k) = 'null' then raise exception 'PRUEBA HOY · %: % no se ha podido contar', p_que, k; end if;
      total := total + (a ->> k)::int;
    end loop;
    s := (public.conta_pasadas_solas(c, p_desde) ->> 'n')::int;
    if (r -> c::text -> 'hecho' ->> 'solas')::int is distinct from s then raise exception 'PRUEBA HOY · %: solas da % y conta_pasadas_solas %', p_que, r -> c::text -> 'hecho' ->> 'solas', s; end if;
    if (r -> c::text -> 'hecho' ->> 'propuestos')::int <> (select count(*) from public.journal_entry e where e.company_id = c and e.status = 'propuesto' and e.created_by is null and e.created_at >= p_desde) then
      raise exception 'PRUEBA HOY · %: los propuestos no cuadran', p_que; end if;
  end loop;
  t2 := clock_timestamp();
  raise notice 'REGLA 31 · % · % empresas · % cosas que esperan, iguales de las dos formas · de una vez % ms, una a una % ms',
    p_que, cardinality(ids), total, round(extract(epoch from t1 - t0) * 1000), round(extract(epoch from t2 - t1) * 1000);
end $f$;
grant execute on function pg_temp.comparar(text, uuid, timestamptz) to authenticated;

create temp table quien (que text, cuenta uuid, persona uuid) on commit drop;
grant select on quien to authenticated;
insert into quien select q.* from (values
  ('cuenta A', 'c01a0000-0000-4000-8000-00000000000a'::uuid, 'c01a0000-0000-4000-8000-0000000000a1'::uuid),
  ('cuenta B', 'c01b0000-0000-4000-8000-00000000000b', 'c01b0000-0000-4000-8000-0000000000b1'),
  ('núcleo',   'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e1')) q(que, cuenta, persona)
 where exists (select 1 from public.company c where c.account_id = q.cuenta);

-- 1
do $$ declare q record; begin
  for q in select * from quien loop
    perform set_config('request.jwt.claims', json_build_object('sub', q.persona, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform pg_temp.comparar(q.que || ', lo que hay', q.cuenta, now() - interval '400 days');
    reset role;
  end loop;
end $$;

-- 2 · Se reparten los estados por orden: cada factura de prueba pasa a uno. Sin disparadores: solo interesa cómo se cuentan.
set local session_replication_role = replica;
with n as (select id, account_id, row_number() over (partition by account_id order by id) % 9 as k from public.supplier_invoice where account_id in (select cuenta from quien))
update public.supplier_invoice i set
    invoice_date = case when n.k = 4 then current_date - 900 else current_date - 20 end,
    reading_confidence = case when n.k = 1 then 'duda' else i.reading_confidence end,
    status = case when i.status = 'pagada' then i.status else case n.k when 2 then 'anulada' when 3 then 'descartada' when 7 then 'con_discrepancias' else 'en_revision' end end,
    discarded_at = case when n.k = 3 and i.status <> 'pagada' then now() end,
    discard_reason = case when n.k = 3 and i.status <> 'pagada' then 'Motivo inventado' end,
    status_before_discard = case when n.k = 3 and i.status <> 'pagada' then 'en_revision' end,
    supplier_id = case when n.k = 5 then null else i.supplier_id end,
    company_id = case when n.k = 6 then null else coalesce(i.company_id, (select c.id from public.company c where c.account_id = i.account_id order by c.id limit 1)) end
  from n where n.id = i.id;
insert into public.supplier_invoice_change (account_id, supplier_invoice_id, at, what, cambios)
select i.account_id, i.id, now() - make_interval(hours => (row_number() over (order by i.id))::int % 5), 'guardar',
       jsonb_build_array(jsonb_build_object('campo', 'sociedad', 'sola', (row_number() over (order by i.id)) % 2 = 0, 'ahora', jsonb_build_object('id', i.company_id)))
  from public.supplier_invoice i where i.account_id in (select cuenta from quien) and i.company_id is not null;
insert into public.supplier_invoice_change (account_id, supplier_invoice_id, at, what, cambios)
select i.account_id, i.id, now() + interval '1 second', 'guardar', jsonb_build_array(jsonb_build_object('campo', 'sociedad', 'sola', false, 'ahora', jsonb_build_object('id', i.company_id)))
  from public.supplier_invoice i where i.account_id in (select cuenta from quien) and i.company_id is not null and right(i.id::text, 1) in ('1', '4', '8');
set local session_replication_role = origin;

do $$ declare q record; begin
  for q in select * from quien loop
    perform set_config('request.jwt.claims', json_build_object('sub', q.persona, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform pg_temp.comparar(q.que || ', con todos los estados', q.cuenta, now() - interval '2 hours');
    reset role;
  end loop;
end $$;

-- 3
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_hoy_empresas('c01a0000-0000-4000-8000-00000000000a', array[]::uuid[], now());
    raise exception 'PRUEBA HOY · 3: la B ha podido leer la cuenta A';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public._conta_hoy_facturas('c01a0000-0000-4000-8000-00000000000a', array[]::uuid[], now());
    raise exception 'PRUEBA HOY · 3: la B ha podido leer las facturas de la A';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare ajenas uuid[]; r jsonb; begin
  select array_agg(id) into ajenas from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.conta_hoy_empresas('c01b0000-0000-4000-8000-00000000000b', ajenas, now());
  reset role;
  if r <> '{}'::jsonb then raise exception 'PRUEBA HOY · 3: sale una empresa de otra cuenta'; end if;
end $$;
do $$ begin raise notice 'PRUEBA HOY · todo bien'; end $$;
rollback;
