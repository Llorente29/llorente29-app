-- supabase/staging/sql/20261229_9lggu4_fec1_fecha_prueba.sql
--
-- PRUEBA de FEC1 (20261229T2130 y 20261229T2140, 9lggu4). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · las dos entran dos veces; sin la empresa de QBO no se pide nada; permisos
--   2 · un asiento a mano sin IVA, con su número de ERP10: sale como pendiente con sus cuentas netas, y al hacerlo cambia la fecha y nada más, con la cadena bien
--   3 · lo que no se puede: con IVA, de otro ejercicio, de antes del 01/10/2026, sin estar en ERP10 y con la fecha ya cambiada
--   4 · uno parado para a los demás de su empresa; cinco intentos sin respuesta también lo paran
--   5 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FEC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1
\i supabase/migrations/20261229T2130_9lggu4_fec1_fecha_en_los_dos.sql
\i supabase/migrations/20261229T2130_9lggu4_fec1_fecha_en_los_dos.sql
\i supabase/migrations/20261229T2140_9lggu4_qbo_octubre_fechas.sql
\i supabase/migrations/20261229T2140_9lggu4_qbo_octubre_fechas.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_fecha) then raise exception 'PRUEBA FEC1 · 1: se ha pedido algo sin la empresa.'; end if;
  if has_table_privilege('authenticated', 'public.conta_erp10_fecha', 'select') or has_function_privilege('authenticated', 'public.conta_erp10_fecha_hecha(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_erp10_fecha_pendientes(integer)', 'execute') or not has_function_privilege('service_role', 'public.conta_erp10_fecha_hecha(uuid)', 'execute') then
    raise exception 'PRUEBA FEC1 · 1: permisos.'; end if;
  raise notice 'PRUEBA FEC1 · 1: OK';
end $$;

-- 2 a 4 · En una empresa de prueba con su ejercicio 2026 abierto (si no lo tiene, se le abre): tres asientos a mano del 01/11, como si estuvieran en ERP10.
create temp table _p on commit drop as
  select c.id empresa, c.account_id cuenta, null::uuid a1, null::uuid a2, null::uuid a3
    from public.company c
   where (select count(*) from public.company_account a where a.company_id = c.id and a.status = 'activa' and a.code in ('57200000', '62900000')) = 2
     and not exists (select 1 from public.conta_erp10_envio v where v.company_id = c.id)
     and not exists (select 1 from public.fiscal_year y where y.company_id = c.id and y.starts_on <= '2026-12-31' and y.ends_on >= '2026-01-01'
                       and (y.starts_on <> '2026-01-01' or y.ends_on <> '2026-12-31' or y.status <> 'open'))
   order by c.id limit 1;
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
select p.cuenta, p.empresa, '2026', '2026-01-01', '2026-12-31' from _p p where not exists (select 1 from public.fiscal_year y where y.company_id = p.empresa and y.starts_on = '2026-01-01');
create function pg_temp.pon(p_n int) returns uuid language plpgsql as $f$
declare p record; v uuid;
begin
  select * into p from _p;
  v := (public._journal_entry_proponer(p.empresa,
    jsonb_build_object('fecha', '2026-11-01', 'series', 3, 'concepto', 'Inventado FEC1 ' || p_n, 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'Inventado', 'razones', '[]'::jsonb),
    jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'debe', p_n, 'haber', 0, 'concepto', 'Inventado', 'comun', true),
                      jsonb_build_object('cuenta', '62900000', 'debe', 0, 'haber', p_n, 'concepto', 'Inventado', 'comun', true)), '{}'::jsonb, 'Prueba', null) ->> 'id')::uuid;
  perform public._journal_entry_validar(v, 'Prueba');
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, enlazada)
  values (p.cuenta, p.empresa, v, 'asiento', 'en_erp10', '2026', '3', 900 + p_n, false);
  return v;
