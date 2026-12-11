-- supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
--
-- SOLO STAGING. Prueba del E9f (20261211T1045_e9f_recibo_al_dia), con \i dentro de la transacción y ROLLBACK: staging
-- no cambia. Lo que cambia: public.conta_recibos_control_rehacer(uuid,text) y los disparadores de public.conta_banco_cobro,
-- public.conta_banco_cobro_recibo, public.conta_gc_cobro_otra_via, public.conta_banco_cobro_tarjeta y public.conta_gc_cobro.
-- Los disparadores que rehacen son DIFERIDOS (al confirmar): dentro del ROLLBACK, cada camino acaba con
-- «set constraints all immediate», que los lanza en ese momento como lo haría el commit.
--
-- Sobre datos inventados (todo de ceros, T11): una cuenta y una empresa nuevas, tres clientes, diciembre de 2026:
--   C1 · una cuota devuelta de 72,60 € y una entrada del banco de 74,60 € (cuota y recargo);
--   C2 · una cuota devuelta de 36,30 €, y otra de noviembre del mismo importe (arrastrada);
--   C3 · una cuota devuelta de 50,00 €.
-- Por cada CAMINO que cambia lo pagado, después: el estado guardado de cada recibo de diciembre y la marca de pagada de
-- cada línea dicen lo mismo que el cálculo en vivo (conta_impagados, el de «Te deben»). Si no, para.
--   0. La lectura de la noche (igualar): todos devueltos. Cuadra.
--   1. K14 casa la entrada con la cuota de C1 (conta_banco_cobros_guardar, el de la app y el del servidor): C1 pagado, al
--      momento, con su historial.
--   2. K14 otra vez con lo mismo (borra y vuelve a escribir igual): NO rehace (barato): igualado_at quieto.
--   3. Una corrección de datos descasa la entrada (como la 2331 del K14f): C1 vuelve a devuelto.
--   4. «Pagado por otra vía» (Clientes y cuotas, el portal): C3 pagado; quitarlo: devuelto.
--   5. Un cargo nuevo de GoCardless por la cuota de C2 de diciembre (suelto, mismo mandato, importe y concepto): pagado.
--   6. Un pago con tarjeta casado a C3: su cobrado del mes, al momento.
--   7. Noviembre no se toca (la cuota arrastrada de C2 pagada por otra vía rehace desde diciembre): huella igual.
--      7b. K14 desde la app, como usuario administrador de la cuenta («set local role authenticated»): C1 pagado.
--   8. Si rehacer falla, lo que se guardaba se guarda igual (no tumba la escritura).
--   9. rehacer (la persona) devuelve lo mismo que antes; la vuelta atrás deja todo como estaba (mismo md5, sin disparadores).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E9F: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_recibos_control_rehacer(uuid,text)') is null or to_regprocedure('public._conta_recibo_via_en_palabras(text)') is null then
    raise exception 'PRUEBA E9F: faltan la 1700 (conta_recibos_control_rehacer) o la 2245 (igualar con pagado).';
  end if;
end $$;
set local statement_timeout = '120s';
-- Desde la rama, el workflow pasa la 1045 antes en la misma transacción: para medir el «antes», se vuelve a lo de antes.
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public.conta_recibos_control_rehacer(uuid,text)' and migracion = '20261211T1045_e9f_recibo_al_dia') then
    perform public._restaurar_funcion('public.conta_recibos_control_rehacer(uuid,text)', '20261211T1045_e9f_recibo_al_dia');
  end if;
end $$;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_recibo;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_recibo;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro_otra_via;
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro_otra_via;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_tarjeta;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_tarjeta;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro;
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro;
drop function if exists public._conta_recibos_al_dia_apunta();
drop function if exists public._conta_recibos_al_dia_rehace();
drop function if exists public._conta_recibos_control_rehacer_desde(uuid, date);
create temp table e9f_antes on commit drop as
  select md5(prosrc) cuerpo, md5(pg_get_functiondef(oid)) def from pg_proc where oid = 'public.conta_recibos_control_rehacer(uuid,text)'::regprocedure;

