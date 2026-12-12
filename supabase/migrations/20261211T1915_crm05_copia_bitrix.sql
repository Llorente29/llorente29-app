-- supabase/migrations/20261211T1915_crm05_copia_bitrix.sql
--
-- CRM05 · La copia de TODO el Bitrix24 de una cuenta en el CRM de Sumied, siempre al día y en un solo sentido
-- (proyecto «CRM y Renta», encargo 4, paso 1; Julio 11/12/2026, punto 11 del arranque). Sirve para el Bitrix24 de
-- cualquier despacho: la conexión es la de conta_crm (una por cuenta). Bitrix24 SOLO SE LEE.
--
--   1. Origen externo en el núcleo: columnas nuevas (admiten nulos) externo_crm / externo_id en objeto, embudo, paso
--      y registro (más externo_url y externo_borrado_at en registro), con índice único: lo copiado no se duplica.
--   2. Lo copiado es de solo lectura en Sumied: un disparador NUEVO rechaza cambiar o borrar una fila con externo_id
--      salvo la propia copia (origen «copia_bitrix»). Deja pasar lo que sella la base al apuntar historial
--      (ultima_actividad_at, actualizado_at): en Sumied se puede añadir historial suyo, no cambiar lo de Bitrix.
--   3. Tablas nuevas: conta_crm_bitrix_copia (estado por cuenta: interruptor, cursores, última pasada, error),
--      conta_crm_bitrix_crudo (lo leído de Bitrix tal cual, sin campos sensibles, con su huella) y
--      conta_crm_bitrix_usuario (usuarios de Bitrix emparejados por correo con los de Sumied).
--   4. Funciones: guardar lo leído (servidor), proyectar el crudo al núcleo (servidor), el estado para la pantalla,
--      el interruptor y «Ponerse al día ahora» (administrador del CRM).
--   5. pg_cron: cada 5 minutos despierta a conta-crm-bitrix-copia para las cuentas con la copia encendida.
--      Apagada de serie en todas: la enciende un administrador en «Estado de la copia».
--
-- Unión (nunca duplicar): una ficha nueva de Bitrix que case por correo o NIF con UNA ficha hecha a mano en el CRM se
-- queda con esa ficha; si casan varias, se crea aparte y sale en «Pendiente de revisar». El cliente de Sumied (party)
-- se enlaza por NIF (único por cuenta).
--
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261211_crm05_copia_bitrix_prueba.sql
-- cambia: public.conta_crm_embudo · prueba: supabase/staging/sql/20261211_crm05_copia_bitrix_prueba.sql
-- cambia: public.conta_crm_paso · prueba: supabase/staging/sql/20261211_crm05_copia_bitrix_prueba.sql
-- (Un disparador NUEVO en cada una, «conta_crm_*_externo»: no toca ninguna fila; el CRM no está en el camino del pedido.)
-- No cambia nada que exista: añade columnas que admiten nulos, un disparador nuevo, tablas, funciones y un trabajo de
-- pg_cron. Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261211T1915_crm05_copia_bitrix.down.sql

-- ── 1 · Origen externo en el núcleo ────────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_objeto   add column if not exists externo_crm text, add column if not exists externo_id text;
alter table public.conta_crm_embudo   add column if not exists externo_crm text, add column if not exists externo_id text;
alter table public.conta_crm_paso     add column if not exists externo_crm text, add column if not exists externo_id text;
alter table public.conta_crm_registro add column if not exists externo_crm text, add column if not exists externo_id text,
  add column if not exists externo_url text, add column if not exists externo_borrado_at timestamptz;
comment on column public.conta_crm_registro.externo_id is
  'CRM05 · De dónde viene una ficha copiada de un CRM externo («deal:123», «lead:45», «t1032:7»). Con valor, la ficha es de solo lectura en Sumied.';
comment on column public.conta_crm_registro.externo_borrado_at is 'CRM05 · Cuándo se vio borrada en el CRM externo. No se borra en Sumied.';

