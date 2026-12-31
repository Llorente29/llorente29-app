-- supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de LEC1 (20261231T1000_fw01mj_lec1_plazos_y_clientes), en ROLLBACK. Todo inventado.
-- Nombra lo que cambia: public.conta_cyn_plazo_carta(text, date), public.conta_cyn_buzon(uuid, boolean), public._conta_msnotifica_cliente(uuid, text[]),
-- public._conta_msnotifica_cliente_nombre(uuid, text) y public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb).
--   1 · El plazo con las frases que traen las cartas de verdad (sin nombres): Hacienda, Seguridad Social, tráfico, ayuntamientos y juzgados.
--   2 · El buzón: la fecha calculada, si es segura y si ya habría pasado. La que tiene plazo puesto por una persona no lleva nada calculado.
--   3 · El cliente: también los del CRM, el NIF con un cero delante; archivado o repetido, no.
--   4 · El repaso: pone el cliente solo si falta, una vez, sin avisar a nadie. Una persona no lo puede llamar.
--   5 · La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA LEC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cyn_calculo(jsonb,timestamptz)') is null then raise exception 'PRUEBA LEC1 · 0: falta la 1000 delante.'; end if;
end $$;
delete from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_crm_canal_buzon where account_id = 'c01a0000-0000-4000-8000-00000000000a' and compartido;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare x record; r jsonb;
begin
  for x in select * from (values
    -- Reclamación de deuda de la Seguridad Social: 5 y 20 del mes SIGUIENTE.
    ('Ingreso: si se notifica entre los días 1 y 15, hasta el día 5 del mes siguiente; entre el 16 y el último, hasta el día 20 del mes siguiente (o inmediato hábil posterior). Recurso de alzada: un mes a partir del día siguiente a su recepción.', date '2026-12-23', 'obligacion', date '2027-01-20', date '2027-01-25'),
    ('Ingreso: si la notificación se produce entre los días 1 y 15, hasta el día 5 del mes siguiente o el inmediato hábil posterior; entre los días 16 y último, hasta el día 20 del mes siguiente. Recurso de alzada: un mes a partir del día siguiente a su recepción.', '2026-11-10', 'obligacion', '2026-12-09', '2026-12-10'),
    -- Apremio y pago voluntario de Hacienda.
    ('Pago: si se recibe en la primera quincena del mes, hasta el día 20 del mismo mes; si se recibe entre el 16 y el último día, hasta el día 5 del mes siguiente (si es sábado, domingo o festivo, el día hábil inmediato posterior). Recurso o reclamación: un mes desde el día siguiente al de recepción.', '2026-11-10', 'obligacion', '2026-11-20', '2026-12-10'),
    ('Con recargo del 10%: notificadas del 1 al 15, hasta el día 20 de dicho mes; del 16 al último, hasta el día 5 del mes siguiente, o inmediato hábil posterior. Recurso de reposición o reclamación: un mes desde el día siguiente al recibo.', '2026-10-20', 'obligacion', '2026-11-05', '2026-11-20'),
    ('Recurso o reclamación: «un mes» a partir del día siguiente a la notificación. Pago: si se recibe en la primera quincena del mes, hasta el día 20 del mes posterior; si se recibe entre el 16 y el último día, hasta el día 5 del segundo mes posterior (si es inhábil, el día hábil siguiente).', '2026-10-06', 'obligacion', '2026-11-20', '2026-11-06'),
    -- El mes en curso: su último día, y no el siguiente.
    ('Manifestar los bienes «a la mayor brevedad», salvo ingreso del total; ingreso «durante el presente mes de DICIEMBRE»', '2026-12-11', 'obligacion', '2026-12-31', null),
    ('Ingreso «durante el presente mes de NOVIEMBRE»', '2026-12-02', 'obligacion', '2026-11-30', null),
    ('Confirmar durante el mes de visado (ENERO), a partir del día 1 de dicho mes', '2026-12-29', 'obligacion', '2027-01-31', null),
    -- Días, con y sin recurso detrás.
    ('Alegaciones: «Dentro de los diez días siguientes a la fecha de notificación de esta propuesta». Pago con reducción del 50 %: «en cualquier momento anterior a la notificación de la resolución».', '2026-11-10', 'obligacion', public._conta_crm_habiles('2026-11-10', 10), null),
    ('Ingreso en QUINCE DÍAS NATURALES siguientes al de la notificación; recurso de alzada en UN MES desde el día siguiente a la recepción', '2026-11-10', 'obligacion', '2026-11-25', '2026-12-10'),
    ('10 días hábiles (no se computarán sábados, domingos ni festivos) a contar desde el siguiente a la fecha de recepción del presente requerimiento', '2026-11-10', 'obligacion', public._conta_crm_habiles('2026-11-10', 10), null),
    ('CINCO DÍAS', '2026-11-10', 'obligacion', public._conta_crm_habiles('2026-11-10', 5), null),
    ('DOS MESES desde que reciba esta carta', '2026-11-10', 'obligacion', '2027-01-11', null),
    -- Solo recurrir: nunca como si hubiera que hacerlo.
    ('Para recurrir: un mes contado desde el día siguiente al de recepción de este documento', '2026-11-10', 'recurso', null, '2026-12-10'),
    ('un mes contado desde el día siguiente al de recepción de este documento (para recurso de reposición o reclamación económico-administrativa)', '2026-11-10', 'recurso', null, '2026-12-10'),
    ('Si no está conforme, reclamación previa en 30 días hábiles contados desde el día siguiente al de recibir esta notificación', '2026-11-10', 'recurso', null, public._conta_crm_habiles('2026-11-10', 30)),
    -- Lo que hay que hacer no tiene fecha segura: no se propone, pero se dice que lo hay.
    ('tres (3) meses desde la finalización de cada una de las fases', '2026-11-10', 'obligacion', null, null),
    ('Solicitar la TIE «en el plazo de un mes desde su concesión»; recurso de reposición en un mes o contencioso-administrativo en dos meses desde el día siguiente al de su notificación', '2026-11-10', 'obligacion', null, '2026-12-10'),
    ('', '2026-11-10', null, null, null)) t(texto, desde, que, hasta, recurso)
  loop
    r := public.conta_cyn_plazo_carta(x.texto, x.desde);
    if r ->> 'que' is distinct from x.que or (r ->> 'hasta')::date is distinct from x.hasta or (r ->> 'recurso')::date is distinct from x.recurso then
      raise exception 'PRUEBA LEC1 · 1: «%» desde el % da % y no % / % / %', left(x.texto, 90), x.desde, r, x.que, x.hasta, x.recurso; end if;
  end loop;
  begin perform public.conta_cyn_correo_poner_cliente(gen_random_uuid(), null, null); raise exception 'PRUEBA LEC1 · 4a: el repaso lo hace una persona'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

