-- supabase/staging/sql/20261231_ygm108_sim1_simulacro_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de SIM1 (20261231T0010_ygm108_sim1_simulacro), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_cyn_simulacro, public.conta_cyn_simulacro_nota,
-- public._conta_cyn_prevenir_clientes(uuid), public._conta_cyn_simulacro_mirar(uuid, uuid), public._conta_cyn_simulacro_guardar(uuid, uuid, uuid, uuid),
-- public.conta_cyn_simulacro_pasar(uuid, uuid[]), public.conta_cyn_simulacro_noche(integer), public.conta_cyn_simulacro_lista(uuid, uuid) y
-- public.conta_cyn_simulacro_decir(uuid, uuid, text, text, text).
--
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1). Datos inventados. Por sus CAMINOS:
--   1 · Quién entra: los activos con trabajo; ni los de solo renta, ni los inactivos, ni los archivados.
--   2 · Un cliente sin libros: lo que no se puede mirar sale nulo, no a cero.
--   3 · Uno con libros: sin PDF, sin NIF, repetida, sin apuntar, efectivo, números que faltan, retención sin su modelo; y con el papel puesto, uno menos.
--   4 · Lo dicho por una persona se guarda con cuántos había; «no aplica» pide el motivo; se puede quitar.
--   5 · La noche no repite lo de esta semana y una persona no la lanza. B no ve nada de A ni pasa el simulacro a sus clientes.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA SIM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_simulacro_lista(uuid,uuid)') is null then raise exception 'PRUEBA SIM1 · 0: falta la 0010 delante.'; end if;
end $$;

create temporary table sim1 (k text primary key, ref uuid) on commit drop;
grant all on sim1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; c uuid; s uuid; k text; w uuid; hoy date := (now() at time zone 'Europe/Madrid')::date; f uuid;
begin
  delete from public.conta_crm_cliente_estado where account_id = a;
  foreach k in array array['libros', 'sin_libros', 'renta', 'inactivo', 'archivado'] loop
    insert into public.party (account_id, name, source, archived_at) values (a, 'Cliente Inventado ' || k || ' SL', 'manual', case when k = 'archivado' then now() end) returning id into p;
    insert into sim1 values (k, p);
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque, solo_renta) values (p, a, case when k = 'inactivo' then 'inactivo' else 'activo' end, 'prueba', k = 'renta');
  end loop;
  insert into public.company (account_id, legal_name) values (a, 'Empresa Inventada SIM1') returning id into c;
  insert into sim1 values ('empresa', c);
  insert into public.conta_despacho_empresa (account_id, company_id, party_id) values (a, c, (select ref from sim1 where sim1.k = 'libros'));
  insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre)
    values (a, (select ref from sim1 where sim1.k = 'libros'), '303', 'quarterly', hoy, 'manual', 'Prueba');
  insert into public.supplier (account_id, name) values (a, 'Proveedor Inventado SIM1') returning id into s;
  select id into w from public.withholding_rate where filed_in = '115' order by sort_order limit 1;
  if w is null then raise exception 'PRUEBA SIM1: falta la retención del 115 en los catálogos.'; end if;
  set local session_replication_role = replica;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, tax_base_total, tax_total, grand_total, not_duplicate_confirmed_at, issuer_tax_id, withholding_rate_id, withholding_amount, paid_method, paid_at) values
    (a, c, s, 'INV-1', hoy - 10, 'aprobada', 100, 21, 121, null, null, null, null, null, null),
    (a, c, s, 'INV-1', hoy - 10, 'aprobada', 100, 21, 121, null, null, null, null, null, null),
    (a, c, s, 'INV-2', hoy - 90, 'en_revision', 200, 42, 242, null, 'B00000000', null, null, null, null),
    (a, c, s, 'INV-3', hoy - 5, 'aprobada', 1000, 210, 1020, null, 'B00000000', w, 190, null, null),
    (a, c, s, 'INV-4', hoy - 5, 'pagada', 1000, 210, 1210, null, 'B00000000', null, null, 'cash', hoy - 5),
    (a, c, s, 'INV-5', hoy - 5, 'anulada', 1000, 210, 1210, null, null, null, null, null, null);
  insert into public.customer_invoice (account_id, company_id, status, series_code, fiscal_year, number, number_text)
    select a, c, 'emitida', 'F', extract(year from hoy)::int, n, 'F-' || n from unnest(array[1, 2, 5]) n;
  set local session_replication_role = origin;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; h jsonb; con uuid := (select ref from sim1 where k = 'libros'); sin uuid := (select ref from sim1 where k = 'sin_libros'); n int; t text;