-- Lo inventado (dentro del ROLLBACK), sin disparadores.
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e9f00000-0000-4000-8000-0000000000c1', 'Cuenta E9f de Prueba', 'e9f-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e9f00000-0000-4000-8000-000000000011', 'e9f00000-0000-4000-8000-0000000000c1', 'GESTORIA E9F DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('e9f00000-0000-4000-8000-0000000000a1', 'e9f00000-0000-4000-8000-0000000000c1', 'CLIENTE UNO INVENTADO SL', 'B00000001'),
  ('e9f00000-0000-4000-8000-0000000000a2', 'e9f00000-0000-4000-8000-0000000000c1', 'CLIENTE DOS INVENTADO SL', 'B00000002'),
  ('e9f00000-0000-4000-8000-0000000000a3', 'e9f00000-0000-4000-8000-0000000000c1', 'CLIENTE TRES INVENTADO SL', 'B00000003');
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'MD-E9F-1', 'CU-E9F-1'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'MD-E9F-2', 'CU-E9F-2'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'MD-E9F-3', 'CU-E9F-3');
insert into public.conta_cobro_cliente (account_id, company_id, party_id, gc_cliente_id) values
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'e9f00000-0000-4000-8000-0000000000a1', 'CU-E9F-1'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'e9f00000-0000-4000-8000-0000000000a2', 'CU-E9F-2'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'e9f00000-0000-4000-8000-0000000000a3', 'CU-E9F-3');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion, motivo_es, causa) values
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'PM-E9F-1', 'MD-E9F-1', 'failed', date '2026-12-02', 72.60, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'PM-E9F-2', 'MD-E9F-2', 'failed', date '2026-12-02', 36.30, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'PM-E9F-N2', 'MD-E9F-2', 'failed', date '2026-11-02', 36.30, 'NOMINAS', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'PM-E9F-3', 'MD-E9F-3', 'failed', date '2026-12-02', 50.00, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('e9f00000-0000-4000-8000-0000000000d1', 'e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'e9f00000-0000-4000-8000-0000000000e1',
   'e9f00000-0000-4000-8000-0000000000e2', date '2026-12-09', date '2026-12-09', 74.60, 'e9f-1', 'e9f-1', 'TRANSFERENCIA, UNO INVENTADO, Recibo');
set local session_replication_role = origin;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);

-- 0 · La lectura de la noche, con lo de antes ─────────────────────────────────────────────────────────────────────────
select public.conta_recibos_control_igualar('e9f00000-0000-4000-8000-000000000011', '2026-11');
select public.conta_recibos_control_igualar('e9f00000-0000-4000-8000-000000000011', '2026-12');
select public.conta_recibos_control_igualar('e9f00000-0000-4000-8000-000000000011', '2027-01');
create temp table e9f_nov on commit drop as
  select md5(string_agg(id::text || estado || lineas::text || previsto_cent || cobrado_cent || devuelto_cent, '|' order by id)) huella
    from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011' and mes = '2026-11';

-- Lo antes, sin disparadores: K14 casa C1 y el recibo NO se entera hasta la noche (el fallo que arregla el E9f).
select public.conta_banco_cobros_guardar('e9f00000-0000-4000-8000-000000000011', jsonb_build_array(jsonb_build_object(
  'movement_id', 'e9f00000-0000-4000-8000-0000000000d1', 'fecha', '2026-12-09', 'importe', 74.60, 'via', 'transferencia', 'estado', 'casado',
  'party_id', 'e9f00000-0000-4000-8000-0000000000a1', 'porque', 'Prueba', 'recargo', 2, 'cobro', 0, 'ordenante', 'UNO INVENTADO',
  'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-E9F-1', 'importe', 72.60)))), 'k14-prueba');
