-- supabase/migrations/20261219T1500_f4c2_ficha_una_lectura.sql
--
-- Ficha v4 · PR 2 (crm/ficha-v4-completa, sustituye al #1341). SOLO AÑADE: una tabla nueva y tres funciones nuevas. No cambia
-- ninguna función existente, no cambia datos al aplicarse y no toca el camino del pedido. Nada se envía a clientes.
-- Es la versión final (nunca en producción). En la rama hubo antes otra 1500 con conta_crm_ficha_base y una 1510 con la misma
-- lectura sin JIT; se pliegan aquí, y a producción llega solo esto. Conserva el nombre de la 1500 porque staging la tiene
-- registrada como pasada de verdad desde la rama (W06): así compara.sh la deshace antes de ensayar esta.
--
--   1. conta_crm_ficha_aviso_pospuesto: «Posponer este aviso» (1 día, 7 días o hasta una fecha), con motivo. Lo pospuesto
--      sale de la cuenta mientras hasta > hoy (Madrid); un aviso urgente, 7 días como mucho (regla (a) de la ficha v4). Nunca
--      se borra: «Volver a mostrar» marca deshecho_at. Va por (aviso_id, clave), sin huella: posponer es «ahora no».
--   2. conta_crm_ficha_aviso_posponer / _pospuesto_deshacer: escriben con motivo (3–200) y devuelven la frase con contenido
--      (regla 8). El tope de 7 días lo pone la base: el plazo legal es siempre urgente, y el resto se mira con
--      _conta_crm_ficha_avisos_calc (rojo = urgente) o con lo que diga la pantalla, el más estricto de los dos.
--   3. conta_crm_ficha_primera(cuenta, party, dias): la primera pantalla de la ficha en UN solo viaje (cliente, estado,
--      fichas en el CRM, relaciones, notas, tareas, fichas de embudo propias, avisos de FD9, vencimientos de FD12a y lo
--      pospuesto). SECURITY INVOKER: lee con la RLS de quien llama. SIN JIT (abajo, por qué).
--
-- Regla 9: todo con account_id. Regla 2: funciones nuevas, ninguna sobrecarga. Regla 40: cada tabla y columna, comprobada
-- ejecutando las funciones como la persona de la cuenta A en la base local de staging el 19/12 (se pega en el PR).
-- EXECUTE: el baseline lo concede a anon y authenticated por defecto; aquí se quita a public y anon y se da a
-- authenticated y service_role. Tras el real, el «sin JIT» se confirma con EXPLAIN ANALYZE en producción.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1500_f4c2_ficha_una_lectura.down.sql

-- ── 1 · Lo pospuesto ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_ficha_aviso_pospuesto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  aviso_id text not null check (aviso_id ~ '^[a-z][a-z0-9_]{1,39}$'),
  clave text not null check (length(clave) between 1 and 200),
  hasta date not null,
  urgente boolean not null default false,
  motivo text not null check (length(btrim(motivo)) between 3 and 200),
  resumen jsonb not null default '{}'::jsonb check (jsonb_typeof(resumen) = 'object'),
  por uuid,
  por_nombre text,
  at timestamptz not null default now(),
  deshecho_at timestamptz,
  deshecho_por uuid,
  deshecho_por_nombre text,
  check ((deshecho_at is null) = (deshecho_por_nombre is null))
);

comment on table public.conta_crm_ficha_aviso_pospuesto is
  'Ficha v4 · Avisos de la ficha pospuestos («Posponer este aviso»), con motivo y fecha. Mientras hasta > hoy (Madrid) el aviso sale de la cuenta; un urgente, 7 días como mucho. Nunca se borra; «Volver a mostrar» marca deshecho_at.';

create index if not exists conta_crm_ficha_aviso_pospuesto_party
  on public.conta_crm_ficha_aviso_pospuesto (account_id, party_id, hasta desc) where deshecho_at is null;

alter table public.conta_crm_ficha_aviso_pospuesto enable row level security;
drop policy if exists conta_crm_ficha_aviso_pospuesto_ver on public.conta_crm_ficha_aviso_pospuesto;
create policy conta_crm_ficha_aviso_pospuesto_ver on public.conta_crm_ficha_aviso_pospuesto for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_ficha_aviso_pospuesto from anon, authenticated;
grant select on public.conta_crm_ficha_aviso_pospuesto to authenticated;
grant all on public.conta_crm_ficha_aviso_pospuesto to service_role;

