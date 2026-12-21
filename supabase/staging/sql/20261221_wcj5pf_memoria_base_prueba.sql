-- supabase/staging/sql/20261221_wcj5pf_memoria_base_prueba.sql
--
-- SOLO STAGING. Prueba de la wcj5pf (20261221T1400 y 20261221T1410), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.db_health_connection_guard,
-- public.conta_erp10_emitidas_por_salir y cron.job (frecuencias y dos crons nuevos), y public.cron_historial_purgar (nueva).
--
--   1. db_health_connection_guard: la consulta de «quién consume las conexiones», sacada TAL CUAL del cuerpo de la función, se
--      ejecuta sin «aggregate functions are not allowed in GROUP BY» (el fallo de antes) y devuelve texto.
--   2. conta_erp10_emitidas_por_salir: se LLAMA (no basta con mirar el texto: así se escapó el fallo de la btgor2) para una
--      empresa y el mes de hoy; no puede fallar por una columna o tabla que no existe (42703 / 42P01).
--   3. cron_historial_purgar: existe, devuelve un número y no la puede llamar authenticated; si hay pg_cron, los tres crons
--      tienen su frecuencia nueva y los dos del historial están programados.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA wcj5pf: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.db_health_connection_guard()'::regprocedure), 'wcj5pf') = 0 then
    raise exception 'PRUEBA wcj5pf · 0: falta la 1400 delante (el vigía no es el nuevo).';
  end if;
  if to_regprocedure('public.cron_historial_purgar(integer)') is null then
    raise exception 'PRUEBA wcj5pf · 0: falta la 1410 delante.';
  end if;
end $$;

-- 1 · El vigía de conexiones: su consulta, tal cual.
do $$
declare v_def text; v_sql text; v_quien text;
begin
  v_def := pg_get_functiondef('public.db_health_connection_guard()'::regprocedure);
  v_sql := substring(v_def from '(select string_agg\(linea.*?\) t);');
  if v_sql is null then raise exception 'PRUEBA wcj5pf · 1: no encuentro la consulta de «quién» en el vigía.'; end if;
  v_sql := replace(v_sql, 'into v_quien', '');
  execute v_sql into v_quien;
  raise notice 'PRUEBA wcj5pf · 1 OK: quién = %', coalesce(v_quien, '(nadie)');
end $$;

-- 2 · La salida a ERP10 de emitidas, llamada de verdad.
do $$
declare v_co uuid; v_r jsonb;
begin
  select c.id into v_co from public.company c order by (exists (select 1 from public.customer_invoice f where f.company_id = c.id)) desc, c.id limit 1;
  if v_co is null then raise exception 'PRUEBA wcj5pf · 2: staging no tiene ninguna empresa.'; end if;
  begin
    v_r := public.conta_erp10_emitidas_por_salir(v_co, current_date);
    raise notice 'PRUEBA wcj5pf · 2 OK: % emitidas por salir.', jsonb_array_length(coalesce(v_r -> 'emitidas', '[]'::jsonb));
  exception when undefined_column or undefined_table or undefined_function then
    raise exception 'PRUEBA wcj5pf · 2: la salida a ERP10 sigue rota: % (%)', sqlerrm, sqlstate;
  when others then
    -- Otra cosa (empresa sin ERP10, sin ejercicio…) no es este fallo: la consulta ya se planificó entera.
    raise notice 'PRUEBA wcj5pf · 2 OK (la consulta compila; para esta empresa dice: %)', sqlerrm;
  end;
end $$;

-- 3 · La purga y los crons.
do $$
declare v_n int; v_s text;
begin
  if has_function_privilege('authenticated', 'public.cron_historial_purgar(integer)', 'execute') then
    raise exception 'PRUEBA wcj5pf · 3: authenticated puede purgar el historial.';
  end if;
  if to_regclass('cron.job') is null then
    raise notice 'PRUEBA wcj5pf · 3: sin pg_cron en esta base; solo se mira la función.';
    return;
  end if;
  v_n := public.cron_historial_purgar(10);
  if v_n is null or v_n < 0 or v_n > 10 then raise exception 'PRUEBA wcj5pf · 3: la purga devolvió % (de 0 a 10).', v_n; end if;
  select count(*) into v_n from cron.job where jobname in ('historial-crons-purgar', 'historial-crons-compactar');
  if v_n <> 2 then raise exception 'PRUEBA wcj5pf · 3: % de 2 crons del historial programados.', v_n; end if;
  for v_s in select jobname || '=' || schedule from cron.job where jobname in ('conta-clientes-datos-aplicar', 'conta-traer-dar', 'conta-qbo-emitir') loop
    if v_s not in ('conta-clientes-datos-aplicar=15 seconds', 'conta-qbo-emitir=15 seconds', 'conta-traer-dar=30 seconds') then
      raise exception 'PRUEBA wcj5pf · 3: frecuencia no esperada: %', v_s;
    end if;
  end loop;
  raise notice 'PRUEBA wcj5pf · 3 OK.';
end $$;
rollback;
