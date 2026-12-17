-- supabase/staging/sql/20261217_fd14_documentos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de FD14 (20261217T2113_fd14_documentos), que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_crm_documento_requerido,
-- public.conta_crm_documento_peticion, public.conta_crm_documentos_cliente(uuid, uuid),
-- public.conta_crm_documento_guardar(uuid, uuid, text, text, text, bigint, uuid, date, text, uuid),
-- public.conta_crm_documento_archivar(uuid, boolean), public.conta_crm_documentos_pedir(uuid, uuid, uuid[], text, text, date),
-- public.conta_crm_documentos_repasar(integer), public.conta_crm_documentos_de_serie(uuid),
-- public.conta_crm_documento_requerido_guardar(uuid, uuid, text, text, integer, boolean, integer) y las que cambian:
-- public._conta_crm_veo, public._conta_crm_cuenta_de, public.conta_crm_archivo (objeto «cliente») y
-- public.conta_crm_tareas_repasar (suma «documentos»).
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a6) y la B (b1). Datos inventados.
--   1 · La lista de serie: solo si el despacho no tiene ninguna; dos veces no duplica. Una sociedad ve los 4 de todos + los
--       4 de sociedad, todos en «falta» (nunca una lista vacía).
--   2 · Guardar: el requerido pasa a «tiene»; otro encima deja el anterior como versión anterior (no lo pisa); uno con la
--       fecha de caducidad pasada sale «caducado»; el certificado sin fecha caduca a los 24 meses de serie.
--   3 · Pedir: sale por la cola de la bandeja (mensaje pendiente, a la dirección de la ficha) y contesta con contenido;
--       lo pedido sale «pedido».
--   4 · El repaso de cada minuto, con el recordatorio de hoy: una tarea automática (documento_falta, peticion:<id>); dos
--       repasos no duplican.
--   5 · Llega todo lo pedido: la petición se cierra y la tarea también, con «Cerrada: ya están los 2 documentos».
--   6 · Archivar: no se borra, sale en Archivados y su requerido vuelve a faltar; recuperar lo devuelve.
--   7 · Ajustes: la empleada no cambia los requeridos; la administradora sí, con contenido.
--   8 · Seguridad: B no lee ni escribe los documentos del cliente de A (ni nombrando su cuenta ni la de A), no pide con un
--       requerido de A, no archiva un documento de A; una ruta de otro cliente no entra; una persona no llama al repaso.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FD14: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_documentos_cliente(uuid,uuid)') is null then raise exception 'PRUEBA FD14 · 0: falta la 2113 delante.'; end if;
end $$;

create temporary table fd14 (k text primary key, ref uuid, j jsonb) on commit drop;
grant all on fd14 to authenticated, anon;

-- ── Preparación (servidor): cliente sociedad de A con ficha y correo, buzón del despacho conectado ───────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  p uuid; pb uuid; o uuid; g uuid; bz uuid; n int;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Documentos Inventados SL', public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0')), 'manual') returning id into p;
  insert into public.party (account_id, name, tax_id, source) values (b, 'Cliente De Otra Cuenta SL', public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0')), 'manual') returning id into pb;
  insert into public.conta_crm_cliente_dato (party_id, account_id, datos) values (p, a, '{"tipo_cliente": "sociedad"}');
  select id into o from public.conta_crm_objeto where account_id = a order by (clave = 'cliente') desc, creado_at limit 1;
  if o is null then
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'cliente', 'Cliente', 'Clientes') returning id into o;
  end if;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, correo)
    values (a, o, 'Documentos Inventados SL', p, 'facturas.fd14@ejemplo.test') returning id into g;
  -- El buzón personal de a1, ya conectado (sin permiso de Gmail: la cola no sale de la transacción).
  -- (staging puede tenerlo ya: uno personal por persona y cuenta; se reutiliza y se deja conectado, todo en ROLLBACK).
  select id into bz from public.conta_crm_canal_buzon where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a1' and compartido is not true;
  if bz is null then
    insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, correo, estado, conectado_at)
      values (a, 'c01a0000-0000-4000-8000-0000000000a1', false, 'a1.fd14@despacho.example.com', 'conectada', now()) returning id into bz;
  else
    update public.conta_crm_canal_buzon set estado = 'conectada', correo = coalesce(correo, 'a1.fd14@despacho.example.com'), conectado_at = coalesce(conectado_at, now()) where id = bz;
  end if;

  -- 1 · La lista de serie.
  perform public._conta_crm_documentos_de_serie(a);
  perform public._conta_crm_documentos_de_serie(b);
  select count(*) into n from public.conta_crm_documento_requerido where account_id = a;
  if n < 8 then raise exception 'PRUEBA FD14 · 1a: A tiene su lista de serie. Salen %', n; end if;
  if public._conta_crm_documentos_de_serie(a) <> 0 then raise exception 'PRUEBA FD14 · 1b: la siembra no repite en un despacho que ya tiene'; end if;
  insert into fd14 values ('p', p, null), ('pb', pb, null), ('g', g, null),
    ('hoja', (select id from public.conta_crm_documento_requerido where account_id = a and nombre = 'Hoja de encargo firmada'), null),
    ('dni', (select id from public.conta_crm_documento_requerido where account_id = a and nombre = 'DNI o NIE del titular o administrador'), null),
    ('cert', (select id from public.conta_crm_documento_requerido where account_id = a and nombre = 'Certificado digital de la sociedad'), null),
    ('escr', (select id from public.conta_crm_documento_requerido where account_id = a and nombre = 'Escritura de constitución'), null),
    ('hoja_b', (select id from public.conta_crm_documento_requerido where account_id = b and nombre = 'Hoja de encargo firmada'), null);
