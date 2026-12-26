-- supabase/migrations/20261226T1200_lzr0vh_btar_toda_tarea_nueva.sql
--
-- BTAR · TODA TAREA NUEVA NACE EN LOS DOS SITIOS, SE CREE DONDE SE CREE (Julio, 26/12/2026), con interruptor por despacho y la marca
-- «Solo en Sumied» en la tarea. Nace APAGADO: lo enciende un administrador en «Copia de Bitrix24».
--   · conta_crm.tareas_todas_desde: desde cuándo. Lo de antes no se toca; apagarlo no para las copias que ya haya;
--   · conta_crm_tarea.de_persona: la ha puesto una persona. Lo apunta un disparador al crearla, mirando qué función la crea: las del
--     sistema («Contestar a…», las automáticas, las de cobros, notificaciones, certificados, citas y automatizaciones) no están en
--     su lista y se quedan en Sumied. Una función nueva que cree tareas tampoco está: antes de menos que de más;
--   · conta_crm_tarea_espejo_nuevas: pone la copia a las que tocan; crearla en Bitrix24 lo hace conta-crm-tarea-espejo, como hasta
--     ahora. Van a Bitrix24 quien la lleva, quien la creó y quien participa, si están en activo allí. A nadie más;
--   · conta_crm_tarea_espejo.abierta: en estas y en las traídas, si cambia quien la lleva, entra. Las cinco nacidas en Sumied que ya
--     iban en espejo siguen con su gente cerrada, como están.
-- Lo nuevo de Bitrix24 lo trae la misma función del reloj, con conta-bitrix-leer.
-- AÑADE columnas, funciones y un disparador; CAMBIA cinco funciones, con su respaldo. Ninguna tarea entra en espejo al aplicarla; solo se
-- marcan como abiertas las copias traídas. Nada en el camino del pedido. Se puede pasar dos veces.
-- cambia: public.conta_crm · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea_espejo · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea_crear · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_leer · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_adoptar · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tarea_espejo_despertar · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- cambia: public.conta_crm_tareas_clave_estado · prueba: supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1200_lzr0vh_btar_toda_tarea_nueva.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_crear(uuid,jsonb)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._respaldar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._respaldar_funcion('public.conta_crm_tarea_espejo_adoptar(uuid,text[])', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._respaldar_funcion('public.conta_crm_tarea_espejo_despertar()', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._respaldar_funcion('public.conta_crm_tareas_clave_estado(uuid)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');

alter table public.conta_crm add column if not exists tareas_todas_desde timestamptz, add column if not exists tareas_todas_por_name text;
comment on column public.conta_crm.tareas_todas_desde is 'BTAR · Desde cuándo toda tarea nueva nace en Sumied y en Bitrix24. Null: apagado.';
alter table public.conta_crm_tarea add column if not exists de_persona boolean, add column if not exists solo_sumied boolean not null default false;
comment on column public.conta_crm_tarea.de_persona is 'BTAR · La ha puesto una persona (no el sistema). Null: es de antes de que se apuntara.';
comment on column public.conta_crm_tarea.solo_sumied is 'BTAR · «Solo en Sumied»: no se crea en Bitrix24.';
alter table public.conta_crm_tarea_espejo add column if not exists abierta boolean not null default false;
comment on column public.conta_crm_tarea_espejo.abierta is 'BTAR · Quien la lleve entra en la copia aunque no estuviera al ponerla.';
update public.conta_crm_tarea_espejo e set abierta = true from public.conta_crm_tarea t where t.id = e.tarea_id and t.externo_id is not null and not e.abierta;

-- ── 1 · Quién la ha puesto ──
create or replace function public._conta_crm_tarea_e_de_persona() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pila text; v_raiz public.conta_crm_tarea;
begin
  -- La siguiente de una que se repite es como la primera.
  if new.serie_id is not null then
    select * into v_raiz from public.conta_crm_tarea where serie_id = new.serie_id or id = new.serie_id order by creado_at desc limit 1;
    if v_raiz.id is not null then
      new.de_persona := coalesce(v_raiz.de_persona, v_raiz.creada_por is not null and v_raiz.regla_id is null and v_raiz.origen is null);
      new.solo_sumied := v_raiz.solo_sumied;
      return new;
    end if;
  end if;
  get diagnostics v_pila = pg_context;
  new.de_persona := auth.uid() is not null and new.origen is null and new.regla_id is null and new.externo_id is null and not exists (
    select 1 from regexp_matches(v_pila, '(?:function |function ")([a-z0-9_.]+)(?:\(|")', 'g') m
     where regexp_replace(m[1], '^public\.', '') <> all (array['_conta_crm_tarea_e_de_persona', 'conta_crm_tarea_crear', 'conta_crm_cliente_tarea',
       'conta_crm_tarea_desde_plantilla', 'conta_crm_tarea_lanzar', 'conta_crm_agente_accion_hacer']));
  if new.padre_id is not null and not new.solo_sumied then
    new.solo_sumied := coalesce((select p.solo_sumied from public.conta_crm_tarea p where p.id = new.padre_id), false);
  end if;
  return new;
end $$;
revoke all on function public._conta_crm_tarea_e_de_persona() from public, anon, authenticated;
drop trigger if exists conta_crm_tarea_e_de_persona on public.conta_crm_tarea;
create trigger conta_crm_tarea_e_de_persona before insert on public.conta_crm_tarea for each row execute function public._conta_crm_tarea_e_de_persona();

CREATE OR REPLACE FUNCTION public.conta_crm_tarea_crear(p_cuenta uuid, p_datos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := gen_random_uuid(); v_registro uuid; v_conv uuid; p jsonb; v_i int := 0; u text;
begin
  v_registro := nullif(p_datos ->> 'registro_id', '')::uuid;
  v_conv := nullif(p_datos ->> 'conversacion_id', '')::uuid;
  if v_conv is not null and v_registro is null then
    select c.registro_id into v_registro from public.conta_crm_canal_conversacion c where c.id = v_conv;
  end if;
  insert into public.conta_crm_tarea (id, account_id, registro_id, conversacion_id, padre_id, titulo, detalle, vence_at, empieza_at,
                                      responsable_id, estado, prioridad, etiquetas, estimado_min, pide_aprobacion, repetir, plantilla_id, solo_sumied)
  values (v_id, p_cuenta, v_registro, v_conv, nullif(p_datos ->> 'padre_id', '')::uuid, p_datos ->> 'titulo', p_datos ->> 'detalle',
          nullif(p_datos ->> 'vence_at', '')::timestamptz, nullif(p_datos ->> 'empieza_at', '')::timestamptz,
          nullif(p_datos ->> 'responsable_id', '')::uuid, nullif(p_datos ->> 'estado', ''),
          coalesce((p_datos ->> 'prioridad')::smallint, 0),
          coalesce((select array_agg(e) from jsonb_array_elements_text(coalesce(p_datos -> 'etiquetas', '[]')) e), '{}'),
          nullif(p_datos ->> 'estimado_min', '')::int, coalesce((p_datos ->> 'pide_aprobacion')::boolean, false),
          case when jsonb_typeof(p_datos -> 'repetir') = 'object' then p_datos -> 'repetir' end,
          nullif(p_datos ->> 'plantilla_id', '')::uuid, coalesce((p_datos ->> 'solo_sumied')::boolean, false));
  for p in select * from jsonb_array_elements(coalesce(p_datos -> 'puntos', '[]')) loop
    v_i := v_i + 1;
    insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, responsable_id, vence_at)
    values (p_cuenta, v_id, coalesce(nullif(p ->> 'lista', ''), 'Lista de verificación'), v_i,
            case when jsonb_typeof(p) = 'string' then p #>> '{}' else p ->> 'texto' end,
            nullif(p ->> 'responsable_id', '')::uuid, nullif(p ->> 'vence_at', '')::timestamptz);
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'colaboradores', '[]')) loop
    insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
    values (v_id, u::uuid, p_cuenta, 'colaborador', auth.uid()) on conflict (tarea_id, user_id) do update set papel = 'colaborador';
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'observadores', '[]')) loop
    insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
    values (v_id, u::uuid, p_cuenta, 'observador', auth.uid()) on conflict (tarea_id, user_id) do nothing;
  end loop;
  for u in select jsonb_array_elements_text(coalesce(p_datos -> 'depende_de', '[]')) loop
    insert into public.conta_crm_tarea_dependencia (tarea_id, depende_de, account_id) values (v_id, u::uuid, p_cuenta) on conflict do nothing;
  end loop;
  if nullif(p_datos ->> 'recordatorio_at', '') is not null then
    insert into public.conta_crm_tarea_recordatorio (account_id, tarea_id, at) values (p_cuenta, v_id, (p_datos ->> 'recordatorio_at')::timestamptz);
  end if;
  return v_id;
