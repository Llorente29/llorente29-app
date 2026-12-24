-- supabase/staging/sql/20261224_msn1_msnotifica_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de MSN1 (20261224T2040_4ujgub_msn1_msnotifica), que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que añade: public.conta_msnotifica_direccion,
-- public.conta_msnotifica_entrada, public.conta_msnotifica_direccion_crear(uuid), public._conta_msnotifica_cliente(uuid, text[]),
-- public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]), public._conta_msnotifica_clave_nombre(text),
-- public._conta_msnotifica_cliente_nombre(uuid, text), public._conta_msnotifica_colgar(uuid, uuid, jsonb), public._conta_msnotifica_fecha(text),
-- public.conta_msnotifica_estado(uuid) y public.conta_msnotifica_apagar(uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a6) y la B (b1). Datos inventados.
--   1 · La dirección: la crea la administradora; la clave no se guarda, solo su huella; otra anula la anterior. La empleada y la
--       administradora de otra cuenta, no.
--   2 · Un envío con el NIF de un cliente (escrito con guiones): entra en el buzón «por revisar», con el cliente, su fecha y los documentos, y sin abrir.
--   3 · El mismo envío otra vez: ni otra notificación ni otros documentos; suma en «veces».
--   4 · Sin NIF, con dos clientes posibles, con el de un proveedor o con el de un cliente de otra cuenta: notificación sin cliente, para el
--       responsable del ajuste.
--   7 · El ejemplo de la web de MsNotifica: el cliente sale por su nombre, con otro orden, tildes y forma jurídica; con dos del mismo
--       nombre, ninguno. Reenviado con un documento que faltaba, lo cuelga.
--   8 · Cómo está la conexión y apagarla: solo la de la propia cuenta.
--   5 · Una ruta de otra cuenta no entra y no deja nada a medias.
--   6 · Seguridad: una persona no apunta envíos ni lee las dos tablas; B no ve la notificación ni los documentos de A.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA MSN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_msnotifica_apuntar(uuid,text,jsonb,text[],jsonb,text[])') is null then raise exception 'PRUEBA MSN1 · 0: falta la 2040 delante.'; end if;
end $$;

create temporary table msn1 (k text primary key, ref uuid, t text) on commit drop;
grant all on msn1 to authenticated;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; k text; p uuid; v_nif text;
begin
  foreach k in array array['uno', 'dos', 'proveedor', 'ajeno'] loop
    v_nif := public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0'));
    insert into public.party (account_id, name, tax_id, source)
      values (case k when 'ajeno' then b else a end, 'Notificado ' || k || ' SL', v_nif, 'manual') returning id into p;
    if k <> 'proveedor' then
      insert into public.conta_gestoria_cliente (account_id, party_id) values (case k when 'ajeno' then b else a end, p);
    end if;
    insert into msn1 values (k, p, v_nif);
  end loop;
  insert into public.conta_cyn_ajuste (account_id, responsable_id) values (a, 'c01a0000-0000-4000-8000-0000000000a1')
    on conflict (account_id) do update set responsable_id = excluded.responsable_id;
end $$;

-- ── 1 · La dirección ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
insert into msn1 select 'clave1', null, public.conta_msnotifica_direccion_crear('c01a0000-0000-4000-8000-00000000000a');
insert into msn1 select 'clave2', null, public.conta_msnotifica_direccion_crear('c01a0000-0000-4000-8000-00000000000a');
do $$ begin
  begin perform 1 from public.conta_msnotifica_direccion; raise exception 'PRUEBA MSN1 · 6a: una persona lee las direcciones';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.conta_msnotifica_entrada; raise exception 'PRUEBA MSN1 · 6b: una persona lee los envíos';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_msnotifica_apuntar('c01a0000-0000-4000-8000-00000000000a', repeat('a', 64), '{}', '{}', '[]'); raise exception 'PRUEBA MSN1 · 6c: una persona apunta un envío';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a6", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_msnotifica_direccion_crear('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA MSN1 · 1c: la empleada crea la dirección';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_msnotifica_direccion_crear('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA MSN1 · 1d: B crea la dirección de A';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare c1 text := (select t from msn1 where k = 'clave1'); c2 text := (select t from msn1 where k = 'clave2');
