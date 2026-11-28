-- supabase/staging/sql/20261128_r22e_suplidos_prueba.sql
--
-- SOLO STAGING. Prueba del R22e (20261128T2245_r22e_suplidos), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Lo que añade: public.conta_factura_suplido,
-- public.conta_factura_suplido_marcar y public.conta_factura_suplido_deshacer.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como el usuario del núcleo. Todo inventado (T11). Por
-- sus caminos, con una línea mandada de noviembre del cliente 101 (un trámite de 1.000,00 € cobrado con tarjeta):
--   1. Sin frase, con 0 €, con más que lo cobrado o en una línea que no está mandada: no.
--   2. Todo suplido (1.000,00 €): queda con su frase, quién y cuándo.
--   3. Marcarlo otra vez con una parte (400,00 €): deshace el anterior, que queda guardado; uno vivo.
--   4. «Quitar el suplido»: queda deshecho, sin borrarse; quitarlo otra vez, no.
--   5. La factura con suplido se revisa y se da por buena como cualquier otra: el visto bueno sigue igual.
--   6. Lo que ve otra cuenta: nada; y nadie escribe en la tabla sin las funciones.
--   7. La vuelta atrás (el fichero de verdad): sin la tabla ni las funciones, y la revisión y el visto bueno siguen.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R22e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_factura_suplido') is null or to_regprocedure('public.conta_factura_suplido_marcar(uuid,date,text,int,text,numeric,text)') is null
     or to_regprocedure('public.conta_factura_suplido_deshacer(uuid,date,text,int,text)') is null then
    raise exception 'PRUEBA R22e · 0: falta la 20261128T2245 delante.';
  end if;
  if to_regprocedure('public.conta_factura_revisar(uuid,date,text,int,numeric,text,text)') is null then
    raise exception 'PRUEBA R22e · 0: falta la 20261128T1925 (R22b) en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r22e (k text primary key, valor text) on commit drop;
grant all on _r22e to authenticated;

-- La línea mandada (inventada): un trámite de 1.000,00 € del cliente 101, cobrado con tarjeta.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, origen_clave)
select c.id, c.account_id, 'tpv:2026-11-05T08:37:18Z|1000.00', '2026-11', 101, 9001, '0039', '1', 'OTROS TRAMITES PRUEBA', 826.45, 1000.00, 'mandada', 'tpv:2026-11-05T08:37:18Z|1000.00'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Lo que no se acepta
do $$ begin
  begin
    perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 1000.00, '  ');
    raise exception 'PRUEBA R22e · 1: un suplido sin frase';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 0, 'Notaría');
    raise exception 'PRUEBA R22e · 1: un suplido de 0 €';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 1000.01, 'Notaría');
    raise exception 'PRUEBA R22e · 1: un suplido de más que lo cobrado';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 102, 'tpv:2026-11-05T08:37:18Z|1000.00', 100.00, 'Notaría');
    raise exception 'PRUEBA R22e · 1: un suplido en una línea de otro cliente';
  exception when sqlstate 'P0002' then null; end;
  if exists (select 1 from public.conta_factura_suplido) then raise exception 'PRUEBA R22e · 1: quedó algo apuntado'; end if;
  raise notice 'PRUEBA R22e · 1 OK: sin frase, con 0 €, con más que lo cobrado o en otra línea, no';
end $$;

-- 2 · Todo suplido
do $$ declare r jsonb; v public.conta_factura_suplido; begin
  r := public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 1000.00, '  Notaría y   registro constitución ');
  insert into _r22e values ('s1', r->>'id');
  select * into v from public.conta_factura_suplido where id = (r->>'id')::uuid;
  if v.importe <> 1000.00 or v.frase <> 'Notaría y registro constitución' or v.quien is null or v.at is null or v.deshecho_at is not null then raise exception 'PRUEBA R22e · 2: %', to_jsonb(v); end if;
  if r->>'frase' <> 'Apuntado: 1.000,00 € de suplido (sin IVA), «Notaría y registro constitución», en la factura del cliente 101.' then raise exception 'PRUEBA R22e · 2: la frase: %', r->>'frase'; end if;
  raise notice 'PRUEBA R22e · 2 OK: todo suplido, con su frase, quién y cuándo';
end $$;

