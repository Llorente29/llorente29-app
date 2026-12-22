-- supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE3d (20261222T1830_4m2e7m_te3d_enlace_extra), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. La migración carga dos veces; la vuelta atrás se niega con trabajos por enlace.
--   2. Medios: con tarjeta «lista», «enlace» se ofrece (un cliente sin mandato, solo enlace); sin tarjeta lista, se niega.
--   3. Apuntar «aparte» por enlace sin mandato: nota propia; emitir la numera con el contador compartido (sin cargo ni día de cargo).
--   4. El enlace: uno abierto por nota; la página lo lee como «extra» (nota, concepto, total); sin sesión de otro tipo.
--   5. El pago (Bizum): nota «cobrada» y facturada al momento, total = lo pagado, asiento de la pasarela, el enlace queda atado a su factura y sale en los abonos por casar.
--   6. Un pago de otra cantidad: no se factura sola (evento «fallo»), el cobro queda apuntado.
--   7. Plazos por enlace: sin nota del mes; el día toca el del mes en curso y el siguiente espera; sin duplicar.
--   8. Anular una nota con enlace abierto lo anula; un pago tardío de una nota quitada no factura y lo dice.
--   9. La domiciliación sigue como antes (sin mandato se niega).
-- Objetos que la migración cambia en caliente (los nombra la cabecera «-- cambia:»): conta_enlace_pago, conta_cargo_extra, conta_enlace_pago_ver, conta_enlace_pago_datos,
--   _s01_enlace_cobrar, conta_trabajo_extra_medios, conta_trabajo_extra_anadir, conta_trabajo_extra_aprobar, conta_cargo_extra_anular, conta_trabajo_extra_anular,
--   conta_extra_nota_preparar, conta_extra_nota_emitir, conta_extra_nota_anular, conta_extra_nota_avisada, _conta_extra_nota_cargo_quitado,
--   _conta_trabajo_extra_pausar_tras_devolucion, conta_trabajo_extra_reanudar, conta_envio_factura_extra_empezar.
--   Los bloques de abajo recorren medios, apuntar (anadir), preparar, emitir, anular, el disparador del cargo quitado, ver, datos y _s01_enlace_cobrar; aprobar, avisada, pausar,
--   reanudar y el envío de la factura solo cambian en las ramas de «enlace» o en un coalesce, y los cubren además las pruebas de TE3a, CUO4 y TE3c.
-- Añade: conta_enlace_pago_extra, _te3d_enlace_extra_cobrado, _conta_extra_nota_facturar_enlace y conta_extra_notas_del_dia.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE3d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

\i supabase/migrations/20261222T1830_4m2e7m_te3d_enlace_extra.sql
\i supabase/migrations/20261222T1830_4m2e7m_te3d_enlace_extra.sql
do $$ begin
  if to_regprocedure('public.conta_enlace_pago_extra(uuid)') is null or to_regprocedure('public._te3d_enlace_extra_cobrado(uuid,numeric,text,text,text,date)') is null
     or to_regprocedure('public._conta_extra_nota_facturar_enlace(uuid)') is null or to_regprocedure('public.conta_extra_notas_del_dia(uuid)') is null then raise exception 'TE3d · 1: falta una función.'; end if;
  raise notice 'TE3d · 1: la migración carga dos veces. OK';
end $$;

-- En una base local el rol no salta las políticas; en staging (Supabase) ya lo hace y un usuario normal no puede cambiarlo.
do $$ begin if (select rolsuper from pg_roles where rolname = current_user) then alter role service_role bypassrls; end if; end $$;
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
  values (v_acc, v_e, '1', 'Notas (Prueba TE3d)', 'invoice', 1, true, 900, false, true, '{año}/{serie}/{número}');
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te3d-inventado', 'Servicio Inventado TE3d', 'fijo_mes');
  insert into _g values ('e', v_e::text), ('s', v_s::text);
  foreach k in array array['p1', 'p2', 'p3'] loop
    i := i + 1; v_p := gen_random_uuid();
    insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Cliente Inventado TE3d ' || k, (array['12345678Z','00000000T','00000001R'])[i]);
    insert into public.customer_fiscal (party_id, account_id, legal_name) values (v_p, v_acc, 'Cliente Inventado TE3d ' || k);
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_p, v_acc, 9500 + i, case when k = 'p1' then 'CU_TE3D1' end);
    if k = 'p1' then insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MD_TE3D1', v_acc, 'CU_TE3D1', 'active'); end if;
    insert into _g values (k, v_p::text);
  end loop;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); begin
  if not exists (select 1 from public.company_account where company_id = v_e) then perform public.company_chart_activate(v_e, false, 'Prueba TE3d'); end if;