begin
  if c1 !~ '^[0-9a-f]{64}$' or c1 = c2 then raise exception 'PRUEBA MSN1 · 1a: la clave no tiene su forma o se repite'; end if;
  if (select count(*) from public.conta_msnotifica_direccion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and anulada_at is null
        and clave_huella = encode(sha256(convert_to(c2, 'UTF8')), 'hex')) <> 1
     or not exists (select 1 from public.conta_msnotifica_direccion where clave_huella = encode(sha256(convert_to(c1, 'UTF8')), 'hex') and anulada_at is not null) then
    raise exception 'PRUEBA MSN1 · 1b: la viva tiene que ser la segunda, y la primera quedar anulada';
  end if;
end $$;

-- ── 2 a 5 · Los envíos (servidor) ──
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; uno record; dos record; j jsonb; t public.conta_cyn_notificacion; n int; caso text; v_nifs text[];
  docs jsonb := jsonb_build_array(jsonb_build_object('ruta', a::text || '/msnotifica/x/1-n.pdf', 'nombre', 'Notificación.pdf', 'tipo_mime', 'application/pdf', 'bytes', 10),
                                  jsonb_build_object('ruta', a::text || '/msnotifica/x/2-a.xml', 'nombre', 'acuse.xml', 'tipo_mime', 'application/xml', 'bytes', 5));
begin
  select * into uno from msn1 where k = 'uno'; select * into dos from msn1 where k = 'dos';
  j := public.conta_msnotifica_apuntar(a, repeat('1', 64), '{"inventado": true}', array[left(uno.t, 1) || '-' || substr(uno.t, 2)], docs);
  select * into t from public.conta_cyn_notificacion where id = (j ->> 'notificacion_id')::uuid;
  if j ->> 'resultado' <> 'creada' or t.party_id is distinct from uno.ref or t.estado <> 'sin_abrir' or t.abierta_at is not null or t.tarea_id is not null
     or t.origen <> 'msnotifica' or t.puesta_at <> now() or t.detalle not like '%2 documentos%' then
    raise exception 'PRUEBA MSN1 · 2a: la notificación no es la esperada: % %', j, to_jsonb(t);
  end if;
  select count(*) into n from public.conta_crm_archivo where objeto = 'notificacion' and objeto_id = t.id;
  if n <> 2 then raise exception 'PRUEBA MSN1 · 2b: tenían que colgar 2 documentos. Salen %', n; end if;
  insert into msn1 values ('notificacion', t.id, null);

  j := public.conta_msnotifica_apuntar(a, repeat('1', 64), '{"inventado": true}', array[uno.t], docs);
  if j ->> 'resultado' <> 'repetida' or (j ->> 'notificacion_id')::uuid is distinct from t.id
     or (select veces from public.conta_msnotifica_entrada where account_id = a and huella = repeat('1', 64)) <> 2
     or (select count(*) from public.conta_crm_archivo where objeto = 'notificacion' and objeto_id = t.id) <> 2 then
    raise exception 'PRUEBA MSN1 · 3: el envío repetido ha duplicado algo: %', j;
  end if;

  foreach caso in array array['sin', 'dos', 'proveedor', 'ajeno'] loop
    v_nifs := case caso when 'sin' then '{}' when 'dos' then array[uno.t, dos.t] else array[(select x.t from msn1 x where x.k = caso)] end;
    j := public.conta_msnotifica_apuntar(a, encode(sha256(convert_to(caso, 'UTF8')), 'hex'), '{}', v_nifs, '[]', array['Aviso inventado.']);
    select * into t from public.conta_cyn_notificacion where id = (j ->> 'notificacion_id')::uuid;
    if t.id is null or t.party_id is not null or t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid
       or t.detalle not like '%no ha podido saber%' or t.detalle not like '%Aviso inventado.%' then
      raise exception 'PRUEBA MSN1 · 4 (%): tenía que quedar sin cliente y para a1: %', caso, to_jsonb(t);
    end if;
  end loop;

  begin
    perform public.conta_msnotifica_apuntar(a, repeat('5', 64), '{}', '{}', '[{"ruta": "c01b0000-0000-4000-8000-00000000000b/x/1.pdf", "nombre": "x"}]');
    raise exception 'PRUEBA MSN1 · 5a: ha entrado una ruta de otra cuenta';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_msnotifica_entrada where huella = repeat('5', 64)) then raise exception 'PRUEBA MSN1 · 5b: ha quedado a medias'; end if;
end $$;

-- ── 7 · El ejemplo de la web ──
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; p2 uuid; j jsonb; t public.conta_cyn_notificacion; v_doc jsonb;
  m jsonb := '{"mensaje": {"ID": 5318, "Emisor": "Agencia Tributaria", "Notificado": "INVENTADA PRUEBA ANGELES", "Asunto": "Notificacion administrativa (SIMULACION)", "Cuerpo": "", "Fecha": "05/05/2024 10:56:28", "Estado": "ACEPTADA", "Plataforma": 5}, "adjunto": {"Extension": "zip"}}';
