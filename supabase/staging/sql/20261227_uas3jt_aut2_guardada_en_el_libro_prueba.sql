-- supabase/staging/sql/20261227_uas3jt_aut2_guardada_en_el_libro_prueba.sql
--
-- SOLO STAGING, con \i dentro de la transacción y ROLLBACK: staging no cambia. En la empresa A, con datos INVENTADOS (un proveedor y tres facturas:
-- una guardada en el libro, una leída con dudas y también guardada, y una sin guardar), como su usuario administrador:
--   1. Antes: las tres esperan (dos «para mirar», una «por aclarar»).
--   2. En estimación: las dos guardadas salen «apuntada» y la otra sigue «para mirar».
--   3. En plan general: como antes, las tres esperan.
--   4. La vuelta atrás deja la función como estaba.
-- Si la migración ya está puesta (al fusionar, staging la aplica antes que esta prueba), se empieza por su vuelta atrás.
-- Nombra lo que toca, para el analizador: conta_documentos_recibidos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA AUT2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';

select position('AUT2' in pg_get_functiondef('public.conta_documentos_recibidos(uuid,date,date)'::regprocedure)) > 0
    or position('_conta_303_estimacion' in pg_get_functiondef('public.conta_documentos_recibidos(uuid,date,date)'::regprocedure)) > 0 as ya_puesta \gset
\if :ya_puesta
\i supabase/vuelta-atras/20261227T0720_uas3jt_aut2_guardada_en_el_libro.down.sql
\endif

create temp table _p (clave text primary key, v text) on commit drop;
grant select on _p to authenticated;
insert into _p values ('cuenta', 'c01a0000-0000-4000-8000-00000000000a'), 
  ('empresa', (select id::text from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' and legal_name = 'Taberna de Prueba Norte, S.L.')),
  ('def', md5(pg_get_functiondef('public.conta_documentos_recibidos(uuid,date,date)'::regprocedure)));

do $$
declare a uuid := (select v::uuid from _p where clave = 'cuenta'); e uuid := (select v::uuid from _p where clave = 'empresa'); s uuid; f uuid; c text;
begin
  insert into public.supplier (account_id, name) values (a, 'Proveedor AUT2 Prueba') returning id into s;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, grand_total, status, doc_kind, reading_confidence) values
    (a, e, s, 'AUT2-GUARDADA', '2026-10-01', 100.00, 'en_revision', 'invoice', null), (a, e, s, 'AUT2-DUDOSA', '2026-10-02', 50.00, 'en_revision', 'invoice', 'duda'),
    (a, e, s, 'AUT2-SUELTA', '2026-10-03', 20.00, 'en_revision', 'invoice', null);
  for f, c in select id, invoice_number from public.supplier_invoice where supplier_id = s loop insert into _p values (c, f); end loop;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select a, e, 'recibida', v::uuid, '01' from _p where clave in ('AUT2-GUARDADA', 'AUT2-DUDOSA');
  insert into public.company_tax_profile (company_id, account_id) values (e, a) on conflict (company_id) do nothing;
  update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = e;
end $$;

create function pg_temp.aut2_mira(p_que text, p_esperado text) returns void language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select string_agg((select x->>'estado' from jsonb_array_elements(d.d->'filas') x where x->>'id' = p.v), ' ' order by p.clave) into v
    from pg_temp._p p cross join (select public.conta_documentos_recibidos((select q.v::uuid from pg_temp._p q where q.clave = 'empresa'), '2026-10-01', '2026-10-31') d) d
   where p.clave like 'AUT2-%';
  reset role;
  if v is distinct from p_esperado then raise exception 'PRUEBA AUT2 %: sale «%» y se esperaba «%».', p_que, v, p_esperado; end if;
  raise notice '%: %', p_que, v;
end $$;

-- Orden: DUDOSA, GUARDADA, SUELTA.
select pg_temp.aut2_mira('1 · antes', 'por_aclarar para_mirar para_mirar');
\i supabase/migrations/20261227T0720_uas3jt_aut2_guardada_en_el_libro.sql
\i supabase/migrations/20261227T0720_uas3jt_aut2_guardada_en_el_libro.sql
select pg_temp.aut2_mira('2 · en estimación', 'apuntada apuntada para_mirar');
update public.company_tax_profile set tax_regime = 'plan_general' where company_id = (select v::uuid from _p where clave = 'empresa');
select pg_temp.aut2_mira('3 · en plan general', 'por_aclarar para_mirar para_mirar');
\i supabase/vuelta-atras/20261227T0720_uas3jt_aut2_guardada_en_el_libro.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_documentos_recibidos(uuid,date,date)'::regprocedure)) <> (select v from _p where clave = 'def') then
    raise exception 'PRUEBA AUT2 4: la vuelta atrás no la deja como estaba.';
  end if;
  raise notice '4 · la vuelta atrás la deja como estaba';
end $$;
rollback;