set constraints all immediate;
set constraints all deferred;
do $$ declare e text; begin
  select estado into e from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9f00000-0000-4000-8000-0000000000a1';
  if e <> 'devuelto' then raise exception 'PRUEBA E9F antes: sin el E9f, C1 sigue devuelto tras K14 hasta la noche; está %.', e; end if;
end $$;
-- Se deshace lo de K14 para empezar los caminos de cero.
delete from public.conta_banco_cobro_recibo where company_id = 'e9f00000-0000-4000-8000-000000000011';
delete from public.conta_banco_cobro where company_id = 'e9f00000-0000-4000-8000-000000000011';

-- 1 · Con el E9f ──────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261211T1045_e9f_recibo_al_dia.sql
select set_config('request.jwt.claims', '{"role": "service_role"}', true);

-- ¿El estado guardado dice lo mismo que el cálculo en vivo? Devuelve lo que no cuadra (vacío si cuadra).
create function pg_temp.e9f_no_cuadra(p_company uuid) returns text language plpgsql as $f$
declare v_imp jsonb; v_mal text;
begin
  v_imp := public.conta_impagados(p_company);
  with vivo as (
    select x->>'gc_id' gc_id, (x->>'party_id')::uuid party_id, x->>'pagado_el' pagado_el from jsonb_array_elements(v_imp->'cuotas') x
  ), guardado as (
    select r.party_id, r.estado, l->>'id' gc_id, l->>'clase' clase, l->>'pagado_el' pagado_el, coalesce((l->>'arrastrado')::boolean, false) arrastrado
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) l
     where r.company_id = p_company and r.mes = '2026-12' and l->>'via' = 'gocardless' and l->>'clase' in ('devuelto', 'sin_cargo', 'pagado')
  ), lineas_mal as (
    select g.gc_id || ' (guardado ' || coalesce(g.pagado_el, 'sin pagar') || ', en vivo ' || coalesce(v.pagado_el, 'sin pagar') || ')' m
      from guardado g left join vivo v using (gc_id)
     where g.pagado_el is distinct from v.pagado_el
  ), recibos_mal as (
    select 'recibo de ' || left(r.party_id::text, 12) || ' guardado ' || r.estado || ', en vivo ' || x.vivo m
      from public.conta_recibo_control r
      join lateral (select case when bool_or(v.pagado_el is null) then 'devuelto' else 'pagado' end vivo
                      from jsonb_array_elements(r.lineas) l join vivo v on v.gc_id = l->>'id'
                     where l->>'via' = 'gocardless' and l->>'clase' in ('devuelto', 'sin_cargo', 'pagado')) x on x.vivo is not null
     where r.company_id = p_company and r.mes = '2026-12' and r.estado in ('devuelto', 'pagado') and r.estado <> x.vivo
  )
  select string_agg(m, '; ') into v_mal from (select m from lineas_mal union all select m from recibos_mal) z;
  return v_mal;
end $f$;
create function pg_temp.e9f_estado(p_party text) returns text language sql as $f$
  select estado from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = p_party::uuid
$f$;

do $$ declare m text; begin
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 0: antes de ningún camino ya no cuadra: %', m; end if;
end $$;

-- 1 · K14 casa la entrada con la cuota de C1 ──────────────────────────────────────────────────────────────────────────
select public.conta_banco_cobros_guardar('e9f00000-0000-4000-8000-000000000011', jsonb_build_array(jsonb_build_object(
  'movement_id', 'e9f00000-0000-4000-8000-0000000000d1', 'fecha', '2026-12-09', 'importe', 74.60, 'via', 'transferencia', 'estado', 'casado',
  'party_id', 'e9f00000-0000-4000-8000-0000000000a1', 'porque', 'Prueba', 'recargo', 2, 'cobro', 0, 'ordenante', 'UNO INVENTADO',
  'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-E9F-1', 'importe', 72.60)))), 'k14-prueba');
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; n int; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a1') <> 'pagado' then
    raise exception 'PRUEBA E9F 1a: K14 casa la cuota de C1 y su recibo no pasa a pagado al momento: %.', pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a1');
  end if;
  select count(*) into n from public.conta_recibo_control_evento ev join public.conta_recibo_control r on r.id = ev.recibo_id
   where r.company_id = 'e9f00000-0000-4000-8000-000000000011' and r.mes = '2026-12' and r.party_id = 'e9f00000-0000-4000-8000-0000000000a1' and ev.a = 'pagado'
     and ev.texto = 'Pasa de Devuelto a Pagado: lo devuelto lo pagó por transferencia el 09/12/2026.';
  if n <> 1 then raise exception 'PRUEBA E9F 1b: C1, su historial no dice el paso a pagado (%).', n; end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 1c: tras K14 no cuadra: %', m; end if;