create unique index if not exists conta_crm_objeto_externo_key   on public.conta_crm_objeto   (account_id, externo_crm, externo_id) where externo_id is not null;
create unique index if not exists conta_crm_embudo_externo_key   on public.conta_crm_embudo   (account_id, externo_crm, externo_id) where externo_id is not null;
create unique index if not exists conta_crm_paso_externo_key     on public.conta_crm_paso     (account_id, externo_crm, externo_id) where externo_id is not null;
create unique index if not exists conta_crm_registro_externo_key on public.conta_crm_registro (account_id, externo_crm, externo_id) where externo_id is not null;

-- ── 2 · Lo copiado no se cambia en Sumied ──────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_externo_solo_lectura() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.externo_id is null or public._conta_crm_origen() = 'copia_bitrix' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'conta_crm_registro'
     and to_jsonb(new) - array['ultima_actividad_at', 'actualizado_at'] = to_jsonb(old) - array['ultima_actividad_at', 'actualizado_at'] then
    return new;
  end if;
  raise exception 'Esto viene de %: se cambia allí (botón «Abrir en %»).', coalesce(old.externo_crm, 'otro CRM'), coalesce(old.externo_crm, 'el CRM')
    using errcode = '42501';
end $$;
comment on function public._conta_crm_externo_solo_lectura() is 'CRM05 · Lo copiado de un CRM externo solo lo cambia la copia.';

drop trigger if exists conta_crm_registro_externo on public.conta_crm_registro;
create trigger conta_crm_registro_externo before update or delete on public.conta_crm_registro
  for each row execute function public._conta_crm_externo_solo_lectura();
drop trigger if exists conta_crm_embudo_externo on public.conta_crm_embudo;
create trigger conta_crm_embudo_externo before update or delete on public.conta_crm_embudo
  for each row execute function public._conta_crm_externo_solo_lectura();
drop trigger if exists conta_crm_paso_externo on public.conta_crm_paso;
create trigger conta_crm_paso_externo before update or delete on public.conta_crm_paso
  for each row execute function public._conta_crm_externo_solo_lectura();

-- ── 3 · Tablas de la copia ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_bitrix_copia (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  encendida boolean not null default false,
  encendida_at timestamptz,
  encendida_por_name text,
  -- Por tipo: {"lead": {"desde": "2026-12-11T18:00:00+01:00"}, ...}. Sin cursor, se trae todo (la carga inicial).
  cursores jsonb not null default '{}'::jsonb check (jsonb_typeof(cursores) = 'object'),
  carga_inicial_at timestamptz,
  ultima_pasada_at timestamptz,
  ultima_pasada jsonb,
  ultimo_error text,
  ultimo_error_at timestamptz,
  -- Una pasada a la vez por cuenta: la que empieza lo coge hasta esta hora.
  ocupada_hasta timestamptz,
  creado_at timestamptz not null default now()
);
comment on table public.conta_crm_bitrix_copia is 'CRM05 · El estado de la copia de Bitrix24 de cada cuenta: interruptor (apagado de serie), cursores y última pasada.';

create table if not exists public.conta_crm_bitrix_crudo (
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- lead, contact, company, deal, t<entityTypeId> (procesos inteligentes), tipo (los procesos), categoria, etapa.
  tipo text not null check (tipo ~ '^[a-z][a-z0-9_]{0,39}$'),
  bitrix_id text not null check (length(bitrix_id) between 1 and 80),
  -- Lo normalizado por la función (título, etapa, responsable, correo, NIF…): de aquí proyecta la base.
  n jsonb not null default '{}'::jsonb check (jsonb_typeof(n) = 'object'),
  -- La fila de Bitrix tal cual, sin los campos sensibles (contraseñas, certificados, IBAN), que no se piden nunca.
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  huella text not null,
  modificado_bitrix timestamptz,
  leido_at timestamptz not null default now(),
  borrado_bitrix_at timestamptz,
  proyectado_huella text,
  primary key (account_id, tipo, bitrix_id)
);
create index if not exists conta_crm_bitrix_crudo_pendiente_idx on public.conta_crm_bitrix_crudo (account_id)
  where proyectado_huella is distinct from huella;
comment on table public.conta_crm_bitrix_crudo is 'CRM05 · Lo leído de Bitrix24, tal cual y sin campos sensibles. Permite rehacer la copia sin volver a pedirla.';