end $function$;

-- ── 2 · Cuáles van, y con quién ──
create or replace function public._conta_crm_bitrix_de_usuario(p_cuenta uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select b.bitrix_id from public.conta_crm_bitrix_usuario b
   where b.account_id = p_cuenta and b.activo and b.bitrix_id ~ '^[1-9][0-9]*$' and p_user is not null
     and public._conta_crm_usuario_de_bitrix(p_cuenta, b.bitrix_id) = p_user
   order by b.bitrix_id::bigint limit 1
$$;
revoke all on function public._conta_crm_bitrix_de_usuario(uuid, uuid) from public, anon, authenticated;

/* Por qué una tarea sin copia no la tiene. Null: no le toca (o el interruptor está apagado). «va»: entra en la próxima vuelta. */
create or replace function public._conta_crm_tarea_espejo_falta(t public.conta_crm_tarea) returns text
language sql stable security definer set search_path = public as $$
  select case
    when t.externo_id is not null or not coalesce(t.de_persona, false) or t.archivado_at is not null then null
    when exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = t.id) then null
    when not exists (select 1 from public.conta_crm c where c.account_id = t.account_id and c.crm = 'bitrix24' and c.tareas_ref is not null
                       and coalesce(c.actualizar, false) and c.tareas_todas_desde <= t.creado_at) then null
    when t.solo_sumied then 'solo_sumied'
    when public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) in ('hecha', 'cancelada') then null
    when t.responsable_id is null then 'sin_responsable'
    when public._conta_crm_bitrix_de_usuario(t.account_id, t.responsable_id) is null then 'responsable_sin_bitrix'
    else 'va' end