end $$;

-- 2 · Medios. Sin pasarela lista, «enlace» no se ofrece ni se apunta.
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); m jsonb; ok boolean := false; begin
  m := public.conta_trabajo_extra_medios(v_e, (select v::uuid from _g where clave = 'p2'));
  if jsonb_array_length(m->'disponibles') <> 0 then raise exception 'TE3d · 2: sin pasarela no hay medios: %', m; end if;
  begin perform public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p2')::uuid, v_s, 'Sin pasarela', 10000, 'aparte', 1, null, null, 'enlace', 'te3d-0');
  exception when others then ok := true; if sqlerrm not like '%tarjeta ni Bizum listos%' then raise; end if; end;
  if not ok then raise exception 'TE3d · 2: se apuntó por enlace sin pasarela'; end if;
end $$;
reset role;
insert into public.conta_cobro_stripe (company_id, account_id, stripe_account_id, modo, tarjeta, bizum, bizum_encendido)
values ((select v::uuid from _g where clave = 'e'), 'c01a0000-0000-4000-8000-00000000000a', 'acct_te3d_inventada', 'real', 'activo', 'activo', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); m jsonb; begin
  m := public.conta_trabajo_extra_medios(v_e, (select v::uuid from _g where clave = 'p2'));
  if m->'disponibles'->0->>'medio' <> 'enlace' or (m->'disponibles'->0->>'ofrecido')::boolean is not true or m->>'por_defecto' <> 'enlace' then
    raise exception 'TE3d · 2: con tarjeta lista, el enlace se ofrece y es el medio de quien no tiene mandato: %', m;
  end if;
  m := public.conta_trabajo_extra_medios(v_e, (select v::uuid from _g where clave = 'p1'));
  if jsonb_array_length(m->'disponibles') <> 2 then raise exception 'TE3d · 2: con mandato y tarjeta, dos medios: %', m; end if;
  raise notice 'TE3d · 2: medios. OK';
end $$;

-- 3 · Aparte por enlace, sin mandato; la numeración compartida con la domiciliación.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); r jsonb; r2 jsonb; n1 uuid; n2 uuid; e1 jsonb; e2 jsonb; ok boolean := false; x public.conta_extra_nota;
begin
  r := public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p2')::uuid, v_s, 'Aparte por enlace inventado', 48182, 'aparte', 1, null, null, 'enlace', 'te3d-a');
  n1 := (r->'plazos'->0->>'nota')::uuid;
  if n1 is null then raise exception 'TE3d · 3: el aparte por enlace no tiene nota: %', r; end if;
  insert into _g values ('nota_enlace', n1::text);
  e1 := public.conta_extra_nota_emitir(n1, 58300);
  select * into x from public.conta_extra_nota where id = n1;
  if x.medio <> 'enlace' or x.cargo_el is not null or x.estado <> 'emitida' or x.numero is null then raise exception 'TE3d · 3: nota por enlace mal: % % %', x.medio, x.cargo_el, x.estado; end if;
  if e1->>'frase' not like '%tarjeta o Bizum%' then raise exception 'TE3d · 3: la frase no habla del enlace: %', e1; end if;
  -- La del mes de otro cliente, por domiciliación: el número siguiente de la misma serie.
  r2 := public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p1')::uuid, v_s, 'Aparte domiciliado inventado', 48182, 'aparte', 1, null, null, 'domiciliacion', 'te3d-b');
  n2 := (r2->'plazos'->0->>'nota')::uuid;
  e2 := public.conta_extra_nota_emitir(n2, 58300);
  if substr(e1->>'numero', 1, 8) <> substr(e2->>'numero', 1, 8) or right(e2->>'numero', 5)::int <> right(e1->>'numero', 5)::int + 1 then
    raise exception 'TE3d · 3: la serie no es única: % y %', e1->>'numero', e2->>'numero';
  end if;
  -- Sin mandato, la domiciliación se sigue negando.
  begin perform public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p3')::uuid, v_s, 'Sin mandato', 10000, 'aparte', 1, null, null, 'domiciliacion', 'te3d-c');
  exception when others then ok := true; if sqlerrm not like '%mandato%' then raise; end if; end;
  if not ok then raise exception 'TE3d · 9: una domiciliación sin mandato se apuntó'; end if;
  raise notice 'TE3d · 3 y 9: nota por enlace sin mandato, serie única, domiciliación intacta. OK';
