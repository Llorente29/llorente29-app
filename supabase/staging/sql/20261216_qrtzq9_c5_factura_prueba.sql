-- supabase/staging/sql/20261216_qrtzq9_c5_factura_prueba.sql
--
-- SOLO STAGING. Prueba del C5 (20261216T2230_qrtzq9_c5_factura_al_cobrar), en la cuenta A de pruebas, con clientes,
-- notas y cargos inventados (T11), y ROLLBACK: staging no cambia.
--   1. La 2230, dos veces; los días hábiles de SEPA (Pascua, festivos, fin de semana).
--   2. Tres notas de cargo enviadas (NC-2027-…): la Uno con retención en dos líneas y la vigilancia sin ella.
--   3. Confirmadas: NO se facturan el mismo día; queda apuntado cuándo se vieron y el día en que se facturan.
--   4. La Dos se devuelve tarde (antes de facturarse): sin factura, devuelta y la nota reabierta.
--   5. Un día hábil después, la Uno se factura: retención línea a línea (15 % en dos líneas, 0 en la vigilancia), total =
--      lo cobrado, la nota en la factura, fecha de hoy, cobrada, atada a su cargo y con la retención en el libro.
--   6. «Facturar el mes» no puede atar a otra factura un cargo de una nota (la Tres); la Uno no se factura dos veces.
--   7. La Uno retrocedida: se deshace el cobro, la factura se queda y la nota se reabre.
--   8. El envío de la factura de una nota, desde el servidor: pasa por el interruptor de la empresa (apagado: no sale).
--   9. La vuelta atrás, y otra vez la 2230.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

-- 1 · La 2230, dos veces, y los días hábiles.
\i supabase/migrations/20261216T2230_qrtzq9_c5_factura_al_cobrar.sql
\i supabase/migrations/20261216T2230_qrtzq9_c5_factura_al_cobrar.sql
do $$ begin
  if public._conta_pascua(2027) <> date '2027-03-28' or public._conta_pascua(2026) <> date '2026-04-05' then raise exception 'C5 · 1: la Pascua no sale.'; end if;
  if public._conta_cobro_facturable_el('2027-01-05 10:00+01') <> date '2027-01-06' then raise exception 'C5 · 1: un martes, el miércoles.'; end if;
  if public._conta_cobro_facturable_el('2027-01-08 23:30+01') <> date '2027-01-11' then raise exception 'C5 · 1: un viernes, el lunes.'; end if;
  if public._conta_cobro_facturable_el('2026-12-24 10:00+01') <> date '2026-12-28' then raise exception 'C5 · 1: el 24/12, el 28/12 (25 y 26 cerrados).'; end if;
  if public._conta_cobro_facturable_el('2026-12-31 23:30+00') <> date '2027-01-04' then raise exception 'C5 · 1: el 1/01 en Madrid, el lunes 4.'; end if;
  if public._conta_cobro_facturable_el('2027-03-25 09:00+01') <> date '2027-03-30' then raise exception 'C5 · 1: Viernes Santo y Lunes de Pascua cerrados.'; end if;
  raise notice 'C5 · 1: la 2230 carga dos veces; días hábiles de SEPA bien. OK';
end $$;

create temp table _g (clave text primary key, v text) on commit drop;
grant select, insert, update on _g to authenticated, service_role;

-- 2 · La empresa A, tres clientes con NIF y tres notas de cargo enviadas a GoCardless.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA C5: la cuenta A no tiene empresa.'; end if;
  insert into _g values ('empresa', v_e::text), ('con_plan', (exists (select 1 from public.company_account where company_id = v_e))::text);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb;