end $$;

-- ── Como a1 (administradora de A) ───────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd14 where k = 'p');
  d jsonb; r jsonb; v_ruta text; n int; x1 uuid; x2 uuid;
begin
  d := public.conta_crm_documentos_cliente(a, p);
  if d ->> 'tipo_cliente' <> 'sociedad' then raise exception 'PRUEBA FD14 · 1c: el tipo de cliente sale de su ficha. Sale %', d ->> 'tipo_cliente'; end if;
  if jsonb_array_length(d -> 'requeridos') <> 8 then raise exception 'PRUEBA FD14 · 1d: una sociedad ve 4 de todos y 4 de sociedad. Salen %', jsonb_array_length(d -> 'requeridos'); end if;
  if exists (select 1 from jsonb_array_elements(d -> 'requeridos') e where e ->> 'estado' <> 'falta') then raise exception 'PRUEBA FD14 · 1e: sin nada, todos «falta»'; end if;
  if d ->> 'para' <> 'facturas.fd14@ejemplo.test' then raise exception 'PRUEBA FD14 · 1f: se pide al correo de su ficha. Sale %', d ->> 'para'; end if;

  -- 2 · Guardar.
  v_ruta := a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-hoja.pdf';
  r := public.conta_crm_documento_guardar(a, p, v_ruta, 'hoja.pdf', 'application/pdf', 1200, (select ref from fd14 where k = 'hoja'));
  x1 := (r ->> 'id')::uuid;
  if r ->> 'texto' not like 'Guardado «hoja.pdf» como Hoja de encargo firmada%' then raise exception 'PRUEBA FD14 · 2a: guardar contesta con contenido. Sale %', r ->> 'texto'; end if;
  v_ruta := a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-hoja-firmada.pdf';
  r := public.conta_crm_documento_guardar(a, p, v_ruta, 'hoja-firmada.pdf', 'application/pdf', 1300, (select ref from fd14 where k = 'hoja'));
  x2 := (r ->> 'id')::uuid;
  if (r ->> 'sustituye')::uuid is distinct from x1 or r ->> 'texto' not like '%versión anterior%' then raise exception 'PRUEBA FD14 · 2b: el segundo deja el primero como versión anterior. Sale %', r; end if;
  if not exists (select 1 from public.conta_crm_archivo where id = x1 and sustituido_por = x2 and archivado_at is null) then raise exception 'PRUEBA FD14 · 2c: el anterior sigue, marcado'; end if;
  v_ruta := a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-dni.pdf';
  perform public.conta_crm_documento_guardar(a, p, v_ruta, 'dni.pdf', 'application/pdf', 900, (select ref from fd14 where k = 'dni'), public._conta_crm_hoy() - 1);
  v_ruta := a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-cert.p12';
  r := public.conta_crm_documento_guardar(a, p, v_ruta, 'cert.p12', 'application/x-pkcs12', 4000, (select ref from fd14 where k = 'cert'));
  if (r ->> 'caduca_el')::date <> (public._conta_crm_hoy() + interval '24 months')::date then raise exception 'PRUEBA FD14 · 2d: el certificado caduca a los 24 meses. Sale %', r ->> 'caduca_el'; end if;
  d := public.conta_crm_documentos_cliente(a, p);
  select count(*) into n from jsonb_array_elements(d -> 'requeridos') e where e ->> 'estado' = 'tiene';
  if n <> 2 then raise exception 'PRUEBA FD14 · 2e: tiene la hoja y el certificado. Salen %', n; end if;
  if (select e ->> 'estado' from jsonb_array_elements(d -> 'requeridos') e where (e ->> 'id')::uuid = (select ref from fd14 where k = 'dni')) <> 'caducado' then
    raise exception 'PRUEBA FD14 · 2f: el DNI con la fecha pasada sale «caducado»';
  end if;
  if jsonb_array_length(d -> 'archivos') <> 4 then raise exception 'PRUEBA FD14 · 2g: los cuatro archivos, también la versión anterior. Salen %', jsonb_array_length(d -> 'archivos'); end if;

  -- 3 · Pedir el DNI y la escritura, con recordatorio hoy.
  r := public.conta_crm_documentos_pedir(a, p, array[(select ref from fd14 where k = 'dni'), (select ref from fd14 where k = 'escr')],
         'Documentos que nos faltan', 'Hola, nos faltan el DNI y la escritura. Gracias.', public._conta_crm_hoy());
  if r ->> 'texto' not like 'Pedidos 2 documentos a facturas.fd14@ejemplo.test · recordatorio el %' then raise exception 'PRUEBA FD14 · 3a: pedir confirma lo pedido y a quién. Sale %', r ->> 'texto'; end if;
  if not exists (select 1 from public.conta_crm_canal_mensaje m where m.id = (r ->> 'mensaje_id')::uuid and m.direccion = 'salida' and m.estado = 'pendiente') then
    raise exception 'PRUEBA FD14 · 3b: el correo queda en la cola de la bandeja';
  end if;
  insert into fd14 values ('pet', (r ->> 'id')::uuid, r);
  d := public.conta_crm_documentos_cliente(a, p);
  if (select e ->> 'estado' from jsonb_array_elements(d -> 'requeridos') e where (e ->> 'id')::uuid = (select ref from fd14 where k = 'escr')) <> 'pedido' then
    raise exception 'PRUEBA FD14 · 3c: la escritura pedida sale «pedido»';
  end if;
  begin
    perform public.conta_crm_documentos_pedir(a, p, '{}', null, 'x', public._conta_crm_hoy());
    raise exception 'PRUEBA FD14 · 3d: pedir nada no vale';
  exception when sqlstate '22023' then null;
  end;
