-- supabase/staging/sql/20261227_lm4x5w_abo3_abonos_restan_en_pagos_prueba.sql
--
-- SOLO STAGING, con \i dentro de la transacción y ROLLBACK: staging no cambia. En la empresa A, con datos INVENTADOS que se siembra ella misma (un
-- proveedor, una factura de 100, un abono de 30 guardado en positivo, como los traídos de ERP10 en estimación, y otro de 20 en negativo, como los de
-- las sociedades), como su usuario administrador:
--   1. La vista de Pagos: el abono en positivo resta 30 («a_favor»); la factura y el abono en negativo, como antes.
--   2. El abono no entra en una remesa ni se puede dar por pagado, y no deja nada a medias.
--   3. No se ofrece para casar con un cargo del banco, y la factura sí.
--   4. «Ponerles vencimiento» lo pone a la factura y no al abono.
--   5. La vuelta atrás deja la vista y las tres funciones como estaban.
-- Nombra lo que toca, para el analizador: conta_recibida_pago, bank_facturas_para_casar, bank_facturas_recibidas_pendientes,
-- conta_recibidas_poner_vencimiento.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ABO3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';

create temp table _p (clave text primary key, v text) on commit drop;
grant select, insert, update on _p to authenticated;
insert into _p values
  ('cuenta', 'c01a0000-0000-4000-8000-00000000000a'), ('empresa', '3b34403a-a7d6-4a48-a8d7-737e8cababdc'), ('banco', 'b0100000-0000-4000-8000-0000000000b3'),
  ('vista', md5(pg_get_viewdef('public.conta_recibida_pago'::regclass, true))),
  ('f1', md5(pg_get_functiondef('public.bank_facturas_para_casar(uuid)'::regprocedure))),
  ('f2', md5(pg_get_functiondef('public.bank_facturas_recibidas_pendientes(uuid)'::regprocedure))),
  ('f3', md5(pg_get_functiondef('public.conta_recibidas_poner_vencimiento(uuid,jsonb)'::regprocedure)));

-- ── Siembra (como el dueño) ─────────────────────────────────────────────────
do $$
declare a uuid := (select v::uuid from _p where clave = 'cuenta'); e uuid := (select v::uuid from _p where clave = 'empresa'); s uuid; f uuid; c text;
begin
  insert into public.supplier (account_id, name, iban) values (a, 'Proveedor ABO3 Prueba', 'ES9121000418450200051332') returning id into s;
  insert into _p values ('prov', s);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select a, e, ca.plan, '40009931', ca.template_code, 'Proveedores · ABO3', ca.kind, ca.source from public.company_account ca where ca.company_id = e and ca.code = '40000001';
  if not found then raise exception 'PRUEBA ABO3 · siembra: la empresa A no tiene la 40000001 de molde.'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select a, e, ca.id, 'supplier', s::text, 'principal', 'manual' from public.company_account ca where ca.company_id = e and ca.code = '40009931';
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, grand_total, status, doc_kind) values
    (a, e, s, 'ABO3-F', '2026-10-01', 100.00, 'en_revision', 'invoice'), (a, e, s, 'ABO3-A', '2026-10-02', 30.00, 'en_revision', 'credit_note'),
    (a, e, s, 'ABO3-N', '2026-10-03', -20.00, 'en_revision', 'credit_note');
  for f, c in select id, invoice_number from public.supplier_invoice where supplier_id = s loop insert into _p values (c, f); end loop;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
update public.supplier_invoice set status = 'aprobada' where id in (select v::uuid from _p where clave like 'ABO3-_');
do $$ begin
  if (select sum(pendiente) from public.conta_recibida_pago where invoice_id in (select v::uuid from _p where clave like 'ABO3-_')) <> 130 then
    raise exception 'PRUEBA ABO3 · siembra: antes del cambio se deben %, y eran 130 (el abono cuenta como deuda).',
      (select sum(pendiente) from public.conta_recibida_pago where invoice_id in (select v::uuid from _p where clave like 'ABO3-_'));
  end if;
  raise notice '0 · antes: 100 de la factura más 30 del abono, 130 por pagar';
end $$;
reset role;

\i supabase/migrations/20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos.sql
-- Se puede pasar dos veces.
\i supabase/migrations/20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos.sql

set local role authenticated;
-- ── 1 · La vista ────────────────────────────────────────────────────────────
do $$
declare r record;
begin
  select * into r from public.conta_recibida_pago where invoice_id = (select v::uuid from _p where clave = 'ABO3-A');
  if (r.total, r.pagado, r.pendiente, r.estado) is distinct from (-30::numeric, 0::numeric, -30::numeric, 'a_favor'::text) then raise exception 'PRUEBA ABO3 · 1: el abono en positivo da %.', r; end if;
  select * into r from public.conta_recibida_pago where invoice_id = (select v::uuid from _p where clave = 'ABO3-F');
  if (r.total, r.pendiente, r.estado) is distinct from (100::numeric, 100::numeric, 'sin_vencimiento'::text) then raise exception 'PRUEBA ABO3 · 1: la factura da %.', r; end if;
  select * into r from public.conta_recibida_pago where invoice_id = (select v::uuid from _p where clave = 'ABO3-N');
  if (r.total, r.pendiente, r.estado) is distinct from (-20::numeric, 0::numeric, 'pagada'::text) then raise exception 'PRUEBA ABO3 · 1: el abono en negativo, que no cambia, da %.', r; end if;
  if not coalesce((select 'security_invoker=true' = any(reloptions) from pg_class where oid = 'public.conta_recibida_pago'::regclass), false) then raise exception 'PRUEBA ABO3 · 1: la vista perdió su security_invoker.'; end if;
  if (select (f->>'pendiente')::numeric from jsonb_array_elements(public.conta_pagos_lista((select v::uuid from _p where clave = 'empresa'), public.conta_hoy())->'filas') f
       where f->>'id' = (select v from _p where clave = 'ABO3-A')) is distinct from -30 then raise exception 'PRUEBA ABO3 · 1: Pagos no enseña el abono restando 30.'; end if;
  raise notice '1 · después: 100 de la factura menos 30 del abono, 70 por pagar';