end $$;

-- 2 · K14 otra vez con lo mismo: no rehace ───────────────────────────────────────────────────────────────────────────────
create temp table e9f_igualado on commit drop as
  select id, igualado_at from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011';
select pg_sleep(0.01);
select public.conta_banco_cobros_guardar('e9f00000-0000-4000-8000-000000000011', jsonb_build_array(jsonb_build_object(
  'movement_id', 'e9f00000-0000-4000-8000-0000000000d1', 'fecha', '2026-12-09', 'importe', 74.60, 'via', 'transferencia', 'estado', 'casado',
  'party_id', 'e9f00000-0000-4000-8000-0000000000a1', 'porque', 'Otra pasada', 'recargo', 2, 'cobro', 0, 'ordenante', 'UNO INVENTADO',
  'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-E9F-1', 'importe', 72.60)))), 'k14-prueba-2');
set constraints all immediate;
set constraints all deferred;
do $$ declare n int; begin
  select count(*) into n from public.conta_recibo_control r join e9f_igualado i using (id) where r.igualado_at is distinct from i.igualado_at;
  if n <> 0 then raise exception 'PRUEBA E9F 2: K14 sin cambios rehízo % recibos (tenía que ser 0).', n; end if;
end $$;

-- 3 · Una corrección de datos descasa la entrada ─────────────────────────────────────────────────────────────────────────
delete from public.conta_banco_cobro_recibo where movement_id = 'e9f00000-0000-4000-8000-0000000000d1';
update public.conta_banco_cobro set estado = 'por_confirmar' where movement_id = 'e9f00000-0000-4000-8000-0000000000d1';
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a1') <> 'devuelto' then raise exception 'PRUEBA E9F 3a: descasada, C1 tenía que volver a devuelto.'; end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 3b: tras la corrección no cuadra: %', m; end if;
end $$;

-- 4 · «Pagado por otra vía», y quitarlo ───────────────────────────────────────────────────────────────────────────────────
insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name)
  values ('e9f00000-0000-4000-8000-000000000011', 'PM-E9F-3', 'e9f00000-0000-4000-8000-0000000000c1', 'transferencia', date '2026-12-10', 'Prueba', 'Persona Inventada');
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a3') <> 'pagado' then raise exception 'PRUEBA E9F 4a: pagado por otra vía, C3 tenía que estar pagado.'; end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 4b: tras la otra vía no cuadra: %', m; end if;
end $$;
delete from public.conta_gc_cobro_otra_via where company_id = 'e9f00000-0000-4000-8000-000000000011' and gc_id = 'PM-E9F-3';
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a3') <> 'devuelto' then raise exception 'PRUEBA E9F 4c: quitada la otra vía, C3 tenía que volver a devuelto.'; end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 4d: tras quitar la otra vía no cuadra: %', m; end if;
end $$;

