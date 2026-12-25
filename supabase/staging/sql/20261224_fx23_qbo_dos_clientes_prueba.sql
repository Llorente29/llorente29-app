-- supabase/staging/sql/20261224_fx23_qbo_dos_clientes_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261224T2030 (FX23, dos clientes de GoCardless de QBO a su ficha). Todo en una transacción con ROLLBACK.
-- Staging no tiene a QBO: la tanda sale por su guarda sin tocar nada. Aquí se comprueba que existe lo que escribe: public.conta_gc_cliente,
-- public.conta_cobro_cliente, public.conta_gc_enlace, public.conta_gestoria_decision y public.conta_gestoria_diferencia, y que no ha dejado filas.
-- sin usuario: solo comprueba la estructura como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record; v_n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fx23: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_gc_cliente', 'party_id'), ('conta_gc_cliente', 'casado_por'), ('conta_cobro_cliente', 'gc_cliente_id'), ('conta_cobro_cliente', 'gc_casado_por'),
      ('conta_cobro_cliente', 'forma_cobro'), ('conta_gc_enlace', 'antes'), ('conta_gc_enlace', 'decidido_at'), ('conta_gc_enlace', 'quien_name'),
      ('conta_gestoria_decision', 'frase'), ('conta_gestoria_decision', 'gc_cliente_id'), ('conta_gestoria_diferencia', 'vigente'),
      ('conta_gc_suscripcion', 'gc_cliente_id'), ('conta_gc_importacion', 'gc_cliente_id'), ('conta_linea', 'party_id')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA fx23: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  select count(*) into v_n from public.conta_gc_enlace where quien_name = 'Julio (24/12, FX23)';
  if v_n <> 0 then raise exception 'PRUEBA fx23: la tanda ha dejado % enlaces en una base sin QBO.', v_n; end if;
  raise notice 'PRUEBA fx23: bien.';
end $$;
rollback;
