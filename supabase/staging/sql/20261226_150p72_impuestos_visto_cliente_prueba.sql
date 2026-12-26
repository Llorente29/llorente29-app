-- supabase/staging/sql/20261226_150p72_impuestos_visto_cliente_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261226T1300_150p72_impuestos_visto_cliente: _conta_impuesto_visto_ok,
-- conta_impuesto_visto_pedir, conta_impuesto_visto_leer y conta_impuesto_visto_apuntar. Todo en una transacción con ROLLBACK:
-- el correo se queda en la cola de esta transacción y no sale. La cuenta A hace de asesoría de una empresa de la cuenta B.
--
--   1 · Mandarlo deja un correo en la cola hacia el cliente, y se lee con sus cifras y sin respuesta.
--   2 · Que el cliente escriba no es «conforme»: sale cuándo escribió; lo apunta una persona, y se quita.
--   3 · Volver a mandarlo empieza de cero (cifras nuevas, sin respuesta). No hay dos filas.
--   4 · La ficha de otro cliente, una empresa sin permiso, otra cuenta y una respuesta que no existe: no.
--   5 · Si algo falla al apuntarlo, el correo tampoco queda.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA VISTO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_visto_leer(uuid,int,text)') is null then raise exception 'PRUEBA VISTO · 0: falta la 1300 delante.'; end if;
end $$;

create temp table _v (clave text primary key, id uuid) on commit drop;
grant select on _v to authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; b uuid := 'c01b0000-0000-4000-8000-00000000000b';
  c1 uuid; c2 uuid; p1 uuid; p2 uuid; o uuid; g uuid;
begin
  select id into c1 from public.company where account_id = b order by id limit 1;
  select id into c2 from public.company where account_id = a order by id limit 1;
  delete from public.company_tax_presenter where company_id in (c1, c2);
  insert into public.company_tax_presenter (company_id, account_id, mode, advisor_account_id, advisor_basis, consented_by, consented_by_name, consented_at)
    values (c1, b, 'advisor', a, 'social_collaborator', 'c01b0000-0000-4000-8000-0000000000b1', 'Persona Inventada', now());
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Uno SL') returning id into p1;
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Dos SL') returning id into p2;
  delete from public.conta_despacho_empresa where account_id = a and company_id in (c1, c2);
  insert into public.conta_despacho_empresa (account_id, company_id, party_id) values (a, c1, p1);
  select id into o from public.conta_crm_objeto where account_id = a order by (clave = 'cliente') desc, creado_at limit 1;
  if o is null then insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'cliente', 'Cliente', 'Clientes') returning id into o; end if;
  insert into _v values ('c1', c1), ('c2', c2);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, correo) values (a, o, 'Cliente Inventado Uno SL', p1, 'uno.visto@ejemplo.test') returning id into g;
  insert into _v values ('g1', g);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id, correo) values (a, o, 'Cliente Inventado Dos SL', p2, 'dos.visto@ejemplo.test') returning id into g;
  insert into _v values ('g2', g);
  update public.conta_crm_canal_buzon set estado = 'conectada', correo = coalesce(correo, 'a1.visto@despacho.example.com'), conectado_at = coalesce(conectado_at, now())
   where account_id = a and user_id = 'c01a0000-0000-4000-8000-0000000000a1' and compartido is not true;
  if not found then
    insert into public.conta_crm_canal_buzon (account_id, user_id, compartido, correo, estado, conectado_at)
      values (a, 'c01a0000-0000-4000-8000-0000000000a1', false, 'a1.visto@despacho.example.com', 'conectada', now());
  end if;
end $$;

create function pg_temp.id(p text) returns uuid language sql as $f$ select id from _v where clave = p $f$;
create function pg_temp.pedir(p_empresa text, p_ficha text, p_periodo text, p_cifras jsonb) returns jsonb language sql as $f$
  select public.conta_impuesto_visto_pedir('c01a0000-0000-4000-8000-00000000000a', pg_temp.id(p_empresa), 2026, p_periodo, pg_temp.id(p_ficha),
    'Tus impuestos', 'Hola: te mando el resultado.', p_cifras) $f$;
create function pg_temp.leer() returns jsonb language sql as $f$
  select public.conta_impuesto_visto_leer('c01a0000-0000-4000-8000-00000000000a', 2026, '4T') -> pg_temp.id('c1')::text $f$;
create function pg_temp.falla(p_que text, p_sql text, p_codigo text) returns void language plpgsql as $f$
begin
  execute p_sql;
  raise exception 'PRUEBA VISTO · %: tenía que fallar', p_que using errcode = 'P0099';
exception when others then
  if sqlstate <> p_codigo then raise exception 'PRUEBA VISTO · %: esperaba % y da % (%)', p_que, p_codigo, sqlstate, sqlerrm; end if;