create temporary table lec1 (k text primary key, id uuid) on commit drop;
grant all on lec1 to authenticated;
create temporary table lec1_antes on commit drop as select (select count(*) from public.conta_crm_aviso) avisos, (select count(*) from public.conta_crm_correo_cola) correos, (select count(*) from public.conta_crm_tarea) tareas;
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; g uuid; c uuid; z uuid; rep uuid; b uuid; r jsonb; d jsonb; n record; f record; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Gestoria Inventada LEC', 'X0000001R', 'manual') returning id into g;
  insert into public.conta_gestoria_cliente (account_id, party_id) values (a, g);
  insert into public.party (account_id, name, tax_id, source) values (a, 'Crm Inventado LEC', 'X0000002W', 'manual') returning id into c;
  insert into public.party (account_id, name, tax_id, source, archived_at) values (a, 'Archivado Inventado LEC', 'X0000003A', 'manual', now()) returning id into z;
  insert into public.party (account_id, name, source) values (a, 'Gestoria Inventada LEC', 'manual') returning id into rep;
  insert into public.conta_crm_cliente_estado (account_id, party_id, estado, estimado, revisar, porque) select a, x, 'inactivo', true, false, 'Inventado' from unnest(array[c, z, rep]) x on conflict do nothing;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, compartido) values (a, 'c01a0000-0000-4000-8000-0000000000a1', 'contacto@inventado.test', 'conectada', true) returning id into b;
  insert into public.conta_cyn_correo (buzon_id, account_id, activa) values (b, a, true);

  -- 3 · el cliente
  if public._conta_msnotifica_cliente(a, array['0X0000001R']) is distinct from g then raise exception 'PRUEBA LEC1 · 3a: el NIF con un cero delante'; end if;
  if public._conta_msnotifica_cliente(a, array['X0000002W']) is distinct from c then raise exception 'PRUEBA LEC1 · 3b: el del CRM, por su NIF'; end if;
  if public._conta_msnotifica_cliente(a, array['X0000003A']) is not null then raise exception 'PRUEBA LEC1 · 3c: uno archivado'; end if;
  if public._conta_msnotifica_cliente_nombre(a, 'LEC INVENTADO, CRM') is distinct from c then raise exception 'PRUEBA LEC1 · 3d: el del CRM, por su nombre'; end if;
  if public._conta_msnotifica_cliente_nombre(a, 'LEC INVENTADA GESTORIA') is distinct from g then raise exception 'PRUEBA LEC1 · 3e: con uno en la gestoría y su doble en el CRM, el de la gestoría'; end if;
  if public._conta_msnotifica_cliente(a, array[null::text]) is not null or public._conta_msnotifica_cliente('c01b0000-0000-4000-8000-00000000000b', array['X0000002W']) is not null then raise exception 'PRUEBA LEC1 · 3f: sin NIF, o en otra cuenta'; end if;

  -- 2 · lo calculado, y lo que guarda al entrar
  d := jsonb_build_object('organismo', 'Seguridad Social (TGSS)', 'tipo', 'requerimiento', 'asunto', 'Inventada', 'correo_asunto', 'Inventado', 'plazo', '10 días hábiles', 'leido', true, 'recibido', false);
  r := public.conta_cyn_correo_apuntar(a, b, 'l1', d || jsonb_build_object('nif', '0X0000001R', 'correo_at', now() - interval '40 days'), '[]'); insert into lec1 values ('pasada', (r ->> 'notificacion_id')::uuid);
  if r ->> 'con_cliente' <> 'true' then raise exception 'PRUEBA LEC1 · 3g: no lo pone al entrar'; end if;
  r := public.conta_cyn_correo_apuntar(a, b, 'l2', d || jsonb_build_object('nif', '0X0000009K', 'correo_at', now(), 'notificada', v_hoy, 'segura', true), '[]'); insert into lec1 values ('segura', (r ->> 'notificacion_id')::uuid);
  if (select propuesta ->> 'nif' from public.conta_cyn_notificacion where id = (r ->> 'notificacion_id')::uuid) is distinct from 'X0000009K' then raise exception 'PRUEBA LEC1 · 2a: no guarda el NIF que ha leído'; end if;
  r := public.conta_cyn_correo_apuntar(a, b, 'l3', d || jsonb_build_object('nif', null, 'nombre', 'Truncado Inv', 'correo_at', now(), 'plazo', null), format('[{"ruta": "%s/correo/l3/1-a.pdf", "nombre": "a.pdf", "tipo_mime": "application/pdf", "bytes": 1}]', a)::jsonb);
  insert into lec1 values ('sin', (r ->> 'notificacion_id')::uuid);
  -- 4 · el repaso
  if (select array_agg(id) from public.conta_cyn_correo_sin_cliente(a)) is distinct from array[(select id from lec1 where k = 'sin')] then raise exception 'PRUEBA LEC1 · 4b: no toca solo la que tiene PDF y no tiene cliente'; end if;
  if public.conta_cyn_correo_poner_cliente((select id from lec1 where k = 'sin'), '0X0000002W', null) is not true then raise exception 'PRUEBA LEC1 · 4c: no lo encuentra'; end if;
  select * into n from public.conta_cyn_notificacion where id = (select id from lec1 where k = 'sin');
  if n.party_id is distinct from c or n.plazo_hasta is not null or n.estado <> 'sin_abrir' or n.detalle !~ 'encontrado por su NIF' or n.detalle ~ 'no ha podido saber' then raise exception 'PRUEBA LEC1 · 4d: %', to_jsonb(n); end if;
  if public.conta_cyn_correo_poner_cliente(n.id, 'X0000001R', null) is not false then raise exception 'PRUEBA LEC1 · 4e: dice que lo cambia'; end if;
  if (select party_id from public.conta_cyn_notificacion where id = n.id) <> c then raise exception 'PRUEBA LEC1 · 4e: cambia uno ya puesto'; end if;
  if public.conta_cyn_correo_poner_cliente((select id from lec1 where k = 'segura'), null, 'Nadie Inventado') is not false then raise exception 'PRUEBA LEC1 · 4f: encuentra a quien no es'; end if;
  if (select count(*) from public.conta_cyn_notificacion where id = (select id from lec1 where k = 'segura') and propuesta ? 'repasada' and propuesta ->> 'plazo' = '10 días hábiles' and propuesta ->> 'nif' = 'X0000009K') <> 1 then raise exception 'PRUEBA LEC1 · 4g: pierde lo leído o no lo da por repasado'; end if;
  select * into f from lec1_antes;
  if f.avisos <> (select count(*) from public.conta_crm_aviso) or f.correos <> (select count(*) from public.conta_crm_correo_cola) or f.tareas <> (select count(*) from public.conta_crm_tarea) then raise exception 'PRUEBA LEC1 · 4h: ha avisado a alguien o ha creado una tarea'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; x jsonb; y jsonb;
