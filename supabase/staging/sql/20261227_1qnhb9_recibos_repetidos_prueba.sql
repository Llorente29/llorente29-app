-- supabase/staging/sql/20261227_1qnhb9_recibos_repetidos_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261227T0400 (recibos repetidos de noviembre de QBO), en una transacción con ROLLBACK. Staging no tiene a
-- QBO: la tanda para por su guarda. Aquí se comprueba que lo que toca existe y que el respaldo no lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba estructura y permisos como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA recnov: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_recibo_control', 'lineas'), ('conta_recibo_control', 'anulado_motivo'), ('conta_recibo_control', 'arrastrado_cent'), ('conta_recibo_control', 'recargo_cent'),
      ('conta_recibo_control', 'cobrado_el'), ('conta_recibo_control_evento', 'account_id'), ('conta_recibo_control_evento', 'texto'),
      ('conta_recobro_aviso', 'recibo_id'), ('conta_recobro_parada', 'recibo_id'), ('conta_recobro_plan', 'recibo_id'), ('conta_recobro_suspension', 'recibo_id'),
      ('conta_enlace_pago', 'recibo_id'), ('conta_cliente_suspension', 'levantada_at')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA recnov: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  if to_regprocedure('public._conta_recibo_lo_que_tenia(public.conta_recibo_control)') is null then raise exception 'PRUEBA recnov: falta _conta_recibo_lo_que_tenia.'; end if;
  if to_regclass('public.conta_recnov_respaldo') is not null and (has_table_privilege('anon', 'public.conta_recnov_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_recnov_respaldo', 'select')) then
    raise exception 'PRUEBA recnov: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA recnov: bien.';
end $$;
rollback;