begin
  j := public.conta_cyn_simulacro_lista(a);
  if jsonb_array_length(j) <> 2 or j #>> '{0,hecho_at}' is not null then raise exception 'PRUEBA SIM1 · 1: %', j; end if;
  if (select public.conta_cyn_simulacro_pasar(a, array(select ref from sim1 where k <> 'empresa'))) <> 2 then raise exception 'PRUEBA SIM1 · 1b'; end if;

  h := public.conta_cyn_simulacro_lista(a, sin) #> '{0,huecos}';
  if h #> '{recibidas_sin_pdf,n}' <> 'null' or h #> '{banco_sin_explicar,n}' <> 'null' or h #>> '{representacion,n}' <> '1' or h #>> '{sin_modelos,n}' <> '1' or h #> '{modelos,n}' <> 'null' then raise exception 'PRUEBA SIM1 · 2: %', h; end if;

  if public.conta_cyn_simulacro_lista(a, con) #>> '{0,fallo}' is not null then raise exception 'PRUEBA SIM1 · 3 fallo: %', public.conta_cyn_simulacro_lista(a, con) #>> '{0,fallo}'; end if;
  h := public.conta_cyn_simulacro_lista(a, con) #> '{0,huecos}';
  if h #>> '{recibidas_sin_pdf,n}' <> '5' or h #>> '{recibidas_sin_pdf,de}' <> '5' or h #>> '{recibidas_sin_datos,n}' <> '2' or h #>> '{recibidas_repetidas,n}' <> '1' or h #>> '{recibidas_sin_apuntar,n}' <> '1'
     or h #>> '{efectivo,n}' <> '1' or h #>> '{numeracion,n}' <> '2' or h #>> '{numeracion,ej,0}' not like '%2 números: 3, 4%' or h #>> '{retenciones_sin_modelo,n}' <> '1' or h #>> '{intracomunitarias_sin_349,n}' <> '0'
     or h #> '{banco_sin_explicar,n}' <> 'null' or h #>> '{sin_modelos,n}' <> '0' then raise exception 'PRUEBA SIM1 · 3: %', h; end if;

  t := public.conta_cyn_simulacro_decir(a, con, 'numeracion', 'lo_tiene');
  if public.conta_cyn_simulacro_lista(a, con) #>> '{0,notas,numeracion,n}' <> '2' then raise exception 'PRUEBA SIM1 · 4: %', public.conta_cyn_simulacro_lista(a, con); end if;
  begin t := public.conta_cyn_simulacro_decir(a, con, 'efectivo', 'no_aplica'); raise exception 'PRUEBA SIM1 · 4b: sin motivo entra';
  exception when invalid_parameter_value then null; end;
  t := public.conta_cyn_simulacro_decir(a, con, 'numeracion', null);
  -- Una clave con cifras también se puede apuntar.
  t := public.conta_cyn_simulacro_decir(a, con, 'intracomunitarias_sin_349', 'no_aplica', 'Solo compra en España'); t := public.conta_cyn_simulacro_decir(a, con, 'intracomunitarias_sin_349', null);
  if public.conta_cyn_simulacro_lista(a, con) #> '{0,notas}' <> '{}' then raise exception 'PRUEBA SIM1 · 4c'; end if;
  begin n := public.conta_cyn_simulacro_noche(); raise exception 'PRUEBA SIM1 · 5: una persona lanza la noche';
  exception when insufficient_privilege then null; end;
end $$;

-- Con el papel puesto, uno menos.
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; n int; h jsonb; con uuid := (select ref from sim1 where k = 'libros');
begin
  set local session_replication_role = replica;
  update public.supplier_invoice set raw_document_url = 'inventado/uno.pdf' where company_id = (select ref from sim1 where k = 'empresa') and invoice_number = 'INV-3';
  set local session_replication_role = origin;
  h := public._conta_cyn_simulacro_mirar(a, con);
  if h #>> '{recibidas_sin_pdf,n}' <> '4' then raise exception 'PRUEBA SIM1 · 3b: %', h; end if;
  update public.conta_cyn_simulacro set hecho_at = now() - interval '8 days' where party_id = con;
  perform public.conta_cyn_simulacro_noche(500);
  if (select hecho_at from public.conta_cyn_simulacro where party_id = con) < now() - interval '1 day' then raise exception 'PRUEBA SIM1 · 5b'; end if;
  if public.conta_cyn_simulacro_noche(500) <> 0 then raise exception 'PRUEBA SIM1 · 5c: repite lo de esta semana'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if exists (select 1 from public.conta_cyn_simulacro where account_id = a) then raise exception 'PRUEBA SIM1 · 5d: B lee lo de A'; end if;
  begin perform public.conta_cyn_simulacro_lista(a); raise exception 'PRUEBA SIM1 · 5e'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_simulacro_pasar(a, array(select ref from sim1 where k = 'libros')); raise exception 'PRUEBA SIM1 · 5f'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- La vuelta atrás, con estos mismos datos: no queda nada suyo.
\i supabase/vuelta-atras/20261231T0010_ygm108_sim1_simulacro.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_simulacro') is not null or to_regclass('public.conta_cyn_simulacro_nota') is not null or to_regprocedure('public.conta_cyn_simulacro_lista(uuid,uuid)') is not null then raise exception 'PRUEBA SIM1 · la vuelta atrás deja algo'; end if;
end $$;
rollback;
