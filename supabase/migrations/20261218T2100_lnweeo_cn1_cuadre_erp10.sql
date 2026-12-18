-- supabase/migrations/20261218T2100_lnweeo_cn1_cuadre_erp10.sql
--
-- CN1 (cuadre nocturno Sumied ↔ ERP10; REGLA 1 de Julio, 18/12: espejos, al céntimo, sin «aceptar») · LA BASE DEL CUADRE.
-- Especificación §4–5: /mnt/project-files/autonomos/cuadre_erp10/CN_especificacion.md. SOLO AÑADE (nada de lo que existe cambia;
-- nada en el camino del pedido):
--   1. conta_erp10_cuadre: una fila por empresa y noche (o «ahora»): qué se cuadró, recuentos, n.º de diferencias, estado
--      (cuadra, no_cuadra, no_se_pudo), motivo, intentos.
--   2. conta_erp10_cuadre_diferencia: una fila por diferencia, con CLAVE ESTABLE entre noches (vista_desde, resuelta_en). NO existe
--      «aceptar» ni «ocultar»: una diferencia solo deja de salir cuando se arregla un lado.
--   3. conta_erp10_cuadre_guardar(p_pasada jsonb, p_filas jsonb): idempotente. Lo que sigue conserva su vista_desde, lo nuevo nace,
--      lo que ya no sale se marca resuelto, SOLO dentro de lo que la pasada comparó (sus ejercicios y niveles). Una pasada «no_se_pudo»
--      nunca resuelve nada: el silencio no es «cuadrado».
--   4. conta_erp10_cuadre_pendientes(p_noche): las empresas que aún no tienen su pasada de esta noche (máx. 3 intentos).
--   5. conta_erp10_cuadre_ver(p_company): lo que enseñará la pantalla (CN4).
-- El lado Sumied se lee en TypeScript en la edge function (CN2), con los lectores de la salida a ERP10: no hay función SQL que arme
-- los documentos de Sumied (decisión del coordinador, 18/12). Aquí solo se guardan resultados.
-- Sin cron ni pantalla en este PR. Se puede pasar dos veces (if not exists, create or replace).
-- Vuelta atrás: supabase/vuelta-atras/20261218T2100_lnweeo_cn1_cuadre_erp10.down.sql

-- ── 1 · Las pasadas ─────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- La noche (fecha de Madrid) a la que pertenece la pasada.
  noche date not null,
  origen text not null default 'noche' check (origen in ('noche', 'ahora')),
  ejercicios integer[] not null default '{}',
  niveles smallint[] not null default '{}' check (niveles <@ array[1, 2, 3]::smallint[]),
  -- Qué libros o modelos comparó (emitida, recibida, otro_ingreso, otro_gasto, modelo303…): una pasada parcial solo resuelve lo suyo.
  libros text[] not null default '{}',
  estado text not null check (estado in ('cuadra', 'no_cuadra', 'no_se_pudo')),
  motivo text,
  -- Solo recuentos (nunca importes, NIF ni nombres): {"emitida.sumied": 725, "emitida.erp10": 725, …}.
  recuentos jsonb not null default '{}'::jsonb,
  diferencias integer not null default 0 check (diferencias >= 0),
  intento smallint not null default 1 check (intento >= 1),
  empezado_en timestamptz not null default now(),
  terminado_en timestamptz,
  constraint conta_erp10_cuadre_motivo_ck check (estado <> 'no_se_pudo' or nullif(btrim(motivo), '') is not null)
);
-- Una pasada de noche por empresa y noche; las «ahora» son las que haga falta.
create unique index if not exists conta_erp10_cuadre_noche_uq on public.conta_erp10_cuadre (company_id, noche) where origen = 'noche';
create index if not exists conta_erp10_cuadre_empresa_idx on public.conta_erp10_cuadre (company_id, empezado_en desc);
comment on table public.conta_erp10_cuadre is
  'CN1 · Una pasada del cuadre Sumied ↔ ERP10 por empresa y noche (o «ahora»): estado, recuentos y n.º de diferencias. Solo recuentos. La escribe conta_erp10_cuadre_guardar.';

