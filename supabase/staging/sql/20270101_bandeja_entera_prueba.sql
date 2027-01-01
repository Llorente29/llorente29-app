-- supabase/staging/sql/20270101_bandeja_entera_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de 20270101T1930_4qjybg_bandeja_entera, que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia: public.conta_crm_canal_bandeja y la nueva
-- public.conta_crm_canal_bandeja_entera.
--
-- Por sus caminos, con la semilla C01 (a1 en la cuenta A, b1 en la cuenta B):
--   1. Con 1.005 conversaciones, la bandeja y la entera devuelven todas, la más vieja incluida y en el mismo orden.
--   2. Las etiquetas salen igual: ordenadas y sin repetir donde las hay, y vacías donde no.
--   3. b1 no ve nada de A. anon no puede llamar a la entera.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BANDEJA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, creado_at, ultima_entrada_at)
select 'c01a0000-0000-4000-8000-00000000000a', 'correo', 'prueba-bandeja-' || i || '@example.com', 'Cliente Inventado ' || i,
       'sin_contestar', now() - make_interval(mins => i), now() - make_interval(mins => i)
  from generate_series(1, 1005) i;
insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, estado, momento_at, etiquetas)
select c.account_id, c.id, 'entrada', 'Hola, prueba de la bandeja', 'recibido', c.ultima_entrada_at,
       case c.contacto when 'prueba-bandeja-1005@example.com' then array['b', 'a'] else '{}'::text[] end
  from public.conta_crm_canal_conversacion c where c.contacto like 'prueba-bandeja-%';
insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, estado, momento_at, etiquetas)
select c.account_id, c.id, 'entrada', 'Otra, prueba de la bandeja', 'recibido', c.ultima_entrada_at - interval '1 second', array['a']
  from public.conta_crm_canal_conversacion c where c.contacto = 'prueba-bandeja-1005@example.com';

set local role authenticated;
set local request.jwt.claims = '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$
declare j jsonb; v jsonb; n integer; a uuid[]; b uuid[];
begin
  j := public.conta_crm_canal_bandeja_entera('c01a0000-0000-4000-8000-00000000000a');
  select count(*) into n from jsonb_array_elements(j) e where e->>'contacto' like 'prueba-bandeja-%';
  if n <> 1005 then raise exception 'PRUEBA BANDEJA · 1: la entera trae % de 1005.', n; end if;
  select array_agg(f.id order by f.ordinality) into a from public.conta_crm_canal_bandeja('c01a0000-0000-4000-8000-00000000000a') with ordinality f;
  select array_agg((e.v->>'id')::uuid order by e.i) into b from jsonb_array_elements(j) with ordinality e(v, i);
  if a is distinct from b then raise exception 'PRUEBA BANDEJA · 1: la entera y la bandeja no van igual.'; end if;
  select e into v from jsonb_array_elements(j) e where e->>'contacto' = 'prueba-bandeja-1005@example.com';
  if v->'etiquetas' <> '["a","b"]'::jsonb or (v->>'mensajes')::int <> 2 or v->>'ultimo_texto' <> 'Hola, prueba de la bandeja' then
    raise exception 'PRUEBA BANDEJA · 2: la más vieja llega mal: %', v; end if;
  select e into v from jsonb_array_elements(j) e where e->>'contacto' = 'prueba-bandeja-1@example.com';
  if v->'etiquetas' <> '[]'::jsonb then raise exception 'PRUEBA BANDEJA · 2: etiquetas donde no hay: %', v->'etiquetas'; end if;
end $$;

set local request.jwt.claims = '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}';
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.conta_crm_canal_bandeja_entera('c01a0000-0000-4000-8000-00000000000a')) e
              where e->>'contacto' like 'prueba-bandeja-%') then
    raise exception 'PRUEBA BANDEJA · 3: b1 ve la bandeja de A.'; end if;
end $$;

reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_canal_bandeja_entera(uuid)', 'execute') then
    raise exception 'PRUEBA BANDEJA · 3: anon puede llamar a la entera.'; end if;
end $$;

-- 4 · La vuelta atrás, sobre estos datos: la bandeja vuelve a cortar en 1.000 y la entera desaparece.
\i supabase/vuelta-atras/20270101T1930_4qjybg_bandeja_entera.down.sql
do $$
declare n integer;
begin
  select count(*) into n from public.conta_crm_canal_bandeja('c01a0000-0000-4000-8000-00000000000a');
  if n <> 1000 or to_regprocedure('public.conta_crm_canal_bandeja_entera(uuid)') is not null then
    raise exception 'PRUEBA BANDEJA · 4: la vuelta atrás deja % filas.', n; end if;
end $$;

do $$ begin raise notice 'PRUEBA BANDEJA: en verde.'; end $$;
rollback;
