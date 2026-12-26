-- supabase/migrations/20261226T1015_2p2w2a_hoy1_contestar_repaso.sql
--
-- HOY1 · Las tareas «Contestar a …» abiertas y si ya se contestó (Julio, 26/12: «310 cosas para hoy»). El repaso de cada minuto
-- (conta_crm_canal_avisar) ya cierra la que está apuntada en su conversación cuando esta deja de esperar. Se quedan abiertas las que
-- la conversación ya no tiene apuntadas y las que se contestaron desde otra conversación del mismo hilo de correo.
--   · conta_crm_contestar_repaso(cuenta): SOLO LEE. Una fila por tarea abierta, con lo que se sabe de ella:
--       contestada  su conversación ya no espera respuesta, o hay un mensaje nuestro ENVIADO después de lo último que escribió;
--       otra        se contestó en el mismo hilo de Gmail, pero quedó apuntado en otra conversación (otro correo del cliente);
--       repetida    la misma conversación tiene otra «Contestar a …» abierta más nueva: esa se queda;
--       espera      nada dice que se haya contestado: la decide una persona;
--       sin_conversacion  no se encuentra de qué conversación es: la decide una persona.
-- Con los permisos de quien mira (security invoker): cada uno ve las suyas. SOLO AÑADE una función. No cierra nada ni cambia
-- ninguna fila. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1015_2p2w2a_hoy1_contestar_repaso.down.sql

create or replace function public.conta_crm_contestar_repaso(p_cuenta uuid)
returns table (tarea_id uuid, conversacion_id uuid, clase text, ultima_entrada_at timestamptz, ultimo_texto text)
language sql stable security invoker set search_path = public as $$
  with t as (
    select ta.id, ta.creado_at, cv.id as conv, cv.estado, cv.ultima_entrada_at
      from public.conta_crm_tarea ta
      left join lateral (
        select c.id, c.estado, c.ultima_entrada_at from public.conta_crm_canal_conversacion c
         where c.account_id = ta.account_id
           and (c.id = ta.conversacion_id or c.aviso_tarea_id = ta.id
                -- Las de antes del 17/12 no guardaban su conversación: la de su ficha, solo si no hay más que una de ese canal.
                or (ta.conversacion_id is null and c.registro_id = ta.registro_id
                    and c.canal = case when ta.titulo like '% (WhatsApp)' then 'whatsapp' else 'correo' end
                    and not exists (select 1 from public.conta_crm_canal_conversacion d
                                     where d.account_id = c.account_id and d.registro_id = c.registro_id and d.canal = c.canal and d.id <> c.id)))
         order by (c.aviso_tarea_id = ta.id) desc nulls last, (c.id = ta.conversacion_id) desc nulls last limit 1) cv on true
     where ta.account_id = p_cuenta and ta.hecha_at is null and ta.archivado_at is null
       and ta.origen is distinct from 'automatica' and ta.externo_crm is null
       and ta.titulo ~ '^Contestar a .* \((correo|WhatsApp)\)$')
  select t.id, t.conv,
         case when t.conv is null then 'sin_conversacion'
              when t.estado <> 'sin_contestar' or exists (
                select 1 from public.conta_crm_canal_mensaje m
                 where m.account_id = p_cuenta and m.conversacion_id = t.conv and m.direccion = 'salida'
                   and m.estado in ('enviado', 'entregado', 'leido') and m.momento_at >= t.ultima_entrada_at) then 'contestada'
              when exists (
                select 1 from public.conta_crm_canal_mensaje e
                  join public.conta_crm_canal_mensaje s on s.account_id = e.account_id and s.hilo = e.hilo and s.buzon_id = e.buzon_id
                   and s.direccion = 'salida' and s.estado in ('enviado', 'entregado', 'leido') and s.momento_at >= t.ultima_entrada_at
                 where e.account_id = p_cuenta and e.conversacion_id = t.conv and e.direccion = 'entrada' and e.hilo is not null
                   and e.momento_at = t.ultima_entrada_at) then 'otra'
              when row_number() over (partition by t.conv order by t.creado_at desc, t.id) > 1 then 'repetida'
              else 'espera' end,
         t.ultima_entrada_at,
         (select left(m.texto, 300) from public.conta_crm_canal_mensaje m
           where m.account_id = p_cuenta and m.conversacion_id = t.conv and m.direccion = 'entrada' order by m.momento_at desc limit 1)
    from t
$$;
comment on function public.conta_crm_contestar_repaso(uuid) is
  'HOY1 · Las tareas «Contestar a …» abiertas que ve quien mira, y si ya se contestó: contestada, otra (en otra conversación del mismo hilo), repetida, espera o sin_conversacion. Solo lee.';
revoke all on function public.conta_crm_contestar_repaso(uuid) from public, anon;
grant execute on function public.conta_crm_contestar_repaso(uuid) to authenticated, service_role;