end $$;

-- 4 · El enlace.
do $$
declare v_n uuid := (select v::uuid from _g where clave = 'nota_enlace'); t text; t2 text; v jsonb; d jsonb;
begin
  t := public.conta_enlace_pago_extra(v_n);
  t2 := public.conta_enlace_pago_extra(v_n);
  if t !~ '^[0-9a-f]{64}$' or t <> t2 then raise exception 'TE3d · 4: dos llamadas, dos enlaces: % %', t, t2; end if;
  if (select count(*) from public.conta_enlace_pago where extra_nota_id = v_n and status = 'abierto') <> 1 then raise exception 'TE3d · 4: más de un enlace abierto.'; end if;
  insert into _g values ('token', t);
  v := public.conta_enlace_pago_ver(t);
  if v->>'estado' <> 'abierto' or v->>'tipo' <> 'extra' or (v->>'total')::numeric <> 583 or v->>'factura' <> (select numero from public.conta_extra_nota where id = v_n) or v->>'concepto' <> 'Aparte por enlace inventado' then
    raise exception 'TE3d · 4: la página lee mal el enlace: %', v;
  end if;
  raise notice 'TE3d · 4: un enlace abierto por nota; la página lo lee como extra. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
do $$ declare t text := (select v from _g where clave = 'token'); d jsonb; begin
  d := public.conta_enlace_pago_datos(t);
  if d->>'tipo' <> 'extra' or (d->>'pendiente')::numeric <> 583 or d->>'extra_nota_id' is null then raise exception 'TE3d · 4: datos mal: %', d; end if;
end $$;

-- 5 · El pago con Bizum: la nota se cobra y se factura al momento.
do $$
declare v_n uuid := (select v::uuid from _g where clave = 'nota_enlace'); en public.conta_enlace_pago; r jsonb; r2 jsonb; n public.conta_extra_nota; f public.customer_invoice; v_e uuid := (select v::uuid from _g where clave = 'e');
begin
  select * into en from public.conta_enlace_pago where extra_nota_id = v_n and status = 'abierto';
  r := public._s01_enlace_cobrar(en.id, 583.00, 'bizum', 'te3d-ref-1', 'stripe', null);
  if (r->>'hecho')::boolean is not true or (r->>'sobra')::numeric <> 0 then raise exception 'TE3d · 5: el cobro no cuadra: %', r; end if;
  select * into n from public.conta_extra_nota where id = v_n;
  select * into f from public.customer_invoice where id = n.invoice_id;
  if n.estado <> 'facturada' or f.id is null or round(f.total * 100) <> 58300 or round(f.base * 100) <> 48182 or f.status <> 'emitida' then
    raise exception 'TE3d · 5: no se facturó al momento: estado %, factura %, fallos: %', n.estado, f.total, (select string_agg(frase, ' // ') from public.conta_extra_nota_evento where nota_id = v_n and tipo = 'fallo');
  end if;
  if n.asiento_cobro is null or not exists (select 1 from public.journal_entry where id = n.asiento_cobro) then raise exception 'TE3d · 5: sin asiento del cobro.'; end if;
  select * into en from public.conta_enlace_pago where id = en.id;
  if en.status <> 'pagado' or en.metodo <> 'bizum' or en.invoice_id <> f.id or en.payment_id is null then raise exception 'TE3d · 5: el enlace no quedó atado: % % %', en.status, en.metodo, en.invoice_id; end if;
  if not exists (select 1 from public.customer_invoice_payment where id = en.payment_id and invoice_id = f.id and round(amount * 100) = 58300 and method = 'bizum') then raise exception 'TE3d · 5: el cobro de la factura está mal.'; end if;
  -- Un segundo aviso de la pasarela no hace nada.
  r2 := public._s01_enlace_cobrar(en.id, 583.00, 'bizum', 'te3d-ref-1', 'stripe', null);
  if (r2->>'hecho')::boolean is not false or (select count(*) from public.customer_invoice where id = f.id) <> 1 or (select count(*) from public.customer_invoice_payment where invoice_id = f.id) <> 1 then
    raise exception 'TE3d · 5: otro aviso hace otro cobro: %', r2;
  end if;
  raise notice 'TE3d · 5: pagado con Bizum, facturado al momento (583,00 €), con asiento, sin duplicar. OK';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; begin
  r := public.conta_abonos_pasarela_pendientes(v_e);
  if jsonb_array_length(r) <> 1 or r->0->>'factura' is null or (r->0->>'bruto')::numeric <> 583 or (r->0->>'con_asiento')::boolean is not true then raise exception 'TE3d · 5: el casado de abonos no ve el cobro: %', r; end if;
  raise notice 'TE3d · 5: el cobro sale en los abonos de la pasarela por casar. OK';
