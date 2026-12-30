-- supabase/staging/sql/20261230_fir1_firmas_carta_sospecha_prueba.sql
--
-- FIR1, CAR1 y VER1, contra las cuentas de la siembra (A y B), en ROLLBACK. Todo inventado.
--   1 · El receptor lo guarda la administradora de su cuenta, y con todos los datos.
--   2 · Preparar no pisa lo revisado ni a quien ya se le ha pedido; revisar varias solo da por buena la que no ha cambiado.
--   3 · La carta en sencillo se guarda en borrador y revisada; sin cliente, no.
--   4 · La duda se apunta y la decide una persona.
--   6 · La vuelta atrás, con datos.
--   5 · Nada de esto crea tareas, avisos ni mensajes. B no ve ni toca lo de A, y nadie escribe las tablas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA FIR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_sospecha_decidir(uuid,text)') is null then raise exception 'PRUEBA FIR1 · 0: falta la 2320 delante.'; end if;
end $$;

create temporary table fir1 (k text primary key, id uuid, n bigint) on commit drop;
grant all on fir1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; k text; p uuid;
begin
  foreach k in array array['uno', 'dos', 'tres', 'ajeno'] loop
    insert into public.party (account_id, name, tax_id, source)
      values (case k when 'ajeno' then b else a end, 'Firma ' || k || ' SL', public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0')), 'manual') returning id into p;
    insert into fir1 values (k, p);
  end loop;
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, asunto, puesta_at, abrir_hasta) values (a, (select id from fir1 where fir1.k = 'uno'), 'Agencia inventada', 'Con cliente', now(), now() + interval '10 days') returning id into p;
  insert into fir1 values ('not', p);
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, asunto, puesta_at, abrir_hasta, origen) values (a, null, 'Agencia inventada', 'Sin cliente', now(), now() + interval '10 days', 'msnotifica') returning id into p;
  insert into fir1 values ('huerfana', p);
  insert into fir1 values ('tareas', null, (select count(*) from public.conta_crm_tarea));
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; uno uuid := (select id from fir1 where k = 'uno'); dos uuid := (select id from fir1 where k = 'dos'); tres uuid := (select id from fir1 where k = 'tres');
  ajeno uuid := (select id from fir1 where k = 'ajeno'); una uuid := (select id from fir1 where k = 'not'); todas jsonb; s uuid;