-- 3 · Una parte: deshace el anterior
do $$ declare r jsonb; begin
  r := public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 400.00, 'Tasas del registro');
  insert into _r22e values ('s2', r->>'id');
  if (select count(*) from public.conta_factura_suplido where cliente = 101) <> 2
     or (select deshecho_at from public.conta_factura_suplido where id = (select valor from _r22e where k = 's1')::uuid) is null
     or (select count(*) from public.conta_factura_suplido where cliente = 101 and deshecho_at is null) <> 1
     or (select importe from public.conta_factura_suplido where cliente = 101 and deshecho_at is null) <> 400.00 then
    raise exception 'PRUEBA R22e · 3: no deshace el anterior o no lo guarda';
  end if;
  raise notice 'PRUEBA R22e · 3 OK: una parte sustituye a lo de antes, que queda guardado';
end $$;

-- 4 · Quitar el suplido
do $$ declare r jsonb; begin
  r := public.conta_factura_suplido_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00');
  if r->>'frase' <> 'Quitado el suplido de la factura del cliente 101: la línea vuelve a ir entera con IVA.' then raise exception 'PRUEBA R22e · 4: la frase: %', r->>'frase'; end if;
  if exists (select 1 from public.conta_factura_suplido where cliente = 101 and deshecho_at is null)
     or (select count(*) from public.conta_factura_suplido where cliente = 101) <> 2 then raise exception 'PRUEBA R22e · 4: no queda deshecho o se borró'; end if;
  begin
    perform public.conta_factura_suplido_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00');
    raise exception 'PRUEBA R22e · 4: quita un suplido que no hay';
  exception when sqlstate 'P0002' then null; end;
  raise notice 'PRUEBA R22e · 4 OK: quitar lo deja deshecho, sin borrarlo; dos veces, no';
end $$;

-- 5 · La factura con suplido se revisa y se da por buena como cualquier otra
do $$ declare r jsonb; begin
  perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 1000.00, 'Notaría y registro constitución');
  perform public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 1000.00, 'bien', null);
  r := public.conta_factura_revision_todo_correcto('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 1000.00, 1);
  if not exists (select 1 from public.conta_factura_visto_bueno where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and mes = date '2026-11-01' and serie = '1'
                 and sustituido_at is null and total = 1000.00 and facturas = 1 and id::text = r->>'id') then
    raise exception 'PRUEBA R22e · 5: sin el visto bueno: %', r;
  end if;
  raise notice 'PRUEBA R22e · 5 OK: con un suplido, la factura se revisa y QBO da el visto bueno igual';
end $$;

-- 6 · Otra cuenta no ve nada; nadie escribe en la tabla sin las funciones
do $$ begin
  begin
    insert into public.conta_factura_suplido (account_id, company_id, mes, cliente, serie, clave, importe, frase)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', 999, '1', 'x', 1, 'x');
    raise exception 'PRUEBA R22e · 6: se escribe sin la función';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-00000000ffff","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_factura_suplido) then raise exception 'PRUEBA R22e · 6: otra cuenta ve algo'; end if;
  begin
    perform public.conta_factura_suplido_marcar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 10.00, 'Notaría');
    raise exception 'PRUEBA R22e · 6: otra cuenta marca un suplido';
  exception when others then
    if sqlerrm like 'PRUEBA R22e%' then raise; end if;
  end;
  begin
    perform public.conta_factura_suplido_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00');
    raise exception 'PRUEBA R22e · 6: otra cuenta quita un suplido';
  exception when others then
    if sqlerrm like 'PRUEBA R22e%' then raise; end if;
  end;
  raise notice 'PRUEBA R22e · 6 OK: otra cuenta no ve, no marca ni quita; nadie escribe sin las funciones';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 7 · La vuelta atrás, el fichero de verdad
\i supabase/vuelta-atras/20261128T2245_r22e_suplidos.down.sql
do $$ begin
  if to_regclass('public.conta_factura_suplido') is not null
     or to_regprocedure('public.conta_factura_suplido_marcar(uuid,date,text,int,text,numeric,text)') is not null
     or to_regprocedure('public.conta_factura_suplido_deshacer(uuid,date,text,int,text)') is not null then
    raise exception 'PRUEBA R22e · 7: la vuelta atrás dejó algo';
  end if;
  if to_regclass('public.conta_factura_revision') is null or to_regclass('public.conta_factura_visto_bueno') is null then raise exception 'PRUEBA R22e · 7: la vuelta atrás se llevó la revisión o el visto bueno'; end if;
  raise notice 'PRUEBA R22e · 7 OK: sin la tabla ni las funciones; la revisión y el visto bueno siguen';
end $$;

rollback;