create table if not exists public.conta_crm_bitrix_usuario (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id text not null,
  nombre text,
  correo text,
  activo boolean,
  user_id uuid,
  leido_at timestamptz not null default now(),
  primary key (account_id, bitrix_id)
);
comment on table public.conta_crm_bitrix_usuario is 'CRM05 · Los usuarios de Bitrix24 y su usuario de Sumied (por correo). Sin usuario no se crea cuenta.';

alter table public.conta_crm_bitrix_copia enable row level security;
alter table public.conta_crm_bitrix_crudo enable row level security;
alter table public.conta_crm_bitrix_usuario enable row level security;
drop policy if exists conta_crm_bitrix_copia_ver on public.conta_crm_bitrix_copia;
create policy conta_crm_bitrix_copia_ver on public.conta_crm_bitrix_copia for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
drop policy if exists conta_crm_bitrix_usuario_ver on public.conta_crm_bitrix_usuario;
create policy conta_crm_bitrix_usuario_ver on public.conta_crm_bitrix_usuario for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (select public._conta_crm_mi_rol()) = 'administrador');
-- El crudo: lo ve quien ve la ficha copiada (la ficha de Sumied enseña su historial y campos de Bitrix).
drop policy if exists conta_crm_bitrix_crudo_ver on public.conta_crm_bitrix_crudo;
create policy conta_crm_bitrix_crudo_ver on public.conta_crm_bitrix_crudo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and (
    (select public._conta_crm_mi_rol()) = 'administrador'
    or exists (select 1 from public.conta_crm_registro r
                where r.account_id = conta_crm_bitrix_crudo.account_id and r.externo_crm = 'bitrix24'
                  and r.externo_id = conta_crm_bitrix_crudo.tipo || ':' || conta_crm_bitrix_crudo.bitrix_id)));
revoke insert, update, delete on public.conta_crm_bitrix_copia, public.conta_crm_bitrix_crudo, public.conta_crm_bitrix_usuario from anon, authenticated;
grant select on public.conta_crm_bitrix_copia, public.conta_crm_bitrix_crudo, public.conta_crm_bitrix_usuario to authenticated;
grant all on public.conta_crm_bitrix_copia, public.conta_crm_bitrix_crudo, public.conta_crm_bitrix_usuario to service_role;

-- ── 4 · Funciones ──────────────────────────────────────────────────────────────────────────────────────────────────

-- 4a · Empezar una pasada: coge la cuenta (si nadie la tiene) y devuelve sus cursores. Null si está ocupada o apagada.
create or replace function public.conta_crm_bitrix_empezar(p_cuenta uuid, p_minutos int default 4)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  update public.conta_crm_bitrix_copia
     set ocupada_hasta = now() + make_interval(mins => greatest(1, least(p_minutos, 15)))
   where account_id = p_cuenta and encendida and (ocupada_hasta is null or ocupada_hasta < now())
  returning jsonb_build_object('cursores', cursores, 'carga_inicial', carga_inicial_at is null) into v;
  return v;
end $$;