begin
  if (select v from _g where clave = 'con_plan') = 'false' then perform public.company_chart_activate(v_e, false, 'Prueba C5'); end if;
  r := public.party_save_customer(v_acc, null, 'Cliente Inventado C5 Uno', '12345678Z', '{}'::jsonb, 'Prueba C5');
  insert into _g values ('c1', r->>'party_id');
  r := public.party_save_customer(v_acc, null, 'Cliente Inventado C5 Dos', '00000000T', '{}'::jsonb, 'Prueba C5');
  insert into _g values ('c2', r->>'party_id');
  r := public.party_save_customer(v_acc, null, 'Cliente Inventado C5 Tres', '00000001R', '{}'::jsonb, 'Prueba C5');
  insert into _g values ('c3', r->>'party_id');
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_c text; v_n int := 0; v_f jsonb;
begin
  if not exists (select 1 from public.fiscal_year where company_id = v_e and v_hoy between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, v_e, extract(year from v_hoy)::text, make_date(extract(year from v_hoy)::int, 1, 1), make_date(extract(year from v_hoy)::int, 12, 31));
  end if;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, retencion_pct) values (v_e, v_acc, false, 0)
  on conflict (company_id) do update set precios_con_iva = false, retencion_pct = 0;
  delete from public.invoice_series where company_id = v_e and code = '1';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_default, is_active, formato)
  values (v_acc, v_e, '1', 'Notas (Prueba C5)', 'invoice', 1, true, 900, false, true, '{año}/{serie}/{número}');
  -- La factura de la nota, como la da el núcleo (factura.ts · facturaConDesglose): base, IVA y retención línea a línea.
  -- Asesoría 50,00 + 10,50 − 7,50 · Gestión laboral 2 × 20,00 + 8,40 − 6,00 · Vigilancia 10,00 + 2,10 (sin retención) = 107,50.
  v_f := jsonb_build_object('lineas', jsonb_build_array(
      jsonb_build_object('concepto', 'Asesoría fiscal', 'cantidad', 1, 'precioCent', 5000, 'baseCent', 5000, 'ivaPct', 21, 'ivaCent', 1050, 'retencionPct', 15, 'retencionCent', 750),
      jsonb_build_object('concepto', 'Gestión laboral · 2 trabajadores', 'cantidad', 2, 'precioCent', 2000, 'baseCent', 4000, 'ivaPct', 21, 'ivaCent', 840, 'retencionPct', 15, 'retencionCent', 600),
      jsonb_build_object('concepto', 'Vigilancia de notificaciones', 'cantidad', 1, 'precioCent', 1000, 'baseCent', 1000, 'ivaPct', 21, 'ivaCent', 210, 'retencionPct', 0, 'retencionCent', 0)),
    'baseCent', 10000, 'ivaCent', 2100, 'retencionCent', 1350, 'totalCent', 10750);
  foreach v_c in array array['c1', 'c2', 'c3'] loop
    v_n := v_n + 1;
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno,
      mandato_gc_id, gc_cobro_id, gc_estado, cargo_el, enviado_at, enviado_por, enviado_por_name, numero, emitida_at, emitida_por_name)
    select v_acc, v_e, x.v::uuid, '2027-01', 'recibo:' || v_e || ':' || x.v || ':2027-01', '[]'::jsonb, 10750, v_f, 10750, 'aprobado', 'enviado', 'pruebas',
      'MD0000C5' || v_n, 'PM0000C5' || v_n, 'pending_submission', date '2027-01-04', now(), 'c01a0000-0000-4000-8000-0000000000a1', 'Persona Prueba A',
      'NC-2027-0000' || v_n, now(), 'Persona Prueba A'
      from _g x where x.clave = v_c;
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda)
    values (v_e, 'PM0000C5' || v_n, v_acc, 'MD0000C5' || v_n, 'submitted', date '2027-01-04', 107.50, 'EUR');
    insert into _g select 'r' || v_n, id::text from public.conta_recibo where company_id = v_e and gc_cobro_id = 'PM0000C5' || v_n;
  end loop;
  perform public.conta_cobro_seguir(v_e);
  if exists (select 1 from public.conta_recibo where company_id = v_e and gc_cobro_id like 'PM0000C5%' and (estado <> 'en_el_banco' or cobrado_visto_at is not null)) then
    raise exception 'C5 · 2: las notas presentadas no están «en el banco» o ya dicen que se vieron cobradas.';
  end if;
  raise notice 'C5 · 2: tres notas enviadas, en el banco. OK';
end $$;

-- 3 · Confirmadas las tres: ninguna se factura el mismo día.
update public.conta_gc_cobro set estado = 'confirmed' where company_id = (select v::uuid from _g where clave = 'empresa') and gc_id like 'PM0000C5%';
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb; v_r public.conta_recibo; v_t text;
begin
  r := public.conta_cobro_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (r->>'esperan')::int <> 3 or (r->>'fallos')::int <> 0 then raise exception 'C5 · 3: confirmadas hoy, ninguna se factura y esperan 3: %.', r; end if;
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  if v_r.estado <> 'cobrado' or v_r.invoice_id is not null or v_r.cobrado_visto_at is null then raise exception 'C5 · 3: la Uno no está cobrada sin factura (%).', v_r.estado; end if;
  select texto into v_t from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'cobrado' order by cuando desc limit 1;
  if v_t is distinct from 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(public._conta_cobro_facturable_el(v_r.cobrado_visto_at), 'DD/MM/YYYY') || '.' then
    raise exception 'C5 · 3: el historial dice «%».', v_t;
  end if;
  -- Otra vuelta el mismo día: sigue esperando, y el día en que se vio no se mueve.
  r := public.conta_cobro_seguir(v_e);
  if (r->>'facturadas')::int <> 0 or (select cobrado_visto_at from public.conta_recibo where id = v_r.id) <> v_r.cobrado_visto_at then raise exception 'C5 · 3: otra vuelta ha cambiado algo: %.', r; end if;
  raise notice 'C5 · 3: confirmadas, no se facturan el mismo día; el historial dice cuándo. OK';
