-- supabase/staging/sql/20261226_lgc1_lectura_gocardless_una_vez_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T0700 (LGC1, «Revisada al decidir» una vez por lectura de GoCardless). Todo en una transacción con ROLLBACK.
-- sin usuario: la lectura guarda con la clave de servicio y los disparadores son internos; se ejecuta como postgres.
--   1. La lectura guarda las cuatro fichas sin cambiar nada: quedan revisadas las MISMAS facturas que con el disparador de antes (con la vuelta atrás puesta).
--   2. El disparador por ficha no salta para lo que la lectura no cambia, y sí si cambia el enlace o si guarda una persona.
--   3. La vuelta atrás deja el disparador como estaba y quita la función nueva.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA LGC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_factura_revision_lectura_gc_tg()') is null then raise exception 'PRUEBA LGC1 · 0: falta la 20261226T0700 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _lgc1 (k text primary key, v text) on commit drop;
grant all on _lgc1 to authenticated;

-- Preparar (como postgres) ---------------------------------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid; v_mes text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  n int;
begin
  insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_acc, 'Prueba LGC1, S.L.', 'Prueba LGC1', 'B00000231') returning id into v_e;
  insert into _lgc1 values ('empresa', v_e::text), ('mes', v_mes);
  for n in 3001..3004 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente LGC1 ' || n, 'B0231' || n) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente LGC1 ' || n || ', S.L.', 'Calle Inventada ' || n, '28000', 'Madrid');
    insert into _lgc1 values ('party' || n, v_p::text);
    continue when n = 3004;
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (v_e, 'CLLGC1-' || n, v_acc, 'Cliente GoCardless ' || n);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, cuenta_final, cuenta_pais) values (v_e, 'MDLGC1-' || n, v_acc, 'CLLGC1-' || n, 'active', lpad((n - 3000)::text, 4, '0'), 'ES');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado)
    values (v_e, 'SBLGC1-' || n, v_acc, 'CLLGC1-' || n, 'MDLGC1-' || n, 'CONTASIMPLE SOFTWARE', case when n = 3001 then 157.30 else 36.30 end, 'active');
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
    values (v_e, 'PMLGC1-' || n, v_acc, 'MDLGC1-' || n, 'SBLGC1-' || n, 'paid_out', (v_mes || '-01')::date, case when n = 3001 then 157.30 else 36.30 end);
  end loop;
  -- Las fichas (sin disparar nada aún): 3001 atada al código en el mes; 3002 y 3003, sin decisión.
  alter table public.conta_cobro_cliente disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
  select v_e, (select v::uuid from _lgc1 where k = 'party' || g.c), v_acc, g.c, case when g.c < 3004 then 'CLLGC1-' || g.c end from generate_series(3001, 3004) g(c);
  alter table public.conta_cobro_cliente enable trigger conta_r23r_revisada_al_decidir;
  alter table public.conta_cegid_atado disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, como, quien, at)
  values (v_e, v_acc, (select v::uuid from _lgc1 where k = 'party3001'), 3001, 'a_mano', 'Persona de Prueba', now() - interval '1 minute');
  alter table public.conta_cegid_atado enable trigger conta_r23r_revisada_al_decidir;
  -- El cobro del banco de la 3004, en dos líneas mandadas: la serie 1 y la de Contasimple, en la serie 3 (como la 3/54).
  alter table public.conta_cegid_incidencia disable trigger conta_r23r_revisada_al_decidir;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, parte, origen_clave, mandada_at, mandada_por) values
    (v_e, v_acc, 'mov:00000000-0000-4000-8000-0000000026a4', v_mes, 3004, '00001', '1', 'Gestoría mensual', 100, 121, 'mandada', 'decision', 'mov:00000000-0000-4000-8000-0000000026a4', now(), 'prueba-lgc1@example.invalid'),
    (v_e, v_acc, 'mov:00000000-0000-4000-8000-0000000026a4:l3', v_mes, 3004, '0016', '3', 'Contasimple', 20, 24.2, 'mandada', 'decision', 'mov:00000000-0000-4000-8000-0000000026a4', now(), 'prueba-lgc1@example.invalid');
  alter table public.conta_cegid_incidencia enable trigger conta_r23r_revisada_al_decidir;
end $$;

-- Lo que hace la lectura: guardar de una vez todas las fichas atadas, igual que estaban (upsert por company_id, party_id).
create function pg_temp.lectura() returns void language sql as $$
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id, gc_casado_por, updated_at, updated_by_name)
  select c.company_id, c.party_id, c.account_id, c.gc_cliente_id, c.gc_casado_por, clock_timestamp(), 'GoCardless' from public.conta_cobro_cliente c
   where c.company_id = (select v::uuid from _lgc1 where k = 'empresa')
  on conflict (company_id, party_id) do update set account_id = excluded.account_id, gc_cliente_id = excluded.gc_cliente_id,
    gc_casado_por = excluded.gc_casado_por, updated_at = excluded.updated_at, updated_by_name = excluded.updated_by_name;
$$;
create function pg_temp.revisadas() returns text language sql as $$
  select coalesce(string_agg(r.serie || '/' || r.cliente || ' ' || r.mes || ' ' || r.total || ' ' || r.por_decision, ' | ' order by r.serie, r.cliente, r.mes), 'ninguna')
    from public.conta_factura_revision r where r.company_id = (select v::uuid from _lgc1 where k = 'empresa') and r.sustituido_at is null;
