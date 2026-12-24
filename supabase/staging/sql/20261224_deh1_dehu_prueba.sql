-- supabase/staging/sql/20261224_deh1_dehu_prueba.sql
--
-- DEH1 · La recogida de la DEHú, contra las cuentas de la siembra (A y B), en ROLLBACK. Todo inventado.
--   1 · Nace apagada: con un cliente que ha firmado y sin encender, no toca nadie. Una empleada no la enciende; la administradora, sí.
--   2 · La lista trae a todos los clientes, también al que no se le ha pedido; marcar a varios; a uno de otra cuenta, no.
--   3 · Lo pendiente entra una vez, SIN ABRIR, con su cliente, su fecha y hasta cuándo se puede abrir; otra pasada no la repite.
--   4 · Con un fallo no se toca el buzón. La que deja de estar pendiente se dice y no se cierra.
--   5 · Una persona no apunta lo que dice la DEHú ni escribe la tabla; B no ve lo de A.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA DEH1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_dehu_apuntar(uuid,uuid,jsonb,text)') is null then raise exception 'PRUEBA DEH1 · 0: falta la 2350 delante.'; end if;
end $$;

create temporary table deh1 (k text primary key, id uuid) on commit drop;
grant all on deh1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; k text; p uuid;
begin
  foreach k in array array['uno', 'dos', 'ajeno'] loop
    insert into public.party (account_id, name, tax_id, source)
      values (case k when 'ajeno' then b else a end, 'Dehú ' || k || ' SL', public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0')), 'manual') returning id into p;
    insert into public.conta_gestoria_cliente (account_id, party_id) values (case k when 'ajeno' then b else a end, p);
    insert into deh1 values (k, p);
  end loop;
end $$;

-- ── 1, 2 y 5 · Como la administradora de A ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; uno uuid := (select id from deh1 where k = 'uno'); dos uuid := (select id from deh1 where k = 'dos');
begin
  if (select count(*) from public.conta_cyn_dehu_lista(a) where party_id in (uno, dos) and estado = 'sin_pedir') <> 2 then raise exception 'PRUEBA DEH1 · 2a: la lista no trae a los dos sin pedir'; end if;
  if public.conta_cyn_dehu_marcar(a, array[uno, dos], 'pedida', current_date - 3) <> 2 then raise exception 'PRUEBA DEH1 · 2b: no marca a los dos'; end if;
  perform public.conta_cyn_dehu_marcar(a, array[uno], 'firmada', current_date - 1);
  if not exists (select 1 from public.conta_cyn_dehu_lista(a) where party_id = uno and estado = 'firmada' and pedida_el = current_date - 3 and firmada_el = current_date - 1) then
    raise exception 'PRUEBA DEH1 · 2c: la firma pierde cuándo se pidió'; end if;
  begin perform public.conta_cyn_dehu_marcar(a, array[(select id from deh1 where k = 'ajeno')], 'firmada', current_date); raise exception 'PRUEBA DEH1 · 2d: marca a uno de otra cuenta';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_dehu_marcar(a, array[uno], 'firmada', current_date + 5); raise exception 'PRUEBA DEH1 · 2e: firma con fecha futura';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_cyn_dehu_apuntar(a, uno, '[]'); raise exception 'PRUEBA DEH1 · 5a: una persona apunta lo de la DEHú';
  exception when insufficient_privilege then null; end;
  begin insert into public.conta_cyn_dehu (account_id, party_id, estado) values (a, dos, 'pedida'); raise exception 'PRUEBA DEH1 · 5b: una persona escribe la tabla';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if exists (select 1 from public.conta_cyn_dehu_toca('c01a0000-0000-4000-8000-00000000000a') where party_id = (select id from deh1 where k = 'uno')) then raise exception 'PRUEBA DEH1 · 1a: toca consultar con la recogida apagada'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$ begin
  if not public.conta_cyn_dehu_encender('c01a0000-0000-4000-8000-00000000000a', true) then raise exception 'PRUEBA DEH1 · 1b: la administradora no la enciende'; end if;
  begin perform public.conta_cyn_dehu_encender('c01b0000-0000-4000-8000-00000000000b', true); raise exception 'PRUEBA DEH1 · 1c: enciende la de otra cuenta';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 3 y 4 · Como el servidor ──
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; uno uuid := (select id from deh1 where k = 'uno'); r record;
  e constant jsonb := '[{"id": "inv1", "origen": "2", "concepto": "Requerimiento inventado", "organismo": "Oficina inventada", "raiz": "Tesorería General de la Seguridad Social", "puesta": "2026-12-21T11:20:31+01:00"},
                        {"id": "inv2", "origen": "2", "concepto": "", "organismo": "Agencia inventada", "raiz": "", "puesta": "2026-12-22T09:00:00+01:00"}]';
begin
  if (select count(*) from public.conta_cyn_dehu_toca(a) where party_id = uno) <> 1 or exists (select 1 from public.conta_cyn_dehu_toca(a) where party_id = (select id from deh1 where k = 'dos')) then
    raise exception 'PRUEBA DEH1 · 1d: tiene que tocar solo quien ha firmado'; end if;
  if public.conta_cyn_dehu_apuntar(a, uno, e) <> 2 then raise exception 'PRUEBA DEH1 · 3a: no apunta las dos'; end if;
  if public.conta_cyn_dehu_apuntar(a, uno, e) <> 0 then raise exception 'PRUEBA DEH1 · 3b: las repite'; end if;
  select * into r from public.conta_cyn_notificacion where account_id = a and origen_ref = 'dehu:2:inv1';
  if r.estado <> 'sin_abrir' or r.abierta_at is not null or r.plazo_hasta is not null or r.party_id <> uno or r.via <> 'seg_social' or r.origen <> 'agente'
     or r.abrir_hasta <> timestamptz '2026-12-31 23:59+01' then raise exception 'PRUEBA DEH1 · 3c: mal apuntada: %', to_jsonb(r); end if;
  if exists (select 1 from public.conta_cyn_dehu_toca(a) where party_id = uno) then raise exception 'PRUEBA DEH1 · 3d: vuelve a tocar el mismo día'; end if;
  perform public.conta_cyn_dehu_apuntar(a, uno, '[]', 'La DEHú no ha contestado a tiempo');
  if (select count(*) from public.conta_cyn_notificacion where account_id = a and origen_ref like 'dehu:2:inv%' and estado_origen = 'Pendiente en la DEHú') <> 2
     or not exists (select 1 from public.conta_cyn_dehu where party_id = uno and fallo is not null and correcta_at is not null) then raise exception 'PRUEBA DEH1 · 4a: un fallo toca el buzón'; end if;
  perform public.conta_cyn_dehu_apuntar(a, uno, e - 0);
  if (select estado || '|' || estado_origen from public.conta_cyn_notificacion where account_id = a and origen_ref = 'dehu:2:inv1') <> 'sin_abrir|Ya no está pendiente en la DEHú' then
    raise exception 'PRUEBA DEH1 · 4b: la que ya no está pendiente no se dice, o se cierra sola'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_cyn_dehu where account_id = 'c01a0000-0000-4000-8000-00000000000a') or exists (select 1 from public.conta_cyn_dehu_lista('c01a0000-0000-4000-8000-00000000000a')) then
    raise exception 'PRUEBA DEH1 · 5c: B ve lo de A'; end if;
end $$;
reset role;
do $$ begin raise notice 'PRUEBA DEH1: verde'; end $$;
rollback;