$$;
revoke all on function public._conta_crm_tarea_espejo_falta(public.conta_crm_tarea) from public, anon, authenticated;

create or replace function public.conta_crm_tarea_espejo_nuevas(p_cuenta uuid, p_dueno text) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n int;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el servidor.' using errcode = '42501'; end if;
  if coalesce(p_dueno, '') !~ '^[1-9][0-9]*$' then raise exception 'Hay que decir de quién es la clave.' using errcode = '22023'; end if;
  with van as (
    select t.* from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.de_persona and public._conta_crm_tarea_espejo_falta(t) = 'va'
       -- Una subtarea espera a que su madre tenga número allí, si la madre también va.
       and not exists (select 1 from public.conta_crm_tarea m where m.id = t.padre_id and public._conta_crm_tarea_espejo_falta(m) = 'va')
       and not exists (select 1 from public.conta_crm_tarea_espejo m where m.tarea_id = t.padre_id and m.encendido and m.bitrix_id is null)
     order by t.creado_at, t.id limit 20)
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente, abierta)
  select v.id, v.account_id, g.gente, true from van v cross join lateral (
    -- Primero quien la lleva y el dueño de la clave: con más de 20, los que no pueden faltar.
    select array_agg(y.b order by y.o) gente from (
      select x.b, min(x.o) o from (
        select 1 o, public._conta_crm_bitrix_de_usuario(v.account_id, v.responsable_id) b
        union all select 2, p_dueno
        union all select 3, public._conta_crm_bitrix_de_usuario(v.account_id, v.creada_por)
        union all select 4, public._conta_crm_bitrix_de_usuario(v.account_id, p.user_id) from public.conta_crm_tarea_persona p where p.tarea_id = v.id) x
       where x.b is not null group by x.b order by min(x.o) limit 20) y) g
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.conta_crm_tarea_espejo_nuevas(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_nuevas(uuid, text) to service_role;

/* Si ha cambiado quien la lleva, entra en la copia. p_bitrix: quien la lleva allí. Solo en las abiertas. */
create or replace function public.conta_crm_tarea_espejo_sumar(p_tarea uuid, p_bitrix text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el servidor.' using errcode = '42501'; end if;
  foreach v in array array[p_bitrix, (select public._conta_crm_bitrix_de_usuario(t.account_id, t.responsable_id) from public.conta_crm_tarea t where t.id = p_tarea)] loop
    -- Con la lista llena sale el último; los dos primeros son quien la llevaba y el dueño de la clave.
    update public.conta_crm_tarea_espejo e set gente = case when cardinality(e.gente) < 20 then e.gente || v else e.gente[1:19] || v end
     where e.tarea_id = p_tarea and e.abierta and v ~ '^[1-9][0-9]*$' and not (v = any (e.gente));
  end loop;
end $$;
revoke all on function public.conta_crm_tarea_espejo_sumar(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_sumar(uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.conta_crm_tarea_espejo_leer(p_tarea uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'espejo', jsonb_build_object('bitrix_id', e.bitrix_id, 'chat_id', e.chat_id, 'creando_at', e.creando_at, 'gente', to_jsonb(e.gente), 'base', e.base, 'leido_hasta', e.leido_hasta, 'abierta', e.abierta,
      'madre', (select m.bitrix_id from public.conta_crm_tarea_espejo m where m.tarea_id = t.padre_id and m.encendido)),
    'tarea', jsonb_build_object('titulo', t.titulo, 'detalle', coalesce(t.detalle, ''), 'estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at), 'prioridad', t.prioridad,
      'vence_at', t.vence_at, 'responsable_id', t.responsable_id, 'cambiado_at', t.cambiado_at),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('bitrix_id', g, 'user_id', u, 'nombre', case when u is null then coalesce(public._conta_crm_bitrix_nombre(t.account_id, g), 'otra persona') else public._conta_crm_persona_nombre(t.account_id, u) end)), '[]'::jsonb)
                   from unnest(e.gente) g cross join lateral (select public._conta_crm_usuario_de_bitrix(t.account_id, g) u) z),
    'puntos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'lista', p.lista, 'texto', p.texto, 'hecho', p.hecho_at is not null, 'orden', p.orden)
                 order by (select min(x.orden) from public.conta_crm_tarea_punto x where x.tarea_id = p.tarea_id and x.lista = p.lista), p.lista, p.orden, p.id), '[]'::jsonb)
                 from public.conta_crm_tarea_punto p where p.tarea_id = t.id),
    'comentarios', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'autor_id', c.autor_id, 'autor', public._conta_crm_persona_nombre(t.account_id, c.autor_id), 'texto', c.texto,
                 'respuesta_a', c.respuesta_a, 'borrado', c.borrado_at is not null) order by c.creado_at, c.id), '[]'::jsonb)
                 from public.conta_crm_comentario c where c.objeto = 'tarea' and c.objeto_id = t.id and c.tipo = 'mensaje'),
    'archivos', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ruta', a.ruta, 'nombre', a.nombre, 'bytes', a.bytes, 'comentario_id', a.comentario_id, 'subido_por', a.subido_por,
                 'autor', public._conta_crm_persona_nombre(t.account_id, a.subido_por), 'borrado', a.borrado_at is not null) order by a.creado_at, a.id), '[]'::jsonb)
                 from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = t.id),
    'pares', (select coalesce(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'sumied_id', r.sumied_id, 'bitrix_id', r.bitrix_id, 'base', r.base, 'estado', r.estado, 'enviado_at', r.enviado_at)), '[]'::jsonb)
                 from public.conta_crm_tarea_espejo_par r where r.tarea_id = t.id))
    from public.conta_crm_tarea_espejo e join public.conta_crm_tarea t on t.id = e.tarea_id where e.tarea_id = p_tarea
