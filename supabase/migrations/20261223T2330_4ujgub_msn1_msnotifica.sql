-- supabase/migrations/20261223T2330_4ujgub_msn1_msnotifica.sql
--
-- MSN1 · Lo que manda MsNotifica entra en Sumied (Julio, 23/12). MsNotifica recoge las notificaciones electrónicas de los clientes
-- del despacho y, por cada una, hace un POST a una dirección web con un JSON y un ZIP en base64 con los documentos; espera un 200,
-- reintenta hasta cinco veces (una por hora) y deja reenviar a mano (https://msnotifica.com/integraciones/).
--
--   1. conta_msnotifica_direccion: la dirección que se pega en MsNotifica. Una viva por despacho. Solo se guarda la huella de su
--      clave: la dirección entera se enseña una vez, al crearla. Crear otra anula la anterior.
--   2. conta_msnotifica_entrada: cada envío, tal como llegó (sin el ZIP, que va al bucket privado). Uno repetido no se duplica:
--      suma en «veces».
--   3. conta_msnotifica_apuntar: en UNA transacción, el envío, la tarea del CRM y sus documentos. Si algo falla no queda nada a
--      medias, la función contesta 500 y MsNotifica lo repite.
--
-- Lo que NO hace, a propósito: MsNotifica no publica los campos de su JSON, así que aquí no se lee ni la fecha, ni el organismo, ni
-- el plazo, y la notificación no entra todavía en la bandeja de Certificados y notificaciones (conta_cyn_notificacion los exige). El
-- cliente se busca por los NIF que vengan en el envío: solo vale si uno, y uno solo, es de un cliente del despacho.
--
-- Solo añade. Nada se envía a clientes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T2330_4ujgub_msn1_msnotifica.down.sql

-- ── 1 · La dirección ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_msnotifica_direccion (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  clave_huella  text not null unique check (clave_huella ~ '^[0-9a-f]{64}$'),
  creada_at     timestamptz not null default now(),
  creada_por    uuid,
  anulada_at    timestamptz
);
create unique index if not exists conta_msnotifica_direccion_viva on public.conta_msnotifica_direccion (account_id) where anulada_at is null;
comment on table public.conta_msnotifica_direccion is
  'MSN1 · La dirección a la que MsNotifica manda las notificaciones de un despacho: una viva por cuenta. clave_huella es el sha256 de la clave; la clave no se guarda.';

-- ── 2 · Lo recibido ──────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_msnotifica_entrada (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  huella        text not null check (huella ~ '^[0-9a-f]{64}$'),
  cuerpo        jsonb not null,
  nifs          text[] not null default '{}',
  party_id      uuid,
  tarea_id      uuid references public.conta_crm_tarea(id) on delete set null,
  recibida_at   timestamptz not null default now(),
  veces         integer not null default 1,
  ultima_at     timestamptz not null default now(),
  unique (account_id, huella)
);
create index if not exists conta_msnotifica_entrada_fecha_idx on public.conta_msnotifica_entrada (account_id, recibida_at desc);
comment on table public.conta_msnotifica_entrada is
  'MSN1 · Cada envío de MsNotifica, tal como llegó y sin el ZIP (sus documentos cuelgan de la tarea). huella: sha256 del cuerpo entero; el mismo envío otra vez solo suma en veces.';

-- Las dos son del servidor: los envíos llevan datos fiscales y se ven por su tarea, con los permisos de la tarea.
alter table public.conta_msnotifica_direccion enable row level security;
alter table public.conta_msnotifica_entrada enable row level security;
revoke all on public.conta_msnotifica_direccion, public.conta_msnotifica_entrada from anon, authenticated;
grant all on public.conta_msnotifica_direccion, public.conta_msnotifica_entrada to service_role;

-- ── 3 · Crear la dirección (quien cambia los ajustes del despacho) ───────────────────────────────────────────────────

-- Devuelve la clave UNA vez. La pantalla compone la dirección con ella.
create or replace function public.conta_msnotifica_direccion_crear(p_cuenta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien cambia los ajustes del despacho crea la dirección de MsNotifica.' using errcode = '42501';
  end if;
  update public.conta_msnotifica_direccion set anulada_at = now() where account_id = p_cuenta and anulada_at is null;
  insert into public.conta_msnotifica_direccion (account_id, clave_huella, creada_por)
  values (p_cuenta, encode(sha256(convert_to(v_clave, 'UTF8')), 'hex'), auth.uid());
  return v_clave;
end $$;

-- ── 4 · Apuntar un envío (solo el servidor) ──────────────────────────────────────────────────────────────────────────

-- El cliente del despacho al que apuntan los NIF del envío: uno y solo uno. Solo clientes (conta_gestoria_cliente), no proveedores ni
-- organismos, y nunca una empresa de la propia cuenta: el NIF del despacho puede venir como apoderado.
create or replace function public._conta_msnotifica_cliente(p_cuenta uuid, p_nifs text[]) returns uuid
language sql stable security definer set search_path = public as $$
  select min(x.party_id::text)::uuid from (
    select distinct g.party_id
      from public.conta_gestoria_cliente g
      join public.party p on p.id = g.party_id and p.account_id = g.account_id
     where g.account_id = p_cuenta
       and public.conta_nif_normal(p.tax_id) = any (select public.conta_nif_normal(n) from unnest(p_nifs) n)
       and not exists (select 1 from public.company c where c.account_id = p_cuenta
                          and public.conta_nif_normal(c.tax_id) = public.conta_nif_normal(p.tax_id))) x
  having count(*) = 1
$$;

-- p_archivos: [{"ruta", "nombre", "tipo_mime", "bytes"}], ya subidos al bucket conta-crm. p_avisos: lo que no se ha podido abrir.
create or replace function public.conta_msnotifica_apuntar(p_cuenta uuid, p_huella text, p_cuerpo jsonb, p_nifs text[],
                                                          p_archivos jsonb, p_avisos text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_nueva boolean; v_party uuid; v_cliente text; v_tarea uuid; v_resp uuid; v_n int := jsonb_array_length(p_archivos);
begin
  if auth.uid() is not null then raise exception 'Solo el servidor apunta lo que manda MsNotifica.' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_archivos) a where coalesce(a ->> 'ruta', '') not like p_cuenta::text || '/%') then
    raise exception 'La ruta de un documento no es de esta cuenta.' using errcode = '42501';
  end if;

  insert into public.conta_msnotifica_entrada as e (account_id, huella, cuerpo, nifs)
  values (p_cuenta, p_huella, p_cuerpo, coalesce(p_nifs, '{}'))
  on conflict (account_id, huella) do update set veces = e.veces + 1, ultima_at = now()
  returning e.id, e.veces = 1, e.tarea_id into v_id, v_nueva, v_tarea;
  if not v_nueva then return jsonb_build_object('resultado', 'repetida', 'tarea_id', v_tarea); end if;

  v_party := public._conta_msnotifica_cliente(p_cuenta, p_nifs);
  if v_party is not null then
    select p.name into v_cliente from public.party p where p.id = v_party and p.account_id = p_cuenta;
    select r.user_id into v_resp from public.conta_crm_responsable_de(p_cuenta, v_party, 'fiscal') r;
  end if;
  -- Sin cliente o sin quien lo lleve: quien recibe las tareas sin responsable (ajuste de Certificados y notificaciones).
  if v_resp is null then
    select a.responsable_id into v_resp from public.conta_cyn_ajuste a
     where a.account_id = p_cuenta and public._conta_crm_usuario_activo(p_cuenta, a.responsable_id);
  end if;

  insert into public.conta_crm_tarea (account_id, party_id, titulo, detalle, vence_at, responsable_id, prioridad, etiquetas,
                                      origen, auto_clave, auto_motivo)
  values (p_cuenta, v_party, left('Revisar notificación · ' || coalesce(nullif(btrim(v_cliente), ''), 'cliente por identificar'), 200),
          concat_ws(E'\n\n',
            'La ha mandado MsNotifica con ' || case v_n when 0 then 'ningún documento' when 1 then '1 documento' else v_n || ' documentos' end || '.',
            case when v_party is null then 'Sumied no ha podido saber de qué cliente es: míralo en el documento.'
                 else 'Cliente encontrado por su NIF: compruébalo con el documento.' end,
            'Mira el plazo en el documento: puede estar ya corriendo. La fecha de esta tarea es para revisarla, no el plazo del organismo.',
            nullif(array_to_string(p_avisos, E'\n'), '')),
          (public._conta_crm_habiles((now() at time zone 'Europe/Madrid')::date, 1) + time '12:00') at time zone 'Europe/Madrid',
          v_resp, 3, array['notificación', 'MsNotifica'], 'automatica', 'msnotifica:' || v_id::text, 'plazo')
  returning id into v_tarea;

  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  select p_cuenta, 'tarea', v_tarea, a ->> 'ruta', left(a ->> 'nombre', 255), a ->> 'tipo_mime', (a ->> 'bytes')::bigint
    from jsonb_array_elements(p_archivos) with ordinality x(a, orden) order by orden;

  update public.conta_msnotifica_entrada set party_id = v_party, tarea_id = v_tarea where id = v_id;
  return jsonb_build_object('resultado', 'creada', 'tarea_id', v_tarea, 'party_id', v_party, 'responsable_id', v_resp);
end $$;

revoke all on function public.conta_msnotifica_direccion_crear(uuid) from public, anon;
grant execute on function public.conta_msnotifica_direccion_crear(uuid) to authenticated;
revoke all on function public._conta_msnotifica_cliente(uuid, text[]) from public, anon, authenticated;
revoke all on function public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]) from public, anon, authenticated;
grant execute on function public._conta_msnotifica_cliente(uuid, text[]) to service_role;
grant execute on function public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
