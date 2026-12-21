-- supabase/staging/sql/20261221_i4obyj_te3c_seguir_facturar_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE3c (20261221T0830_i4obyj_te3c_seguir_facturar_extra), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. La migración, dos veces (con C5, TE1, TE2 y TE3a antes).
--   2. Solo el servidor: un usuario normal no llama a seguir.
--   3. Confirmado hoy: espera un día hábil (no factura), y otra vuelta no mueve el día visto.
--   4. Pasado el día: factura con total = cobrado (583,00 €), ataca al cargo, asiento 57200002/430, dos vueltas no hacen dos facturas.
--   5. Devuelto antes de confirmar: sin factura, con tarea en el CRM.
--   6. Devuelto tras la factura (retrocedido): asiento de devolución, la factura se queda, tarea en el CRM; una segunda vuelta no repite.
--   7. Liquidado y después devuelto: factura y devolución en la misma vuelta.
--   8. Con retención en la línea: la factura sale por lo cobrado (total con retención).
--   9. El ciclo del mes no se toca: conta_cobro_seguir sigue su camino y no ve notas extra.
--  10. Una nota que falla no rompe a las demás (evento «fallo»).
--  11. La vuelta atrás quita las cinco funciones (supabase/vuelta-atras/20261221T0830_i4obyj_te3c_seguir_facturar_extra.down.sql).
-- Objetos que la migración añade (ninguno cambia en caliente): public.conta_extra_nota_seguir(uuid), public._conta_extra_nota_facturar(uuid), public._conta_extra_nota_devolver(uuid), public._conta_extra_nota_tarea_devuelta(uuid), public.conta_envio_factura_extra_empezar(uuid).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE3c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

\i supabase/migrations/20261216T2230_qrtzq9_c5_factura_al_cobrar.sql
\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
do $$ begin
  if to_regclass('public.conta_cobro_aprobador') is null then
    create table public.conta_cobro_aprobador (company_id uuid not null references public.company(id) on delete cascade, account_id uuid not null references public.accounts(id) on delete cascade,
      user_id uuid not null, puesto_por uuid, puesto_por_name text, puesto_at timestamptz not null default now(), primary key (company_id, user_id));
    create function public._conta_cuota_es_aprobador_de(p_company uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select p_user is not null and exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company and a.user_id = p_user) $f$;
    create function public._conta_cuota_es_aprobador(p_company uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select public._conta_cuota_es_aprobador_de(p_company, auth.uid()) $f$;
    grant execute on function public._conta_cuota_es_aprobador(uuid) to authenticated, service_role;
  end if;
end $$;
\i supabase/migrations/20261220T0900_w3k7pe_te1_trabajo_extra.sql
\i supabase/migrations/20261220T1030_w7l5m0_te2_apuntar_extra.sql
\i supabase/migrations/20261220T1130_iepnsq_te3a_nota_extra.sql
\i supabase/migrations/20261221T0830_i4obyj_te3c_seguir_facturar_extra.sql
\i supabase/migrations/20261221T0830_i4obyj_te3c_seguir_facturar_extra.sql
do $$ begin
  if to_regprocedure('public.conta_extra_nota_seguir(uuid)') is null or to_regprocedure('public._conta_extra_nota_facturar(uuid)') is null
     or to_regprocedure('public.conta_envio_factura_extra_empezar(uuid)') is null then raise exception 'TE3c · 1: falta una función.'; end if;
  raise notice 'TE3c · 1: la migración carga dos veces. OK';
end $$;

alter role service_role bypassrls;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_s uuid := gen_random_uuid(); v_hoy date := (now() at time zone 'Europe/Madrid')::date; k text; v_p uuid; i int := 0;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  if not exists (select 1 from public.fiscal_year where company_id = v_e and v_hoy between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from v_hoy)::text, make_date(extract(year from v_hoy)::int, 1, 1), make_date(extract(year from v_hoy)::int, 12, 31));
  end if;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct, retencion_pct) values (v_e, v_acc, false, 21, 0)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21, retencion_pct = 0;
  delete from public.invoice_series where company_id = v_e and code = '1';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_default, is_active, formato)
  values (v_acc, v_e, '1', 'Notas (Prueba TE3c)', 'invoice', 1, true, 900, false, true, '{año}/{serie}/{número}');
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te3c-inventado', 'Servicio Inventado TE3c', 'fijo_mes');
  insert into _g values ('e', v_e::text), ('s', v_s::text);
  foreach k in array array['p1', 'p2', 'p3', 'p4', 'p5'] loop
    i := i + 1; v_p := gen_random_uuid();
    insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Cliente Inventado TE3c ' || k, (array['12345678Z','00000000T','00000001R','00000002W','00000003A'])[i]);
    insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id)
    values (v_p, v_acc, 'Cliente Inventado TE3c ' || k, case when k = 'p5' then (select id from public.withholding_rate where is_system and code = 'profesional' limit 1) end);
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p, v_acc, 9400 + i, 'CU_TE3C' || i);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MD_TE3C' || i, v_acc, 'CU_TE3C' || i, 'active');
    insert into _g values (k, v_p::text);
  end loop;
  insert into public.conta_crm_cobro_ajuste (company_id, account_id, encendido, tarea_para, tarea_dias) values (v_e, v_acc, true, 'c01a0000-0000-4000-8000-0000000000a1', 2)
  on conflict (company_id) do update set encendido = true;
