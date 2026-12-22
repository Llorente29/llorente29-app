-- supabase/staging/sql/20261219_gc1_lista_sin_ficha_prueba.sql
--
-- SOLO STAGING. Prueba del GC1 (20261219T2200, rama claude/project-thread-lgso6r). Todo en una transacción con ROLLBACK.
-- Gestoría de ejemplo, datos inventados (T11). Comprueba que un cliente con cobro por GoCardless en una empresa y SIN ficha del
-- CRM sale en conta_lista_clientes (sin situación, con su forma de cobro y su cliente de GoCardless), una sola vez, y que los
-- demás clientes salen igual que antes (mismo número de filas).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA GC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('GC1 (19/12/2026)' in pg_get_functiondef('public.conta_lista_clientes(uuid)'::regprocedure)) = 0 then
    raise exception 'PRUEBA GC1 · 0: falta la 20261219T2200 delante.'; end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  pid uuid; antes int; despues int; n int; r record;
begin
  select count(*) into antes from public.conta_lista_clientes(a);
  insert into public.party (account_id, name) values (a, 'CLIENTE INVENTADO GC1 SIN FICHA SL') returning id into pid;
  insert into public.conta_cobro_cliente (account_id, company_id, party_id, forma_cobro, gc_cliente_id)
  values (a, emp, pid, 'gocardless', 'CU0000GC1PRUEBA');
  select count(*) into despues from public.conta_lista_clientes(a);
  if despues <> antes + 1 then raise exception 'PRUEBA GC1 · 1: la lista tenía % filas y ahora % (esperaba una más).', antes, despues; end if;
  select count(*) into n from public.conta_lista_clientes(a) l where l.cliente_id = pid;
  if n <> 1 then raise exception 'PRUEBA GC1 · 2: el cliente sin ficha sale % veces (esperaba 1).', n; end if;
  select * into r from public.conta_lista_clientes(a) l where l.cliente_id = pid;
  if r.empresa_id is distinct from emp or r.situacion is not null or r.forma_de_cobro is distinct from 'gocardless'
     or r.cliente_en_gocardless is distinct from 'CU0000GC1PRUEBA' or r.cliente is distinct from 'CLIENTE INVENTADO GC1 SIN FICHA SL' then
    raise exception 'PRUEBA GC1 · 3: fila mal formada: %', to_jsonb(r);
  end if;
  -- Con ficha del CRM, vuelve a salir una sola vez (por la ficha), no dos.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gestoria_cliente' and column_name = 'situacion') then
    begin
      execute 'insert into public.conta_gestoria_cliente (account_id, party_id, situacion) values ($1, $2, ''activo'')' using a, pid;
      select count(*) into n from public.conta_lista_clientes(a) l where l.cliente_id = pid;
      if n <> 1 then raise exception 'PRUEBA GC1 · 4: con ficha del CRM sale % veces (esperaba 1).', n; end if;
    exception when not_null_violation or foreign_key_violation or check_violation then
      raise notice 'PRUEBA GC1 · 4 saltada: conta_gestoria_cliente pide más columnas (%).', sqlerrm;
    end;
  end if;
  raise notice 'PRUEBA GC1: comprobaciones de la 2200 en verde';
end $$;

-- La vuelta atrás, sobre los mismos datos: la lista vuelve a dejar fuera al cliente sin ficha.
\i supabase/vuelta-atras/20261219T2200_lgso6r_gc1_cobrar_lo_que_cobra_gc.down.sql
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; n int;
begin
  if position('GC1 (19/12/2026)' in pg_get_functiondef('public.conta_lista_clientes(uuid)'::regprocedure)) > 0 then
    raise exception 'PRUEBA GC1 · 5: la vuelta atrás no ha devuelto conta_lista_clientes.'; end if;
  select count(*) into n from public.conta_lista_clientes(a) l where l.cliente = 'CLIENTE INVENTADO GC1 SIN FICHA SL' and l.situacion is null;
  if n <> 0 then raise exception 'PRUEBA GC1 · 5: tras la vuelta atrás el cliente sin ficha sigue saliendo (% filas).', n; end if;
  raise notice 'PRUEBA GC1: vuelta atrás en verde';
end $$;
rollback;
