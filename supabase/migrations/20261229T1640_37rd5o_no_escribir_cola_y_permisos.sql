-- supabase/migrations/20261229T1640_37rd5o_no_escribir_cola_y_permisos.sql
--
-- NOE1b · Lo que dijo la revisión del PR #1956 (Opus):
--   1. Lo que ya estaba en la cola de correo o de WhatsApp salía igual: quien reclama los mensajes (conta_crm_canal_correo_por_enviar y
--      conta_crm_canal_wa_por_enviar) los marcaba «enviando» y devolvía la fila aunque el disparador la dejara «fallido». Ahora ni los coge.
--   2. Poner a alguien en la lista deja «fallido», con su porqué, lo que ya tenía en cola.
--   3. «Todas las cuentas» solo lo pone el servicio (el despacho de Sumied): un administrador de una cuenta solo cierra la suya, y por defecto, también.
--   4. Quien está en la lista «para todas» no sale de ella desde el enlace de un envío antiguo ni desde una cuenta: lo quita el servicio.
-- No cambia ninguna fila. Cambia dos funciones del CRM (solo añaden una condición) y conta_no_escribir_poner (de la 1500).
-- cambia: public.conta_crm_canal_correo_por_enviar · prueba: supabase/staging/sql/20261229_noe1b_cola_prueba.sql
-- cambia: public.conta_crm_canal_wa_por_enviar · prueba: supabase/staging/sql/20261229_noe1b_cola_prueba.sql
-- cambia: public.conta_no_escribir_poner · prueba: supabase/staging/sql/20261229_noe1b_cola_prueba.sql
-- cambia: public.conta_crm_no_escribir · prueba: supabase/staging/sql/20261229_noe1b_cola_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1640_37rd5o_no_escribir_cola_y_permisos.down.sql

select public._respaldar_funcion('public.conta_crm_canal_correo_por_enviar(integer)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');
select public._respaldar_funcion('public.conta_crm_canal_wa_por_enviar(integer)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');
select public._respaldar_funcion('public.conta_no_escribir_poner(uuid,text[],text,boolean)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');

create or replace function public.conta_crm_canal_correo_por_enviar(p_limite integer default 20)
returns table (mensaje_id uuid, cuenta uuid, buzon_id uuid, desde text, para text, asunto text, texto text, hilo text,
               en_respuesta_a text, referencias text, intentos integer)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_conversacion c0 on c0.id = m.conversacion_id and c0.canal = 'correo'
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
       and public.conta_puede_escribir(m.account_id, c0.contacto)
     order by m.momento_at
     for update of m skip locked
     limit greatest(1, least(p_limite, 100))
  ), marcados as (
    update public.conta_crm_canal_mensaje m set estado = 'enviando', proximo_intento_at = now() + interval '5 minutes'
      from cogidos where m.id = cogidos.id
    returning m.id, m.account_id, m.conversacion_id, m.buzon_id, m.asunto, m.texto, m.hilo, m.en_respuesta_a, m.referencias, m.intentos, m.nuestra
  )
  select mk.id, mk.account_id, mk.buzon_id, case when bz.id is not null then coalesce(mk.nuestra, bz.correo) end, c.contacto, mk.asunto, mk.texto,
         mk.hilo, mk.en_respuesta_a, mk.referencias, mk.intentos
    from marcados mk
    join public.conta_crm_canal_conversacion c on c.id = mk.conversacion_id
    left join public.conta_crm_canal_buzon bz on bz.id = mk.buzon_id and bz.estado = 'conectada';
end $$;

create or replace function public.conta_crm_canal_wa_por_enviar(p_limite integer default 20)
returns table (mensaje_id uuid, cuenta uuid, canal_id uuid, phone_number_id text, para text, texto text, plantilla jsonb, ultima_entrada_at timestamptz, intentos integer)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cogidos as (
    select m.id from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_conversacion c0 on c0.id = m.conversacion_id and c0.canal = 'whatsapp'
     where m.direccion = 'salida' and m.estado in ('pendiente', 'enviando') and coalesce(m.proximo_intento_at, m.momento_at) <= now()
       and public.conta_puede_escribir(m.account_id, c0.contacto)
     order by m.momento_at
     for update of m skip locked
     limit greatest(1, least(p_limite, 100))
  ), marcados as (
    update public.conta_crm_canal_mensaje m set estado = 'enviando', proximo_intento_at = now() + interval '5 minutes'
      from cogidos where m.id = cogidos.id
    returning m.id, m.account_id, m.conversacion_id, m.texto, m.plantilla, m.intentos
  )
  select mk.id, mk.account_id, w.id, w.phone_number_id, c.contacto, mk.texto, mk.plantilla, c.ultima_entrada_at, mk.intentos
    from marcados mk
    join public.conta_crm_canal_conversacion c on c.id = mk.conversacion_id
    left join lateral (select * from public.conta_crm_canal_wa w where w.account_id = mk.account_id and w.estado <> 'apagado'
                        order by w.estado = 'conectado' desc, w.creado_at limit 1) w on true;
end $$;

-- La lista: «todas» solo lo pone el servicio; poner a alguien deja «fallido» lo que tenía en cola.
create or replace function public.conta_no_escribir_poner(p_cuenta uuid, p_contactos text[], p_motivo text default null, p_todas boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare c text; n int := 0; k text; v_todas boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public._conta_crm_es_admin(p_cuenta) then
    raise exception 'Solo un administrador del CRM cambia la lista de a quién no se escribe.' using errcode = '42501';
  end if;
  v_todas := coalesce(p_todas, false) and coalesce(auth.role(), '') not in ('authenticated', 'anon');
  foreach c in array coalesce(p_contactos, '{}') loop
    k := public.conta_clave_contacto(c);
    if k is null then continue; end if;
    insert into public.conta_crm_no_escribir (account_id, contacto, motivo, todas, pedido_por)
    values (p_cuenta, k, left(p_motivo, 300), v_todas, auth.uid())
    on conflict (account_id, contacto) do update set motivo = coalesce(excluded.motivo, public.conta_crm_no_escribir.motivo), todas = excluded.todas or public.conta_crm_no_escribir.todas;
    update public.conta_crm_canal_mensaje m set estado = 'fallido', error = 'No se le escribe: ha pedido no recibir nada de Sumied.', proximo_intento_at = null
      from public.conta_crm_canal_conversacion cv
     where cv.id = m.conversacion_id and m.direccion = 'salida' and m.estado in ('pendiente', 'enviando')
       and public.conta_clave_contacto(cv.contacto) = k and (cv.account_id = p_cuenta or v_todas);
    n := n + 1;
  end loop;
  return n;
end $$;
-- La firma cambia solo en el valor por defecto de p_todas: la misma función, sin sobrecarga.

-- Quien está «para todas» no se quita desde una cuenta ni desde un enlace antiguo: solo el servicio (o la base misma).
create or replace function public._noe1_t_quitar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.todas and coalesce(auth.role(), '') in ('authenticated', 'anon') then return null; end if;
  return old;
end $$;
revoke all on function public._noe1_t_quitar() from public, anon, authenticated;
create or replace trigger conta_crm_no_escribir_quitar before delete on public.conta_crm_no_escribir
  for each row execute function public._noe1_t_quitar();

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