$function$;

create or replace function public.conta_crm_tarea_espejo_adoptar(p_tarea uuid, p_gente text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea; v_gente text[]; v_mensajes int; v_archivos int; v_antes int;
begin
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  if t.id is null then raise exception 'Esa tarea no existe.' using errcode = 'P0002'; end if;
  if t.externo_crm is distinct from 'bitrix24' or coalesce(t.externo_id, '') !~ '^[0-9]+$' then raise exception 'Esa tarea no se trajo de Bitrix24.' using errcode = '22023'; end if;
  if t.archivado_at is not null then return jsonb_build_object('puesta', false, 'porque', 'archivada'); end if;
  if exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = p_tarea or (e.account_id = t.account_id and e.bitrix_id = t.externo_id)) then
    return jsonb_build_object('puesta', false, 'porque', 'ya la tenía');
  end if;
  -- La gente, sin repetir y en su orden; la tabla admite 20.
  select array_agg(g order by o) into v_gente from (
    select g, min(o) o from unnest(p_gente) with ordinality x(g, o) where g ~ '^[1-9][0-9]*$' group by g order by min(o) limit 20) y;
  if v_gente is null then raise exception 'Hay que decir quién participa.' using errcode = '22023'; end if;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente, bitrix_id, abierta) values (p_tarea, t.account_id, v_gente, t.externo_id, true);

  -- Un mensaje del chat queda con su pareja. Uno de los comentarios antiguos («c123») no está en el chat: se da por cerrado,
  -- para que ni se mande ni se busque allí. Uno borrado en Sumied no se borra allí por poner la copia.
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'comentario', c.id::text, c.datos ->> 'bitrix_id', jsonb_build_object('s', c.texto, 'b', c.texto),
         case when c.borrado_at is null and c.datos ->> 'bitrix_id' ~ '^[0-9]+$' then 'copiado' else 'borrado' end
    from public.conta_crm_comentario c
   where c.objeto = 'tarea' and c.objeto_id = p_tarea and c.tipo = 'mensaje' and c.datos ->> 'bitrix_id' ~ '^c?[0-9]+$'
  on conflict do nothing;
  get diagnostics v_mensajes = row_count;
  -- El número del archivo en Bitrix24 va en su ruta (rutaDe, traerTarea.ts).
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'archivo', a.id::text, substring(a.ruta from '/b24-([0-9]+)-'), '{}'::jsonb, case when a.borrado_at is null then 'copiado' else 'borrado' end
    from public.conta_crm_archivo a
   where a.objeto = 'tarea' and a.objeto_id = p_tarea and a.ruta ~ '/b24-[0-9]+-'
  on conflict do nothing;
  get diagnostics v_archivos = row_count;
  -- Lo que ya se había escrito en Sumied es de antes de la copia: no se manda. Queda cerrado, con un número que allí no existe.
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'comentario', c.id::text, 'antes:' || c.id, '{}'::jsonb, 'borrado' from public.conta_crm_comentario c
   where c.objeto = 'tarea' and c.objeto_id = p_tarea and c.tipo = 'mensaje' and coalesce(c.datos ->> 'bitrix_id', '') !~ '^c?[0-9]+$'
  union all
  select p_tarea, 'archivo', a.id::text, 'antes:' || a.id, '{}'::jsonb, 'borrado' from public.conta_crm_archivo a
   where a.objeto = 'tarea' and a.objeto_id = p_tarea and a.ruta !~ '/b24-[0-9]+-'
  on conflict do nothing;
  get diagnostics v_antes = row_count;
  return jsonb_build_object('puesta', true, 'mensajes', v_mensajes, 'archivos', v_archivos, 'antiguos', v_antes);
