-- supabase/staging/sql/20261219_qf2b_qbo_solo_en_seco_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 2330 (qf2b_qbo_solo_en_seco), que el ensayo pone delante. Todo en ROLLBACK.
--   1 · Fuera de la ventana y fuera de las 9:00 de Madrid no hace nada. 2 · Sin la empresa de QBO (staging), tampoco.
--   3 · La tabla de llaves existe y sus llaves son false de serie.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA QF2b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_solo_despertar(timestamptz)') is null then raise exception 'PRUEBA QF2b · 0: falta la 2330 delante.'; end if;
  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-22 09:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2b · 1: no debe actuar antes de la ventana.'; end if;
  if (public.conta_qbo_solo_despertar(timestamptz '2027-03-01 09:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2b · 1: no debe actuar después de la ventana.'; end if;
  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-23 10:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2b · 1: solo a las 9:00 de Madrid.'; end if;
  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-23 09:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2b · 2: sin la empresa de QBO no debe actuar.'; end if;
  if exists (select 1 from public.conta_qbo_solo where emitir or enviar) then raise exception 'PRUEBA QF2b · 3: las llaves deben estar apagadas.'; end if;
  declare v_ok boolean;
  begin
    insert into public.conta_qbo_solo (company_id, account_id) select id, account_id from public.company limit 1;
    select not exists (select 1 from public.conta_qbo_solo where emitir or enviar) into v_ok;
    if not v_ok then raise exception 'PRUEBA QF2b · 3: una fila nueva debe nacer apagada.'; end if;
  end;
end $$;
select 'PRUEBA QF2b: todo en verde' as resultado;
rollback;