-- ── 2 · Las diferencias ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre_diferencia (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- Clave estable entre noches (la arma la función del cuadre): libro, ejercicio, actividad, número y campo; o modelo, trimestre y casilla.
  clave text not null check (btrim(clave) <> ''),
  -- 1 documento a documento · 2 casilla de un modelo · 3 casilla de ERP10 tal cual.
  nivel smallint not null check (nivel in (1, 2, 3)),
  -- Nivel 1: emitida, recibida, otro_ingreso, otro_gasto. Niveles 2 y 3: modelo303, modelo130…
  libro text not null check (btrim(libro) <> ''),
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  trimestre smallint check (trimestre is null or trimestre between 1 and 4),
  actividad integer check (actividad is null or actividad between 0 and 9999),
  numero integer check (numero is null or numero > 0),
  -- El campo (nivel 1) o la casilla (nivel 2).
  campo text not null check (btrim(campo) <> ''),
  valor_sumied text,
  valor_erp10 text,
  -- Valor de Sumied − valor de ERP10, en céntimos, si los dos son números.
  diferencia bigint,
  -- Dónde nació el documento (SYN1): decide dónde se corrige.
  origen text check (origen is null or origen in ('sumied', 'erp10')),
  -- El documento de Sumied, para el enlace.
  doc_id uuid,
  -- ¿El trimestre ya está presentado en Sumied? Es la más grave.
  presentado boolean not null default false,
  -- 1 trimestre presentado · 2 casilla de un modelo · 3 documento en trimestre abierto. Ordena, no esconde.
  gravedad smallint not null check (gravedad in (1, 2, 3)),
  vista_desde date not null,
  vista_ultima date not null,
  resuelta_en date,
  pasada_id uuid references public.conta_erp10_cuadre(id) on delete set null,
  unique (company_id, clave)
);
create index if not exists conta_erp10_cuadre_diferencia_abiertas_idx on public.conta_erp10_cuadre_diferencia (company_id, gravedad, ejercicio) where resuelta_en is null;
comment on table public.conta_erp10_cuadre_diferencia is
  'CN1 · Diferencias entre Sumied y ERP10, con clave estable entre noches (vista_desde, resuelta_en). No hay «aceptar» ni «ocultar»: solo se resuelve arreglando un lado. La escribe conta_erp10_cuadre_guardar.';

alter table public.conta_erp10_cuadre enable row level security;
alter table public.conta_erp10_cuadre_diferencia enable row level security;
drop policy if exists conta_erp10_cuadre_leer on public.conta_erp10_cuadre;
create policy conta_erp10_cuadre_leer on public.conta_erp10_cuadre for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_erp10_cuadre_diferencia_leer on public.conta_erp10_cuadre_diferencia;
create policy conta_erp10_cuadre_diferencia_leer on public.conta_erp10_cuadre_diferencia for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_cuadre, public.conta_erp10_cuadre_diferencia from public, anon, authenticated;
grant select on table public.conta_erp10_cuadre, public.conta_erp10_cuadre_diferencia to authenticated;
grant all on table public.conta_erp10_cuadre, public.conta_erp10_cuadre_diferencia to service_role;