-- 5 · Un cargo nuevo de GoCardless por la cuota de diciembre de C2 ──────────────────────────────────────────────────────
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion)
  values ('e9f00000-0000-4000-8000-0000000000c1', 'e9f00000-0000-4000-8000-000000000011', 'PM-E9F-2B', 'MD-E9F-2', 'confirmed', date '2026-12-10', 36.30, 'GESTORIA MENSUAL');
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a2') <> 'devuelto' then
    raise exception 'PRUEBA E9F 5a: C2 sigue debiendo lo de noviembre (arrastrado): devuelto, y está %.', pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a2');
  end if;
  if not exists (select 1 from public.conta_recibo_control r, jsonb_array_elements(r.lineas) l
                  where r.company_id = 'e9f00000-0000-4000-8000-000000000011' and r.mes = '2026-12' and l->>'id' = 'PM-E9F-2' and l->>'pagado_el' = '2026-12-10') then
    raise exception 'PRUEBA E9F 5b: la cuota de diciembre de C2 tenía que quedar pagada por el cargo nuevo, al momento.';
  end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 5c: tras el cargo nuevo no cuadra: %', m; end if;
end $$;

-- 6 · Un pago con tarjeta casado a C3 ────────────────────────────────────────────────────────────────────────────────────
insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, crm_id, etapa, estado, party_id, porque)
  values ('e9f00000-0000-4000-8000-000000000011', timestamptz '2026-12-10 10:00+01', 20.00, 'e9f00000-0000-4000-8000-0000000000c1', 'CRM-E9F-1', 'factura_final', 'casado',
          'e9f00000-0000-4000-8000-0000000000a3', 'Prueba');
set constraints all immediate;
set constraints all deferred;
do $$ declare c int; begin
  select cobrado_cent into c from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9f00000-0000-4000-8000-0000000000a3';
  if c <> 2000 then raise exception 'PRUEBA E9F 6: lo cobrado con tarjeta (20,00 €) tenía que estar en el recibo de C3 al momento; tiene %.', c; end if;
end $$;

-- 7 · La arrastrada de noviembre pagada por otra vía: diciembre al día, noviembre quieto ─────────────────────────────────
insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name)
  values ('e9f00000-0000-4000-8000-000000000011', 'PM-E9F-N2', 'e9f00000-0000-4000-8000-0000000000c1', 'efectivo', date '2026-12-10', 'Prueba', 'Persona Inventada');
set constraints all immediate;
set constraints all deferred;
do $$ declare m text; h text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a2') <> 'pagado' then
    raise exception 'PRUEBA E9F 7a: C2 ya no debe nada (noviembre por otra vía, diciembre por el cargo nuevo): pagado, y está %.', pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a2');
  end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 7b: tras pagar lo arrastrado no cuadra: %', m; end if;
  select md5(string_agg(id::text || estado || lineas::text || previsto_cent || cobrado_cent || devuelto_cent, '|' order by id)) into h
    from public.conta_recibo_control where company_id = 'e9f00000-0000-4000-8000-000000000011' and mes = '2026-11';
  if h is distinct from (select huella from e9f_nov) then raise exception 'PRUEBA E9F 7c: noviembre no se toca, y ha cambiado.'; end if;
end $$;

-- 7b · Como usuario (la app: Bancos, Tesorería, Conciliar): un administrador de la cuenta casa la entrada de C1 con K14 ───
-- Los disparadores son de quien define la función: rehacen igual aunque la persona no pueda llamar a igualar.
set local session_replication_role = replica;
insert into public.user_profiles (user_id, account_id, role, active, display_name)
  values ('e9f00000-0000-4000-8000-0000000000f1', 'e9f00000-0000-4000-8000-0000000000c1', 'admin', true, 'PERSONA E9F DE PRUEBA');
set local session_replication_role = origin;
select set_config('request.jwt.claims', '{"sub": "e9f00000-0000-4000-8000-0000000000f1", "role": "authenticated"}', true);
set local role authenticated;
select public.conta_banco_cobros_guardar('e9f00000-0000-4000-8000-000000000011', jsonb_build_array(jsonb_build_object(
  'movement_id', 'e9f00000-0000-4000-8000-0000000000d1', 'fecha', '2026-12-09', 'importe', 74.60, 'via', 'transferencia', 'estado', 'casado',
  'party_id', 'e9f00000-0000-4000-8000-0000000000a1', 'porque', 'Desde la app', 'recargo', 2, 'cobro', 0, 'ordenante', 'UNO INVENTADO',
  'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-E9F-1', 'importe', 72.60)))), 'k14-prueba-app');