begin
  insert into public.party (account_id, name, source) values (a, 'Ángeles Inventada Prueba', 'manual') returning id into p;
  insert into public.conta_gestoria_cliente (account_id, party_id) values (a, p);
  j := public.conta_msnotifica_apuntar(a, repeat('7', 64), m, '{}', '[]');
  select * into t from public.conta_cyn_notificacion where id = (j ->> 'notificacion_id')::uuid;
  if t.party_id is distinct from p or t.organismo <> 'Agencia Tributaria' or t.asunto <> 'Notificacion administrativa (SIMULACION)' or t.via <> 'otra'
     or t.puesta_at <> timestamptz '2024-05-05 10:56:28+02' or t.estado_origen <> 'ACEPTADA' or t.notificado <> 'INVENTADA PRUEBA ANGELES' or t.estado <> 'sin_abrir' or t.detalle not like '%por su nombre%' or t.detalle not like '%05/05/2024 10:56:28%' then
    raise exception 'PRUEBA MSN1 · 7a: %', to_jsonb(t); end if;
  v_doc := jsonb_build_array(jsonb_build_object('ruta', a::text || '/msnotifica/7/1-n.pdf', 'nombre', 'n.pdf', 'tipo_mime', 'application/pdf', 'bytes', 1));
  perform public.conta_msnotifica_apuntar(a, repeat('7', 64), m, '{}', v_doc);
  perform public.conta_msnotifica_apuntar(a, repeat('7', 64), m, '{}', v_doc);
  if (select count(*) from public.conta_crm_archivo where objeto = 'notificacion' and objeto_id = t.id) <> 1 then raise exception 'PRUEBA MSN1 · 7b: el documento que faltaba tenía que colgarse una vez'; end if;
  if public._conta_msnotifica_fecha('31/02/2026 10:00') is not null or public._conta_msnotifica_fecha('ayer') is not null or public._conta_msnotifica_fecha(null) is not null then raise exception 'PRUEBA MSN1 · 7e: una fecha que no se entiende es nula'; end if;
  if public._conta_msnotifica_clave_nombre('Bar Inventado, S.L.') <> public._conta_msnotifica_clave_nombre('BAR INVENTADO SOCIEDAD LIMITADA') then raise exception 'PRUEBA MSN1 · 7c: la forma jurídica no cuenta'; end if;
  insert into public.party (account_id, name, source) values (a, 'Prueba Inventada Angeles', 'manual') returning id into p2;
  insert into public.conta_gestoria_cliente (account_id, party_id) values (a, p2);
  j := public.conta_msnotifica_apuntar(a, repeat('8', 64), m, '{}', '[]');
  select * into t from public.conta_cyn_notificacion where id = (j ->> 'notificacion_id')::uuid;
  if t.party_id is not null or t.notificado <> 'INVENTADA PRUEBA ANGELES' then
    raise exception 'PRUEBA MSN1 · 7d: con dos iguales no se elige: %', to_jsonb(t); end if;
end $$;

-- ── 6 · B no ve nada de A; a1 sí ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$ declare v uuid := (select ref from msn1 where k = 'notificacion'); begin
  if exists (select 1 from public.conta_cyn_notificacion where id = v) or exists (select 1 from public.conta_crm_archivo where objeto_id = v) then
    raise exception 'PRUEBA MSN1 · 6d: B ve la notificación de A'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$ declare v uuid := (select ref from msn1 where k = 'notificacion'); begin
  if (select count(*) from public.conta_crm_archivo where objeto_id = v) <> 2 then raise exception 'PRUEBA MSN1 · 6e: a1 no ve los documentos'; end if;
  if public.conta_msnotifica_estado('c01a0000-0000-4000-8000-00000000000a') ->> 'encendida_desde' is null or not public.conta_msnotifica_apagar('c01a0000-0000-4000-8000-00000000000a') then raise exception 'PRUEBA MSN1 · 8a: apagar'; end if;
  if public.conta_msnotifica_estado('c01a0000-0000-4000-8000-00000000000a') ->> 'encendida_desde' is not null then raise exception 'PRUEBA MSN1 · 8c: sigue encendida'; end if;
  begin perform public.conta_msnotifica_estado('c01b0000-0000-4000-8000-00000000000b'); raise exception 'PRUEBA MSN1 · 8b: a1 mira el estado de B'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PRUEBA MSN1: bien' as resultado;
rollback;