-- ── 3 · Guardar una pasada (idempotente) ────────────────────────────────────────────────────────────────────────────────
-- p_pasada: {company_id, noche?, origen?, ejercicios[], niveles[], libros[], estado?, motivo?, recuentos?, intento?, empezado_en?}
--   · estado omitido: se deduce (cuadra si no hay diferencias, no_cuadra si hay). «no_se_pudo» lo manda quien llama, con su motivo.
-- p_filas: lista de diferencias [{clave, nivel, libro, ejercicio, trimestre?, actividad?, numero?, campo, valor_sumied?, valor_erp10?,
--   diferencia?, origen?, doc_id?, presentado?}]. Con «no_se_pudo» se ignora: no resuelve nada.
-- Devuelve {pasada, estado, diferencias, nuevas, siguen, reabiertas, resueltas}.
create or replace function public.conta_erp10_cuadre_guardar(p_pasada jsonb, p_filas jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.company;
  v_noche date;
  v_origen text;
  v_estado text;
  v_ej integer[];
  v_niv smallint[];
  v_lib text[];
  v_pedido text;
  v_ultima date;
  v_pasada uuid;
  v_f jsonb;
  v_grav smallint;
  v_dif integer := 0; v_nuevas integer := 0; v_siguen integer := 0; v_reab integer := 0; v_res integer := 0;
  v_antes record;
  v_claves text[] := '{}';
begin
  select * into v_c from public.company where id = nullif(p_pasada ->> 'company_id', '')::uuid;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  -- SOLO el servicio (la edge function, que valida la sesión y la persona antes): con acceso desde el cliente, un administrador podría
  -- «resolver» diferencias con una lista vacía, que es un «aceptar» encubierto (REGLA 1, §9 de la especificación).
  v_origen := coalesce(nullif(p_pasada ->> 'origen', ''), 'noche');
  if v_origen not in ('noche', 'ahora') then raise exception 'El origen es noche o ahora.' using errcode = '22023'; end if;
  v_noche := coalesce(nullif(p_pasada ->> 'noche', '')::date, (now() at time zone 'Europe/Madrid')::date);
  select coalesce(array_agg(x::integer), '{}') into v_ej from jsonb_array_elements_text(coalesce(p_pasada -> 'ejercicios', '[]'::jsonb)) x;
  select coalesce(array_agg(x::smallint), '{}') into v_niv from jsonb_array_elements_text(coalesce(p_pasada -> 'niveles', '[]'::jsonb)) x;
  select coalesce(array_agg(x), '{}') into v_lib from jsonb_array_elements_text(coalesce(p_pasada -> 'libros', '[]'::jsonb)) x;
  v_estado := nullif(p_pasada ->> 'estado', '');
  if v_estado is not null and v_estado not in ('cuadra', 'no_cuadra', 'no_se_pudo') then raise exception 'Estado desconocido.' using errcode = '22023'; end if;
  if v_estado = 'no_se_pudo' and nullif(btrim(p_pasada ->> 'motivo'), '') is null then raise exception 'Una noche que no se pudo cuadrar lleva su motivo.' using errcode = '22023'; end if;
  if v_estado is distinct from 'no_se_pudo' and (cardinality(v_ej) = 0 or cardinality(v_niv) = 0 or cardinality(v_lib) = 0) then
    raise exception 'Una pasada dice qué ejercicios, niveles y libros comparó.' using errcode = '22023';
  end if;
  -- Solo recuentos: un objeto con valores enteros (nunca importes con decimales, NIF ni nombres).
  if p_pasada ? 'recuentos' and (jsonb_typeof(p_pasada -> 'recuentos') <> 'object' or exists (
       select 1 from jsonb_each(p_pasada -> 'recuentos') e where jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}') !~ '^[0-9]+$')) then
    raise exception 'Los recuentos son un objeto con números enteros.' using errcode = '22023';
  end if;
  -- Una noche anterior a la última pasada guardada no pisa nada (un reintento rezagado no deshace lo de después).
  select max(noche) into v_ultima from public.conta_erp10_cuadre where company_id = v_c.id and origen = v_origen;
  if v_ultima is not null and v_noche < v_ultima then raise exception 'Esa noche es anterior a la última pasada guardada.' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_filas, '[]'::jsonb)) <> 'array' then raise exception 'Las diferencias van en una lista.' using errcode = '22023'; end if;

  -- Validar y contar primero (nada se escribe si una fila viene mal).
  if v_estado is distinct from 'no_se_pudo' then
    for v_f in select * from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
      if nullif(btrim(v_f ->> 'clave'), '') is null or nullif(btrim(v_f ->> 'campo'), '') is null or nullif(btrim(v_f ->> 'libro'), '') is null then
        raise exception 'Una diferencia sin clave, libro o campo.' using errcode = '22023';
      end if;
      if (v_f ->> 'nivel')::smallint is null or not ((v_f ->> 'nivel')::smallint = any (v_niv)) or not ((v_f ->> 'ejercicio')::integer = any (v_ej)) or not ((v_f ->> 'libro') = any (v_lib)) then
        raise exception 'Una diferencia fuera de lo que esta pasada comparó (nivel, ejercicio o libro).' using errcode = '22023';
      end if;
      if v_f ->> 'clave' = any (v_claves) then raise exception 'Una diferencia repetida: la clave no es única.' using errcode = '22023'; end if;
      v_claves := v_claves || (v_f ->> 'clave');
    end loop;
    v_dif := cardinality(v_claves);
    v_estado := coalesce(v_estado, case when v_dif = 0 then 'cuadra' else 'no_cuadra' end);
    if v_estado = 'cuadra' and v_dif > 0 then raise exception 'No puede cuadrar con diferencias.' using errcode = '22023'; end if;
    if v_estado = 'no_cuadra' and v_dif = 0 then raise exception 'No cuadra pero no dice qué.' using errcode = '22023'; end if;
  end if;

  v_pedido := v_estado;
  -- La pasada: la de noche, una por empresa y noche (reintentos suben su intento); las «ahora», siempre nueva.
  if v_origen = 'noche' then
    insert into public.conta_erp10_cuadre as c (account_id, company_id, noche, origen, ejercicios, niveles, libros, estado, motivo, recuentos, diferencias, intento, empezado_en, terminado_en)
    values (v_c.account_id, v_c.id, v_noche, 'noche', v_ej, v_niv, v_lib, v_estado, nullif(btrim(p_pasada ->> 'motivo'), ''), coalesce(p_pasada -> 'recuentos', '{}'::jsonb), v_dif,
            coalesce(nullif(p_pasada ->> 'intento', '')::smallint, 1), coalesce(nullif(p_pasada ->> 'empezado_en', '')::timestamptz, now()), now())
    on conflict (company_id, noche) where origen = 'noche' do update set
      ejercicios = case when excluded.estado = 'no_se_pudo' then c.ejercicios else excluded.ejercicios end,
      niveles = case when excluded.estado = 'no_se_pudo' then c.niveles else excluded.niveles end,
      libros = case when excluded.estado = 'no_se_pudo' then c.libros else excluded.libros end,
      -- Una noche que ya cuadró (o no) no se pisa con un «no_se_pudo» posterior (reintento rezagado o doble ejecución).
      estado = case when excluded.estado = 'no_se_pudo' and c.estado in ('cuadra', 'no_cuadra') then c.estado else excluded.estado end,
      motivo = case when excluded.estado = 'no_se_pudo' and c.estado in ('cuadra', 'no_cuadra') then c.motivo else excluded.motivo end,
      recuentos = case when excluded.estado = 'no_se_pudo' then c.recuentos else excluded.recuentos end,
      diferencias = case when excluded.estado = 'no_se_pudo' then c.diferencias else excluded.diferencias end,
      intento = greatest(c.intento, excluded.intento) + case when excluded.estado = 'no_se_pudo' and c.estado = 'no_se_pudo' and excluded.intento <= c.intento then 1 else 0 end,
      terminado_en = case when excluded.estado = 'no_se_pudo' and c.estado in ('cuadra', 'no_cuadra') then c.terminado_en else now() end
    returning c.id, c.estado into v_pasada, v_estado;
  else
    insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, ejercicios, niveles, libros, estado, motivo, recuentos, diferencias, intento, empezado_en, terminado_en)
    values (v_c.account_id, v_c.id, v_noche, 'ahora', v_ej, v_niv, v_lib, v_estado, nullif(btrim(p_pasada ->> 'motivo'), ''), coalesce(p_pasada -> 'recuentos', '{}'::jsonb), v_dif,
            1, coalesce(nullif(p_pasada ->> 'empezado_en', '')::timestamptz, now()), now())
    returning id into v_pasada;
  end if;

  -- «no_se_pudo» (lo pedido, aunque la fila conserve un estado bueno anterior) nunca resuelve nada.
  if v_pedido = 'no_se_pudo' then
    return jsonb_build_object('pasada', v_pasada, 'estado', v_estado, 'diferencias', null, 'nuevas', 0, 'siguen', 0, 'reabiertas', 0, 'resueltas', 0);
  end if;

  -- Las diferencias de esta pasada: las que siguen conservan su vista_desde; las nuevas (o las reabiertas) nacen hoy.
  for v_f in select * from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    v_grav := case when coalesce((v_f ->> 'presentado')::boolean, false) then 1 when (v_f ->> 'nivel')::smallint >= 2 then 2 else 3 end;
    select d.id, d.resuelta_en into v_antes from public.conta_erp10_cuadre_diferencia d where d.company_id = v_c.id and d.clave = v_f ->> 'clave';
    if v_antes.id is null then v_nuevas := v_nuevas + 1; elsif v_antes.resuelta_en is not null then v_reab := v_reab + 1; else v_siguen := v_siguen + 1; end if;
    insert into public.conta_erp10_cuadre_diferencia as d (account_id, company_id, clave, nivel, libro, ejercicio, trimestre, actividad, numero, campo, valor_sumied, valor_erp10,
        diferencia, origen, doc_id, presentado, gravedad, vista_desde, vista_ultima, resuelta_en, pasada_id)
    values (v_c.account_id, v_c.id, v_f ->> 'clave', (v_f ->> 'nivel')::smallint, v_f ->> 'libro', (v_f ->> 'ejercicio')::integer, nullif(v_f ->> 'trimestre', '')::smallint,
        nullif(v_f ->> 'actividad', '')::integer, nullif(v_f ->> 'numero', '')::integer, v_f ->> 'campo', v_f ->> 'valor_sumied', v_f ->> 'valor_erp10',
        nullif(v_f ->> 'diferencia', '')::bigint, nullif(v_f ->> 'origen', ''), nullif(v_f ->> 'doc_id', '')::uuid, coalesce((v_f ->> 'presentado')::boolean, false), v_grav,
        v_noche, v_noche, null, v_pasada)
    on conflict (company_id, clave) do update set
        nivel = excluded.nivel, libro = excluded.libro, ejercicio = excluded.ejercicio, trimestre = excluded.trimestre, actividad = excluded.actividad,
        numero = excluded.numero, campo = excluded.campo, valor_sumied = excluded.valor_sumied, valor_erp10 = excluded.valor_erp10,
        diferencia = excluded.diferencia, origen = excluded.origen, doc_id = excluded.doc_id, presentado = excluded.presentado, gravedad = excluded.gravedad,
        -- Si ya estaba abierta, conserva desde cuándo sale; si estaba resuelta y vuelve, nace de nuevo.
        vista_desde = case when d.resuelta_en is null then d.vista_desde else excluded.vista_desde end,
        vista_ultima = excluded.vista_ultima, resuelta_en = null, pasada_id = excluded.pasada_id;
  end loop;

  -- Lo que ya no sale, dentro de lo comparado (sus ejercicios, niveles y libros), se marca resuelto.
  update public.conta_erp10_cuadre_diferencia d
     set resuelta_en = v_noche, pasada_id = v_pasada
   where d.company_id = v_c.id and d.resuelta_en is null
     and d.ejercicio = any (v_ej) and d.nivel = any (v_niv) and d.libro = any (v_lib)
     and not (d.clave = any (v_claves));
  get diagnostics v_res = row_count;

  return jsonb_build_object('pasada', v_pasada, 'estado', v_estado, 'diferencias', v_dif, 'nuevas', v_nuevas, 'siguen', v_siguen, 'reabiertas', v_reab, 'resueltas', v_res);
