-- supabase/staging/sql/20261219_qf1_listo_facturar_noche_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 2250 (qf1_listo_facturar_noche), que el ensayo pone delante. Todo en ROLLBACK.
--   1 · Fuera de la ventana (21/12/2026 y 05/01/2027) no hace nada. 2 · Con la empresa de QBO ausente, tampoco (staging).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA QF1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_listo_despertar(date)') is null then raise exception 'PRUEBA QF1 · 0: falta la 2250 delante.'; end if;
  if (public.conta_qbo_listo_despertar(date '2026-12-21')->>'hace')::boolean then raise exception 'PRUEBA QF1 · 1: no debe actuar antes de la ventana.'; end if;
  if (public.conta_qbo_listo_despertar(date '2027-01-05')->>'hace')::boolean then raise exception 'PRUEBA QF1 · 1: no debe actuar después de la ventana.'; end if;
  if (public.conta_qbo_listo_despertar(date '2026-12-23')->>'hace')::boolean then raise exception 'PRUEBA QF1 · 2: sin la empresa de QBO no debe actuar.'; end if;
end $$;
select 'PRUEBA QF1: todo en verde' as resultado;
rollback;