end $f$;
do $$
declare p record; r record; v_antes jsonb; v_despues jsonb; v_n int;
begin
  if not exists (select 1 from _p) then raise exception 'PRUEBA FEC1 · 2: no hay ninguna empresa de prueba con la que probar.'; end if;
  update _p set a1 = pg_temp.pon(11); update _p set a2 = pg_temp.pon(12); update _p set a3 = pg_temp.pon(13);
  select * into p from _p;
  insert into public.conta_erp10_fecha (entry_id, account_id, company_id, antes, fecha, orden, porque)
  values (p.a1, p.cuenta, p.empresa, '2026-11-01', '2026-10-30', 1, 'Prueba'), (p.a2, p.cuenta, p.empresa, '2026-11-01', '2026-10-05', 2, 'Prueba'), (p.a3, p.cuenta, p.empresa, '2026-11-01', '2026-10-06', 3, 'Prueba');

  select count(*) into v_n from public.conta_erp10_fecha_pendientes(10);
  select * into r from public.conta_erp10_fecha_pendientes(10) limit 1;
  if v_n <> 3 or r.entry_id <> p.a1 or r.serie <> '3' or r.documento <> 911 or r.netos <> '{"57200000": 1100, "62900000": -1100}'::jsonb or r.antes <> '2026-11-01' or r.fecha <> '2026-10-30' then
    raise exception 'PRUEBA FEC1 · 2: lo pendiente no sale bien: % %', v_n, r; end if;

  select to_jsonb(e) - array['entry_date', 'prev_hash', 'hash', 'updated_at'] into v_antes from public.journal_entry e where e.id = p.a1;
  perform public.conta_erp10_fecha_hecha(p.a1);
  perform public.conta_erp10_fecha_hecha(p.a1);
  select to_jsonb(e) - array['entry_date', 'prev_hash', 'hash', 'updated_at'] into v_despues from public.journal_entry e where e.id = p.a1;
  if v_antes <> v_despues or (select entry_date from public.journal_entry where id = p.a1) <> '2026-10-30' or (select entry_date from public.journal_entry where id = p.a2) <> '2026-11-01' then
    raise exception 'PRUEBA FEC1 · 2: no cambia solo la fecha.'; end if;
  if public._conta_cadena_rota(p.empresa) <> 0 then raise exception 'PRUEBA FEC1 · 2: la cadena de huellas no cuadra.'; end if;
  if (select tgenabled from pg_trigger where tgrelid = 'public.journal_entry'::regclass and tgname = 'trg_journal_entry_inalterable') <> 'O' then raise exception 'PRUEBA FEC1 · 2: el candado se queda abierto.'; end if;
  if (select count(*) from public.conta_erp10_cambio_hecho where company_id = p.empresa and clave = '2026|3|911' and antes -> 'asiento' ->> 'entry_date' = '2026-11-01' and despues -> 'asiento' ->> 'entry_date' = '2026-10-30') <> 1 then
    raise exception 'PRUEBA FEC1 · 2: falta la copia.'; end if;
  begin update public.journal_entry set entry_date = '2026-10-29' where id = p.a1; raise exception using errcode = 'P0F01';
  exception when sqlstate 'P0F01' then raise exception 'PRUEBA FEC1 · 2: el asiento se puede cambiar a mano.'; when others then null; end;
  raise notice 'PRUEBA FEC1 · 2: OK';

  -- 3
  if public._conta_erp10_fecha_no(p.a2, '2026-11-01', '2026-10-05') is not null
     or public._conta_erp10_fecha_no(p.a1, '2026-11-01', '2026-10-05') not like 'En Sumied tiene fecha%'
     or public._conta_erp10_fecha_no(p.a2, '2026-11-01', '2026-09-30') not like 'Lo de antes del%'
     or public._conta_erp10_fecha_no(p.a2, '2026-11-01', '2027-01-02') not like '%otro ejercicio%' then raise exception 'PRUEBA FEC1 · 3: deja lo que no debe.'; end if;
  update public.conta_erp10_envio set estado = 'enviando', erp10_ejercicio = null, erp10_serie = null, erp10_documento = null where entry_id = p.a2;
  if public._conta_erp10_fecha_no(p.a2, '2026-11-01', '2026-10-05') not like '%no está en ERP10%' then raise exception 'PRUEBA FEC1 · 3: sin estar en ERP10.'; end if;
  begin perform public.conta_erp10_fecha_hecha(p.a2); raise exception using errcode = 'P0F02';
  exception when sqlstate 'P0F02' then raise exception 'PRUEBA FEC1 · 3: cambia uno que no está en ERP10.'; when others then null; end;
  update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '3', erp10_documento = 912 where entry_id = p.a2;
  select e.id into r from public.journal_entry e where e.status = 'validado' and exists (select 1 from public.vat_book_entry b where b.entry_id = e.id) and e.entry_date >= '2026-10-01' limit 1;
  if r.id is not null and public._conta_erp10_fecha_no(r.id, (select entry_date from public.journal_entry where id = r.id), '2026-10-02') is null then raise exception 'PRUEBA FEC1 · 3: deja uno con IVA.'; end if;
  raise notice 'PRUEBA FEC1 · 3: OK';

  -- 4
  perform public.conta_erp10_fecha_fallo(p.a2, 'sin respuesta', false);
  if (select count(*) from public.conta_erp10_fecha_pendientes(10)) <> 2 then raise exception 'PRUEBA FEC1 · 4: un fallo suelto no para.'; end if;
  for v_n in 1..4 loop perform public.conta_erp10_fecha_fallo(p.a2, 'sin respuesta', false); end loop;
  if (select estado from public.conta_erp10_fecha where entry_id = p.a2) <> 'parada' or exists (select 1 from public.conta_erp10_fecha_pendientes(10)) then raise exception 'PRUEBA FEC1 · 4: a la quinta tenía que parar, y con él los demás.'; end if;
  perform public.conta_erp10_fecha_despertar();
  raise notice 'PRUEBA FEC1 · 4: OK';
end $$;

-- 5
\i supabase/vuelta-atras/20261229T2140_9lggu4_qbo_octubre_fechas.down.sql
\i supabase/vuelta-atras/20261229T2130_9lggu4_fec1_fecha_en_los_dos.down.sql
do $$ begin
  if to_regclass('public.conta_erp10_fecha') is not null or to_regprocedure('public.conta_erp10_fecha_hecha(uuid)') is not null then raise exception 'PRUEBA FEC1 · 5: la vuelta atrás deja algo.'; end if;
  raise notice 'PRUEBA FEC1 · OK';
end $$;
rollback;
