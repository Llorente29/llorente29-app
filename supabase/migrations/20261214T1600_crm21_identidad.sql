-- supabase/migrations/20261214T1600_crm21_identidad.sql
--
-- CRM21 · Módulo 3 del mapa del CRM (Fichas), PR 1 de 5: la IDENTIDAD ÚNICA. Sin pantalla nueva: deja la base sobre la
-- que se construyen la lista (PR 2) y la ficha 360 (PR 3). Diagnóstico aprobado por Julio el 14/12/2026
-- (https://claude.ai/artifact/CCixA9XXeWhTxoKeUE81mG), con lo que pidió añadir ese día.
--
-- Qué hace:
--   1. Una sola unión entre el cliente de Sumied (party) y sus fuentes externas: conta_crm_fuente, una fila por cada
--      empresa, contacto, prospecto, negociación o elemento de proceso de un CRM externo (hoy Bitrix24, leído de la
--      copia de solo lectura), con el cliente al que pertenece y POR QUÉ: la unión de «Migrar Cegid»
--      (conta_gestoria_cliente), el NIF válido, el mismo correo o teléfono con el mismo nombre que una ficha ya unida,
--      o la empresa o contacto al que cuelga (negociaciones, prospectos, rentas). La fuente nunca cambia el party:
--      party es de facturación y no se toca aquí. Lo que se una a mano después (PR 4) queda con como = 'a_mano' y el
--      motor no lo pisa.
--   2. El motor de duplicados: conta_crm_duplicado guarda las propuestas (no fusiona nada): mismo nombre con una de las
--      dos sin NIF (confirmar en un clic), mismo nombre y NIF distinto (revisar a mano) y teléfono o correo compartido
--      entre fichas de nombre distinto (relación: administrador y su sociedad, o familia; nunca fusión). Los NIF de
--      relleno (el mismo NIF en 3 o más nombres distintos) no unen nada.
--   3. El estado ESTIMADO de cada cliente (conta_crm_cliente_estado), con su porqué en palabras: activo si tiene cobro
--      activo en GoCardless (mandato vivo y suscripción activa) en cualquier empresa de la cuenta (en QBO: QBO
--      INTEGRITY S.L. y Anny); inactivo si no. Marca «revisar» cuando el CRM externo dice lo contrario. Y «solo renta»
--      (lo usará el módulo de Renta). Es una estimación y lo dice: estimado = true.
--   4. Lo NUEVO del CRM externo queda localizado: visto_at es cuándo lo vio Sumied por primera vez, y una empresa o
--      contacto sin cliente de Sumied sale en el resumen («sin cliente en Sumied»). Nunca se escribe en Bitrix24.
--   5. Funciones: el motor (conta_crm_identidad_calcular: servidor o administrador del CRM), el resumen para la
--      pantalla (conta_crm_identidad_resumen: gente de la cuenta) y pg_cron cada 10 minutos para las cuentas con datos.
--
-- Solo AÑADE: tablas, funciones y un trabajo de pg_cron nuevos. No cambia ninguna fila ni ninguna función que exista.
-- Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1600_crm21_identidad.down.sql

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_fuente (
  account_id uuid not null references public.accounts(id) on delete cascade,
  crm text not null default 'bitrix24',
  tipo text not null,
  externo_id text not null,
  party_id uuid references public.party(id) on delete set null,
  como text check (como is null or como in ('gestoria', 'nif', 'correo', 'telefono', 'empresa', 'contacto', 'a_mano')),
  nombre text,
  clave_nombre text,
  nif text,
  nif_estado text not null default 'falta' check (nif_estado in ('valido', 'extranjero', 'no_valido', 'relleno', 'falta')),
  correo text,
  telefono text,
  empresa_externo text,
  contacto_externo text,
  url text,
  creado_externo timestamptz,
  borrado_externo_at timestamptz,
  visto_at timestamptz not null default now(),
  unido_at timestamptz,
  actualizado_at timestamptz not null default now(),
  primary key (account_id, crm, tipo, externo_id)
);
create index if not exists conta_crm_fuente_party_idx on public.conta_crm_fuente (party_id) where party_id is not null;
create index if not exists conta_crm_fuente_sin_idx on public.conta_crm_fuente (account_id, tipo, creado_externo desc) where party_id is null;
comment on table public.conta_crm_fuente is
  'CRM21 · La unión única entre el cliente de Sumied (party) y cada ficha de un CRM externo (empresa, contacto, prospecto, negociación, proceso), con el porqué (como). La escribe el motor conta_crm_identidad_calcular; lo hecho a mano (como = a_mano) no se pisa. Nunca se escribe en el CRM externo.';
comment on column public.conta_crm_fuente.visto_at is 'CRM21 · Cuándo la vio Sumied por primera vez: lo nuevo del CRM externo se localiza por aquí.';

create table if not exists public.conta_crm_duplicado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  clase text not null check (clase in ('confirmar', 'revisar', 'relacion')),
  a_fuente text not null,
  b_fuente text not null,
  a_party uuid references public.party(id) on delete set null,
  b_party uuid references public.party(id) on delete set null,
  motivo text not null,
  papel text check (papel is null or papel in ('administrador', 'familia')),
  estado text not null default 'abierta' check (estado in ('abierta', 'aceptada', 'descartada')),
  detectado_at timestamptz not null default now(),
  ya_no_at timestamptz,
  decidido_at timestamptz,
  decidido_por uuid,
  check (a_fuente < b_fuente)
);
create unique index if not exists conta_crm_duplicado_par_key on public.conta_crm_duplicado (account_id, a_fuente, b_fuente);
create index if not exists conta_crm_duplicado_abiertas_idx on public.conta_crm_duplicado (account_id, clase) where estado = 'abierta' and ya_no_at is null;
comment on table public.conta_crm_duplicado is
  'CRM21 · Propuestas del motor de duplicados (par de fuentes «tipo:id»): confirmar (mismo nombre, una sin NIF), revisar (mismo nombre, NIF distinto) y relacion (teléfono o correo compartido: administrador o familia, nunca fusión). No fusiona nada: lo decide una persona (PR 4).';

