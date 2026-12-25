-- supabase/staging/sql/20261225_em4x7z_fx25_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1030 (FX25, dos fichas de QBO completas y dos conceptos). Todo en una transacción con ROLLBACK. Staging no
-- tiene a QBO: la tanda para por su guarda sin tocar nada. Aquí se comprueba que existe lo que toca: public.customer_fiscal,
-- public.conta_cobro_cliente, public.conta_cliente_dato_cambio, public.conta_cliente_numeracion y public.conta_cegid_concepto_elegido, las
-- funciones que llama, y que el respaldo no lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record; v_f text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fx25: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('customer_fiscal', 'fiscal_street'), ('customer_fiscal', 'fiscal_postal_code'), ('customer_fiscal', 'fiscal_city'), ('customer_fiscal', 'fiscal_province'), ('customer_fiscal', 'email'),
      ('customer_fiscal', 'ciudad_confirmada_at'), ('customer_fiscal', 'ciudad_confirmada_por'), ('conta_cobro_cliente', 'codigo_cliente'), ('conta_cliente_dato_cambio', 'lote'),
      ('conta_cliente_dato_cambio', 'hecho_por_nombre'), ('conta_cliente_numeracion', 'lote'), ('conta_cegid_concepto_elegido', 'concepto'), ('conta_gc_cliente_datos', 'calle'),
      ('conta_cegid_cliente', 'direccion'), ('conta_gc_cobro', 'descripcion'), ('conta_provincia_cp', 'provincia')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA fx25: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  foreach v_f in array array['public.conta_linea_al_mes(uuid,date)', 'public._conta_cliente_numerar_uno(uuid,uuid,uuid,text)', 'public._conta_cliente_numero_usado(uuid,uuid,integer,timestamptz)',
                             'public._conta_f3_ficha(uuid,integer)', 'public._conta_correo_ok(text)', 'public.party_nif(text)'] loop
    if to_regprocedure(v_f) is null then raise exception 'PRUEBA fx25: falta %.', v_f; end if;
  end loop;
  if to_regclass('public.conta_fx25_respaldo') is null then raise exception 'PRUEBA fx25: falta el respaldo.'; end if;
  if has_table_privilege('anon', 'public.conta_fx25_respaldo', 'select') or has_table_privilege('authenticated', 'public.conta_fx25_respaldo', 'select') then
    raise exception 'PRUEBA fx25: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA fx25: bien.';
end $$;
rollback;
