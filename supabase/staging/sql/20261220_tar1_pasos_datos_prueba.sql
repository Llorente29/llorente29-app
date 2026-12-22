-- supabase/staging/sql/20261220_tar1_pasos_datos_prueba.sql
--
-- SOLO STAGING. Prueba de la 0030/0040 (TAR1). Todo en una transacción con ROLLBACK:
--   1. las cinco columnas existen y a_clientes es false por defecto;
--   2. el CHECK rechaza una ruta que no empieza por «/» y acepta una que sí;
--   3. la 0040 no toca una tarea que no es una de las dos guías (con «Dónde:» en el texto, sigue igual).
begin;
do $$
declare v_cuenta uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_t uuid; v_p uuid; v_txt text; v_ac boolean;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TAR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_tarea_punto'
        and column_name in ('donde_texto', 'donde_ruta', 'rojo_si', 'quien_texto', 'a_clientes')) <> 5 then raise exception 'PRUEBA TAR1 · 1: faltan columnas.'; end if;
  insert into public.conta_crm_tarea (account_id, titulo) values (v_cuenta, 'Prueba TAR1') returning id into v_t;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto, orden) values (v_cuenta, v_t, '1 · algo. Dónde: aquí. Quién: yo.', 1) returning id, a_clientes into v_p, v_ac;
  if v_ac then raise exception 'PRUEBA TAR1 · 1: a_clientes debería ser false por defecto.'; end if;
  begin
    update public.conta_crm_tarea_punto set donde_ruta = 'conta/mal' where id = v_p;
    raise exception 'PRUEBA TAR1 · 2: el CHECK dejó pasar una ruta sin «/».';
  exception when check_violation then null;
  end;
  update public.conta_crm_tarea_punto set donde_ruta = '/conta/crm/tareas' where id = v_p;
  select texto into v_txt from public.conta_crm_tarea_punto where id = v_p;
  if v_txt not like '%Dónde:%' then raise exception 'PRUEBA TAR1 · 3: cambió el texto de un paso ajeno.'; end if;
  raise notice 'PRUEBA TAR1: bien.';
end $$;
rollback;