create table if not exists public.conta_crm_cliente_estado (
  party_id uuid primary key references public.party(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  estado text not null check (estado in ('activo', 'inactivo')),
  estimado boolean not null default true,
  revisar boolean not null default false,
  porque text not null,
  cobro_al_mes numeric,
  solo_renta boolean not null default false,
  solo_renta_porque text,
  fuentes int not null default 0,
  calculado_at timestamptz not null default now()
);
create index if not exists conta_crm_cliente_estado_cuenta_idx on public.conta_crm_cliente_estado (account_id, estado);
comment on table public.conta_crm_cliente_estado is
  'CRM21 · Estado ESTIMADO de cada cliente con su porqué: activo = cobro activo en GoCardless (mandato vivo y suscripción activa) en alguna empresa de la cuenta. revisar = el CRM externo dice lo contrario. solo_renta = el CRM externo lo marca como «solo renta». Lo calcula conta_crm_identidad_calcular.';

create table if not exists public.conta_crm_identidad (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  calculado_at timestamptz not null default now(),
  ms int,
  cifras jsonb not null default '{}'::jsonb,
  error text
);
comment on table public.conta_crm_identidad is 'CRM21 · Última pasada del motor de identidad por cuenta: cuándo, cuánto tardó y sus cifras.';

-- ── 2 · Las políticas (solo leer: escribe el motor) ──────────────────────────────────────────────────────────────

alter table public.conta_crm_fuente enable row level security;
drop policy if exists conta_crm_fuente_ver on public.conta_crm_fuente;
create policy conta_crm_fuente_ver on public.conta_crm_fuente for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

alter table public.conta_crm_duplicado enable row level security;
drop policy if exists conta_crm_duplicado_ver on public.conta_crm_duplicado;
create policy conta_crm_duplicado_ver on public.conta_crm_duplicado for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

alter table public.conta_crm_cliente_estado enable row level security;
drop policy if exists conta_crm_cliente_estado_ver on public.conta_crm_cliente_estado;
create policy conta_crm_cliente_estado_ver on public.conta_crm_cliente_estado for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

alter table public.conta_crm_identidad enable row level security;
drop policy if exists conta_crm_identidad_ver on public.conta_crm_identidad;
create policy conta_crm_identidad_ver on public.conta_crm_identidad for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

revoke all on public.conta_crm_fuente, public.conta_crm_duplicado, public.conta_crm_cliente_estado, public.conta_crm_identidad from anon;
revoke insert, update, delete on public.conta_crm_fuente, public.conta_crm_duplicado, public.conta_crm_cliente_estado, public.conta_crm_identidad from authenticated;
grant select on public.conta_crm_fuente, public.conta_crm_duplicado, public.conta_crm_cliente_estado, public.conta_crm_identidad to authenticated;

-- ── 3 · Ayudas ───────────────────────────────────────────────────────────────────────────────────────────────────

-- La clave de un nombre para compararlo: sin tildes, en minúscula, palabras de 2 o más letras y en orden
-- («Pérez García, Ana» y «ANA GARCIA PEREZ» dan lo mismo).
create or replace function public._conta_crm_clave_nombre(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(string_agg(t, ' ' order by t), '')
    from unnest(string_to_array(coalesce(public._f01_normalizar(p), ''), ' ')) t
   where length(t) > 1
$$;

-- Cómo es un NIF: válido español, identificador extranjero (RIF de Venezuela: letra y 9 cifras), no válido o falta.
create or replace function public._conta_crm_nif_estado(p text) returns text
language sql stable set search_path = public as $$
  select case when public.party_nif(p) is null then 'falta'
              when public._conta_nif_clase(p) <> '' then 'valido'
              when public.party_nif(p) ~ '^[VEJGP][0-9]{9}$' then 'extranjero'
              else 'no_valido' end
$$;

-- ── 4 · El motor ─────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_identidad_calcular(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_t0 timestamptz := clock_timestamp();
  v_fuentes_nuevas int := 0; v_fuentes_cambiadas int := 0; v_dup_nuevos int := 0; v_dup_ya_no int := 0; v_estados int := 0;
  v_cifras jsonb;
begin
  if p_cuenta is null then raise exception 'CRM21: falta la cuenta.'; end if;
  if auth.uid() is not null and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'CRM21: solo un administrador del CRM de esta cuenta puede recalcular la identidad.' using errcode = '42501';
  end if;

  -- 4a · Lo que dice hoy cada ficha del CRM externo, con su cliente de Sumied.
  create temporary table if not exists _crm21_f (
    tipo text, externo_id text, party_id uuid, como text, nombre text, clave_nombre text, nif text, nif_estado text,
    correo text, telefono text, empresa_externo text, contacto_externo text, url text, creado_externo timestamptz,
    borrado_externo_at timestamptz) on commit drop;
  truncate _crm21_f;

  insert into _crm21_f
  with cr as (
    select c.tipo, c.bitrix_id,
           case c.tipo
             when 'contact' then nullif(btrim(concat_ws(' ', c.datos ->> 'NAME', c.datos ->> 'SECOND_NAME', c.datos ->> 'LAST_NAME')), '')
             when 'lead' then coalesce(nullif(btrim(concat_ws(' ', c.datos ->> 'NAME', c.datos ->> 'SECOND_NAME', c.datos ->> 'LAST_NAME')), ''), c.n ->> 'titulo')
             else c.n ->> 'titulo' end as nombre,
           public.party_nif(c.n ->> 'nif') as nif, public._conta_crm_nif_estado(c.n ->> 'nif') as nif_estado,
           public._conta_crm_correo(c.n ->> 'correo') as correo, public._conta_crm_tel(c.n ->> 'telefono') as telefono,
           nullif(nullif(coalesce(c.datos ->> 'COMPANY_ID', c.datos ->> 'companyId'), ''), '0') as empresa_externo,
           nullif(nullif(coalesce(c.datos ->> 'CONTACT_ID', c.datos ->> 'contactId'), ''), '0') as contacto_externo,
           c.n ->> 'url' as url, (c.n ->> 'creado')::timestamptz as creado_externo, c.borrado_bitrix_at
      from public.conta_crm_bitrix_crudo c
     where c.account_id = p_cuenta and c.tipo not in ('tipo', 'categoria', 'etapa', 'campos', 'productos')
  ), cr2 as (
    select cr.*, public._conta_crm_clave_nombre(cr.nombre) as clave_nombre from cr
  ), relleno as (
    -- El mismo NIF válido en 3 o más nombres distintos: es de relleno, no une nada.
    select nif from cr2 where tipo in ('company', 'contact') and nif_estado = 'valido' and borrado_bitrix_at is null
     group by nif having count(distinct clave_nombre) >= 3
  ), p1 as (
    select cr2.tipo, cr2.bitrix_id, cr2.nombre, cr2.clave_nombre, cr2.nif,
           case when cr2.nif in (select nif from relleno) then 'relleno' else cr2.nif_estado end as nif_estado,
           cr2.correo, cr2.telefono, cr2.empresa_externo, cr2.contacto_externo, cr2.url, cr2.creado_externo, cr2.borrado_bitrix_at,
           coalesce(g.party_id, pn.id) as party_id,
           case when g.party_id is not null then 'gestoria' when pn.id is not null then 'nif' end as como
      from cr2
      left join public.conta_gestoria_cliente g
        on g.account_id = p_cuenta and g.crm = 'bitrix24'
       and ((cr2.tipo = 'company' and g.tipo_ficha = 'empresa' and g.bitrix_id = cr2.bitrix_id)
         or (cr2.tipo = 'contact' and g.tipo_ficha = 'contacto' and g.id_externo = cr2.bitrix_id))
      left join public.party pn
        on g.party_id is null and cr2.tipo in ('company', 'contact', 'lead') and cr2.nif_estado = 'valido'
       and cr2.nif not in (select nif from relleno)
       and pn.account_id = p_cuenta and pn.tax_id = cr2.nif and pn.archived_at is null
  ), mismo as (
    -- Mismo correo o teléfono Y mismo nombre que una empresa o contacto ya unido.
    select distinct on (x.tipo, x.bitrix_id) x.tipo, x.bitrix_id, y.party_id,
           case when x.correo is not null and x.correo = y.correo then 'correo' else 'telefono' end as como
      from p1 x
      join p1 y on y.party_id is not null and y.tipo in ('company', 'contact') and y.borrado_bitrix_at is null
               and x.clave_nombre is not null and y.clave_nombre = x.clave_nombre
               and ((x.correo is not null and x.correo = y.correo) or (x.telefono is not null and x.telefono = y.telefono))
     where x.party_id is null and x.tipo in ('company', 'contact', 'lead')
     order by x.tipo, x.bitrix_id, (y.tipo = 'company') desc, y.bitrix_id
  ), p2 as (
    select p1.tipo, p1.bitrix_id, p1.nombre, p1.clave_nombre, p1.nif, p1.nif_estado, p1.correo, p1.telefono,
           p1.empresa_externo, p1.contacto_externo, p1.url, p1.creado_externo, p1.borrado_bitrix_at,
           coalesce(p1.party_id, m.party_id) as party_id, coalesce(p1.como, m.como) as como
      from p1 left join mismo m on m.tipo = p1.tipo and m.bitrix_id = p1.bitrix_id
  )
  -- Lo que cuelga de una empresa o de un contacto (prospecto, negociación, proceso) es de su cliente.
  select p2.tipo, p2.bitrix_id,
         coalesce(p2.party_id, ce.party_id, cc.party_id),
         coalesce(p2.como, case when ce.party_id is not null then 'empresa' when cc.party_id is not null then 'contacto' end),
         p2.nombre, p2.clave_nombre, p2.nif, p2.nif_estado, p2.correo, p2.telefono, p2.empresa_externo, p2.contacto_externo,
         p2.url, p2.creado_externo, p2.borrado_bitrix_at
    from p2
    left join p2 ce on p2.party_id is null and p2.tipo not in ('company', 'contact') and ce.tipo = 'company' and ce.bitrix_id = p2.empresa_externo
    left join p2 cc on p2.party_id is null and p2.tipo not in ('company', 'contact') and cc.tipo = 'contact' and cc.bitrix_id = p2.contacto_externo;

  -- 4b · A la tabla, solo lo que cambia. Lo unido a mano se queda como está.
  with ins as (
    insert into public.conta_crm_fuente as f (account_id, crm, tipo, externo_id, party_id, como, nombre, clave_nombre, nif, nif_estado,
                                              correo, telefono, empresa_externo, contacto_externo, url, creado_externo, borrado_externo_at, unido_at)
    select p_cuenta, 'bitrix24', t.tipo, t.externo_id, t.party_id, t.como, t.nombre, t.clave_nombre, t.nif, t.nif_estado,
           t.correo, t.telefono, t.empresa_externo, t.contacto_externo, t.url, t.creado_externo, t.borrado_externo_at,
           case when t.party_id is not null then now() end
      from _crm21_f t
    on conflict (account_id, crm, tipo, externo_id) do update
       set party_id = case when f.como = 'a_mano' then f.party_id else excluded.party_id end,
           como = case when f.como = 'a_mano' then f.como else excluded.como end,
           unido_at = case when f.como = 'a_mano' then f.unido_at
                           when excluded.party_id is distinct from f.party_id then excluded.unido_at else f.unido_at end,
           nombre = excluded.nombre, clave_nombre = excluded.clave_nombre, nif = excluded.nif, nif_estado = excluded.nif_estado,
           correo = excluded.correo, telefono = excluded.telefono, empresa_externo = excluded.empresa_externo,
           contacto_externo = excluded.contacto_externo, url = excluded.url, creado_externo = excluded.creado_externo,
           borrado_externo_at = excluded.borrado_externo_at, actualizado_at = now()
     where (f.como is distinct from 'a_mano' and (f.party_id, f.como) is distinct from (excluded.party_id, excluded.como))
        or (f.nombre, f.clave_nombre, f.nif, f.nif_estado, f.correo, f.telefono, f.empresa_externo, f.contacto_externo, f.url,
            f.creado_externo, f.borrado_externo_at)
           is distinct from
           (excluded.nombre, excluded.clave_nombre, excluded.nif, excluded.nif_estado, excluded.correo, excluded.telefono,
            excluded.empresa_externo, excluded.contacto_externo, excluded.url, excluded.creado_externo, excluded.borrado_externo_at)
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_fuentes_nuevas, v_fuentes_cambiadas from ins;

  -- 4c · Duplicados entre empresas vivas (propuestas; nada se fusiona).
  create temporary table if not exists _crm21_d (
    clase text, a_fuente text, b_fuente text, a_party uuid, b_party uuid, motivo text, papel text) on commit drop;
  truncate _crm21_d;

  insert into _crm21_d
  with e as (
    select 'company:' || externo_id as clave, party_id, clave_nombre, nif, nif_estado, correo, telefono,
           public._conta_nif_clase(nif) as nif_clase
      from public.conta_crm_fuente
     where account_id = p_cuenta and crm = 'bitrix24' and tipo = 'company' and borrado_externo_at is null
  ), compartidos as (
    -- Un correo o teléfono en más de 4 empresas es del despacho o de una gestoría: no dice nada.
    select v from (select correo v from e where correo is not null union all select telefono from e where telefono is not null) z
     group by v having count(*) between 2 and 4
  ), nombre as (
    select a.clave a_f, b.clave b_f, a.party_id a_p, b.party_id b_p,
           case when a.nif_estado = 'valido' and b.nif_estado = 'valido' then 'revisar' else 'confirmar' end clase,
           case when a.nif_estado = 'valido' and b.nif_estado = 'valido' then 'Mismo nombre y NIF distinto'
                else 'Mismo nombre; ' || case when a.nif_estado <> 'valido' and b.nif_estado <> 'valido' then 'ninguna tiene NIF válido'
                                              else 'una de las dos no tiene NIF válido' end end motivo
      from e a join e b on a.clave < b.clave and a.clave_nombre is not null and a.clave_nombre = b.clave_nombre
     where a.party_id is distinct from b.party_id or a.party_id is null
  ), relacion as (
    select distinct on (a.clave, b.clave) a.clave a_f, b.clave b_f, a.party_id a_p, b.party_id b_p,
           case when (a.nif_clase in ('cif', 'klm')) <> (b.nif_clase in ('cif', 'klm')) and (a.nif_clase <> '' and b.nif_clase <> '')
                then 'administrador' else 'familia' end papel,
           case when a.correo is not null and a.correo = b.correo then 'Comparten correo' else 'Comparten teléfono' end motivo
      from e a join e b on a.clave < b.clave
               and ((a.correo is not null and a.correo = b.correo and a.correo in (select v from compartidos))
                 or (a.telefono is not null and a.telefono = b.telefono and a.telefono in (select v from compartidos)))
     where coalesce(a.clave_nombre, '') <> coalesce(b.clave_nombre, '') and a.party_id is distinct from b.party_id
     order by a.clave, b.clave, (a.correo is not null and a.correo = b.correo) desc
  )
  select clase, a_f, b_f, a_p, b_p, motivo, null from nombre
  union all
  select 'relacion', a_f, b_f, a_p, b_p, motivo || case papel when 'administrador' then ': persona y sociedad (¿administrador o socio?)'
                                                             else ': ¿familia o misma casa?' end, papel
    from relacion r where not exists (select 1 from nombre n where n.a_f = r.a_f and n.b_f = r.b_f);

  with up as (
    insert into public.conta_crm_duplicado as d (account_id, clase, a_fuente, b_fuente, a_party, b_party, motivo, papel)
    select p_cuenta, clase, a_fuente, b_fuente, a_party, b_party, motivo, papel from _crm21_d
    on conflict (account_id, a_fuente, b_fuente) do update
       set clase = excluded.clase, a_party = excluded.a_party, b_party = excluded.b_party, motivo = excluded.motivo,
           papel = excluded.papel, ya_no_at = null
     where (d.clase, d.a_party, d.b_party, d.motivo, d.papel) is distinct from
           (excluded.clase, excluded.a_party, excluded.b_party, excluded.motivo, excluded.papel) or d.ya_no_at is not null
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva) into v_dup_nuevos from up;

  update public.conta_crm_duplicado d set ya_no_at = now()
   where d.account_id = p_cuenta and d.ya_no_at is null and d.estado = 'abierta'
     and not exists (select 1 from _crm21_d t where t.a_fuente = d.a_fuente and t.b_fuente = d.b_fuente);
  get diagnostics v_dup_ya_no = row_count;

  -- 4d · El estado estimado de cada cliente (clientes facturables, unidos a una fuente o con ficha de gestoría).
  with base as (
    select p.id from public.party p
     where p.account_id = p_cuenta and p.archived_at is null
       and (exists (select 1 from public.party_role r where r.party_id = p.id and r.role = 'customer')
         or exists (select 1 from public.conta_gestoria_cliente g where g.party_id = p.id)
         or exists (select 1 from public.conta_crm_fuente f where f.party_id = p.id))
  ), gc as (
    select gc.party_id,
           string_agg(distinct coalesce(co.trade_name, co.legal_name, 'GoCardless'), ' y ') as empresas,
           sum((select coalesce(sum(s.al_mes), 0) from public.conta_gc_suscripcion s
                 where s.company_id = gc.company_id and s.gc_cliente_id = gc.gc_id and s.estado = 'active')) as al_mes
      from public.conta_gc_cliente gc
      left join public.company co on co.id = gc.company_id
     where gc.account_id = p_cuenta and gc.party_id is not null and gc.mandatos_vivos > 0 and gc.suscripciones_activas > 0
     group by gc.party_id
  ), calc as (
    select b.id as party_id, gc.party_id is not null as activo, gc.empresas, gc.al_mes, g.situacion,
           (select count(*) from public.conta_crm_fuente f where f.party_id = b.id)::int as fuentes
      from base b
      left join gc on gc.party_id = b.id
      left join public.conta_gestoria_cliente g on g.party_id = b.id
  ), ins as (
    insert into public.conta_crm_cliente_estado as s (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
    select c.party_id, p_cuenta,
           case when c.activo then 'activo' else 'inactivo' end, true,
           coalesce((c.activo and c.situacion = 'baja') or (not c.activo and c.situacion in ('activo', 'moroso')), false),
           case when c.activo
                then 'Cobro activo en GoCardless de ' || c.empresas ||
                     case when c.al_mes > 0 then ' (' || replace(to_char(round(c.al_mes, 2), 'FM999999990.00'), '.', ',') || ' €/mes)' else '' end ||
                     case when c.situacion = 'baja' then '. En Bitrix24 figura de baja' else '' end
                else 'Sin cobro activo en GoCardless' ||
                     case c.situacion when 'activo' then '. En Bitrix24 figura como activo'
                                      when 'moroso' then '. En Bitrix24 figura como moroso'
                                      when 'baja' then '. En Bitrix24 figura de baja'
                                      when 'solo_renta' then '. En Bitrix24 figura como solo renta'
                                      else '' end end,
           case when c.activo then round(c.al_mes, 2) end,
           coalesce(c.situacion = 'solo_renta', false),
           case when c.situacion = 'solo_renta' then 'En Bitrix24 figura como «solo renta»' ||
                case when c.activo then ', aunque tiene cobro activo en GoCardless' else '' end end,
           c.fuentes, now()
      from calc c
    on conflict (party_id) do update
       set estado = excluded.estado, revisar = excluded.revisar, porque = excluded.porque, cobro_al_mes = excluded.cobro_al_mes,
           solo_renta = excluded.solo_renta, solo_renta_porque = excluded.solo_renta_porque, fuentes = excluded.fuentes,
           calculado_at = excluded.calculado_at
     where (s.estado, s.revisar, s.porque, s.cobro_al_mes, s.solo_renta, s.solo_renta_porque, s.fuentes) is distinct from
           (excluded.estado, excluded.revisar, excluded.porque, excluded.cobro_al_mes, excluded.solo_renta, excluded.solo_renta_porque, excluded.fuentes)
    returning 1
  )
  select count(*) into v_estados from ins;

  -- 4e · Las cifras de la pasada.
  v_cifras := jsonb_build_object(
    'fuentes_nuevas', v_fuentes_nuevas, 'fuentes_cambiadas', v_fuentes_cambiadas,
    'duplicados_nuevos', v_dup_nuevos, 'duplicados_ya_no', v_dup_ya_no, 'estados_cambiados', v_estados);
  insert into public.conta_crm_identidad (account_id, calculado_at, ms, cifras, error)
  values (p_cuenta, now(), (extract(epoch from clock_timestamp() - v_t0) * 1000)::int, v_cifras, null)
  on conflict (account_id) do update set calculado_at = excluded.calculado_at, ms = excluded.ms, cifras = excluded.cifras, error = null;
  return v_cifras;
end $$;

-- ── 5 · El resumen (para la lista y la ficha; hoy, para medir) ───────────────────────────────────────────────────

create or replace function public.conta_crm_identidad_resumen(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM21: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'calculado_at', (select calculado_at from public.conta_crm_identidad where account_id = p_cuenta),
    'fuentes', coalesce((select jsonb_object_agg(tipo, jsonb_build_object('total', n, 'unidas', u, 'vivas', v))
                           from (select tipo, count(*) n, count(party_id) u, count(*) filter (where borrado_externo_at is null) v
                                   from public.conta_crm_fuente where account_id = p_cuenta group by tipo) x), '{}'::jsonb),
    'como', coalesce((select jsonb_object_agg(coalesce(como, 'sin_unir'), n)
                        from (select como, count(*) n from public.conta_crm_fuente where account_id = p_cuenta group by como) x), '{}'::jsonb),
    'nif', coalesce((select jsonb_object_agg(nif_estado, n)
                       from (select nif_estado, count(*) n from public.conta_crm_fuente
                              where account_id = p_cuenta and tipo = 'company' and borrado_externo_at is null group by nif_estado) x), '{}'::jsonb),
    'sin_cliente', jsonb_build_object(
       'empresas', (select count(*) from public.conta_crm_fuente where account_id = p_cuenta and tipo = 'company' and party_id is null and borrado_externo_at is null),
       'contactos_sueltos', (select count(*) from public.conta_crm_fuente where account_id = p_cuenta and tipo = 'contact' and party_id is null
                                and empresa_externo is null and borrado_externo_at is null),
       'contactos_de_empresa', (select count(*) from public.conta_crm_fuente where account_id = p_cuenta and tipo = 'contact' and party_id is null
                                   and empresa_externo is not null and borrado_externo_at is null)),
    'nuevas', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'externo_id', externo_id, 'nombre', nombre, 'nif', nif,
                                                            'creado', creado_externo, 'visto_at', visto_at, 'url', url) order by coalesce(creado_externo, visto_at) desc)
                          from (select * from public.conta_crm_fuente
                                 where account_id = p_cuenta and party_id is null and borrado_externo_at is null
                                   and (tipo = 'company' or (tipo = 'contact' and empresa_externo is null))
                                 order by coalesce(creado_externo, visto_at) desc limit 50) x), '[]'::jsonb),
    'duplicados', coalesce((select jsonb_object_agg(clase, n)
                              from (select clase, count(*) n from public.conta_crm_duplicado
                                     where account_id = p_cuenta and estado = 'abierta' and ya_no_at is null group by clase) x), '{}'::jsonb),
    'estado', (select jsonb_build_object('activos', count(*) filter (where estado = 'activo'), 'inactivos', count(*) filter (where estado = 'inactivo'),
                                         'revisar', count(*) filter (where revisar), 'solo_renta', count(*) filter (where solo_renta),
                                         'cobro_al_mes', coalesce(sum(cobro_al_mes), 0))
                 from public.conta_crm_cliente_estado where account_id = p_cuenta));
end $$;

-- ── 6 · Cada 10 minutos, las cuentas con datos de un CRM externo ─────────────────────────────────────────────────

create or replace function public._conta_crm_identidad_despertar()
returns int language plpgsql security definer set search_path = public as $$
declare c record; v_n int := 0;
begin
  for c in select distinct account_id from public.conta_crm_bitrix_crudo
           union select distinct account_id from public.conta_gestoria_cliente loop
    begin
      perform public.conta_crm_identidad_calcular(c.account_id);
      v_n := v_n + 1;
    exception when others then
      insert into public.conta_crm_identidad (account_id, calculado_at, error) values (c.account_id, now(), left(sqlerrm, 500))
      on conflict (account_id) do update set error = excluded.error;
      raise log 'CRM21 · identidad de la cuenta %: %', c.account_id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;

revoke all on function public._conta_crm_clave_nombre(text) from public, anon;
grant execute on function public._conta_crm_clave_nombre(text) to authenticated, service_role;
revoke all on function public._conta_crm_nif_estado(text) from public, anon;
grant execute on function public._conta_crm_nif_estado(text) to authenticated, service_role;
revoke all on function public.conta_crm_identidad_calcular(uuid) from public, anon;
grant execute on function public.conta_crm_identidad_calcular(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_identidad_resumen(uuid) from public, anon;
grant execute on function public.conta_crm_identidad_resumen(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_identidad_despertar() from public, anon, authenticated;
grant execute on function public._conta_crm_identidad_despertar() to service_role;

do $$
begin
  -- cron.schedule con el mismo nombre sustituye al trabajo: se puede pasar dos veces.
  if to_regclass('cron.job') is not null then
    perform cron.schedule('conta-crm-identidad', '3-59/10 * * * *', $cron$select public._conta_crm_identidad_despertar()$cron$);
  end if;
end $$;