end $$;

-- ── 7 · Como a6 (empleada): no cambia la lista ───────────────────────────────────────────────────────────────────────
reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_documento_requerido_guardar('c01a0000-0000-4000-8000-00000000000a', null, null, 'Otro documento', null);
  raise exception 'PRUEBA FD14 · 7a: la empleada no cambia los requeridos';
exception when sqlstate '42501' then null;
end $$;

-- ── 8 · Como b1 (otra cuenta) ──────────────────────────────────────────────────────────────────────────────────────
reset role; select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  p uuid := (select ref from fd14 where k = 'p'); pb uuid := (select ref from fd14 where k = 'pb'); x uuid;
begin
  begin perform public.conta_crm_documentos_cliente(a, p); raise exception 'PRUEBA FD14 · 8a: B no lee con la cuenta de A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_documentos_cliente(b, p); raise exception 'PRUEBA FD14 · 8b: B no lee el cliente de A con su cuenta';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_documento_guardar(b, p, b::text || '/cliente/' || p::text || '/x-y.pdf', 'y.pdf', 'application/pdf', 10);
    raise exception 'PRUEBA FD14 · 8c: B no guarda en el cliente de A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_documento_guardar(b, pb, b::text || '/cliente/' || p::text || '/x-y.pdf', 'y.pdf', 'application/pdf', 10);
    raise exception 'PRUEBA FD14 · 8d: una ruta de otro cliente no entra';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_documento_guardar(b, pb, b::text || '/cliente/' || pb::text || '/x-y.pdf', 'y.pdf', 'application/pdf', 10, (select ref from fd14 where k = 'hoja'));
    raise exception 'PRUEBA FD14 · 8e: B no usa un requerido de A';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_crm_documentos_pedir(b, pb, array[(select ref from fd14 where k = 'hoja')], null, 'Hola', public._conta_crm_hoy());
    raise exception 'PRUEBA FD14 · 8f: B no pide con un requerido de A';
  exception when sqlstate '42501' then null; end;
  select id into x from public.conta_crm_archivo where objeto = 'cliente' and objeto_id = p limit 1;
  if x is not null then raise exception 'PRUEBA FD14 · 8g: B no ve los archivos del cliente de A (RLS)'; end if;
  if exists (select 1 from public.conta_crm_documento_requerido where account_id = a) then raise exception 'PRUEBA FD14 · 8h: B no ve los requeridos de A'; end if;
  begin perform public.conta_crm_documentos_repasar(10); raise exception 'PRUEBA FD14 · 8i: una persona no llama al repaso';
  exception when sqlstate '42501' then null; end;
end $$;

-- B no archiva un documento de A (el id se lee como servidor).
reset role; select set_config('request.jwt.claims', '', true);
insert into fd14 select 'arch_a', id, null from public.conta_crm_archivo where objeto = 'cliente' and objeto_id = (select ref from fd14 where k = 'p') limit 1;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_documento_archivar((select ref from fd14 where k = 'arch_a'));
  raise exception 'PRUEBA FD14 · 8j: B no archiva un documento de A';
