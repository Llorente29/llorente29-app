-- scripts/crm/carga-local.sql
--
-- CRM01 · Prueba de carga del núcleo del CRM, SOLO EN LA BASE LOCAL del W09 (scripts/staging/base-local.sh) con la
-- 1830 y la 1832 aplicadas. Nunca en staging ni en producción: mete 50.000 fichas (en una transacción con ROLLBACK).
--
--   psql -X -d staging_local -f scripts/crm/carga-local.sql
--
-- En la cuenta A de la semilla C01, con fichas inventadas (T11): 5.000 en el embudo de ventas de la plantilla de
-- asesoría y 45.000 en un segundo embudo, con 1 actividad cada una. Mide, como el usuario a7 (empleado, con RLS) y
-- como a1 (administrador), 10 veces cada consulta (convirtiendo cada fila a JSON, como la respuesta de la API), y para
-- si la más lenta pasa del objetivo del diseño:
--   · abrir el embudo de 5.000 tarjetas: menos de 1 s;
--   · buscar (⌘K) por un trozo de nombre, teléfono o correo: menos de 200 ms.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'CARGA CRM: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
select public.conta_crm_crear_embudo('c01a0000-0000-4000-8000-00000000000a', 'prospecto', 'otro', 'Otro embudo',
  '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos"}, {"clave": "tres", "nombre": "Tres"}]');
insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, importe, responsable_id, datos)
select 'c01a0000-0000-4000-8000-00000000000a', e.objeto_id, e.id, s.id,
       'Prospecto Inventado ' || n, '6' || lpad(n::text, 8, '0'), 'prospecto' || n || '@ejemplo.test', (n % 500) + 0.5,
       case n % 3 when 0 then 'c01a0000-0000-4000-8000-0000000000a7'::uuid when 1 then 'c01a0000-0000-4000-8000-0000000000a1'::uuid end,
       jsonb_build_object('servicio', (array['alta_autonomo', 'renta', 'certificado', 'asesoria_online'])[1 + n % 4])
  from generate_series(1, 50000) n
  join public.conta_crm_embudo e on e.account_id = 'c01a0000-0000-4000-8000-00000000000a'
                                 and e.clave = case when n <= 5000 then 'ventas' else 'otro' end
  join lateral (select p.id from public.conta_crm_paso p where p.embudo_id = e.id order by p.orden offset (n % 3) limit 1) s on true;
insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
select account_id, id, 'nota', '{"texto": "Nota inventada"}', 'importacion' from public.conta_crm_registro
 where account_id = 'c01a0000-0000-4000-8000-00000000000a';
analyze public.conta_crm_registro;
analyze public.conta_crm_actividad;
create temp table _medida (quien text, que text, ms numeric, filas int) on commit drop;
grant all on _medida to authenticated;

set local role authenticated;
do $$
declare
  u record;
  i int;
  t0 timestamptz;
  n int;
  v_embudo uuid;
begin
  for u in select * from (values ('a1 administrador', 'c01a0000-0000-4000-8000-0000000000a1'), ('a7 empleado', 'c01a0000-0000-4000-8000-0000000000a7')) x(quien, id) loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true);
    v_embudo := (select e.id from public.conta_crm_embudo e where e.account_id = 'c01a0000-0000-4000-8000-00000000000a' and e.clave = 'ventas');
    for i in 1..10 loop
      t0 := clock_timestamp();
      select coalesce(jsonb_array_length(jsonb_agg(to_jsonb(x))), 0) into n from (
        select g.id, g.titulo, g.paso_id, g.responsable_id, g.importe, g.ultima_actividad_at, g.datos ->> 'servicio'
          from public.conta_crm_registro g
         where g.account_id = 'c01a0000-0000-4000-8000-00000000000a' and g.embudo_id = v_embudo and g.archivado_at is null
         order by g.paso_id, g.paso_desde desc) x;
      insert into _medida values (u.quien, 'embudo de 5.000', extract(epoch from clock_timestamp() - t0) * 1000, n);
      t0 := clock_timestamp();
      select coalesce(jsonb_array_length(jsonb_agg(to_jsonb(x))), 0) into n from (
        select g.id, g.titulo from public.conta_crm_registro g
         where g.account_id = 'c01a0000-0000-4000-8000-00000000000a' and g.archivado_at is null
           and g.busca like '%' || lower(public.unaccent('inventado 4' || i || '21')) || '%'
         order by g.ultima_actividad_at desc limit 20) x;
      insert into _medida values (u.quien, 'buscar', extract(epoch from clock_timestamp() - t0) * 1000, n);
      t0 := clock_timestamp();
      select coalesce(jsonb_array_length(jsonb_agg(to_jsonb(x))), 0) into n from (
        select g.id from public.conta_crm_registro g
         where g.account_id = 'c01a0000-0000-4000-8000-00000000000a' and g.archivado_at is null
           and g.busca like '%' || '6000' || i || '12' || '%'
         order by g.ultima_actividad_at desc limit 20) x;
      insert into _medida values (u.quien, 'buscar teléfono', extract(epoch from clock_timestamp() - t0) * 1000, n);
    end loop;
  end loop;
end $$;
reset role;
select quien, que, round(max(ms), 1) as peor_ms, round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as mediana_ms,
       max(filas) as filas
  from _medida group by 1, 2 order by 1, 2;
do $$ begin
  if exists (select 1 from _medida where que = 'embudo de 5.000' and ms >= 1000) then raise exception 'CARGA CRM: el embudo pasa de 1 s.'; end if;
  if exists (select 1 from _medida where que like 'buscar%' and ms >= 200) then raise exception 'CARGA CRM: buscar pasa de 200 ms.'; end if;
end $$;
select 'CARGA CRM: en verde' as resultado;
rollback;