end $$;

-- 4 · La Dos se devuelve tarde, antes de facturarse.
update public.conta_gc_cobro set estado = 'failed', motivo = 'insufficient_funds' where company_id = (select v::uuid from _g where clave = 'empresa') and gc_id = 'PM0000C52';
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb; v_r public.conta_recibo; v_t text;
begin
  r := public.conta_cobro_seguir(v_e);
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r2');
  if v_r.estado <> 'devuelto' or v_r.invoice_id is not null or v_r.asiento_cobro is not null then raise exception 'C5 · 4: la Dos devuelta tarde tiene factura o asiento (%).', v_r.estado; end if;
  select texto into v_t from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'reabierta';
  if v_t is distinct from 'La nota NC-2027-00002 vuelve a estar pendiente de cobro: 107,50 €, y no tiene factura.' then raise exception 'C5 · 4: la reapertura dice «%».', v_t; end if;
  raise notice 'C5 · 4: devuelta tarde, sin factura y con la nota reabierta. OK';
end $$;

-- 5 · Un día hábil después (se adelanta cuándo se vio), la Uno se factura.
update public.conta_recibo set cobrado_visto_at = now() - interval '6 days' where id = (select v::uuid from _g where clave = 'r1');
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb; v_r public.conta_recibo; v_f public.customer_invoice; v_mal text;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_15 uuid := (select id from public.withholding_rate where is_system and code = 'profesional');
begin
  r := public.conta_cobro_seguir(v_e);
  if (r->>'facturadas')::int <> 1 or (r->>'esperan')::int <> 1 or (r->>'fallos')::int <> 0 then
    raise exception 'C5 · 5: tenía que facturar la Uno y esperar la Tres: % (%).', r, (select string_agg(texto, ' | ') from public.conta_recibo_evento where company_id = v_e and tipo = 'fallo');
  end if;
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  select * into v_f from public.customer_invoice where id = v_r.invoice_id;
  if v_r.estado <> 'facturado' or v_f.status <> 'emitida' or v_f.series_code <> '1' then raise exception 'C5 · 5: la Uno no está facturada en la serie 1 (%, %).', v_r.estado, v_f.status; end if;
  if (v_f.base, v_f.tax, v_f.withholding_amount, v_f.total) is distinct from (100.00::numeric, 21.00::numeric, 13.50::numeric, 107.50::numeric) then
    raise exception 'C5 · 5: la factura no es 100,00 + 21,00 − 13,50 = 107,50: % + % − % = %.', v_f.base, v_f.tax, v_f.withholding_amount, v_f.total;
  end if;
  select string_agg(concept || ' ' || amount || ' ' || coalesce((withholding_rate_id = v_15)::text, 'sin'), ' | ' order by position) into v_mal from public.customer_invoice_line where invoice_id = v_f.id;
  if v_mal is distinct from 'Asesoría fiscal 50.00 true | Gestión laboral · 2 trabajadores 40.00 true | Vigilancia de notificaciones 10.00 sin' then
    raise exception 'C5 · 5: las líneas no llevan su retención: %.', v_mal;
  end if;
  if v_f.withholding_rate_id is not null then raise exception 'C5 · 5: la factura lleva una retención de cabecera y otra en las líneas.'; end if;
  if v_f.notes not like 'Nota de cargo NC-2027-00001 · %' then raise exception 'C5 · 5: la factura no dice su nota: «%».', v_f.notes; end if;
  if v_f.issue_date <> v_hoy then raise exception 'C5 · 5: la factura no lleva la fecha de hoy (%).', v_f.issue_date; end if;
  if not exists (select 1 from public.customer_invoice_payment where invoice_id = v_f.id and amount = 107.50 and entry_id = v_r.asiento_cobro) then raise exception 'C5 · 5: la factura no queda cobrada con su asiento.'; end if;
  if not exists (select 1 from public.conta_gc_cobro_factura where company_id = v_e and gc_id = 'PM0000C51' and invoice_id = v_f.id) then raise exception 'C5 · 5: la factura no queda atada a su cargo.'; end if;
  if not exists (select 1 from public.vat_book_entry where entry_id = v_f.entry_id and withholding_amount = 13.50 and withholding_rate = 15) then raise exception 'C5 · 5: el libro no lleva la retención de 13,50.'; end if;
  if not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_f.entry_id and a.code like '473%' and l.debit = 13.50) then
    raise exception 'C5 · 5: el asiento no lleva la 473 por 13,50.';
  end if;
  raise notice 'C5 · 5: un día hábil después, factura % con retención línea a línea, cobrada, atada a su cargo y en el libro. OK', v_f.number_text;