-- ── 2 · Posponer y volver a mostrar ──────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_ficha_aviso_posponer(p_cuenta uuid, p_party uuid, p_aviso text, p_clave text,
  p_hasta date, p_motivo text, p_urgente boolean default false, p_resumen jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_hoy date := public._conta_crm_hoy();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_urgente boolean := coalesce(p_urgente, false) or p_aviso = 'plazo_legal';
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe un motivo corto (de 3 a 200 letras).' using errcode = '22023';
  end if;
  if p_aviso is null or p_aviso !~ '^[a-z][a-z0-9_]{1,39}$' or p_clave is null or length(p_clave) not between 1 and 200 then
    raise exception 'Ese aviso no se reconoce.' using errcode = '22023';
  end if;
  -- Los de FD9 se miran en la base: si ahora es rojo, es urgente aunque la pantalla no lo dijera.
  if not v_urgente and exists (select 1 from public._conta_crm_ficha_avisos_calc(p_cuenta, p_party, v_hoy) a
                                where a.aviso_id = p_aviso and a.clave = p_clave and a.tono = 'rojo') then
    v_urgente := true;
  end if;
  if p_hasta is null or p_hasta <= v_hoy then
    raise exception 'Elige una fecha a partir de mañana.' using errcode = '22023';
  end if;
  if v_urgente and p_hasta > v_hoy + 7 then
    raise exception 'Un aviso urgente se pospone 7 días como mucho (hasta el %).', to_char(v_hoy + 7, 'DD/MM') using errcode = '22023';
  end if;
  if p_hasta > v_hoy + 90 then
    raise exception 'Un aviso se pospone 90 días como mucho.' using errcode = '22023';
  end if;
  -- Uno vivo por aviso: el nuevo sustituye al anterior.
  update public.conta_crm_ficha_aviso_pospuesto
     set deshecho_at = now(), deshecho_por = auth.uid(), deshecho_por_nombre = coalesce(public.conta_nombre_actor(), 'Sistema')
   where account_id = p_cuenta and party_id = p_party and aviso_id = p_aviso and clave = p_clave and deshecho_at is null;
  insert into public.conta_crm_ficha_aviso_pospuesto (account_id, party_id, aviso_id, clave, hasta, urgente, motivo, resumen, por, por_nombre)
  values (p_cuenta, p_party, p_aviso, p_clave, p_hasta, v_urgente, v_motivo,
          case when jsonb_typeof(p_resumen) = 'object' then p_resumen else '{}'::jsonb end, auth.uid(), public.conta_nombre_actor())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'hasta', p_hasta,
    'frase', format('Pospuesto hasta el %s para todos: «%s». Vuelve solo ese día.', to_char(p_hasta, 'DD/MM'), v_motivo));
end $$;