end $$;

-- ── 2 · Ni remesa ni «ya la he pagado» ──────────────────────────────────────
do $$
declare v_err text; e uuid := (select v::uuid from _p where clave = 'empresa'); b uuid := (select v::uuid from _p where clave = 'banco'); a text := (select v from _p where clave = 'ABO3-A');
begin
  begin perform public.conta_remesa_pagos_crear(e, b, public.conta_hoy(), jsonb_build_array(jsonb_build_object('id', a)));
  exception when others then v_err := sqlerrm; end;
  if v_err is null then raise exception 'PRUEBA ABO3 · 2: el abono entró en una remesa.'; end if;
  raise notice '2 · en una remesa: %', v_err; v_err := null;
  begin perform public.conta_remesa_pagos_crear(e, b, public.conta_hoy(), jsonb_build_array(jsonb_build_object('id', a, 'importe', 30)));
  exception when others then v_err := sqlerrm; end;
  if v_err is null then raise exception 'PRUEBA ABO3 · 2: el abono entró en una remesa con su importe puesto a mano.'; end if;
  v_err := null;
  begin perform public.conta_pago_a_mano(e, a::uuid, b, public.conta_hoy(), 30);
  exception when others then v_err := sqlerrm; end;
  if v_err is null then raise exception 'PRUEBA ABO3 · 2: el abono se dio por pagado a mano.'; end if;
  raise notice '2 · a mano: %', v_err;
  if exists (select 1 from public.conta_pago_remesa_linea where invoice_id = a::uuid) then raise exception 'PRUEBA ABO3 · 2: un intento fallido dejó un pago a medias.'; end if;
end $$;

-- ── 3 · Para casar con un cargo ─────────────────────────────────────────────
do $$
declare e uuid := (select v::uuid from _p where clave = 'empresa'); a uuid := (select v::uuid from _p where clave = 'ABO3-A'); f uuid := (select v::uuid from _p where clave = 'ABO3-F');
begin
  if exists (select 1 from public.bank_facturas_para_casar(e) where id = a) or exists (select 1 from public.bank_facturas_recibidas_pendientes(e) where id = a) then
    raise exception 'PRUEBA ABO3 · 3: el abono se ofrece para casar con un cargo.'; end if;
  if not exists (select 1 from public.bank_facturas_para_casar(e) where id = f) or not exists (select 1 from public.bank_facturas_recibidas_pendientes(e) where id = f) then
    raise exception 'PRUEBA ABO3 · 3: la factura ha dejado de ofrecerse.'; end if;
  raise notice '3 · para casar con un cargo: la factura sí, el abono no';
end $$;

-- ── 4 · Ponerles vencimiento ────────────────────────────────────────────────
do $$
declare x jsonb;
begin
  x := public.conta_recibidas_poner_vencimiento((select v::uuid from _p where clave = 'empresa'), jsonb_build_array(jsonb_build_object('proveedor', (select v from _p where clave = 'prov'), 'dias', 15)));
  if (select due_date from public.supplier_invoice where id = (select v::uuid from _p where clave = 'ABO3-F')) is distinct from date '2026-10-16'
     or (select due_date from public.supplier_invoice where id = (select v::uuid from _p where clave = 'ABO3-A')) is not null then
    raise exception 'PRUEBA ABO3 · 4: el vencimiento no quedó solo en la factura (%).', x->>'frase';
  end if;
  raise notice '4 · %', x->>'frase';
end $$;
reset role;

-- ── 5 · La vuelta atrás ─────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261227T0430_lm4x5w_abo3_abonos_restan_en_pagos.down.sql
do $$ begin
  if md5(pg_get_viewdef('public.conta_recibida_pago'::regclass, true)) <> (select v from _p where clave = 'vista')
     or md5(pg_get_functiondef('public.bank_facturas_para_casar(uuid)'::regprocedure)) <> (select v from _p where clave = 'f1')
     or md5(pg_get_functiondef('public.bank_facturas_recibidas_pendientes(uuid)'::regprocedure)) <> (select v from _p where clave = 'f2')
     or md5(pg_get_functiondef('public.conta_recibidas_poner_vencimiento(uuid,jsonb)'::regprocedure)) <> (select v from _p where clave = 'f3') then
    raise exception 'PRUEBA ABO3 · 5: la vuelta atrás no deja lo de antes.';
  end if;
  raise notice '5 · la vuelta atrás: la vista y las tres funciones, como estaban';
  raise notice 'PRUEBA ABO3: en verde';
end $$;
rollback;