begin
  perform public.conta_cyn_dehu_receptor_guardar(a, 'Despacho Inventado SL', 'b00000000', 'Ana Inventada');
  if (select nif from public.conta_cyn_dehu_receptor where account_id = a) <> 'B00000000' then raise exception 'PRUEBA FIR1 · 1a: no guarda quién recoge'; end if;
  begin perform public.conta_cyn_dehu_receptor_guardar(a, 'Otro', ' ', 'x'); raise exception 'PRUEBA FIR1 · 1b: guarda sin NIF'; exception when invalid_parameter_value then null; end;

  todas := jsonb_build_array(jsonb_build_object('party_id', uno, 'quien', 'cliente', 'texto', 'T1'), jsonb_build_object('party_id', dos, 'quien', 'despacho', 'texto', 'T2'), jsonb_build_object('party_id', tres, 'quien', 'cliente', 'texto', 'T3'));
  perform public.conta_cyn_dehu_marcar(a, array[tres], 'pedida', current_date);
  if public.conta_cyn_dehu_preparar(a, todas) <> 2 then raise exception 'PRUEBA FIR1 · 2a: tenía que preparar dos: a la tercera ya se le ha pedido'; end if;
  perform public.conta_cyn_dehu_peticion_guardar(a, uno, 'Cambiado a mano', true);
  if public.conta_cyn_dehu_preparar(a, todas) <> 1 then raise exception 'PRUEBA FIR1 · 2b: tenía que rehacer solo el borrador'; end if;
  if (select texto from public.conta_cyn_dehu_peticion where party_id = uno) <> 'Cambiado a mano' then raise exception 'PRUEBA FIR1 · 2g: pisa lo revisado'; end if;
  if public.conta_cyn_dehu_peticiones_revisar(a, jsonb_build_array(jsonb_build_object('party_id', dos, 'texto', 'Otro texto'))) <> 0 then raise exception 'PRUEBA FIR1 · 2c: da por buena una que no se ha visto'; end if;
  -- Lo que escribe la función se mira en otra sentencia: en la misma, no se ve todavía.
  if public.conta_cyn_dehu_peticiones_revisar(a, todas) <> 1 then raise exception 'PRUEBA FIR1 · 2d: no da por buena una sola'; end if;
  if (select revisada_por from public.conta_cyn_dehu_peticion where party_id = dos) is null then raise exception 'PRUEBA FIR1 · 2f: no apunta quién la ha revisado'; end if;
  begin perform public.conta_cyn_dehu_preparar(a, jsonb_build_array(jsonb_build_object('party_id', ajeno, 'quien', 'cliente', 'texto', 'x'))); raise exception 'PRUEBA FIR1 · 2e: prepara a uno de otra cuenta'; exception when insufficient_privilege then null; end;

  perform public.conta_cyn_carta_guardar(una, 'P', 'Carta', false);
  if (select revisada_at from public.conta_cyn_carta where notificacion_id = una) is not null then raise exception 'PRUEBA FIR1 · 3a: el borrador sale revisado'; end if;
  perform public.conta_cyn_carta_guardar(una, 'P', 'Carta mejor', true);
  if not exists (select 1 from public.conta_cyn_carta where notificacion_id = una and texto = 'Carta mejor' and revisada_por is not null) then raise exception 'PRUEBA FIR1 · 3b: no queda revisada'; end if;
  begin perform public.conta_cyn_carta_guardar((select id from fir1 where k = 'huerfana'), 'P', 'x', false); raise exception 'PRUEBA FIR1 · 3c: carta sin cliente'; exception when invalid_parameter_value then null; end;

  s := public.conta_cyn_sospecha_apuntar(a, jsonb_build_object('party_id', uno, 'recibido_el', current_date, 'remitente', 'x@inventado.example', 'texto', 'Hola', 'propuesta', 'sin_confirmar'));
  perform public.conta_cyn_sospecha_decidir(s, 'falsa');
  if not exists (select 1 from public.conta_cyn_sospecha where id = s and decision = 'falsa' and decidida_por is not null) then raise exception 'PRUEBA FIR1 · 4a: no queda decidida'; end if;
  begin perform public.conta_cyn_sospecha_apuntar(a, jsonb_build_object('party_id', ajeno, 'recibido_el', current_date, 'texto', 'Hola', 'propuesta', 'falsa')); raise exception 'PRUEBA FIR1 · 4b: con el cliente de otra cuenta'; exception when insufficient_privilege then null; end;

  begin update public.conta_cyn_dehu_peticion set texto = 'x' where party_id = uno; raise exception 'PRUEBA FIR1 · 5a: escribe la tabla a mano'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if exists (select 1 from public.conta_cyn_dehu_receptor where account_id = a) or exists (select 1 from public.conta_cyn_dehu_peticion where account_id = a) or exists (select 1 from public.conta_cyn_carta where account_id = a) or exists (select 1 from public.conta_cyn_sospecha where account_id = a) then
    raise exception 'PRUEBA FIR1 · 5b: B ve lo de A'; end if;
  delete from public.conta_cyn_dehu_peticion where account_id = a;
  delete from public.conta_cyn_sospecha where account_id = a;
  begin perform public.conta_cyn_dehu_preparar(a, '[]'); raise exception 'PRUEBA FIR1 · 5c: B prepara en A'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_carta_guardar((select id from fir1 where k = 'not'), 'P', 'x', true); raise exception 'PRUEBA FIR1 · 5d: B escribe una carta de A'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if (select count(*) from public.conta_cyn_dehu_peticion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and party_id in (select id from fir1)) <> 2 then raise exception 'PRUEBA FIR1 · 5f: B borra lo de A'; end if;
  if (select count(*) from public.conta_crm_tarea) <> (select n from fir1 where k = 'tareas') then raise exception 'PRUEBA FIR1 · 5e: ha creado tareas'; end if;
end $$;

-- 6 · La vuelta atrás, con estos datos puestos: se va lo suyo y se quedan el buzón y quién ha firmado.
\i supabase/vuelta-atras/20261230T2320_lxwlr8_fir1_firmas_carta_sospecha.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_carta') is not null or to_regclass('public.conta_cyn_dehu_peticion') is not null or to_regclass('public.conta_cyn_sospecha') is not null or to_regclass('public.conta_cyn_dehu_receptor') is not null
     or to_regprocedure('public._conta_cyn_soy(uuid)') is not null then raise exception 'PRUEBA FIR1 · 6a: la vuelta atrás deja restos'; end if;
  if not exists (select 1 from public.conta_cyn_notificacion where id = (select id from fir1 where k = 'not')) or not exists (select 1 from public.conta_cyn_dehu where party_id = (select id from fir1 where k = 'tres')) then
    raise exception 'PRUEBA FIR1 · 6b: la vuelta atrás se lleva el buzón o las firmas'; end if;
  raise notice 'PRUEBA FIR1: verde';
end $$;
rollback;