create or replace function public.conta_crm_ficha_aviso_pospuesto_deshacer(p_cuenta uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.conta_crm_ficha_aviso_pospuesto;
begin
  select * into d from public.conta_crm_ficha_aviso_pospuesto where id = p_id and account_id = p_cuenta;
  if d.id is null then raise exception 'Ese aviso pospuesto no es de esta cuenta.' using errcode = '42501'; end if;
  perform public._conta_crm_doc_cliente_ok(p_cuenta, d.party_id);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  if d.deshecho_at is not null then return jsonb_build_object('id', d.id, 'frase', 'Ya se había vuelto a mostrar.'); end if;
  update public.conta_crm_ficha_aviso_pospuesto
     set deshecho_at = now(), deshecho_por = auth.uid(), deshecho_por_nombre = coalesce(public.conta_nombre_actor(), 'Sistema')
   where id = d.id;
  return jsonb_build_object('id', d.id, 'frase', 'El aviso vuelve a salir para todos.');
end $$;

-- ── 3 · La primera pantalla, en un solo viaje y sin JIT ─────────────────────────────────────────────────────────────

-- jit = off: la consulta de vencimientos (conta_crm_obligaciones_vencen) estima un coste alto por sus funciones en lateral y
-- el JIT la compila en CADA llamada: 374 ms con JIT y 1,4 ms sin él, con cero filas; la lectura entera, de ~320 ms a ~7 ms
-- (base local de staging, 19/12). El SET vale para todo lo que se ejecuta dentro de la llamada (también
-- conta_crm_ficha_avisos y conta_crm_obligaciones_cliente) y solo durante ella.
--
-- Regla 9: todo con account_id. Regla 40: los mismos nombres que la 1500, comprobados. EXECUTE: se quita a public y anon y se
-- da a authenticated y service_role.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1510_f4c2_ficha_sin_jit.down.sql

create or replace function public.conta_crm_ficha_primera(p_cuenta uuid, p_party uuid, p_dias int default 30) returns jsonb
language plpgsql stable security invoker set search_path = public set jit = off as $$
declare v_hoy date := public._conta_crm_hoy();
begin
  -- Sin el cliente en esta cuenta (o sin ser de la cuenta), la pantalla dice «no está en esta cuenta», como antes.
  if not exists (select 1 from public.party pa where pa.account_id = p_cuenta and pa.id = p_party) then
    return jsonb_build_object('party', null);
  end if;
  return jsonb_build_object(
    'party', (select jsonb_build_object('id', pa.id, 'name', pa.name, 'tax_id', pa.tax_id, 'archived_at', pa.archived_at,
                                        'created_at', pa.created_at, 'source', pa.source)
                from public.party pa where pa.account_id = p_cuenta and pa.id = p_party),
    'estado', (select jsonb_build_object('party_id', e.party_id, 'estado', e.estado, 'estimado', e.estimado, 'revisar', e.revisar,
                                         'porque', e.porque, 'cobro_al_mes', e.cobro_al_mes, 'solo_renta', e.solo_renta,
                                         'solo_renta_porque', e.solo_renta_porque, 'fuentes', e.fuentes, 'calculado_at', e.calculado_at)
                 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party),
    'fuentes', coalesce((select jsonb_agg(jsonb_build_object('tipo', f.tipo, 'externo_id', f.externo_id, 'nombre', f.nombre, 'nif', f.nif,
                                         'correo', f.correo, 'telefono', f.telefono, 'url', f.url, 'como', f.como, 'visto_at', f.visto_at,
                                         'creado_externo', f.creado_externo, 'borrado_externo_at', f.borrado_externo_at)
                                       order by f.tipo, f.externo_id)
                          from (select * from public.conta_crm_fuente x where x.account_id = p_cuenta and x.party_id = p_party
                                 order by x.tipo, x.externo_id limit 1000) f), '[]'::jsonb),
    'duplicados', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'clase', u.clase, 'a_party', u.a_party, 'b_party', u.b_party,
                                            'motivo', u.motivo, 'papel', u.papel))
                             from (select * from public.conta_crm_duplicado x
                                    where x.account_id = p_cuenta and x.estado = 'abierta' and x.ya_no_at is null
                                      and (x.a_party = p_party or x.b_party = p_party) limit 200) u), '[]'::jsonb),
    'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tipo', n.tipo, 'texto', n.texto, 'fijada', n.fijada,
                                       'autor_id', n.autor_id, 'creado_at', n.creado_at, 'editado_at', n.editado_at) order by n.creado_at desc)
                        from (select * from public.conta_crm_cliente_nota x where x.account_id = p_cuenta and x.party_id = p_party
                                 and x.borrado_at is null order by x.creado_at desc limit 200) n), '[]'::jsonb),
    'tareas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'registro_id', t.registro_id, 'titulo', t.titulo, 'vence_at', t.vence_at,
                                        'estado', t.estado, 'hecha_at', t.hecha_at, 'responsable_id', t.responsable_id,
                                        'pausa_suspension_id', t.pausa_suspension_id, 'esperando_motivo', t.esperando_motivo) order by t.creado_at desc)
                         from (select * from public.conta_crm_tarea x where x.account_id = p_cuenta and x.party_id = p_party
                                  and x.archivado_at is null order by x.creado_at desc limit 500) t), '[]'::jsonb),
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'externo_id', r.externo_id, 'externo_url', r.externo_url,
                                           'titulo', r.titulo, 'importe', r.importe, 'paso_desde', r.paso_desde, 'creado_at', r.creado_at,
                                           'archivado_at', r.archivado_at,
                                           'embudo', case when em.id is null then null else jsonb_build_object('nombre', em.nombre) end,
                                           'paso', case when ps.id is null then null else jsonb_build_object('nombre', ps.nombre, 'orden', ps.orden, 'cierre', ps.cierre) end))
                            from (select * from public.conta_crm_registro x where x.account_id = p_cuenta and x.party_id = p_party limit 500) r
                            left join public.conta_crm_embudo em on em.id = r.embudo_id
                            left join public.conta_crm_paso ps on ps.id = r.paso_id), '[]'::jsonb),
    'avisos', public.conta_crm_ficha_avisos(p_cuenta, p_party),
    'vencimientos', coalesce((select jsonb_agg(to_jsonb(v))
                               from public.conta_crm_obligaciones_cliente(p_cuenta, p_party, coalesce(p_dias, 30)) v), '[]'::jsonb),
    'pospuestos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'aviso_id', s.aviso_id, 'clave', s.clave, 'hasta', s.hasta,
                                            'urgente', s.urgente, 'motivo', s.motivo, 'por_nombre', s.por_nombre, 'at', s.at) order by s.hasta)
                             from public.conta_crm_ficha_aviso_pospuesto s
                            where s.account_id = p_cuenta and s.party_id = p_party and s.deshecho_at is null and s.hasta > v_hoy), '[]'::jsonb),
    'hoy', v_hoy);
end $$;

comment on function public.conta_crm_ficha_primera(uuid, uuid, int) is
  'Ficha v4 · La primera pantalla de la ficha del cliente en un solo viaje (cliente, estado, fuentes, relaciones, notas, tareas, fichas de embudo, avisos FD9, vencimientos FD12a y avisos pospuestos), sin JIT. SECURITY INVOKER: lee con la RLS de quien llama.';

revoke all on function public.conta_crm_ficha_primera(uuid, uuid, int) from public, anon;
revoke all on function public.conta_crm_ficha_aviso_posponer(uuid, uuid, text, text, date, text, boolean, jsonb) from public, anon;
revoke all on function public.conta_crm_ficha_aviso_pospuesto_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_ficha_primera(uuid, uuid, int) to authenticated, service_role;
grant execute on function public.conta_crm_ficha_aviso_posponer(uuid, uuid, text, text, date, text, boolean, jsonb) to authenticated, service_role;
grant execute on function public.conta_crm_ficha_aviso_pospuesto_deshacer(uuid, uuid) to authenticated, service_role;
