-- CHAT433 · En ROLLBACK, con datos inventados: solo el servicio entra en la copia del chat, solo cabe el chat 433, repetir
-- un mensaje lo pisa (no lo duplica) y la vuelta atrás se lleva la tabla.
-- sin usuario: la tabla es solo del servicio; se comprueba que ni anon ni authenticated tienen permiso.
begin;

do $$
declare v_cuenta uuid; v_cuantos integer;
begin
  select id into v_cuenta from public.accounts limit 1;
  if v_cuenta is null then raise exception 'CHAT433: no hay ninguna cuenta para probar'; end if;
  if has_table_privilege('anon', 'public.conta_bitrix_chat_mensaje', 'select') or has_table_privilege('authenticated', 'public.conta_bitrix_chat_mensaje', 'select') then
    raise exception 'CHAT433: el chat se puede leer sin ser el servicio';
  end if;
  insert into public.conta_bitrix_chat_mensaje (account_id, chat_id, mensaje_id, texto) values (v_cuenta, 433, 1, 'Persona Inventada, baja inventada');
  insert into public.conta_bitrix_chat_mensaje (account_id, chat_id, mensaje_id, texto) values (v_cuenta, 433, 1, 'corregido')
    on conflict (account_id, chat_id, mensaje_id) do update set texto = excluded.texto;
  select count(*) into v_cuantos from public.conta_bitrix_chat_mensaje m where m.account_id = v_cuenta and m.texto = 'corregido';
  if v_cuantos <> 1 then raise exception 'CHAT433: repetir un mensaje no lo pisa'; end if;
  begin
    insert into public.conta_bitrix_chat_mensaje (account_id, chat_id, mensaje_id) values (v_cuenta, 434, 1);
    raise exception 'CHAT433: ha entrado otro chat';
  exception when check_violation then null;
  end;
end $$;

\i supabase/vuelta-atras/20261224T2350_3sko77_bitrix_chat433.down.sql

do $$
begin
  if to_regclass('public.conta_bitrix_chat_mensaje') is not null then raise exception 'CHAT433: la vuelta atrás no quita la tabla'; end if;
end $$;

rollback;