end;
$$;
comment on function public.conta_erp10_cuadre_guardar(jsonb, jsonb) is
  'CN1 · Guarda una pasada del cuadre con ERP10 de forma idempotente: lo que sigue conserva su vista_desde, lo nuevo nace, lo que ya no sale (dentro de lo comparado) se resuelve. «no_se_pudo» no resuelve nada. No hay aceptar ni ocultar.';
revoke all on function public.conta_erp10_cuadre_guardar(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_guardar(jsonb, jsonb) to service_role;

-- ── 4 · Qué empresas faltan esta noche ──────────────────────────────────────────────────────────────────────────────────
-- Las que tienen la salida a ERP10 encendida, no son de pruebas y llevan vínculos de estimación; sin pasada de noche cerrada (cuadra
-- o no_cuadra) y con menos de 3 intentos fallidos. Solo para el servicio (el cron).
create or replace function public.conta_erp10_cuadre_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, s.codigo_erp10, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where s.encendida and coalesce(s.es_pruebas, false) = false and nullif(btrim(s.codigo_erp10), '') is not null
     and exists (select 1 from public.conta_erp10_vinculo v where v.company_id = s.company_id and v.modo = 'estimacion')
     and (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 3))
   order by s.company_id;
$$;
comment on function public.conta_erp10_cuadre_pendientes(date) is
  'CN1 · Empresas (estimación, salida a ERP10 encendida, no de pruebas) que aún no tienen su pasada de esta noche; reintenta las caídas hasta 3 veces.';