exception when sqlstate '42501' then null;
end $$;

-- ── 4 · El repaso (servidor) ─────────────────────────────────────────────────────────────────────────────────────────
reset role; select set_config('request.jwt.claims', '', true);
do $$
declare r jsonb; t record; n int;
begin
  r := public.conta_crm_tareas_repasar(500);
  if (r ->> 'documentos')::int <> 1 then raise exception 'PRUEBA FD14 · 4a: el repaso crea una tarea. Sale %', r; end if;
  select * into t from public.conta_crm_tarea where auto_clave = 'peticion:' || (select ref from fd14 where k = 'pet');
  if t.id is null or t.origen <> 'automatica' or t.auto_motivo <> 'documento_falta' or t.party_id <> (select ref from fd14 where k = 'p') then
    raise exception 'PRUEBA FD14 · 4b: tarea automática de documento que falta, del cliente';
  end if;
  if t.detalle not like '%DNI o NIE%' or t.detalle not like '%Escritura de constitución%' then raise exception 'PRUEBA FD14 · 4c: la tarea dice lo que falta. Sale %', t.detalle; end if;
  r := public.conta_crm_tareas_repasar(500);
  select count(*) into n from public.conta_crm_tarea where auto_clave = 'peticion:' || (select ref from fd14 where k = 'pet');
  if n <> 1 or (r ->> 'documentos')::int <> 0 then raise exception 'PRUEBA FD14 · 4d: dos repasos, una tarea. Salen %', n; end if;
  insert into fd14 values ('tarea', t.id, null);
end $$;

-- ── 5 y 6 · Llega lo pedido y se archiva (a1) ───────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid := (select ref from fd14 where k = 'p'); r jsonb; d jsonb; v text; x uuid;
begin
  perform public.conta_crm_documento_guardar(a, p, a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-dni2.pdf', 'dni-nuevo.pdf', 'application/pdf', 800, (select ref from fd14 where k = 'dni'));
  r := public.conta_crm_documento_guardar(a, p, a::text || '/cliente/' || p::text || '/' || gen_random_uuid()::text || '-escr.pdf', 'escritura.pdf', 'application/pdf', 5000, (select ref from fd14 where k = 'escr'));
  if (r ->> 'peticiones_cerradas')::int <> 1 then raise exception 'PRUEBA FD14 · 5a: con todo lo pedido, la petición se cierra. Sale %', r; end if;
  if not exists (select 1 from public.conta_crm_documento_peticion where id = (select ref from fd14 where k = 'pet') and cerrada_motivo = 'Cerrada: ya están los 2 documentos.') then
    raise exception 'PRUEBA FD14 · 5b: la petición dice por qué se cerró';
  end if;
  x := (r ->> 'id')::uuid;
  v := public.conta_crm_documento_archivar(x);
  if v not like 'Archivado «escritura.pdf». Sigue en «Archivados»%' then raise exception 'PRUEBA FD14 · 6a: archivar contesta con contenido. Sale %', v; end if;
  d := public.conta_crm_documentos_cliente(a, p);
  if (select e ->> 'estado' from jsonb_array_elements(d -> 'requeridos') e where (e ->> 'id')::uuid = (select ref from fd14 where k = 'escr')) <> 'falta' then
    raise exception 'PRUEBA FD14 · 6b: archivada, la escritura vuelve a faltar';
  end if;
  if not exists (select 1 from jsonb_array_elements(d -> 'archivos') e where (e ->> 'id')::uuid = x and e ->> 'archivado_at' is not null) then
    raise exception 'PRUEBA FD14 · 6c: el archivado sigue en la lista (Archivados)';
  end if;
  v := public.conta_crm_documento_archivar(x, false);
  if v not like 'Recuperado%' then raise exception 'PRUEBA FD14 · 6d: recuperar. Sale %', v; end if;
  v := public.conta_crm_documento_requerido_guardar(a, null, 'sociedad', 'Libro de socios', null);
  if v <> 'Añadido «Libro de socios» a los requeridos de sociedad.' then raise exception 'PRUEBA FD14 · 7b: la administradora añade. Sale %', v; end if;
end $$;

reset role; select set_config('request.jwt.claims', '', true);
do $$ begin
  if not exists (select 1 from public.conta_crm_tarea where id = (select ref from fd14 where k = 'tarea') and hecha_at is not null) then
    raise exception 'PRUEBA FD14 · 5c: la tarea se cierra sola';
  end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = (select ref from fd14 where k = 'tarea')
                    and tipo = 'sistema' and texto = 'Cerrada: ya están los 2 documentos.') then
    raise exception 'PRUEBA FD14 · 5d: la tarea dice por qué se cerró';
  end if;
end $$;

select 'PRUEBA FD14: todo en verde' as resultado;
rollback;
