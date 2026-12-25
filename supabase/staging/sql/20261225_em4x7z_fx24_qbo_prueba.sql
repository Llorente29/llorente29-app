-- supabase/staging/sql/20261225_em4x7z_fx24_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1000 (FX24, el cobro de dos clientes de QBO a su ficha y dos conceptos). Todo en una transacción con
-- ROLLBACK. Staging no tiene a QBO: la tanda para por su guarda sin tocar nada. Aquí se comprueba que existe lo que toca: public.conta_linea,
-- public.conta_tarifa, public.conta_gc_importacion, public.conta_mandato, public.conta_recibo_control, public.conta_gc_cliente,
-- public.conta_gc_enlace, public.conta_cobro_cliente, public.conta_crm_cartera_cliente, public.conta_crm_cliente_responsable,
-- public.conta_cobro_dia_cargo, public.conta_cegid_concepto_elegido y public.conta_gestoria_decision, las funciones que llama, y que el respaldo no
-- lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record; v_f text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fx24: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_linea', 'party_id'), ('conta_linea', 'importe_propio'), ('conta_linea', 'suscripcion_gc_id'), ('conta_linea', 'updated_by_name'),
      ('conta_tarifa', 'party_id'), ('conta_tarifa', 'hasta'), ('conta_gc_importacion', 'party_id'), ('conta_gc_importacion', 'linea_id'), ('conta_mandato', 'party_id'),
      ('conta_recibo_control', 'party_id'), ('conta_recibo_control', 'igualado_at'), ('conta_gc_cliente', 'casado_por'), ('conta_gc_enlace', 'por'), ('conta_gc_enlace', 'candidatas'),
      ('conta_gc_enlace', 'decidido_at'), ('conta_cobro_cliente', 'gc_casado_por'), ('conta_cobro_cliente', 'codigo_cliente'), ('conta_crm_cartera_cliente', 'party_id'),
      ('conta_crm_cliente_responsable', 'party_id'), ('conta_cobro_dia_cargo', 'party_id'), ('conta_cegid_concepto_elegido', 'concepto'), ('conta_gestoria_decision', 'frase'),
      ('conta_gestoria_diferencia', 'vigente'), ('conta_gc_suscripcion', 'proximo_cobro_fecha')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA fx24: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  foreach v_f in array array['public.conta_linea_al_mes(uuid,date)', 'public._conta_cliente_juntar(uuid,uuid,uuid,text,text,boolean)', 'public._conta_cliente_juntar_deshacer(uuid,text)',
                             'public._conta_f3_ficha(uuid,integer)', 'public._conta_tabla_columnas(text,text)', 'public._conta_tabla_clave(text,text)'] loop
    if to_regprocedure(v_f) is null then raise exception 'PRUEBA fx24: falta %.', v_f; end if;
  end loop;
  if to_regclass('public.conta_fx24_respaldo') is null then raise exception 'PRUEBA fx24: falta el respaldo.'; end if;
  if has_table_privilege('anon', 'public.conta_fx24_respaldo', 'select') or has_table_privilege('authenticated', 'public.conta_fx24_respaldo', 'select') then
    raise exception 'PRUEBA fx24: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA fx24: bien.';
end $$;
rollback;