end $$;

-- 6 · «Facturar el mes» no ata otra factura a un cargo de una nota; y la Uno no se factura dos veces.
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; v_hint text;
begin
  begin
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_e, v_acc, 'PM0000C53', gen_random_uuid());
    raise exception 'C5 · 6: «Facturar el mes» ha atado una factura al cargo de la NC-2027-00003.';
  exception when check_violation then
    get stacked diagnostics v_hint = pg_exception_hint;
    if v_hint <> 'cobro_de_nota' then raise; end if;
  end;
  r := public._conta_cobro_facturar((select v::uuid from _g where clave = 'r1'));
  if (r->>'ya')::boolean is not true then raise exception 'C5 · 6: facturar otra vez la Uno no dice «ya»: %.', r; end if;
  if (select count(*) from public.customer_invoice where company_id = v_e and notes like 'Nota de cargo NC-2027-00001%') <> 1 then raise exception 'C5 · 6: la Uno tiene dos facturas.'; end if;
  raise notice 'C5 · 6: un cargo de una nota no se factura en «Facturar el mes», ni dos veces. OK';
end $$;

-- 7 · La Uno, retrocedida: se deshace el cobro; la factura se queda y la nota se reabre.
update public.conta_gc_cobro set estado = 'charged_back' where company_id = (select v::uuid from _g where clave = 'empresa') and gc_id = 'PM0000C51';
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb; v_r public.conta_recibo; v_t text;
begin
  r := public.conta_cobro_seguir(v_e);
  select * into v_r from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  if v_r.estado <> 'retrocedido' or v_r.invoice_id is null or v_r.asiento_devolucion is null or (r->>'deshechos')::int <> 1 then
    raise exception 'C5 · 7: la Uno retrocedida no deshace el cobro con la factura puesta (%, %).', v_r.estado, r;
  end if;
  select texto into v_t from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'reabierta';
  if v_t is distinct from 'La nota NC-2027-00001 vuelve a estar pendiente de cobro: 107,50 €. Su factura se queda; lo cobrado se deshace.' then raise exception 'C5 · 7: la reapertura dice «%».', v_t; end if;
  raise notice 'C5 · 7: retrocedida: cobro deshecho, factura en su sitio y nota reabierta. OK';
end $$;

-- 8 · El envío de la factura de una nota, desde el servidor: el interruptor de la empresa manda (apagado: no sale nada).
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); v_m text; v_inv uuid := (select invoice_id from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1'));
begin
  delete from public.conta_envio_facturas_ajuste where company_id = v_e;
  begin
    perform public.conta_envio_factura_nota_empezar(v_inv);
    raise exception 'C5 · 8: con el envío apagado ha empezado un envío.';
  exception when check_violation then
    get stacked diagnostics v_m = message_text;
    if v_m not like 'El envío de facturas a clientes está apagado%' then raise exception 'C5 · 8: dice «%».', v_m; end if;
  end;
  if coalesce(current_setting('request.jwt.claim.sub', true), '') <> '' then raise exception 'C5 · 8: se ha quedado puesta la persona del cargo.'; end if;
  begin
    perform public.conta_envio_factura_nota_empezar(gen_random_uuid());
    raise exception 'C5 · 8: una factura que no es de una nota ha empezado a enviarse.';
  exception when no_data_found then null; end;
  if exists (select 1 from public.conta_factura_envio where invoice_id = v_inv) then raise exception 'C5 · 8: ha quedado un envío apuntado.'; end if;
  raise notice 'C5 · 8: el envío de la factura de una nota pasa por el interruptor de la empresa. OK';
end $$;

-- 9 · La vuelta atrás, y otra vez la 2230.
\i supabase/vuelta-atras/20261216T2230_qrtzq9_c5_factura_al_cobrar.down.sql
do $$ begin
  if to_regprocedure('public._conta_cobro_facturable_el(timestamptz)') is not null or to_regprocedure('public.conta_envio_factura_nota_empezar(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_recibo' and column_name = 'cobrado_visto_at')
     or exists (select 1 from pg_trigger where tgname = 'trg_conta_gc_cobro_factura_c5_nota')
     or (select prosrc from pg_proc where oid = 'public.conta_cobro_seguir(uuid)'::regprocedure) like '%_conta_cobro_facturable_el%' then
    raise exception 'C5 · 9: la vuelta atrás no deja todo como estaba.';
  end if;
end $$;
\i supabase/migrations/20261216T2230_qrtzq9_c5_factura_al_cobrar.sql
do $$ begin raise notice 'C5 · 9: la vuelta atrás deja todo como estaba y la 2230 vuelve a cargar. OK'; end $$;

rollback;
