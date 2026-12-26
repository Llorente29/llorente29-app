-- supabase/migrations/20261226T2030_fpf90x_crmi1_ia_tareas.sql
--
-- CRMI1 · LA IA EN LAS TAREAS (Julio, 26/12: «hay que terminar entero el crm»): proponer los pasos de una tarea, resumir su conversación y sacar
-- las tareas de lo que alguien cuenta de un tirón. La IA propone y la persona decide: aquí no se crea ni se cambia ninguna tarea.
--   · AÑADE la tabla conta_crm_tarea_ia: lo pedido (qué, quién y cuánto ha costado) y, de un resumen, lo que dijo, para no pedirlo dos veces. De un
--     dictado solo se apunta cuántas tareas salieron, nunca lo dictado. Cada persona ve lo suyo.
--   · AÑADE conta_crm_tarea_ia_material (SECURITY INVOKER: lo que esa persona ya ve), conta_crm_tarea_ia_guardar y _conta_crm_tarea_ia_hoy.
-- Aplicar esto no llama a la IA. No cambia ninguna función ni ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2030_fpf90x_crmi1_ia_tareas.down.sql

create table if not exists public.conta_crm_tarea_ia (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tarea_id uuid references public.conta_crm_tarea(id) on delete cascade,
  que text not null check (que in ('pasos', 'resumen', 'dictado')),
  resultado jsonb not null check (jsonb_typeof(resultado) = 'object'),
  -- Los mensajes que tenía la tarea al resumirla: si ahora hay más, el resumen se ha quedado corto y se dice.
  mensajes integer not null default 0,
  pedido_por uuid not null default auth.uid(),
  modelo text,
  tokens_entrada integer,
  tokens_salida integer,
  creado_at timestamptz not null default now(),
  check ((que = 'dictado') = (tarea_id is null))
);
create index if not exists conta_crm_tarea_ia_tarea on public.conta_crm_tarea_ia (tarea_id, pedido_por, creado_at desc);
create index if not exists conta_crm_tarea_ia_dia on public.conta_crm_tarea_ia (account_id, creado_at);
comment on table public.conta_crm_tarea_ia is 'CRMI1 · Lo que se ha pedido a la IA en las tareas. Los resúmenes, enteros; de un dictado, solo cuántas tareas salieron.';
alter table public.conta_crm_tarea_ia enable row level security;
drop policy if exists conta_crm_tarea_ia_mio on public.conta_crm_tarea_ia;
create policy conta_crm_tarea_ia_mio on public.conta_crm_tarea_ia for select to authenticated
  using (pedido_por = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_tarea_ia from public, anon, authenticated;
grant select on public.conta_crm_tarea_ia to authenticated;
grant all on public.conta_crm_tarea_ia to service_role;

-- Cuántas lleva hoy la cuenta, de todas las personas (la RLS solo deja ver las mías).
create or replace function public._conta_crm_tarea_ia_hoy(p_cuenta uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.conta_crm_tarea_ia r
   where r.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and r.creado_at >= (date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid')
$$;
revoke all on function public._conta_crm_tarea_ia_hoy(uuid) from public, anon;
grant execute on function public._conta_crm_tarea_ia_hoy(uuid) to authenticated, service_role;

create or replace function public.conta_crm_tarea_ia_material(p_cuenta uuid, p_que text, p_tarea uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare t public.conta_crm_tarea; v_hoy integer; v_tope constant integer := 300; v_personas jsonb;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if coalesce(p_que, '') not in ('pasos', 'resumen', 'dictado') then raise exception 'No se sabe qué pedir a la IA.' using errcode = '22023'; end if;
  v_hoy := public._conta_crm_tarea_ia_hoy(p_cuenta);
  if v_hoy >= v_tope then
    raise exception 'Hoy ya se ha usado la IA % veces en las tareas de esta cuenta, el tope del día. Mañana vuelve a funcionar.', v_hoy using errcode = '54000';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'nombre', p.nombre) order by p.nombre), '[]') into v_personas from public.conta_crm_canal_personas(p_cuenta) p;
  if p_que = 'dictado' then
    return jsonb_build_object('hoy', (now() at time zone 'Europe/Madrid')::date, 'tarea', null, 'pasos', '[]'::jsonb, 'subtareas', '[]'::jsonb, 'mensajes', '[]'::jsonb, 'personas', v_personas);
  end if;
  select * into t from public.conta_crm_tarea x where x.id = p_tarea and x.account_id = p_cuenta;
  if t.id is null then raise exception 'Esta tarea no existe o no la puedes ver.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'tarea', jsonb_build_object('titulo', t.titulo, 'detalle', t.detalle, 'estado', t.estado, 'vence', (t.vence_at at time zone 'Europe/Madrid')::date,
      'cliente', (select r.titulo from public.conta_crm_registro r where r.id = t.registro_id),
      'responsable', (select p.nombre from public.conta_crm_canal_personas(p_cuenta) p where p.user_id = t.responsable_id)),
    'pasos', (select coalesce(jsonb_agg(jsonb_build_object('texto', p.texto, 'hecho', p.hecho_at is not null) order by p.lista, p.orden), '[]') from public.conta_crm_tarea_punto p where p.tarea_id = t.id),
    'subtareas', (select coalesce(jsonb_agg(jsonb_build_object('titulo', s.titulo, 'estado', s.estado) order by s.creado_at), '[]') from public.conta_crm_tarea s where s.padre_id = t.id),
    'mensajes', (select coalesce(jsonb_agg(jsonb_build_object('autor', coalesce(per.nombre, c.datos ->> 'bitrix_autor', 'Alguien'), 'dia', to_char(c.creado_at at time zone 'Europe/Madrid', 'DD/MM/YYYY'), 'texto', left(c.texto, 4000))
                                  order by c.creado_at, c.id), '[]')
                   from (select * from public.conta_crm_comentario x where x.objeto = 'tarea' and x.objeto_id = t.id and x.tipo = 'mensaje' and x.borrado_at is null
                          order by x.creado_at desc, x.id desc limit 200) c
                   left join public.conta_crm_canal_personas(p_cuenta) per on per.user_id = c.autor_id),
    'personas', v_personas);
end $$;
revoke all on function public.conta_crm_tarea_ia_material(uuid, text, uuid) from public, anon;
grant execute on function public.conta_crm_tarea_ia_material(uuid, text, uuid) to authenticated, service_role;

create or replace function public.conta_crm_tarea_ia_guardar(p_cuenta uuid, p_tarea uuid, p_que text, p_resultado jsonb, p_mensajes integer,
                                                             p_modelo text, p_tokens_entrada integer, p_tokens_salida integer) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if p_tarea is not null and (not exists (select 1 from public.conta_crm_tarea t where t.id = p_tarea and t.account_id = p_cuenta)
                              or not coalesce(public._conta_crm_tarea_permiso(p_tarea, false), false)) then
    raise exception 'Esta tarea no existe o no la puedes ver.' using errcode = '42501';
  end if;
  insert into public.conta_crm_tarea_ia (account_id, tarea_id, que, resultado, mensajes, pedido_por, modelo, tokens_entrada, tokens_salida)
  values (p_cuenta, p_tarea, p_que, p_resultado, greatest(0, coalesce(p_mensajes, 0)), auth.uid(), left(p_modelo, 80), p_tokens_entrada, p_tokens_salida)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.conta_crm_tarea_ia_guardar(uuid, uuid, text, jsonb, integer, text, integer, integer) from public, anon;
grant execute on function public.conta_crm_tarea_ia_guardar(uuid, uuid, text, jsonb, integer, text, integer, integer) to authenticated, service_role;