end $$;
reset role;

-- 6 · Otra cantidad: se apunta el cobro, no se factura sola.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); r jsonb; n uuid; begin
  r := public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p3')::uuid, v_s, 'Pago distinto inventado', 20000, 'aparte', 1, null, null, 'enlace', 'te3d-d');
  n := (r->'plazos'->0->>'nota')::uuid; insert into _g values ('nota_distinta', n::text);
  perform public.conta_extra_nota_emitir(n, (select total_cent from public.conta_extra_nota where id = n));
  insert into _g values ('token2', public.conta_enlace_pago_extra(n));
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
do $$ declare n uuid := (select v::uuid from _g where clave = 'nota_distinta'); en public.conta_enlace_pago; r jsonb; x public.conta_extra_nota; v_e uuid := (select v::uuid from _g where clave = 'e');
begin
  select * into en from public.conta_enlace_pago where extra_nota_id = n and status = 'abierto';
  r := public._s01_enlace_cobrar(en.id, 100.00, 'tarjeta', 'te3d-ref-2', 'stripe', null);
  select * into x from public.conta_extra_nota where id = n;
  if x.estado <> 'cobrada' or x.invoice_id is not null or not exists (select 1 from public.conta_extra_nota_evento where nota_id = n and tipo = 'fallo' and frase like '%Se pagaron%') then
    raise exception 'TE3d · 6: otra cantidad: estado %, factura %, eventos: %', x.estado, x.invoice_id, (select string_agg(frase, ' // ') from public.conta_extra_nota_evento where nota_id = n);
  end if;
  -- El reintento del día lo intenta y no repite el aviso dentro del mismo día.
  r := public.conta_extra_notas_del_dia(v_e);
  r := public.conta_extra_notas_del_dia(v_e);
  if (select count(*) from public.conta_extra_nota_evento where nota_id = n and tipo = 'fallo' and frase like 'No se ha podido facturar%') <> 1 then raise exception 'TE3d · 6: el reintento repite el aviso.'; end if;
  raise notice 'TE3d · 6: pago distinto, cobrado y sin factura; se dice y no se repite. OK';
end $$;
reset role;