end $$;
revoke all on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) to service_role;

/* Las cuentas con el interruptor puesto y la copia funcionando. */
create or replace function public.conta_crm_tareas_todas_cuentas() returns table (account_id uuid, portal text)
language sql stable security definer set search_path = public as $$
  select c.account_id, c.portal from public.conta_crm c
   where c.crm = 'bitrix24' and coalesce(c.actualizar, false) and c.tareas_ref is not null and c.tareas_todas_desde is not null
$$;
revoke all on function public.conta_crm_tareas_todas_cuentas() from public, anon, authenticated;
grant execute on function public.conta_crm_tareas_todas_cuentas() to service_role;

create or replace function public.conta_crm_tarea_espejo_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_crm_tarea_espejo e where public._conta_crm_tarea_espejo_toca(e))
     and not exists (select 1 from public.conta_crm_tareas_todas_cuentas()) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-crm-tarea-espejo.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-tarea-espejo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_crm_tarea_espejo_despertar() from public, anon, authenticated;

-- ── 3 · Lo que ven y tocan las personas ──
create or replace function public.conta_crm_tareas_todas(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_cuenta = any (public.current_user_account_ids()::uuid[]) and exists (select 1 from public.conta_crm_tareas_todas_cuentas() c where c.account_id = p_cuenta)
$$;
revoke all on function public.conta_crm_tareas_todas(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_todas(uuid) to authenticated;

create or replace function public.conta_crm_tareas_todas_poner(p_account uuid, p_si boolean) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c public.conta_crm;
begin
  if not public.current_user_is_admin_or_manager_of(p_account) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  select * into c from public.conta_crm where account_id = p_account and crm = 'bitrix24' for update;
  if c.account_id is null then raise exception 'Esta cuenta no tiene conectado Bitrix24.' using errcode = 'P0002'; end if;
  if not coalesce(p_si, false) then
    update public.conta_crm set tareas_todas_desde = null, tareas_todas_por_name = null where account_id = p_account and crm = 'bitrix24';
    return jsonb_build_object('frase', 'Apagado: las tareas nuevas se quedan donde se creen. Las que ya van en los dos sitios siguen igual.');
  end if;
  if c.tareas_ref is null then raise exception 'Primero guarda el webhook de tareas.' using errcode = '22023'; end if;
  if not coalesce(c.actualizar, false) then raise exception '«Actualizar Bitrix24» está apagado en la conexión: enciéndelo antes.' using errcode = '22023'; end if;
  update public.conta_crm set tareas_todas_desde = coalesce(tareas_todas_desde, now()), tareas_todas_por_name = public._conta_crm_persona_nombre(p_account, auth.uid())
   where account_id = p_account and crm = 'bitrix24';
  return jsonb_build_object('frase', 'Encendido: desde ahora, toda tarea nueva que ponga una persona nace en Sumied y en Bitrix24.');
end $$;
revoke all on function public.conta_crm_tareas_todas_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_tareas_todas_poner(uuid, boolean) to authenticated;

create or replace function public.conta_crm_tareas_clave_estado(p_account uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.current_user_is_admin_or_manager_of(p_account) then (
    select jsonb_build_object('portal', c.portal, 'clave', c.tareas_ref is not null, 'quien', c.tareas_por_name, 'cuando', c.tareas_at,
             'todas_desde', c.tareas_todas_desde, 'todas_quien', c.tareas_todas_por_name)
      from public.conta_crm c where c.account_id = p_account and c.crm = 'bitrix24') end
$$;
revoke all on function public.conta_crm_tareas_clave_estado(uuid) from public, anon;
grant execute on function public.conta_crm_tareas_clave_estado(uuid) to authenticated, service_role;

create or replace function public.conta_crm_tarea_espejo_falta(p_tarea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t public.conta_crm_tarea; v text;
begin
  if auth.uid() is null or not public._conta_crm_tarea_permiso(p_tarea, false) then return null; end if;
  select * into t from public.conta_crm_tarea where id = p_tarea;
  v := public._conta_crm_tarea_espejo_falta(t);
  return case when v is not null then jsonb_build_object('porque', v, 'puedo', public._conta_crm_tarea_permiso(p_tarea, true)) end;
end $$;
revoke all on function public.conta_crm_tarea_espejo_falta(uuid) from public, anon;
grant execute on function public.conta_crm_tarea_espejo_falta(uuid) to authenticated;

create or replace function public.conta_crm_tarea_solo_sumied(p_tarea uuid, p_si boolean) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea;
begin
  if auth.uid() is null or not public._conta_crm_tarea_permiso(p_tarea, true) then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  if exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = p_tarea) then raise exception 'Esta tarea ya está en Bitrix24: puedes parar su copia.' using errcode = '22023'; end if;
  if t.solo_sumied is distinct from p_si then
    update public.conta_crm_tarea set solo_sumied = p_si where id = p_tarea;
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
    values (t.account_id, 'tarea', p_tarea, 'sistema', auth.uid(), public._conta_crm_persona_nombre(t.account_id, auth.uid()) || case when p_si then ' la dejó solo en Sumied' else ' la manda también a Bitrix24' end,
            jsonb_build_object('accion', 'espejo'));
  end if;
  return p_si;
end $$;
revoke all on function public.conta_crm_tarea_solo_sumied(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_tarea_solo_sumied(uuid, boolean) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