end $f$;

select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare r jsonb; l jsonb; begin
  r := pg_temp.pedir('c1', 'g1', '4T', '[{"modelo":"303","importe":100}]');
  if r ->> 'para' is distinct from 'uno.visto@ejemplo.test' then raise exception 'PRUEBA VISTO · 1: sale a %', r; end if;
  l := pg_temp.leer();
  if l ->> 'para' <> 'uno.visto@ejemplo.test' or l -> 'cifras' -> 0 ->> 'importe' <> '100' or l ->> 'respuesta' is not null or l ->> 'escribio_at' is not null
     or (l ->> 'fallo')::boolean then raise exception 'PRUEBA VISTO · 1: %', l; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_crm_canal_mensaje m join public.conta_impuesto_visto_cliente v on v.mensaje_id = m.id
       where m.direccion = 'salida' and m.tipo = 'correo' and m.estado = 'pendiente' and m.texto = 'Hola: te mando el resultado.') <> 1 then
    raise exception 'PRUEBA VISTO · 1: el correo no está en la cola'; end if;
  -- 2 · El cliente contesta (un día después).
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, momento_at)
  select m.account_id, m.conversacion_id, 'entrada', 'correo', 'Vale', 'recibido', v.pedido_at + interval '1 day'
    from public.conta_impuesto_visto_cliente v join public.conta_crm_canal_mensaje m on m.id = v.mensaje_id;
end $$;
set local role authenticated;
do $$ declare l jsonb; a uuid := 'c01a0000-0000-4000-8000-00000000000a'; begin
  l := pg_temp.leer();
  if l ->> 'escribio_at' is null or l ->> 'respuesta' is not null then raise exception 'PRUEBA VISTO · 2: %', l; end if;
  perform public.conta_impuesto_visto_apuntar(a, pg_temp.id('c1'), 2026, '4T', 'conforme');
  l := pg_temp.leer();
  if l ->> 'respuesta' <> 'conforme' or l ->> 'respuesta_at' is null then raise exception 'PRUEBA VISTO · 2: %', l; end if;
  perform public.conta_impuesto_visto_apuntar(a, pg_temp.id('c1'), 2026, '4T', null);
  if pg_temp.leer() ->> 'respuesta' is not null then raise exception 'PRUEBA VISTO · 2: no se quita'; end if;
  perform public.conta_impuesto_visto_apuntar(a, pg_temp.id('c1'), 2026, '4T', 'no_conforme');
  -- 3
  perform pg_temp.pedir('c1', 'g1', '4T', '[{"modelo":"303","importe":120}]');
  l := pg_temp.leer();
  if l ->> 'respuesta' is not null or l -> 'cifras' -> 0 ->> 'importe' <> '120' then raise exception 'PRUEBA VISTO · 3: %', l; end if;
  -- 4
  perform pg_temp.falla('4 · la ficha de otro', $q$select pg_temp.pedir('c1', 'g2', '4T', '[]')$q$, '42501');
  perform pg_temp.falla('4 · sin permiso', $q$select pg_temp.pedir('c2', 'g1', '4T', '[]')$q$, '42501');
  perform pg_temp.falla('4 · respuesta rara', $q$select public.conta_impuesto_visto_apuntar('c01a0000-0000-4000-8000-00000000000a', pg_temp.id('c1'), 2026, '4T', 'quizá')$q$, '23514');
  perform pg_temp.falla('4 · sin mandar', $q$select public.conta_impuesto_visto_apuntar('c01a0000-0000-4000-8000-00000000000a', pg_temp.id('c1'), 2026, '1T', 'conforme')$q$, 'P0002');
  perform pg_temp.falla('4 · la tabla', $q$select count(*) from public.conta_impuesto_visto_cliente$q$, '42501');
  -- 5
  perform pg_temp.falla('5 · trimestre que no existe', $q$select pg_temp.pedir('c1', 'g1', '9T', '[]')$q$, '23514');
end $$;
select set_config('request.jwt.claims', '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
do $$ begin
  perform pg_temp.falla('4 · otra cuenta lee', $q$select pg_temp.leer()$q$, '42501');
  perform pg_temp.falla('4 · otra cuenta manda', $q$select pg_temp.pedir('c1', 'g1', '4T', '[]')$q$, '42501');
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_impuesto_visto_cliente where company_id = pg_temp.id('c1')) <> 1 then raise exception 'PRUEBA VISTO · 3: hay más de una fila'; end if;
  if (select count(*) from public.conta_crm_canal_mensaje where texto = 'Hola: te mando el resultado.') <> 2 then raise exception 'PRUEBA VISTO · 5: ha quedado un correo de más'; end if;
  raise notice 'PRUEBA VISTO · todo bien';
end $$;
rollback;