-- 4b · Terminar una pasada: cursores nuevos, resumen y error (si lo hubo). Suelta la cuenta.
create or replace function public.conta_crm_bitrix_terminar(p_cuenta uuid, p_cursores jsonb, p_resumen jsonb, p_error text, p_al_dia boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.conta_crm_bitrix_copia
     set cursores = coalesce(p_cursores, cursores),
         ultima_pasada_at = now(),
         ultima_pasada = p_resumen,
         ultimo_error = p_error,
         ultimo_error_at = case when p_error is null then ultimo_error_at else now() end,
         carga_inicial_at = case when carga_inicial_at is null and p_al_dia and p_error is null then now() else carga_inicial_at end,
         ocupada_hasta = null
   where account_id = p_cuenta;
end $$;

-- 4c · Guardar lo leído de un tipo: [{"id": "12", "n": {...}, "datos": {...}, "modificado": "...", "borrado": false}].
-- Solo cambia la fila si cambia su huella. Devuelve cuántas nuevas, cambiadas e iguales.
create or replace function public.conta_crm_bitrix_guardar(p_cuenta uuid, p_tipo text, p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_nuevas int := 0; v_cambiadas int := 0; v_total int;
begin
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'p_filas: una lista.' using errcode = '22023'; end if;
  v_total := jsonb_array_length(p_filas);
  with f as (
    select x ->> 'id' as id, coalesce(x -> 'n', '{}') as n, coalesce(x -> 'datos', '{}') as datos,
           (x ->> 'modificado')::timestamptz as modificado, coalesce((x ->> 'borrado')::boolean, false) as borrado,
           md5(coalesce(x -> 'n', '{}')::text || coalesce(x -> 'datos', '{}')::text || coalesce(x ->> 'borrado', 'false')) as huella
      from jsonb_array_elements(p_filas) x
     where nullif(x ->> 'id', '') is not null
  ), ins as (
    insert into public.conta_crm_bitrix_crudo as c (account_id, tipo, bitrix_id, n, datos, huella, modificado_bitrix, borrado_bitrix_at)
    select p_cuenta, p_tipo, f.id, f.n, f.datos, f.huella, f.modificado, case when f.borrado then now() end from f
    on conflict (account_id, tipo, bitrix_id) do update
       set n = case when excluded.borrado_bitrix_at is not null then c.n else excluded.n end,
           datos = case when excluded.borrado_bitrix_at is not null then c.datos else excluded.datos end,
           huella = excluded.huella, modificado_bitrix = coalesce(excluded.modificado_bitrix, c.modificado_bitrix),
           leido_at = now(), borrado_bitrix_at = coalesce(c.borrado_bitrix_at, excluded.borrado_bitrix_at)
     where c.huella is distinct from excluded.huella
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_nuevas, v_cambiadas from ins;
  return jsonb_build_object('nuevas', v_nuevas, 'cambiadas', v_cambiadas, 'iguales', v_total - v_nuevas - v_cambiadas);
end $$;

-- 4d · Los usuarios de Bitrix: [{"id": "1", "nombre": "...", "correo": "...", "activo": true}], emparejados por correo
-- con los usuarios de Sumied de la cuenta (user_profiles + auth.users).
create or replace function public.conta_crm_bitrix_usuarios(p_cuenta uuid, p_usuarios jsonb)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v_n int;
begin
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, user_id, leido_at)
  select p_cuenta, x ->> 'id', nullif(trim(x ->> 'nombre'), ''), lower(nullif(trim(x ->> 'correo'), '')), (x ->> 'activo')::boolean,
         (select min(p.user_id::text)::uuid from public.user_profiles p join auth.users u on u.id = p.user_id
           where p.account_id = p_cuenta and lower(u.email) = lower(nullif(trim(x ->> 'correo'), ''))
          having count(distinct p.user_id) = 1),
         now()
    from jsonb_array_elements(p_usuarios) x where nullif(x ->> 'id', '') is not null
  on conflict (account_id, bitrix_id) do update
     set nombre = excluded.nombre, correo = excluded.correo, activo = excluded.activo, user_id = excluded.user_id, leido_at = now();
  get diagnostics v_n = row_count;
  return jsonb_build_object('usuarios', v_n);
end $$;

-- 4e · Proyectar el crudo al núcleo: tipos de ficha, embudos, pasos y fichas. Solo lo que cambió (huella).
-- El crudo normalizado («n») lo escribe la función; aquí no se interpreta Bitrix, solo se copia.
--   tipo «tipo»       n: {nombre, nombre_plural}                       → conta_crm_objeto (externo_id = clave del tipo)
--   tipo «categoria»  n: {tipo, nombre, orden}  (id «<tipo>:<cat>»)    → conta_crm_embudo
--   tipo «etapa»      n: {tipo, categoria, nombre, orden, cierre}      → conta_crm_paso
--   fichas            n: {titulo, categoria, etapa, responsable, telefono, correo, nif, importe, url, creado}
create or replace function public.conta_crm_bitrix_proyectar(p_cuenta uuid, p_max int default 5000)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; v_obj uuid; v_emb uuid; v_paso uuid; v_reg uuid; v_resp uuid; v_party uuid; v_eid text;
  v_fichas int := 0; v_unidas int := 0; v_casan int; v_revisar int := 0; v_meta int := 0; v_borradas int := 0;
begin
  perform set_config('conta_crm.origen', 'copia_bitrix', true);

  -- Tipos de ficha.
  for r in select * from public.conta_crm_bitrix_crudo
            where account_id = p_cuenta and tipo = 'tipo' and proyectado_huella is distinct from huella loop
    insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural, modulo, orden, externo_crm, externo_id)
    values (p_cuenta, 'bx_' || r.bitrix_id, left(coalesce(r.n ->> 'nombre', r.bitrix_id), 60), left(coalesce(r.n ->> 'nombre_plural', r.n ->> 'nombre', r.bitrix_id), 60),
            'bitrix24', coalesce((r.n ->> 'orden')::int, 900), 'bitrix24', r.bitrix_id)
    on conflict (account_id, externo_crm, externo_id) where externo_id is not null do update
       set nombre = excluded.nombre, nombre_plural = excluded.nombre_plural,
           archivado_at = case when r.borrado_bitrix_at is null then null else coalesce(conta_crm_objeto.archivado_at, now()) end;
    update public.conta_crm_bitrix_crudo set proyectado_huella = huella where account_id = p_cuenta and tipo = r.tipo and bitrix_id = r.bitrix_id;
    v_meta := v_meta + 1;
  end loop;

  -- Embudos.
  for r in select * from public.conta_crm_bitrix_crudo
            where account_id = p_cuenta and tipo = 'categoria' and proyectado_huella is distinct from huella loop
    select id into v_obj from public.conta_crm_objeto where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = r.n ->> 'tipo';
    continue when v_obj is null;
    insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, orden, externo_crm, externo_id)
    values (p_cuenta, v_obj, 'bx_' || substr(md5(r.bitrix_id), 1, 12), left(coalesce(nullif(trim(r.n ->> 'nombre'), ''), 'Embudo ' || r.bitrix_id), 60),
            coalesce((r.n ->> 'orden')::int, 0), 'bitrix24', r.bitrix_id)
    on conflict (account_id, externo_crm, externo_id) where externo_id is not null do update
       set nombre = excluded.nombre, orden = excluded.orden,
           archivado_at = case when r.borrado_bitrix_at is null then null else coalesce(conta_crm_embudo.archivado_at, now()) end;
    update public.conta_crm_bitrix_crudo set proyectado_huella = huella where account_id = p_cuenta and tipo = r.tipo and bitrix_id = r.bitrix_id;
    v_meta := v_meta + 1;
  end loop;

  -- Pasos.
  for r in select * from public.conta_crm_bitrix_crudo
            where account_id = p_cuenta and tipo = 'etapa' and proyectado_huella is distinct from huella loop
    select id into v_emb from public.conta_crm_embudo
     where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = (r.n ->> 'tipo') || ':' || (r.n ->> 'categoria');
    continue when v_emb is null;
    insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, cierre, externo_crm, externo_id)
    values (p_cuenta, v_emb, 'bx_' || substr(md5(r.bitrix_id), 1, 12), left(coalesce(nullif(trim(r.n ->> 'nombre'), ''), r.bitrix_id), 60),
            coalesce((r.n ->> 'orden')::int, 0), nullif(r.n ->> 'cierre', ''), 'bitrix24', r.bitrix_id)
    on conflict (account_id, externo_crm, externo_id) where externo_id is not null do update
       set nombre = excluded.nombre, orden = excluded.orden, cierre = excluded.cierre, embudo_id = excluded.embudo_id,
           archivado_at = case when r.borrado_bitrix_at is null then null else coalesce(conta_crm_paso.archivado_at, now()) end;
    update public.conta_crm_bitrix_crudo set proyectado_huella = huella where account_id = p_cuenta and tipo = r.tipo and bitrix_id = r.bitrix_id;
    v_meta := v_meta + 1;
  end loop;

  -- Fichas.
  for r in select * from public.conta_crm_bitrix_crudo
            where account_id = p_cuenta and tipo not in ('tipo', 'categoria', 'etapa') and proyectado_huella is distinct from huella
            order by modificado_bitrix nulls first limit greatest(p_max, 1) loop
    v_eid := r.tipo || ':' || r.bitrix_id;
    select id into v_obj from public.conta_crm_objeto where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = r.tipo;
    continue when v_obj is null;
    v_emb := null; v_paso := null;
    if r.n ? 'categoria' then
      select id into v_emb from public.conta_crm_embudo where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = r.tipo || ':' || (r.n ->> 'categoria');
    end if;
    if v_emb is not null and r.n ? 'etapa' then
      select id into v_paso from public.conta_crm_paso where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = r.n ->> 'etapa';
    end if;
    select user_id into v_resp from public.conta_crm_bitrix_usuario where account_id = p_cuenta and bitrix_id = r.n ->> 'responsable';
    v_party := null;
    if nullif(r.n ->> 'nif', '') is not null then
      select id into v_party from public.party where account_id = p_cuenta and tax_id = public.party_nif(r.n ->> 'nif');
    end if;

    select id into v_reg from public.conta_crm_registro where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = v_eid;
    if v_reg is null and r.borrado_bitrix_at is null then
      -- Unión: una sola ficha hecha a mano con el mismo correo o NIF.
      select (array_agg(id))[1], count(*) into v_reg, v_casan
        from (select id from public.conta_crm_registro
               where account_id = p_cuenta and externo_id is null and archivado_at is null
                 and ((nullif(r.n ->> 'correo', '') is not null and lower(correo) = lower(r.n ->> 'correo'))
                   or (nullif(r.n ->> 'nif', '') is not null and nif = r.n ->> 'nif'))
               limit 2) x;
      if v_casan > 1 then
        v_reg := null; v_revisar := v_revisar + 1;
        update public.conta_crm_bitrix_crudo set n = n || '{"revisar": "varias fichas de Sumied casan por correo o NIF"}'::jsonb
         where account_id = p_cuenta and tipo = r.tipo and bitrix_id = r.bitrix_id;
      end if;
      if v_reg is not null then
        update public.conta_crm_registro set externo_crm = 'bitrix24', externo_id = v_eid where id = v_reg;
        v_unidas := v_unidas + 1;
      end if;
    end if;

    if v_reg is null then
      if r.borrado_bitrix_at is null then
        insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, responsable_id, telefono, correo, nif,
                                               importe, origen, party_id, externo_crm, externo_id, externo_url, creado_at)
        values (p_cuenta, v_obj, v_emb, v_paso, left(coalesce(nullif(trim(r.n ->> 'titulo'), ''), 'Sin título (' || v_eid || ')'), 200), v_resp,
                nullif(r.n ->> 'telefono', ''), nullif(r.n ->> 'correo', ''), nullif(r.n ->> 'nif', ''), (r.n ->> 'importe')::numeric,
                'bitrix24', v_party, 'bitrix24', v_eid, r.n ->> 'url', coalesce((r.n ->> 'creado')::timestamptz, now()));
        v_fichas := v_fichas + 1;
      end if;
    else
      update public.conta_crm_registro
         set objeto_id = v_obj, embudo_id = v_emb, paso_id = v_paso,
             titulo = left(coalesce(nullif(trim(r.n ->> 'titulo'), ''), titulo), 200),
             responsable_id = v_resp, telefono = coalesce(nullif(r.n ->> 'telefono', ''), telefono),
             correo = coalesce(nullif(r.n ->> 'correo', ''), correo), nif = coalesce(nullif(r.n ->> 'nif', ''), nif),
             importe = (r.n ->> 'importe')::numeric, party_id = coalesce(party_id, v_party), externo_url = r.n ->> 'url',
             externo_borrado_at = r.borrado_bitrix_at
       where id = v_reg;
      v_fichas := v_fichas + 1;
      if r.borrado_bitrix_at is not null then v_borradas := v_borradas + 1; end if;
    end if;
    update public.conta_crm_bitrix_crudo set proyectado_huella = huella where account_id = p_cuenta and tipo = r.tipo and bitrix_id = r.bitrix_id;
  end loop;

  return jsonb_build_object('fichas', v_fichas, 'unidas', v_unidas, 'revisar', v_revisar, 'embudos_y_pasos', v_meta, 'borradas', v_borradas,
                            'quedan', (select count(*) from public.conta_crm_bitrix_crudo where account_id = p_cuenta and proyectado_huella is distinct from huella));