revoke all on function public.conta_erp10_cuadre_pendientes(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_pendientes(date) to service_role;

-- ── 5 · Lo que enseña la pantalla ───────────────────────────────────────────────────────────────────────────────────────
-- {ultima: pasada más reciente (noche o ahora), abiertas: [...] por gravedad, resueltas: últimas de 30 días}. Con sesión: de la cuenta.
create or replace function public.conta_erp10_cuadre_ver(p_company uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no es de tu cuenta.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'ultima', (select to_jsonb(x) from (select id, noche, origen, ejercicios, niveles, estado, motivo, recuentos, diferencias, intento, empezado_en, terminado_en
                 from public.conta_erp10_cuadre where company_id = v_c.id order by empezado_en desc limit 1) x),
    'abiertas', coalesce((select jsonb_agg(to_jsonb(d) order by d.gravedad, d.ejercicio, d.nivel, d.libro, d.trimestre nulls last, d.numero nulls last, d.campo)
                 from public.conta_erp10_cuadre_diferencia d where d.company_id = v_c.id and d.resuelta_en is null), '[]'::jsonb),
    'resueltas', coalesce((select jsonb_agg(to_jsonb(d) order by d.resuelta_en desc, d.clave)
                 from public.conta_erp10_cuadre_diferencia d where d.company_id = v_c.id and d.resuelta_en >= (now() at time zone 'Europe/Madrid')::date - 30), '[]'::jsonb));
end;
$$;
comment on function public.conta_erp10_cuadre_ver(uuid) is 'CN1 · Última pasada, diferencias abiertas (por gravedad) y resueltas de los últimos 30 días de una empresa.';
revoke all on function public.conta_erp10_cuadre_ver(uuid) from public, anon;
grant execute on function public.conta_erp10_cuadre_ver(uuid) to authenticated, service_role;
