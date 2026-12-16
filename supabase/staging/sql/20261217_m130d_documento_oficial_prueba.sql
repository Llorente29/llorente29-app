-- supabase/staging/sql/20261217_m130d_documento_oficial_prueba.sql
--
-- SOLO STAGING. Prueba del M130d (20261217T1110_m130d_documento_oficial), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo: public.conta_modelo_documento_guardar(uuid,text,integer,integer,text,text,text,integer)
-- y las columnas documento_* de public.conta_modelo_fraccionado.
--
-- En la gestoría de la cuenta del núcleo (semilla K02), como su usuario. El modelo y el fichero son inventados, dentro de la transacción (T11):
--   1. Un 130 presentado, sin PDF: lo guarda (ruta, nombre, huella, quién y cuándo).
--   2. Lo mismo otra vez: «ya estaba». Otro PDF distinto: lo sustituye.
--   3. Lo que no se puede: uno sin presentar; una ruta de otra cuenta; un fichero no subido; un tamaño que no es.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA M130d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_modelo_documento_guardar(uuid,text,integer,integer,text,text,text,integer)') is null then raise exception 'PRUEBA M130d · 0: falta la 1110 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA M130d · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;

create temp table _m130d as select c.account_id as cuenta, c.id as empresa from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
grant select on _m130d to authenticated;
insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, presentado_en, justificante, csv)
  select cuenta, empresa, '130', 2026, 3, 'presentado', 'erp10', '{"19": 0}'::jsonb, date '2026-10-09', now() - interval '1 hour', '1300000000001', 'AAAABBBBCCCCDDDD' from _m130d
  union all
  select cuenta, empresa, '130', 2026, 2, 'borrador', 'sumied', null, null, null, null, null from _m130d;
insert into storage.objects (bucket_id, name, metadata)
  select 'conta-documentos', cuenta || '/modelos/' || empresa || '/130-2026-3-' || h || '.pdf', jsonb_build_object('size', 100, 'mimetype', 'application/pdf')
    from _m130d, (values (repeat('a', 64)), (repeat('b', 64))) v(h);

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare m record; r jsonb; ha text := repeat('a', 64); hb text := repeat('b', 64); ruta text; f text;
begin
  select * into m from _m130d;
  ruta := m.cuenta || '/modelos/' || m.empresa || '/130-2026-3-';
  r := public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, ruta || ha || '.pdf', 'justificante.pdf', ha, 100);
  if (r->>'ya_estaba')::boolean then raise exception 'PRUEBA M130d · 1: no debía estar ya'; end if;
  if not exists (select 1 from public.conta_modelo_fraccionado where company_id = m.empresa and trimestre = 3 and documento_ruta = ruta || ha || '.pdf'
                   and documento_sha256 = ha and documento_bytes = 100 and documento_subido_en is not null and documento_subido_por_nombre is not null) then
    raise exception 'PRUEBA M130d · 1: no ha guardado ruta, huella, tamaño y quién';
  end if;
  raise notice 'PRUEBA M130d · 1: el 130 presentado guarda su PDF: %', r->>'texto';
  r := public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, ruta || ha || '.pdf', 'justificante.pdf', ha, 100);
  if not (r->>'ya_estaba')::boolean then raise exception 'PRUEBA M130d · 2: el mismo PDF debía decir «ya estaba»'; end if;
  r := public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, ruta || hb || '.pdf', 'otro.pdf', hb, 100);
  if (r->>'ya_estaba')::boolean or (select documento_sha256 from public.conta_modelo_fraccionado where company_id = m.empresa and trimestre = 3) <> hb then
    raise exception 'PRUEBA M130d · 2: otro PDF debía sustituir al anterior';
  end if;
  raise notice 'PRUEBA M130d · 2: lo mismo, «ya estaba»; otro PDF, lo sustituye.';

  begin perform public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 2, ruta || ha || '.pdf', 'j.pdf', ha, 100); raise exception 'PRUEBA M130d · 3: aceptó uno sin presentar';
  exception when sqlstate '23514' then null; end;
  begin perform public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, '00000000-0000-0000-0000-000000000099/modelos/x/130-2026-3-' || ha || '.pdf', 'j.pdf', ha, 100); raise exception 'PRUEBA M130d · 3: aceptó una ruta ajena';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, ruta || repeat('c', 64) || '.pdf', 'j.pdf', repeat('c', 64), 100); raise exception 'PRUEBA M130d · 3: aceptó un fichero no subido';
  exception when sqlstate 'P0002' then null; end;
  begin perform public.conta_modelo_documento_guardar(m.empresa, '130', 2026, 3, ruta || ha || '.pdf', 'j.pdf', ha, 7); raise exception 'PRUEBA M130d · 3: aceptó un tamaño que no es';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA M130d · 3: sin presentar, ruta ajena, no subido y tamaño distinto: lo rechaza.';
end $$;

rollback;