set constraints all immediate;
set constraints all deferred;
reset role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$ declare m text; begin
  if pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a1') <> 'pagado' then
    raise exception 'PRUEBA E9F 7d: casada por un administrador desde la app, C1 tenía que estar pagado al momento; está %.', pg_temp.e9f_estado('e9f00000-0000-4000-8000-0000000000a1');
  end if;
  m := pg_temp.e9f_no_cuadra('e9f00000-0000-4000-8000-000000000011');
  if m is not null then raise exception 'PRUEBA E9F 7e: tras K14 desde la app no cuadra: %', m; end if;
end $$;

-- 8 · Si rehacer falla, lo guardado se guarda igual ────────────────────────────────────────────────────────────────────────
-- Igualar falla a propósito (solo dentro de esta prueba); la otra vía se guarda y el aviso no tumba nada.
select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', 'e9f_prueba_falla');
create or replace function public.conta_recibos_control_igualar(p_company uuid, p_mes text) returns jsonb language plpgsql as $x$
begin raise exception 'Falla a propósito (prueba E9f).'; end $x$;
insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name)
  values ('e9f00000-0000-4000-8000-000000000011', 'PM-E9F-1', 'e9f00000-0000-4000-8000-0000000000c1', 'efectivo', date '2026-12-11', 'Prueba', 'Persona Inventada');
set constraints all immediate;
set constraints all deferred;
do $$ begin
  if not exists (select 1 from public.conta_gc_cobro_otra_via where company_id = 'e9f00000-0000-4000-8000-000000000011' and gc_id = 'PM-E9F-1') then
    raise exception 'PRUEBA E9F 8: con rehacer fallando, la otra vía tenía que quedar guardada.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', 'e9f_prueba_falla');
delete from public.funcion_respaldo where migracion = 'e9f_prueba_falla';

-- 9 · Rehacer (la persona), y la vuelta atrás ────────────────────────────────────────────────────────────────────────────
do $$ declare r jsonb; begin
  r := public.conta_recibos_control_rehacer('e9f00000-0000-4000-8000-000000000011', '2026-12');
  if jsonb_array_length(r->'meses') <> 2 or r->'meses'->0->>'mes' <> '2026-12' or r->'meses'->1->>'mes' <> '2027-01' or r->>'frase' is null then
    raise exception 'PRUEBA E9F 9a: rehacer devuelve lo de antes (diciembre y enero, con su frase): %', r;
  end if;
end $$;
set constraints all immediate;
set constraints all deferred;
\i supabase/vuelta-atras/20261211T1045_e9f_recibo_al_dia.down.sql
do $$ declare n int; begin
  if (select md5(prosrc) from pg_proc where oid = 'public.conta_recibos_control_rehacer(uuid,text)'::regprocedure) is distinct from (select cuerpo from e9f_antes)
     or (select md5(pg_get_functiondef('public.conta_recibos_control_rehacer(uuid,text)'::regprocedure))) is distinct from (select def from e9f_antes) then
    raise exception 'PRUEBA E9F 9b: la vuelta atrás no deja rehacer como estaba.';
  end if;
  select count(*) into n from pg_trigger where tgname like 'e9f_recibos_al_dia%';
  if n <> 0 then raise exception 'PRUEBA E9F 9c: la vuelta atrás deja % disparadores.', n; end if;
  if to_regprocedure('public._conta_recibos_al_dia_apunta()') is not null or to_regprocedure('public._conta_recibos_al_dia_rehace()') is not null
     or to_regprocedure('public._conta_recibos_control_rehacer_desde(uuid,date)') is not null then
    raise exception 'PRUEBA E9F 9d: la vuelta atrás deja funciones del E9f.';
  end if;
end $$;
rollback;
