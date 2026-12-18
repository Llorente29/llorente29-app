-- supabase/staging/sql/20261218_sus4_bitrix_chat_comun_prueba.sql
--
-- SOLO STAGING. Prueba del SUS4 (20261218T2000_sus4_bitrix_chat_comun). Todo en una transacción con ROLLBACK.
-- Nombra lo nuevo: public.conta_bitrix_suspension_ajuste (columna chat_comun) y
-- public.conta_bitrix_suspension_chat_comun_poner(uuid,text). Por sus CAMINOS: apunta el chat si no había, no lo pisa si ya
-- hay uno y rechaza un id que no sea numérico.
\set ON_ERROR_STOP 1
begin;
do $$
declare v_cuenta uuid; v text; v2 text;
begin
  select id into v_cuenta from public.accounts limit 1;
  delete from public.conta_bitrix_suspension_ajuste where account_id = v_cuenta;
  v := public.conta_bitrix_suspension_chat_comun_poner(v_cuenta, '111');
  if v <> '111' then raise exception 'SUS4: no apuntó el chat (%)', v; end if;
  v2 := public.conta_bitrix_suspension_chat_comun_poner(v_cuenta, '222');
  if v2 <> '111' then raise exception 'SUS4: pisó el chat común (%)', v2; end if;
  if (select encendido from public.conta_bitrix_suspension_ajuste where account_id = v_cuenta) then raise exception 'SUS4: el ajuste nació encendido'; end if;
  begin
    perform public.conta_bitrix_suspension_chat_comun_poner(v_cuenta, 'abc');
    raise exception 'SUS4: aceptó un id no numérico';
  exception when others then
    if sqlerrm not like '%chat no válido%' then raise; end if;
  end;
  raise notice 'SUS4 · prueba en verde';
end $$;
rollback;
