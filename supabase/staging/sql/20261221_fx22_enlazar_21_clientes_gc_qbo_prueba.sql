-- supabase/staging/sql/20261221_fx22_enlazar_21_clientes_gc_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261221T1900 (fx22), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK. Nombra lo que cambia: public.conta_gc_cliente, public.conta_gc_enlace, public.conta_gestoria_decision
-- y public.conta_gestoria_diferencia. En staging no están los clientes de QBO: la migración no hace nada (y no falla);
-- si estuvieran, serían exactamente 21 enlaces y 21 decisiones.
begin;
do $$
declare v_e int; v_d int;
begin
  select count(*) into v_e from public.conta_gc_enlace where quien_name = 'Julio (OK 21/12)' and estado = 'atado';
  select count(*) into v_d from public.conta_gestoria_decision where quien_name = 'Julio (OK 21/12)';
  if v_e not in (0, 21) or v_d <> v_e then raise exception 'PRUEBA fx22: enlaces % y decisiones % (se esperaban 0 o 21 y la misma cifra).', v_e, v_d; end if;
  raise notice 'PRUEBA fx22 bien: % enlaces', v_e;
end $$;
rollback;