end $$;

-- 4f · El estado para la pantalla «Estado de la copia» (administrador del CRM de la cuenta).
create or replace function public.conta_crm_bitrix_estado(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (p_cuenta = any (public.current_user_account_ids()) and public._conta_crm_mi_rol() = 'administrador') then
    raise exception 'Solo un administrador del CRM ve el estado de la copia.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'conectada', exists (select 1 from public.conta_crm where account_id = p_cuenta and crm = 'bitrix24' and url_ref is not null),
    'portal', (select portal from public.conta_crm where account_id = p_cuenta and crm = 'bitrix24'),
    'copia', (select to_jsonb(c) - 'cursores' - 'ocupada_hasta' from public.conta_crm_bitrix_copia c where c.account_id = p_cuenta),
    'tipos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'nombre', o.nombre_plural, 'en_bitrix', t.vivas, 'borradas', t.borradas,
                                          'en_sumied', (select count(*) from public.conta_crm_registro g
                                                         where g.account_id = p_cuenta and g.externo_crm = 'bitrix24' and g.objeto_id = o.id
                                                           and g.externo_borrado_at is null),
                                          'por_copiar', t.pendientes) order by o.orden, t.tipo)
        from (select tipo, count(*) filter (where borrado_bitrix_at is null) vivas, count(*) filter (where borrado_bitrix_at is not null) borradas,
                     count(*) filter (where proyectado_huella is distinct from huella) pendientes
                from public.conta_crm_bitrix_crudo where account_id = p_cuenta and tipo not in ('tipo', 'categoria', 'etapa') group by tipo) t
        left join public.conta_crm_objeto o on o.account_id = p_cuenta and o.externo_crm = 'bitrix24' and o.externo_id = t.tipo), '[]'::jsonb),
    'embudos', (select count(*) from public.conta_crm_embudo where account_id = p_cuenta and externo_crm = 'bitrix24' and archivado_at is null),
    'usuarios', (select count(*) from public.conta_crm_bitrix_usuario where account_id = p_cuenta),
    'sin_usuario', coalesce((select jsonb_agg(jsonb_build_object('nombre', nombre, 'correo', correo,
                                                'fichas', (select count(*) from public.conta_crm_bitrix_crudo c
                                                            where c.account_id = p_cuenta and c.n ->> 'responsable' = u.bitrix_id and c.borrado_bitrix_at is null))
                                             order by nombre)
                               from public.conta_crm_bitrix_usuario u where u.account_id = p_cuenta and u.user_id is null and coalesce(u.activo, true)), '[]'::jsonb),
    'revisar', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'id', bitrix_id, 'titulo', n ->> 'titulo', 'url', n ->> 'url', 'porque', n ->> 'revisar'))
                           from (select * from public.conta_crm_bitrix_crudo where account_id = p_cuenta and n ? 'revisar' limit 200) x), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- 4g · Encender o apagar la copia (administrador del CRM). Encenderla no escribe nada en Bitrix24: solo lo lee.