end $$;

-- Cinco notas extra emitidas con cargo «enviado» a GoCardless (como las deja TE3b).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); r jsonb; k text; p text;
begin
  if not exists (select 1 from public.company_account where company_id = v_e) then perform public.company_chart_activate(v_e, false, 'Prueba TE3c'); end if;
  foreach k in array array['p1', 'p2', 'p3', 'p4', 'p5'] loop
    p := (select v from _g where clave = k);
    r := public.conta_trabajo_extra_apuntar(v_e, p::uuid, v_s, 'Aparte inventado ' || k, 48182, 'aparte', 1, null, null, 'domiciliacion', 'te3c-clave-' || k);
    insert into _g values ('nota_' || k, r->'plazos'->0->>'nota');
    perform public.conta_extra_nota_emitir((r->'plazos'->0->>'nota')::uuid, (select total_cent from public.conta_extra_nota where id = (r->'plazos'->0->>'nota')::uuid));
  end loop;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'e'); k text; i int := 0; n public.conta_extra_nota;
begin
  foreach k in array array['p1', 'p2', 'p3', 'p4', 'p5'] loop
    i := i + 1;
    update public.conta_extra_nota set estado = 'enviada', gc_cobro_id = 'PM0000TE3C' || i, gc_estado = 'pending_submission', mandato_gc_id = 'MD_TE3C' || i, entorno = 'pruebas',
           enviado_por = 'c01a0000-0000-4000-8000-0000000000a1', enviado_por_name = 'Persona Prueba A', cargo_el = date '2027-01-04'
     where id = (select v::uuid from _g where clave = 'nota_' || k);
    select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_' || k);
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda)
    values (v_e, 'PM0000TE3C' || i, v_acc, 'MD_TE3C' || i, 'submitted', date '2027-01-04', n.total_cent / 100.0, 'EUR');
  end loop;
  if (select total_cent from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p1')) <> 58300 then raise exception 'TE3c · 2: la nota no es de 583,00 €.'; end if;
  if (select total_cent from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p5')) <> 58300 - 7227 then raise exception 'TE3c · 2: la nota con retención no es de 508,73 € (%).', (select total_cent from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p5')); end if;
end $$;

-- 2 · Solo el servidor.
set local role authenticated;
do $$ declare ok boolean := false; begin
  begin perform public.conta_extra_nota_seguir((select v::uuid from _g where clave = 'e')); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'TE3c · 2: seguir lo llama un usuario'; end if;
  raise notice 'TE3c · 2: solo el servidor. OK';
end $$;
reset role;

-- «En el banco» sin cambios de dinero: ni facturas ni esperas.
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; begin
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (r->>'fallos')::int <> 0 or exists (select 1 from public.conta_extra_nota where company_id = v_e and gc_cobro_id like 'PM0000TE3C%' and (estado <> 'en_el_banco' or cobrado_visto_at is not null)) then
    raise exception 'TE3c · 2b: presentadas, deben pasar a «en el banco»: %', r;
  end if;
  raise notice 'TE3c · 2b: presentadas = en el banco. OK';
end $$;

-- 3 · Confirmado hoy: espera.
reset role;
update public.conta_gc_cobro set estado = 'confirmed' where gc_id in ('PM0000TE3C1', 'PM0000TE3C5');
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n public.conta_extra_nota; t text; begin
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (r->>'esperan')::int <> 2 or (r->>'fallos')::int <> 0 then raise exception 'TE3c · 3: confirmadas hoy, ninguna se factura y esperan 2: %', r; end if;
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p1');
  if n.estado <> 'cobrada' or n.invoice_id is not null or n.cobrado_visto_at is null then raise exception 'TE3c · 3: la 1 no está cobrada sin factura (%).', n.estado; end if;
  select frase into t from public.conta_extra_nota_evento where nota_id = n.id and tipo = 'cobrada' order by at desc limit 1;
  if t is distinct from 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(public._conta_cobro_facturable_el(n.cobrado_visto_at), 'DD/MM/YYYY') || '.' then raise exception 'TE3c · 3: el historial dice «%».', t; end if;
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (select cobrado_visto_at from public.conta_extra_nota where id = n.id) <> n.cobrado_visto_at then raise exception 'TE3c · 3: otra vuelta ha movido algo: %', r; end if;
  raise notice 'TE3c · 3: confirmada hoy, espera; el día visto no se mueve. OK';
