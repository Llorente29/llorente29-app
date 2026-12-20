-- supabase/migrations/20261220T0206_tauto_mandar_correo_una_vara.sql
-- cambia: public._conta_crm_mandar_correo(uuid,text,text) · prueba: supabase/staging/sql/20261220_tauto_respuesta_destino_prueba.sql
--
-- TAUTO · A quién sale una respuesta por correo a una ficha: una sola vara (regla 30). 2 de 2: CAMBIA EN CALIENTE
-- public._conta_crm_mandar_correo(uuid,text,text), misma firma y mismo resultado: la selección de la conversación, del
-- último correo, del contacto y del asunto pasa a public._conta_crm_correo_respuesta (la 0205), que es también lo que
-- enseña la confirmación antes de enviar (conta_crm_respuesta_destino). Lo único que cambia es el desempate: dos
-- conversaciones (o dos correos) con la misma hora ya no salen al azar, sino por id.
-- Se guarda antes en funcion_respaldo; la vuelta atrás la devuelve byte a byte. No crea tablas ni columnas ni escribe
-- en ninguna tabla. Es el camino del correo al cliente, no el del pedido. Llaman aquí: conta_crm_mandar_mensaje (por
-- correo), conta_crm_mandar_correo_copias, conta_crm_contestar_correo (la 0205) y el pedido de documentos de la FD14
-- (20261217T2113_fd14_documentos.sql, l.390). Todos siguen igual: misma firma y mismo resultado.

select public._respaldar_funcion('public._conta_crm_mandar_correo(uuid,text,text)', '20261220T0206_tauto_mandar_correo_una_vara');

create or replace function public._conta_crm_mandar_correo(p_registro uuid, p_asunto text, p_texto text) returns uuid
    language plpgsql security definer
    set search_path to 'public'
    as $_$
declare
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  r record; v_correo text; v_conv record; v_buzon public.conta_crm_canal_buzon; v_ultimo record; v_id uuid; v_quien uuid; v_desde text;
  v_dest record;
begin
  if nullif(btrim(coalesce(p_texto, '')), '') is null then raise exception 'Falta el texto del correo.' using errcode = '22023'; end if;
  select g.id, g.account_id, g.responsable_id, g.correo into r from public.conta_crm_registro g where g.id = p_registro;
  if r.id is null then raise exception 'Esa ficha no existe.' using errcode = 'P0002'; end if;
  if not (v_servidor or public.belongs_to_account(r.account_id)) then raise exception 'Esa ficha no es de tu cuenta.' using errcode = '42501'; end if;
  -- TAUTO · La conversación, el último correo, el contacto y el asunto: los de _conta_crm_correo_respuesta, que es
  -- también lo que enseña la confirmación antes de enviar (conta_crm_respuesta_destino).
  select * into v_dest from public._conta_crm_correo_respuesta(p_registro);
  select * into v_conv from public.conta_crm_canal_conversacion where id = v_dest.conversacion_id;
  v_correo := v_dest.contacto;
  if v_correo is null then
    raise exception 'Esa ficha no tiene correo: no sabemos a quién escribir.' using errcode = 'P0002';
  end if;
  -- Lo último que se habló, para seguir en su hilo y por el mismo sitio.
  select m.proveedor_id, m.asunto, m.referencias, m.hilo, m.buzon_id, m.nuestra into v_ultimo from public.conta_crm_canal_mensaje m
   where m.id = v_dest.mensaje_id;
  v_quien := case when v_servidor then coalesce(v_conv.responsable, r.responsable_id) else auth.uid() end;
  -- 1 · El compartido por el que vino.
  select * into v_buzon from public.conta_crm_canal_buzon bz
   where bz.id = v_ultimo.buzon_id and bz.estado = 'conectada' and bz.compartido is true;
  if v_buzon.id is not null then
    v_desde := coalesce(v_ultimo.nuestra, v_buzon.correo);
  else
    -- 2 · El personal.
    select * into v_buzon from public.conta_crm_canal_buzon bz
     where bz.account_id = r.account_id and bz.estado = 'conectada' and bz.compartido is not true and bz.user_id = v_quien;
    if v_buzon.id is null then
      -- 3 · Un compartido de la cuenta: el que tenga regla para esa persona, si no el primero que se conectó.
      select bz.* into v_buzon from public.conta_crm_canal_buzon bz
       where bz.account_id = r.account_id and bz.estado = 'conectada' and bz.compartido is true
       order by exists (select 1 from public.conta_crm_canal_correo_regla rg where rg.buzon_id = bz.id and rg.responsable_id = v_quien) desc,
                bz.conectado_at
       limit 1;
      if v_buzon.id is not null then
        select rg.direccion into v_desde from public.conta_crm_canal_correo_regla rg
         where rg.buzon_id = v_buzon.id and rg.responsable_id = v_quien order by rg.creado_at limit 1;
      end if;
    end if;
    v_desde := coalesce(v_desde, v_buzon.correo);
  end if;
  if v_buzon.id is null then
    raise exception '%', case when v_servidor then 'Ni el responsable de esta ficha ni la cuenta tienen un correo conectado al CRM.'
                              else 'Conecta primero tu correo al CRM (o que un administrador conecte el buzón del despacho).' end
      using errcode = 'P0002';
  end if;
  if v_conv.id is null then
    insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, registro_id, responsable, estado)
    values (r.account_id, 'correo', v_correo, p_registro, coalesce(v_quien, case when v_buzon.compartido is not true then v_buzon.user_id end), 'contestada')
    on conflict (account_id, canal, contacto) do update set registro_id = coalesce(cv.registro_id, excluded.registro_id)
    returning * into v_conv;
  end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, asunto, buzon_id, hilo, en_respuesta_a,
                                             referencias, nuestra, estado, proximo_intento_at, creado_por, origen)
  values (r.account_id, v_conv.id, 'salida', 'correo', btrim(p_texto),
          left(coalesce(nullif(btrim(coalesce(p_asunto, '')), ''), v_dest.asunto, '(sin asunto)'), 500),
          v_buzon.id, case when v_ultimo.buzon_id = v_buzon.id then v_ultimo.hilo end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.proveedor_id end,
          case when nullif(btrim(coalesce(p_asunto, '')), '') is null then v_ultimo.referencias end,
          v_desde, 'pendiente', now(), auth.uid(), case when v_servidor then 'automatizacion' else 'persona' end)
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-correo-gmail');
  return v_id;
end $_$;