create or replace function public.conta_crm_bitrix_encender(p_cuenta uuid, p_encendida boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_quien text;
begin
  if not (p_cuenta = any (public.current_user_account_ids()) and public._conta_crm_mi_rol() = 'administrador') then
    raise exception 'Solo un administrador del CRM enciende o apaga la copia.' using errcode = '42501';
  end if;
  if p_encendida and not exists (select 1 from public.conta_crm where account_id = p_cuenta and crm = 'bitrix24' and url_ref is not null) then
    raise exception 'Esta cuenta no tiene Bitrix24 conectado.' using errcode = 'P0002';
  end if;
  select coalesce(display_name, 'Alguien') into v_quien from public.user_profiles where user_id = auth.uid() and account_id = p_cuenta limit 1;
  insert into public.conta_crm_bitrix_copia (account_id, encendida, encendida_at, encendida_por_name)
  values (p_cuenta, p_encendida, now(), v_quien)
  on conflict (account_id) do update set encendida = excluded.encendida, encendida_at = now(), encendida_por_name = excluded.encendida_por_name;
  if p_encendida then perform public._conta_crm_bitrix_despertar(p_cuenta); end if;
  return jsonb_build_object('encendida', p_encendida,
    'frase', case when p_encendida then 'Copia encendida: la primera pasada empieza ya y luego una cada 5 minutos.' else 'Copia apagada: lo copiado se queda como está.' end);
end $$;

-- 4h · Despertar a la función (una cuenta, o todas las encendidas). Sin cron_secret no despierta: lo dice el estado.
create or replace function public._conta_crm_bitrix_despertar(p_cuenta uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_secreto text; v_n int := 0; c record;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return 0; end if;
  for c in select account_id from public.conta_crm_bitrix_copia
            where encendida and (p_cuenta is null or account_id = p_cuenta) and (ocupada_hasta is null or ocupada_hasta < now()) loop
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-bitrix-copia',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('accion', 'pasada', 'cuenta', c.account_id), timeout_milliseconds := 150000);
    v_n := v_n + 1;
  end loop;
  return v_n;
exception when others then
  raise log 'CRM05 · no se ha podido despertar la copia de Bitrix24: %', sqlerrm;
  return v_n;
end $$;

-- 4i · «Ponerse al día ahora» (administrador del CRM).
create or replace function public.conta_crm_bitrix_ahora(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not (p_cuenta = any (public.current_user_account_ids()) and public._conta_crm_mi_rol() = 'administrador') then
    raise exception 'Solo un administrador del CRM.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_crm_bitrix_copia where account_id = p_cuenta and encendida) then
    return jsonb_build_object('frase', 'La copia está apagada: enciéndela primero.');
  end if;
  if public._conta_crm_bitrix_despertar(p_cuenta) = 0 then
    return jsonb_build_object('frase', 'Ya hay una pasada en marcha: en unos minutos se ve aquí.');
  end if;
  return jsonb_build_object('frase', 'Pasada lanzada: en un par de minutos se ve aquí.');
end $$;

revoke all on function public.conta_crm_bitrix_empezar(uuid, int), public.conta_crm_bitrix_terminar(uuid, jsonb, jsonb, text, boolean),
  public.conta_crm_bitrix_guardar(uuid, text, jsonb), public.conta_crm_bitrix_usuarios(uuid, jsonb),
  public.conta_crm_bitrix_proyectar(uuid, int), public._conta_crm_bitrix_despertar(uuid) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_empezar(uuid, int), public.conta_crm_bitrix_terminar(uuid, jsonb, jsonb, text, boolean),
  public.conta_crm_bitrix_guardar(uuid, text, jsonb), public.conta_crm_bitrix_usuarios(uuid, jsonb),
  public.conta_crm_bitrix_proyectar(uuid, int), public._conta_crm_bitrix_despertar(uuid) to service_role;
revoke all on function public.conta_crm_bitrix_estado(uuid), public.conta_crm_bitrix_encender(uuid, boolean), public.conta_crm_bitrix_ahora(uuid) from public, anon;
grant execute on function public.conta_crm_bitrix_estado(uuid), public.conta_crm_bitrix_encender(uuid, boolean), public.conta_crm_bitrix_ahora(uuid)
  to authenticated, service_role;

-- ── 5 · pg_cron: cada 5 minutos, las cuentas con la copia encendida ────────────────────────────────────────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-bitrix-copia') then perform cron.unschedule('conta-crm-bitrix-copia'); end if;
    perform cron.schedule('conta-crm-bitrix-copia', '*/5 * * * *', $cron$select public._conta_crm_bitrix_despertar()$cron$);
  end if;
end $$;

-- ── 6 · Encaje con los permisos de ERP10 (si están), solo en las tablas de este fichero ────────────────────────────
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia
                and r.recurso in ('conta_crm_bitrix_copia', 'conta_crm_bitrix_crudo', 'conta_crm_bitrix_usuario') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
