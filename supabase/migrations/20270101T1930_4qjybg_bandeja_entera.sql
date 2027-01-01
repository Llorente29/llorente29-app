-- cambia: public.conta_crm_canal_bandeja · prueba: supabase/staging/sql/20270101_bandeja_entera_prueba.sql
--
-- La bandeja, entera: sin el corte en 1.000 conversaciones.
--
-- Por qué: el despacho tiene 1.341 conversaciones y la lista se cortaba en las 1.000 más recientes, así que 61 mensajes
-- de WhatsApp sin contestar (oct–dic 2024) no salían en «Hoy», en Mensajes ni en Revisar. Quitar el «limit» no basta:
-- la API (PostgREST) corta por su cuenta en 1.000 filas lo que devuelve una función. Por eso la pantalla pasa a leer
-- conta_crm_canal_bandeja_entera, que devuelve la misma lista como un solo JSON.
--
-- Medido en producción el 01/01/2027 (solo lectura, como postgres): antes 112 ms y 1.000 filas; con la lista entera y
-- las etiquetas buscadas solo donde las hay, 93 ms y 1.341 filas. No toca ninguna fila.

select public._respaldar_funcion('public.conta_crm_canal_bandeja(uuid)', '20270101T1930_4qjybg_bandeja_entera');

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
             -- Solo se buscan las etiquetas donde algún mensaje tiene alguna (de 1.341 conversaciones, 295).
             case when bool_or(cardinality(m.etiquetas) > 0) then
             (select array_agg(distinct e collate "C" order by e collate "C") from public.conta_crm_canal_mensaje m2, unnest(m2.etiquetas) e
               where m2.conversacion_id = c.id) end as etiquetas
        from public.conta_crm_canal_mensaje m where m.conversacion_id = c.id) a on true
    left join public.conta_crm_registro r on r.id = c.registro_id
    left join public.conta_crm_paso p on p.id = r.paso_id
   where c.account_id = p_cuenta
     and (c.estado <> 'cerrada' or greatest(c.ultima_entrada_at, c.ultima_salida_at, c.creado_at) > now() - interval '30 days')
   order by coalesce(u.momento_at, c.ultima_entrada_at, c.creado_at) desc nulls last
$$;

-- La misma lista, en el mismo orden, en una sola respuesta. Con la RLS de quien llama.
create or replace function public.conta_crm_canal_bandeja_entera(p_cuenta uuid)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(b) - 'ordinality' order by b.ordinality), '[]'::jsonb)
    from public.conta_crm_canal_bandeja(p_cuenta) with ordinality b
$$;
revoke all on function public.conta_crm_canal_bandeja_entera(uuid) from public, anon;
grant execute on function public.conta_crm_canal_bandeja_entera(uuid) to authenticated, service_role;
