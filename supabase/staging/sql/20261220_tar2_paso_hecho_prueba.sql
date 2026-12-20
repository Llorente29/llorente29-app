-- supabase/staging/sql/20261220_tar2_paso_hecho_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261220T0130 (TAR2). Todo en una transacción con ROLLBACK:
--   1. marcar un paso hecho deja una línea de sistema con su número y datos.punto_id;
--   2. volver a abrirlo deja otra línea;
--   3. tocar otra columna del paso no deja línea.
begin;
do $$
declare v_cuenta uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_t uuid; v_p1 uuid; v_p2 uuid; n int; v_txt text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TAR2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  insert into public.conta_crm_tarea (account_id, titulo) values (v_cuenta, 'Prueba TAR2') returning id into v_t;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, texto, orden) values (v_cuenta, v_t, 'Fase A', 'primero', 1) returning id into v_p1;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, texto, orden) values (v_cuenta, v_t, 'Fase B', 'segundo', 2) returning id into v_p2;
  select count(*) into n from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = v_t and datos ->> 'accion' = 'paso';
  if n <> 0 then raise exception 'PRUEBA TAR2: crear pasos no debe dejar línea.'; end if;
  update public.conta_crm_tarea_punto set hecho_at = now() where id = v_p2;
  select texto into v_txt from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = v_t and datos ->> 'accion' = 'paso' and datos ->> 'punto_id' = v_p2::text;
  if v_txt is null or v_txt not like '%marcó hecho el paso 2: segundo' then raise exception 'PRUEBA TAR2 · 1: línea mala: %', v_txt; end if;
  update public.conta_crm_tarea_punto set hecho_at = null where id = v_p2;
  select count(*) into n from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = v_t and datos ->> 'accion' = 'paso' and (datos ->> 'hecho')::boolean = false;
  if n <> 1 then raise exception 'PRUEBA TAR2 · 2: falta la línea de volver a abrir.'; end if;
  update public.conta_crm_tarea_punto set texto = 'segundo bis' where id = v_p2;
  select count(*) into n from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = v_t and datos ->> 'accion' = 'paso';
  if n <> 2 then raise exception 'PRUEBA TAR2 · 3: tocar el texto dejó línea.'; end if;
  raise notice 'PRUEBA TAR2: bien.';
end $$;
rollback;