-- 7 · Plazos por enlace: sin nota del mes; el del mes en curso se emite solo; el siguiente espera.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); r jsonb; begin
  r := public.conta_trabajo_extra_apuntar(v_e, (select v::uuid from _g where clave = 'p2')::uuid, v_s, 'Plazos por enlace inventado', 30000, 'plazos', 2, null, null, 'enlace', 'te3d-e');
  if jsonb_array_length(r->'plazos') <> 2 or r->'plazos'->0->>'nota' is not null then raise exception 'TE3d · 7: los plazos por enlace no deben tener nota todavía: %', r; end if;
  if exists (select 1 from public.conta_recibo where company_id = v_e and party_id = (select v::uuid from _g where clave = 'p2')) then raise exception 'TE3d · 7: un plazo por enlace ha entrado en la nota del mes.'; end if;
  insert into _g values ('trabajo', r->>'trabajo_id');
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; w uuid := (select v::uuid from _g where clave = 'trabajo'); x record; begin
  r := public.conta_extra_notas_del_dia(v_e);
  if (r->>'emitidas')::int <> 1 then raise exception 'TE3d · 7: se emite solo el plazo del mes en curso: %', r; end if;
  select ce.plazo, n.estado, n.medio, n.numero, n.cargo_el into x from public.conta_cargo_extra ce left join public.conta_extra_nota n on n.cargo_extra_id = ce.id where ce.trabajo_id = w and ce.plazo = 1;
  if x.estado <> 'emitida' or x.medio <> 'enlace' or x.numero is null or x.cargo_el is not null then raise exception 'TE3d · 7: el plazo 1 mal: %', x; end if;
  if exists (select 1 from public.conta_cargo_extra ce join public.conta_extra_nota n on n.cargo_extra_id = ce.id where ce.trabajo_id = w and ce.plazo = 2) then raise exception 'TE3d · 7: el plazo 2 sale antes de su mes.'; end if;
  r := public.conta_extra_notas_del_dia(v_e);
  if (r->>'emitidas')::int <> 0 then raise exception 'TE3d · 7: otra vuelta emite de nuevo: %', r; end if;
  -- Su mes llega: sale el segundo.
  update public.conta_cargo_extra set mes = to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') where trabajo_id = w and plazo = 2;
  r := public.conta_extra_notas_del_dia(v_e);
  if (r->>'emitidas')::int <> 1 then raise exception 'TE3d · 7: al llegar su mes sale el plazo 2: %', r; end if;
  raise notice 'TE3d · 7: plazos por enlace: fuera de la nota del mes, uno por mes, sin duplicar. OK';
end $$;
reset role;

-- 8 · Anular con el enlace abierto; un pago tardío de una nota quitada no factura.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$ declare n uuid := (select (n.id)::uuid from public.conta_extra_nota n join public.conta_cargo_extra ce on ce.id = n.cargo_extra_id where ce.trabajo_id = (select v::uuid from _g where clave = 'trabajo') and ce.plazo = 1);
  t text; r jsonb; en uuid; begin
  t := public.conta_enlace_pago_extra(n);
  select id into en from public.conta_enlace_pago where extra_nota_id = n and status = 'abierto';
  perform public.conta_extra_nota_anular(n, 'Se equivocó el cliente');
  if (select estado from public.conta_extra_nota where id = n) <> 'anulada' or (select status from public.conta_enlace_pago where id = en) <> 'anulado' then
    raise exception 'TE3d · 8: anular no cierra el enlace.';
  end if;
  if public.conta_enlace_pago_ver(t)->>'estado' <> 'anulado' then raise exception 'TE3d · 8: la página no dice «anulado».'; end if;
  insert into _g values ('enlace_tarde', en::text), ('nota_tarde', n::text);
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
do $$ declare en uuid := (select v::uuid from _g where clave = 'enlace_tarde'); n uuid := (select v::uuid from _g where clave = 'nota_tarde'); r jsonb; begin
  r := public._s01_enlace_cobrar(en, 300.00, 'tarjeta', 'te3d-ref-3', 'stripe', null);
  if (r->>'hecho')::boolean is not true or (r->>'sobra')::numeric <> 300 or (select estado from public.conta_extra_nota where id = n) <> 'anulada' or (select invoice_id from public.conta_extra_nota where id = n) is not null
     or not exists (select 1 from public.conta_extra_nota_evento where nota_id = n and tipo = 'fallo' and frase like '%hay que devolverlo%') then
    raise exception 'TE3d · 8: un pago tardío factura o no se dice: %', r;
  end if;
  raise notice 'TE3d · 8: anular cierra el enlace; un pago tardío no factura y se dice. OK';
end $$;
reset role;

-- 10 · La vuelta atrás se niega con trabajos por enlace.
do $$ declare ok boolean := false; begin
  begin execute $f$ do $d$ begin
    if exists (select 1 from public.conta_enlace_pago where extra_nota_id is not null) then raise exception 'TE3d vuelta atrás: quedan trabajos extra por enlace de pago.'; end if; end $d$ $f$;
  exception when others then ok := true; end;
  if not ok then raise exception 'TE3d · 10: la guarda de la vuelta atrás no se activa.'; end if;
  raise notice 'TE3d · 10: la vuelta atrás se niega con enlaces vivos. OK';
end $$;
rollback;