end $$;

-- 4 · Pasado el día hábil: factura por lo cobrado (la 1 y la 5, con retención).
reset role;
update public.conta_extra_nota set cobrado_visto_at = now() - interval '6 days' where id in (select v::uuid from _g where clave in ('nota_p1', 'nota_p5'));
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n public.conta_extra_nota; f public.customer_invoice; begin
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'facturadas')::int <> 2 or (r->>'fallos')::int <> 0 then raise exception 'TE3c · 4: se facturan las 2: % %', r, (select string_agg(frase, ' // ') from public.conta_extra_nota_evento where tipo = 'fallo'); end if;
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p1');
  select * into f from public.customer_invoice where id = n.invoice_id;
  if n.estado <> 'facturada' or f.id is null or round(f.total * 100) <> 58300 or round(f.base * 100) <> 48182 or round(f.tax * 100) <> 10118 or f.status <> 'emitida' then
    raise exception 'TE3c · 4: factura mal: estado %, total %, base %, iva %.', n.estado, f.total, f.base, f.tax;
  end if;
  if not exists (select 1 from public.conta_gc_cobro_factura where company_id = v_e and gc_id = 'PM0000TE3C1' and invoice_id = f.id) then raise exception 'TE3c · 4: la factura no está atada al cargo.'; end if;
  if n.asiento_cobro is null or not exists (select 1 from public.journal_entry where id = n.asiento_cobro) then raise exception 'TE3c · 4: sin asiento de cobro.'; end if;
  -- Con retención: lo cobrado = el total de la factura (583,00 − 72,27).
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p5');
  select * into f from public.customer_invoice where id = n.invoice_id;
  if f.id is null or round(f.total * 100) <> n.total_cent or round(f.withholding_amount * 100) <> 7227 then raise exception 'TE3c · 4b: con retención: total %, retención %.', f.total, f.withholding_amount; end if;
  -- Dos vueltas no hacen dos facturas.
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (select count(*) from public.customer_invoice where id in (select invoice_id from public.conta_extra_nota where company_id = v_e and invoice_id is not null)) <> 2 then
    raise exception 'TE3c · 4: otra vuelta factura de nuevo: %', r;
  end if;
  -- La guardia de TE3a sigue negando facturar ese cargo por «Facturar el mes».
  raise notice 'TE3c · 4: factura = lo cobrado (583,00 y con retención), atada al cargo, sin duplicar. OK';
end $$;

-- 5 · La 2: devuelta antes de confirmar.
reset role;
update public.conta_gc_cobro set estado = 'failed', motivo = 'insufficient_funds' where gc_id = 'PM0000TE3C2';
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n public.conta_extra_nota; begin
  r := public.conta_extra_nota_seguir(v_e);
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p2');
  if n.estado <> 'devuelta' or n.invoice_id is not null or n.asiento_cobro is not null then raise exception 'TE3c · 5: la 2 devuelta tiene factura o asiento (%).', n.estado; end if;
  if not exists (select 1 from public.conta_extra_nota_evento where nota_id = n.id and tipo = 'devuelta' and frase = 'Vuelve a deberse: 583,00 €, y no tiene factura.') then raise exception 'TE3c · 5: falta «vuelve a deberse».'; end if;
  if not exists (select 1 from public.conta_crm_tarea t join public.conta_crm_registro g on g.id = t.registro_id where g.datos ->> 'extra_nota_id' = n.id::text and t.titulo like 'Trabajo extra NC-%devuelto: 583,00 €%') then
    raise exception 'TE3c · 5: falta la tarea del CRM.';
  end if;
  raise notice 'TE3c · 5: devuelta antes de confirmar: sin factura, vuelve a deberse y tarea en el CRM. OK';
end $$;