begin
  select jsonb_object_agg(l.k, coalesce(f -> 'calculo', 'null')) into x from jsonb_array_elements(public.conta_cyn_buzon(a) -> 'filas') f join lec1 l on l.id = (f ->> 'id')::uuid;
  if x #>> '{pasada,pasada}' <> 'true' or x #>> '{pasada,segura}' <> 'false' or x #>> '{segura,segura}' <> 'true' or x #>> '{segura,pasada}' <> 'false' or x -> 'sin' <> 'null' then raise exception 'PRUEBA LEC1 · 2b: %', x; end if;
  perform public.conta_cyn_poner_plazo((select id from lec1 where k = 'pasada'), (now() at time zone 'Europe/Madrid')::date + 5, 'persona', null);
  select f into y from jsonb_array_elements(public.conta_cyn_buzon(a) -> 'filas') f where (f ->> 'id')::uuid = (select id from lec1 where k = 'pasada');
  if y -> 'calculo' <> 'null' or (y ->> 'plazo_hasta')::date <> (now() at time zone 'Europe/Madrid')::date + 5 then raise exception 'PRUEBA LEC1 · 2c: pisa el plazo de una persona: %', y; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

\i supabase/vuelta-atras/20261231T1000_fw01mj_lec1_plazos_y_clientes.down.sql
do $$ begin
  if to_regprocedure('public._conta_cyn_calculo(jsonb,timestamptz)') is not null or to_regprocedure('public._conta_cyn_nif(text)') is not null
     or to_regprocedure('public.conta_cyn_plazo_carta(text,date)') is null or pg_get_functiondef('public.conta_cyn_buzon(uuid,boolean)'::regprocedure) ~ 'calculo' then raise exception 'PRUEBA LEC1 · 5: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA LEC1: bien' resultado;
rollback;
