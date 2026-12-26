-- supabase/migrations/20261226T1725_lp07cd_wapl_cliente_que_contesta.sql
--
-- WAPL · UN CLIENTE DEL DESPACHO QUE CONTESTA SIGUE SIENDO ESE CLIENTE (Julio, 26/12/2026). Va detrás de la 1720.
--   1. Si ese número ya habla con un cliente del despacho, su mensaje no abre una ficha nueva de prospecto (_conta_crm_canal_ficha).
--   2. Lo hablado con él sale en su historial, aunque no tenga ficha en los embudos.
-- AÑADE una función y dos disparadores; CAMBIA una función, con su respaldo. No cambia ninguna fila al aplicarla. Nada en el camino del
-- pedido. Se puede pasar dos veces.
-- cambia: public._conta_crm_canal_ficha · prueba: supabase/staging/sql/20261226_wapl_plantillas_whatsapp_prueba.sql
-- cambia: public.conta_crm_canal_mensaje · prueba: supabase/staging/sql/20261226_wapl_plantillas_whatsapp_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1725_lp07cd_wapl_cliente_que_contesta.down.sql

-- «create or replace trigger», sin DROP: no cierra la tabla a quien lee (con DROP chocó en staging con otra prueba). Si está ocupada, espera 20 s.
set local lock_timeout = '20s';
select public._respaldar_funcion('public._conta_crm_canal_ficha(uuid,text,text,text)', '20261226T1725_lp07cd_wapl_cliente_que_contesta');

-- ── 1 · Un cliente del despacho que contesta sigue siendo ese cliente ──
create or replace function public._conta_crm_canal_ficha(p_cuenta uuid, p_canal text, p_contacto text, p_nombre text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if to_regprocedure('public.conta_crm_buscar_registro_por_contacto(uuid,text,text)') is null then return null; end if;
  execute 'select public.conta_crm_buscar_registro_por_contacto($1, $2, $3)' into v
    using p_cuenta, case when p_canal = 'whatsapp' then p_contacto end, case when p_canal = 'correo' then p_contacto end;
  -- WAPL · Le escribimos primero desde su ficha de cliente: ya se sabe quién es, no es un prospecto nuevo.
  if v is null and p_canal = 'whatsapp' and exists (select 1 from public.conta_crm_canal_conversacion c
       where c.account_id = p_cuenta and c.canal = 'whatsapp' and c.contacto = p_contacto and c.cliente_party_id is not null) then
    return null;
  end if;
  -- Sin ficha: un Prospecto nuevo en el primer paso del primer embudo (conta_crm_crear_registro del núcleo). Si la
  -- cuenta no tiene el objeto «prospecto» (P0002), la conversación queda sin ficha y el mensaje, guardado.
  if v is null and to_regprocedure('public.conta_crm_crear_registro(uuid,text,jsonb,text)') is not null then
    begin
      execute 'select public.conta_crm_crear_registro($1, $2, $3, $4)' into v
        using p_cuenta, 'prospecto', jsonb_strip_nulls(jsonb_build_object('titulo', coalesce(nullif(btrim(p_nombre), ''), p_contacto),
          'telefono', case when p_canal = 'whatsapp' then p_contacto end, 'correo', case when p_canal = 'correo' then p_contacto end, 'origen', p_canal)), p_canal;
    exception when sqlstate 'P0002' then v := null;
    end;
  end if;
  return v;
end $$;

-- ── 2 · Y lo hablado sale en su historial, aunque no tenga ficha en los embudos (con ella, ya lo apunta la actividad de siempre).
create or replace function public._conta_crm_wa_t_nota_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record; v_texto text;
begin
  select account_id, cliente_party_id, registro_id, canal, contacto into c from public.conta_crm_canal_conversacion where id = new.conversacion_id;
  if c.canal is distinct from 'whatsapp' or c.cliente_party_id is null or c.registro_id is not null then return null; end if;
  v_texto := coalesce(nullif(btrim(new.texto), ''), '(sin texto)');
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
  values (c.account_id, c.cliente_party_id, 'sistema',
          case when new.direccion = 'entrada' then 'WhatsApp recibido del +' else 'WhatsApp enviado al +' end || c.contacto || ': ' || v_texto,
          case when new.direccion = 'salida' then new.creado_por end);
  return null;
end $$;
revoke all on function public._conta_crm_wa_t_nota_cliente() from public, anon, authenticated;
create or replace trigger conta_crm_canal_mensaje_wapl_enviado after update of estado on public.conta_crm_canal_mensaje
  for each row when (new.direccion = 'salida' and old.enviado_at is null and new.enviado_at is not null and new.estado = 'enviado')
  execute function public._conta_crm_wa_t_nota_cliente();
create or replace trigger conta_crm_canal_mensaje_wapl_recibido after insert on public.conta_crm_canal_mensaje
  for each row when (new.direccion = 'entrada' and new.origen = 'whatsapp')
  execute function public._conta_crm_wa_t_nota_cliente();