-- 6 · La 1, facturada y retrocedida: asiento de devolución, la factura se queda, una sola tarea.
reset role;
update public.conta_gc_cobro set estado = 'charged_back' where gc_id = 'PM0000TE3C1';
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n public.conta_extra_nota; begin
  r := public.conta_extra_nota_seguir(v_e);
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p1');
  if n.estado <> 'retrocedida' or n.asiento_devolucion is null or n.invoice_id is null then raise exception 'TE3c · 6: retrocedida: estado %, devolución %.', n.estado, n.asiento_devolucion; end if;
  if (select count(*) from public.conta_crm_tarea t join public.conta_crm_registro g on g.id = t.registro_id where g.datos ->> 'extra_nota_id' = n.id::text) <> 1 then raise exception 'TE3c · 6: debe haber una tarea.'; end if;
  -- Cerrada la tarea, otra lectura NO crea otra.
  update public.conta_crm_tarea t set estado = 'hecha' from public.conta_crm_registro g where g.id = t.registro_id and g.datos ->> 'extra_nota_id' = n.id::text;
  r := public.conta_extra_nota_seguir(v_e);
  if (select count(*) from public.conta_crm_tarea t join public.conta_crm_registro g on g.id = t.registro_id where g.datos ->> 'extra_nota_id' = n.id::text) <> 1
     or (select asiento_devolucion from public.conta_extra_nota where id = n.id) is distinct from n.asiento_devolucion then raise exception 'TE3c · 6: otra vuelta repite la devolución o la tarea.'; end if;
  raise notice 'TE3c · 6: facturada y retrocedida: devolución, factura se queda, una tarea. OK';
end $$;

-- 7 · La 3: liquidada y después devuelta, sin factura: factura y devolución en la misma vuelta.
reset role;
update public.conta_gc_cobro set estado = 'failed', payout_gc_id = 'PO0000TE3C3' where gc_id = 'PM0000TE3C3';
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n public.conta_extra_nota; begin
  r := public.conta_extra_nota_seguir(v_e);
  select * into n from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'nota_p3');
  if n.estado <> 'devuelta' or n.invoice_id is null or n.asiento_cobro is null or n.asiento_devolucion is null then
    raise exception 'TE3c · 7: liquidada y devuelta: estado %, factura %, cobro %, devolución %: %', n.estado, n.invoice_id, n.asiento_cobro, n.asiento_devolucion, r;
  end if;
  raise notice 'TE3c · 7: liquidada y después devuelta: factura y devolución. OK';
end $$;

-- 10 · Una nota que falla no rompe a las demás: la 4 confirmada hace tiempo pero sin quién la envió.
reset role;
update public.conta_gc_cobro set estado = 'confirmed' where gc_id = 'PM0000TE3C4';
update public.conta_extra_nota set cobrado_visto_at = now() - interval '6 days', enviado_por = null where id = (select v::uuid from _g where clave = 'nota_p4');
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; begin
  r := public.conta_extra_nota_seguir(v_e);
  if (r->>'fallos')::int <> 1 or not exists (select 1 from public.conta_extra_nota_evento where nota_id = (select v::uuid from _g where clave = 'nota_p4') and tipo = 'fallo' and frase like 'No se ha podido terminar:%') then
    raise exception 'TE3c · 10: el fallo debe quedar dicho: %', r;
  end if;
  raise notice 'TE3c · 10: una nota que falla queda con su «fallo» y las demás siguen. OK';
end $$;

-- 9 · El ciclo del mes no ve notas extra.
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; begin
  r := public.conta_cobro_seguir(v_e);
  if (r->>'cambios')::int <> 0 or (r->>'facturadas')::int <> 0 then raise exception 'TE3c · 9: conta_cobro_seguir ha tocado algo: %', r; end if;
  raise notice 'TE3c · 9: conta_cobro_seguir no ve las notas extra. OK';
end $$;
reset role;
-- 11 · La vuelta atrás: con notas facturadas se niega (lo comprueba su primer bloque); sin ellas quita las cinco funciones.
update public.conta_extra_nota set invoice_id = null where invoice_id is not null;
\i supabase/vuelta-atras/20261221T0830_i4obyj_te3c_seguir_facturar_extra.down.sql
do $$ begin
  if to_regprocedure('public.conta_extra_nota_seguir(uuid)') is not null or to_regprocedure('public._conta_extra_nota_facturar(uuid)') is not null
     or to_regprocedure('public._conta_extra_nota_devolver(uuid)') is not null or to_regprocedure('public._conta_extra_nota_tarea_devuelta(uuid)') is not null
     or to_regprocedure('public.conta_envio_factura_extra_empezar(uuid)') is not null then raise exception 'TE3c · 11: la vuelta atrás no quita las funciones.'; end if;
  raise notice 'TE3c · 11: la vuelta atrás quita las cinco funciones. OK';
end $$;
rollback;
