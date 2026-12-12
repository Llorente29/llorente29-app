-- CW6 · CRM · La bandeja buena del canal (correo y WhatsApp) y las reglas sacadas de las etiquetas de Gmail.
--
-- Julio (11/12): la bandeja de prueba «es tremendamente desordenada»: abrir te lleva abajo, no hay adjuntos y el texto
-- se lee a medias. La bandeja nueva, a tres columnas (vistas · lista · conversación con su ficha), necesita:
--
--   · De cada correo, con qué id lo guarda Gmail en SU buzón (gmail_id), sus etiquetas y si trae adjuntos. El cuerpo
--     entero y los adjuntos NO se guardan en Sumied: se piden a Gmail al abrir el correo (como Missive o Front), con el
--     permiso de leer que ya tiene el buzón. Así la base no se llena de correo ajeno y lo que se ve es siempre lo de
--     Gmail. conta_crm_canal_correo_detalles los apunta (solo la función de Gmail).
--   · Una sola lectura para la lista: conta_crm_canal_bandeja (cada conversación con su último mensaje, su ficha y su
--     paso), con la RLS de quien llama (security invoker).
--   · Las personas de la cuenta (para asignar y para casar una dirección con su usuario): conta_crm_canal_personas.
--
-- Solo AÑADE: tres columnas que admiten nulos, un índice sobre una tabla pequeña y funciones nuevas. No cambia ni
-- destruye nada. Nada en el camino del pedido.

-- 1 · Lo que hace falta para abrir un correo en Gmail y pintarlo en la lista.
alter table public.conta_crm_canal_mensaje add column if not exists gmail_id text;
alter table public.conta_crm_canal_mensaje add column if not exists etiquetas text[];
alter table public.conta_crm_canal_mensaje add column if not exists adjuntos boolean;
comment on column public.conta_crm_canal_mensaje.gmail_id is
  'CW6 · El id del mensaje en el Gmail del buzón por el que entró (buzon_id). Con él se pide el cuerpo y los adjuntos al abrirlo; no se guardan.';
comment on column public.conta_crm_canal_mensaje.etiquetas is 'CW6 · Las etiquetas de Gmail del buzón (las del usuario, por su nombre).';
comment on column public.conta_crm_canal_mensaje.adjuntos is 'CW6 · Trae adjuntos (multipart/mixed). Cuáles, se ve al abrirlo.';

create index if not exists conta_crm_canal_mensaje_conversacion_momento
  on public.conta_crm_canal_mensaje (conversacion_id, momento_at desc);

-- 2 · La función de Gmail apunta, de lo que ya se guardó, el id de Gmail, las etiquetas y si trae adjuntos. Solo en
-- los mensajes que entraron por ESE buzón (el mismo correo en dos buzones tiene dos ids de Gmail; vale el primero).
create or replace function public.conta_crm_canal_correo_detalles(p_buzon uuid, p_mensajes jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_n integer;
begin
  select account_id into v_cuenta from public.conta_crm_canal_buzon where id = p_buzon;
  if v_cuenta is null then return 0; end if;
  update public.conta_crm_canal_mensaje m
     set gmail_id = x.gmail_id,
         etiquetas = case when x.etiquetas is null then m.etiquetas else x.etiquetas end,
         adjuntos = coalesce(x.adjuntos, m.adjuntos)
    from jsonb_to_recordset(coalesce(p_mensajes, '[]'::jsonb)) as x(id text, gmail_id text, etiquetas text[], adjuntos boolean)
   where m.proveedor_id = x.id and m.account_id = v_cuenta and m.buzon_id = p_buzon
     and x.gmail_id is not null
     and (m.gmail_id is distinct from x.gmail_id or m.etiquetas is distinct from x.etiquetas or m.adjuntos is distinct from x.adjuntos);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.conta_crm_canal_correo_detalles(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_correo_detalles(uuid, jsonb) to service_role;

-- 3 · Las personas de la cuenta: para asignar una conversación y para casar una dirección (cesar@…) con su usuario.
create or replace function public.conta_crm_canal_personas(p_cuenta uuid)
returns table (user_id uuid, nombre text, correo text)
language sql stable security definer set search_path = public as $$
  select p.user_id, coalesce(nullif(btrim(p.display_name), ''), u.email::text), lower(u.email::text)
    from public.user_profiles p join auth.users u on u.id = p.user_id
   where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
     and (auth.uid() is null or public.belongs_to_account(p_cuenta))
   order by 2
$$;
revoke all on function public.conta_crm_canal_personas(uuid) from public, anon;
grant execute on function public.conta_crm_canal_personas(uuid) to authenticated, service_role;

-- 4 · La lista de la bandeja: las abiertas y las cerradas de los últimos 30 días, cada una con su último mensaje, su
-- ficha y su paso. Con la RLS de quien llama (solo ve lo de sus cuentas).
create or replace function public.conta_crm_canal_bandeja(p_cuenta uuid)
returns table (
  id uuid, canal text, contacto text, nombre text, registro_id uuid, responsable uuid, estado text,
  ultima_entrada_at timestamptz, ultima_salida_at timestamptz, avisada_at timestamptz, cliente_nombre text,
  ultimo_at timestamptz, ultimo_direccion text, ultimo_asunto text, ultimo_texto text,
  adjuntos boolean, etiquetas text[], mensajes integer,
  ficha_titulo text, ficha_correo text, ficha_telefono text, ficha_paso text, ficha_responsable uuid, ficha_importe numeric
)
language sql stable security invoker set search_path = public as $$
  select c.id, c.canal, c.contacto, c.nombre, c.registro_id, c.responsable, c.estado,
         c.ultima_entrada_at, c.ultima_salida_at, c.avisada_at, c.cliente_nombre,
         u.momento_at, u.direccion, u.asunto, u.texto,
         coalesce(a.adjuntos, false), coalesce(a.etiquetas, '{}'::text[]), coalesce(a.mensajes, 0),
         r.titulo, r.correo, r.telefono, p.nombre, r.responsable_id, r.importe
    from public.conta_crm_canal_conversacion c
    left join lateral (
      select m.momento_at, m.direccion, m.asunto, left(m.texto, 300) as texto
        from public.conta_crm_canal_mensaje m where m.conversacion_id = c.id
       order by m.momento_at desc limit 1) u on true
    left join lateral (
      select bool_or(m.adjuntos) as adjuntos, count(*)::integer as mensajes,
             (select array_agg(distinct e collate "C" order by e collate "C") from public.conta_crm_canal_mensaje m2, unnest(m2.etiquetas) e
               where m2.conversacion_id = c.id) as etiquetas
        from public.conta_crm_canal_mensaje m where m.conversacion_id = c.id) a on true
    left join public.conta_crm_registro r on r.id = c.registro_id
    left join public.conta_crm_paso p on p.id = r.paso_id
   where c.account_id = p_cuenta
     and (c.estado <> 'cerrada' or greatest(c.ultima_entrada_at, c.ultima_salida_at, c.creado_at) > now() - interval '30 days')
   order by coalesce(u.momento_at, c.ultima_entrada_at, c.creado_at) desc nulls last
   limit 1000
$$;
revoke all on function public.conta_crm_canal_bandeja(uuid) from public, anon;
grant execute on function public.conta_crm_canal_bandeja(uuid) to authenticated, service_role;