$$;

-- 1 · Las mismas facturas que antes ------------------------------------------------------------------------------------------
savepoint antes;
\i supabase/vuelta-atras/20261226T0700_x0jylo_lgc1_lectura_gocardless_una_vez.down.sql
select pg_temp.lectura();
select pg_temp.revisadas() as lgc1_antes \gset
rollback to savepoint antes;
select set_config('lgc1.antes', :'lgc1_antes', true);
do $$
declare v_antes text := current_setting('lgc1.antes'); v_ahora text;
begin
  if v_antes not like '%3/3001 %' then raise exception 'PRUEBA LGC1 · 1: con lo de antes la 3001 no quedaba revisada: la prueba no prueba nada (%).', v_antes; end if;
  if pg_temp.revisadas() <> 'ninguna' then raise exception 'PRUEBA LGC1 · 1: ya había revisiones antes de la lectura (%).', pg_temp.revisadas(); end if;
  -- Otra cosa de una ficha que ya firmó la lectura (el medio del trabajo extra) no es la lectura: no revisa nada, como antes.
  update public.conta_cobro_cliente set updated_by_name = 'GoCardless' where company_id = (select v::uuid from _lgc1 where k = 'empresa');
  update public.conta_cobro_cliente set medio_extra = medio_extra where company_id = (select v::uuid from _lgc1 where k = 'empresa');
  if pg_temp.revisadas() <> 'ninguna' then raise exception 'PRUEBA LGC1 · 1: cambiar otra cosa de la ficha deja facturas revisadas (%).', pg_temp.revisadas(); end if;
  perform pg_temp.lectura();
  v_ahora := pg_temp.revisadas();
  if v_ahora <> v_antes then raise exception 'PRUEBA LGC1 · 1: no son las mismas. Antes: %. Ahora: %.', v_antes, v_ahora; end if;
  raise notice 'PRUEBA LGC1 · 1: la lectura deja revisadas las mismas que antes: %.', v_ahora;
end $$;

-- 2 · Cuándo salta el disparador por ficha -------------------------------------------------------------------------------------
create temp table _lgc1_salta (codigo int) on commit drop;
create function pg_temp.apunta() returns trigger language plpgsql as $$ begin insert into _lgc1_salta values (new.codigo_cliente); return null; end $$;
do $$
declare e uuid := (select v::uuid from _lgc1 where k = 'empresa'); v_def text; n int;
begin
  -- La misma condición del disparador de verdad, leída de la base, sobre uno que solo apunta.
  select pg_get_triggerdef(oid) into v_def from pg_trigger where tgrelid = 'public.conta_cobro_cliente'::regclass and tgname = 'conta_r23r_revisada_al_decidir';
  v_def := replace(replace(v_def, 'TRIGGER conta_r23r_revisada_al_decidir', 'TRIGGER zz_lgc1_apunta'), '_conta_factura_revision_decision_tg()', 'pg_temp.apunta()');
  v_def := replace(v_def, 'public.pg_temp.', 'pg_temp.');
  execute v_def;
  perform pg_temp.lectura();
  select count(*) into n from _lgc1_salta;
  if n <> 0 then raise exception 'PRUEBA LGC1 · 2: la lectura sin cambios hace saltar el disparador de % fichas.', n; end if;
  update public.conta_cobro_cliente set gc_cliente_id = null, updated_by_name = 'GoCardless' where company_id = e and codigo_cliente = 3003;
  if (select array_agg(codigo) from _lgc1_salta) is distinct from array[3003] then raise exception 'PRUEBA LGC1 · 2: la lectura cambia el enlace de la 3003 y el disparador no salta una vez.'; end if;
  update public.conta_cobro_cliente set gc_casado_por = 'persona', updated_by_name = 'Persona de Prueba' where company_id = e and codigo_cliente = 3002;
  if (select count(*) from _lgc1_salta where codigo = 3002) <> 1 then raise exception 'PRUEBA LGC1 · 2: una persona guarda la 3002 y el disparador no salta.'; end if;
  if pg_temp.revisadas() not like '%3/3002 %unir su GoCardless a la ficha%' then raise exception 'PRUEBA LGC1 · 2: la 3002, unida por una persona, no queda revisada (%).', pg_temp.revisadas(); end if;
  raise notice 'PRUEBA LGC1 · 2: por ficha solo salta si la lectura cambia algo o si guarda una persona, y entonces revisa como antes.';
end $$;
drop trigger zz_lgc1_apunta on public.conta_cobro_cliente;

-- 3 · La vuelta atrás --------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T0700_x0jylo_lgc1_lectura_gocardless_una_vez.down.sql
do $$ begin
  if to_regprocedure('public._conta_factura_revision_lectura_gc_tg()') is not null
     or (select count(*) from pg_trigger where tgrelid = 'public.conta_cobro_cliente'::regclass and tgname in ('conta_r23r_revisada_al_decidir', 'conta_lgc1_revisada_lectura')) <> 1
     or exists (select 1 from pg_trigger where tgrelid = 'public.conta_cobro_cliente'::regclass and tgname = 'conta_r23r_revisada_al_decidir' and tgqual is not null) then
    raise exception 'PRUEBA LGC1 · 3: la vuelta atrás no deja el disparador como estaba.';
  end if;
  raise notice 'PRUEBA LGC1 · 3: la vuelta atrás, bien.';
end $$;
rollback;
