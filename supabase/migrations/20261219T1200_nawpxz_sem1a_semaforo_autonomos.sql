-- supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
--
-- SEM1a · El semáforo de autónomos: LA BASE (SEM1_especificacion.md §4). SOLO AÑADE: tres tablas y cinco funciones nuevas.
-- No cambia ninguna tabla, fila ni función que exista. Nada en el camino del pedido.
--
--   conta_semaforo_autonomo          un autónomo (código de ERP10) en la lista del semáforo de un despacho, con su última lectura
--   conta_semaforo_marca             lo que una persona confirmó de una situación («lo usa» / «no lo usa»), con quién y cuándo
--   conta_semaforo_marca_historial   cada valor anterior de una marca (para el «quién y cuándo»)
--
--   conta_semaforo_anadir(despacho, codigos[])          añade códigos (reabre los quitados) → {anadidos, ya_estaban, no_validos[]}
--   conta_semaforo_desde_lista(despacho)                añade los códigos de conta_despacho_empresa → igual
--   conta_semaforo_marcar(despacho, codigo, marcas)     marca varias situaciones a la vez (la persona que llama)
--   conta_semaforo_quitar(despacho, codigo)             lo pasa a «Quitados» (se puede volver a poner con anadir)
--   conta_semaforo_guardar_lectura(despacho, codigo, lectura, error)   SOLO service_role: la llama la edge conta-erp10-semaforo
--
-- Todo va por account_id del despacho (cuentas con accounts.tax_advisor_since): nada de un despacho concreto. Leer: cualquier
-- persona activa del despacho (RLS con _conta_es_de_la_cuenta). Escribir: solo por estas funciones.
-- Privacidad (RGPD, T11): la lectura guarda recuentos, TipoContabilidad, epígrafes, nombre fiscal y CIF de la empresa; nunca
-- importes, proveedores, clientes ni números de factura.
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T1200_nawpxz_sem1a_semaforo_autonomos.down.sql
-- Prueba (rollback): supabase/staging/sql/20261219_sem1a_semaforo_autonomos_prueba.sql

-- 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_semaforo_autonomo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null check (codigo ~ '^[1-9][0-9]{0,8}$'),
  origen text not null default 'pegado' check (origen in ('pegado', 'lista_despacho')),
  nombre text,
  nif text,
  tipo_contabilidad smallint,
  lectura jsonb,
  leido_en timestamptz,
  error text,
  quitado_en timestamptz,
  quitado_motivo text check (quitado_motivo in ('a_mano', 'no_es_autonomo')),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  constraint conta_semaforo_autonomo_codigo_key unique (account_id, codigo),
  constraint conta_semaforo_autonomo_quitado_check check ((quitado_en is null) = (quitado_motivo is null))
);
comment on table public.conta_semaforo_autonomo is
  'SEM1a · Los autónomos de la lista del semáforo de un despacho (código de ERP10) y su última lectura: recuentos por situación y ejercicio, TipoContabilidad y epígrafes; nunca importes ni terceros. leido_en = última lectura BUENA; error = por qué falló la última. Se escribe solo con las funciones conta_semaforo_*.';

create table if not exists public.conta_semaforo_marca (
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null,
  situacion text not null check (situacion in ('recargo', 'caja', 'prorrata', 'trabajadores', 'existencias', 'alquiler_paga', 'profesionales_paga',
    'ue_compras', 'ue_ventas', 'bienes_usados', 'agricola', 'venta_distancia', 'alquiler_cobra')),
  valor text not null check (valor in ('si', 'no')),
  nota text,
  marcado_por uuid,
  marcado_en timestamptz not null default now(),
  primary key (account_id, codigo, situacion),
  foreign key (account_id, codigo) references public.conta_semaforo_autonomo (account_id, codigo) on delete cascade
);
comment on table public.conta_semaforo_marca is
  'SEM1a · Lo que una persona del despacho confirmó de una situación de un autónomo (si = lo usa, no = no lo usa), con su nombre y fecha. Un 0 de ERP10 nunca la sustituye. Se escribe solo con conta_semaforo_marcar.';

create table if not exists public.conta_semaforo_marca_historial (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null,
  situacion text not null,
  valor text not null,
  nota text,
  marcado_por uuid,
  marcado_en timestamptz not null,
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_semaforo_marca_historial_idx on public.conta_semaforo_marca_historial (account_id, codigo, situacion, cambiado_en desc);
comment on table public.conta_semaforo_marca_historial is
  'SEM1a · Cada valor anterior de una marca del semáforo (se guarda al cambiarla). Se escribe solo con conta_semaforo_marcar.';

alter table public.conta_semaforo_autonomo enable row level security;
alter table public.conta_semaforo_marca enable row level security;
alter table public.conta_semaforo_marca_historial enable row level security;
drop policy if exists conta_semaforo_autonomo_leer on public.conta_semaforo_autonomo;
create policy conta_semaforo_autonomo_leer on public.conta_semaforo_autonomo for select to authenticated using (public._conta_es_de_la_cuenta(account_id));
drop policy if exists conta_semaforo_marca_leer on public.conta_semaforo_marca;
create policy conta_semaforo_marca_leer on public.conta_semaforo_marca for select to authenticated using (public._conta_es_de_la_cuenta(account_id));
drop policy if exists conta_semaforo_marca_historial_leer on public.conta_semaforo_marca_historial;
create policy conta_semaforo_marca_historial_leer on public.conta_semaforo_marca_historial for select to authenticated using (public._conta_es_de_la_cuenta(account_id));
revoke all on public.conta_semaforo_autonomo, public.conta_semaforo_marca, public.conta_semaforo_marca_historial from anon, authenticated;
grant select on public.conta_semaforo_autonomo, public.conta_semaforo_marca, public.conta_semaforo_marca_historial to authenticated;

-- 2 · Una comprobación común: ¿es persona del despacho? ───────────────────────────────────────────────────────────────
create or replace function public._conta_semaforo_es_despacho(p_despacho uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_es_de_la_cuenta(p_despacho)
     and exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null)
$$;
comment on function public._conta_semaforo_es_despacho(uuid) is 'SEM1a · ¿Quien llama es persona activa de esa cuenta y la cuenta es un despacho?';
revoke all on function public._conta_semaforo_es_despacho(uuid) from public, anon;
grant execute on function public._conta_semaforo_es_despacho(uuid) to authenticated;

-- Un código como lo entiende ERP10 (y la edge: codigoLimpio): solo dígitos, sin ceros delante, hasta 9. Lo demás, nulo.
create or replace function public._conta_semaforo_codigo(p_codigo text)
returns text language sql immutable set search_path = public as $$
  select case when btrim(coalesce(p_codigo, '')) ~ '^[0-9]{1,9}$' and ltrim(btrim(p_codigo), '0') <> '' then ltrim(btrim(p_codigo), '0') else null end
$$;
comment on function public._conta_semaforo_codigo(text) is 'SEM1a · Normaliza un código de ERP10 (dígitos, sin ceros delante, máx. 9); nulo si no vale.';
revoke all on function public._conta_semaforo_codigo(text) from public, anon;
grant execute on function public._conta_semaforo_codigo(text) to authenticated, service_role;

-- 3 · Añadir códigos ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Uso interno de las dos funciones de añadir: ya con los códigos en mayúscula y quien llama comprobado.
create or replace function public._conta_semaforo_anadir_codigos(p_despacho uuid, p_codigos text[], p_origen text, p_quien uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c text; n_orig text; v_ok text[] := '{}'; v_mal text[] := '{}'; v_nuevos int := 0; v_ya int := 0; v_n int;
begin
  foreach c in array coalesce(p_codigos, '{}') loop
    n_orig := upper(btrim(coalesce(c, '')));
    if n_orig = '' then continue; end if;
    c := public._conta_semaforo_codigo(n_orig);
    if c is null then
      if not n_orig = any (v_mal) then v_mal := v_mal || n_orig; end if;
    elsif not c = any (v_ok) then
      v_ok := v_ok || c;
    end if;
  end loop;
  foreach c in array v_ok loop
    -- Reabre un quitado «a mano»; uno que no es autónomo se reabre también (la persona lo pide; la próxima lectura lo vuelve a decidir).
    update public.conta_semaforo_autonomo set quitado_en = null, quitado_motivo = null
     where account_id = p_despacho and codigo = c and quitado_en is not null;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_nuevos := v_nuevos + 1; continue; end if;
    insert into public.conta_semaforo_autonomo (account_id, codigo, origen, creado_por) values (p_despacho, c, p_origen, p_quien)
      on conflict (account_id, codigo) do nothing;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_nuevos := v_nuevos + 1; else v_ya := v_ya + 1; end if;
  end loop;
  return jsonb_build_object('anadidos', v_nuevos, 'ya_estaban', v_ya, 'no_validos', to_jsonb(v_mal));
end $$;
revoke all on function public._conta_semaforo_anadir_codigos(uuid, text[], text, uuid) from public, anon, authenticated;

create or replace function public.conta_semaforo_anadir(p_despacho uuid, p_codigos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  return public._conta_semaforo_anadir_codigos(p_despacho, p_codigos, 'pegado', auth.uid());
end $$;
comment on function public.conta_semaforo_anadir(uuid, text[]) is
  'SEM1a · Añade códigos de ERP10 a la lista del semáforo del despacho (reabre los quitados). Devuelve {anadidos, ya_estaban, no_validos[]}.';
revoke all on function public.conta_semaforo_anadir(uuid, text[]) from public, anon;
grant execute on function public.conta_semaforo_anadir(uuid, text[]) to authenticated;

create or replace function public.conta_semaforo_desde_lista(p_despacho uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_codigos text[];
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  select coalesce(array_agg(d.codigo order by d.codigo), '{}') into v_codigos
    from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo is not null;
  return public._conta_semaforo_anadir_codigos(p_despacho, v_codigos, 'lista_despacho', auth.uid());
end $$;
comment on function public.conta_semaforo_desde_lista(uuid) is
  'SEM1a · Añade al semáforo los códigos de la lista de empresas del despacho (conta_despacho_empresa).';
revoke all on function public.conta_semaforo_desde_lista(uuid) from public, anon;
grant execute on function public.conta_semaforo_desde_lista(uuid) to authenticated;

-- 4 · Marcar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_marcas: { "<situacion>": "si"|"no" }  o  { "<situacion>": {"valor": "si"|"no", "nota": "…"} }. Varias a la vez (para «Nada de esto»).
-- Cambiar una marca guarda la anterior en el historial; repetir la misma (mismo valor y nota) no cambia nada.
create or replace function public.conta_semaforo_marcar(p_despacho uuid, p_codigo text, p_marcas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_codigo text := coalesce(public._conta_semaforo_codigo(p_codigo), '');
  v_quien uuid := auth.uid();
  k text; v jsonb; v_valor text; v_nota text; v_ant public.conta_semaforo_marca%rowtype;
  v_n int := 0; v_igual int := 0;
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = p_despacho and a.codigo = v_codigo) then
    raise exception 'El código % no está en el semáforo de este despacho.', v_codigo using errcode = 'P0002';
  end if;
  if p_marcas is null or jsonb_typeof(p_marcas) <> 'object' or p_marcas = '{}'::jsonb then
    raise exception 'No hay nada que marcar.' using errcode = '22023';
  end if;
  -- Primero se valida todo (si una situación no existe, no se marca ninguna).
  for k, v in select * from jsonb_each(p_marcas) loop
    v_valor := case when jsonb_typeof(v) = 'string' then v #>> '{}' else v ->> 'valor' end;
    if k not in ('recargo', 'caja', 'prorrata', 'trabajadores', 'existencias', 'alquiler_paga', 'profesionales_paga', 'ue_compras', 'ue_ventas',
                 'bienes_usados', 'agricola', 'venta_distancia', 'alquiler_cobra') then
      raise exception 'La situación «%» no existe en el semáforo.', k using errcode = '22023';
    end if;
    if v_valor not in ('si', 'no') then
      raise exception 'La marca de «%» tiene que ser «si» o «no».', k using errcode = '22023';
    end if;
  end loop;
  for k, v in select * from jsonb_each(p_marcas) loop
    v_valor := case when jsonb_typeof(v) = 'string' then v #>> '{}' else v ->> 'valor' end;
    v_nota := case when jsonb_typeof(v) = 'object' then nullif(btrim(v ->> 'nota'), '') else null end;
    select * into v_ant from public.conta_semaforo_marca m where m.account_id = p_despacho and m.codigo = v_codigo and m.situacion = k for update;
    if found then
      if v_ant.valor = v_valor and v_ant.nota is not distinct from v_nota then v_igual := v_igual + 1; continue; end if;
      insert into public.conta_semaforo_marca_historial (account_id, codigo, situacion, valor, nota, marcado_por, marcado_en)
        values (p_despacho, v_codigo, k, v_ant.valor, v_ant.nota, v_ant.marcado_por, v_ant.marcado_en);
      update public.conta_semaforo_marca set valor = v_valor, nota = v_nota, marcado_por = v_quien, marcado_en = now()
       where account_id = p_despacho and codigo = v_codigo and situacion = k;
    else
      insert into public.conta_semaforo_marca (account_id, codigo, situacion, valor, nota, marcado_por) values (p_despacho, v_codigo, k, v_valor, v_nota, v_quien);
    end if;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('marcadas', v_n, 'sin_cambio', v_igual);
end $$;
comment on function public.conta_semaforo_marcar(uuid, text, jsonb) is
  'SEM1a · Marca «lo usa» / «no lo usa» una o varias situaciones de un autónomo, con la persona que llama y la fecha; guarda la anterior en el historial.';
revoke all on function public.conta_semaforo_marcar(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_semaforo_marcar(uuid, text, jsonb) to authenticated;

-- 5 · Quitar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_semaforo_quitar(p_despacho uuid, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_codigo text := coalesce(public._conta_semaforo_codigo(p_codigo), ''); v_n int;
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  update public.conta_semaforo_autonomo set quitado_en = now(), quitado_motivo = 'a_mano'
   where account_id = p_despacho and codigo = v_codigo and quitado_en is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('quitado', v_n > 0, 'codigo', v_codigo);
end $$;
comment on function public.conta_semaforo_quitar(uuid, text) is
  'SEM1a · Pasa un autónomo a «Quitados» (visible, se vuelve a poner con conta_semaforo_anadir). No borra sus marcas.';
revoke all on function public.conta_semaforo_quitar(uuid, text) from public, anon;
grant execute on function public.conta_semaforo_quitar(uuid, text) to authenticated;

-- 6 · Guardar una lectura (solo la edge) ──────────────────────────────────────────────────────────────────────────────
-- p_lectura = { nombre, nif, tipoContabilidad, ejercicios[], evidencias{}, actividades[] }. nombre, nif y tipoContabilidad van a sus
-- columnas; el resto se guarda tal cual. Con p_error: solo se anota el error (la última lectura buena y su fecha se quedan).
-- TipoContabilidad fuera de {1, 2} → «quitado» con motivo no_es_autonomo; con 1 o 2, si estaba así, se reabre.
create or replace function public.conta_semaforo_guardar_lectura(p_despacho uuid, p_codigo text, p_lectura jsonb, p_error text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_codigo text := coalesce(public._conta_semaforo_codigo(p_codigo), '');
  v_tipo smallint;
  v_n int;
begin
  if p_error is not null and btrim(p_error) <> '' then
    update public.conta_semaforo_autonomo set error = left(btrim(p_error), 300) where account_id = p_despacho and codigo = v_codigo;
    get diagnostics v_n = row_count;
    if v_n = 0 then raise exception 'El código % no está en el semáforo de este despacho.', v_codigo using errcode = 'P0002'; end if;
    return jsonb_build_object('guardado', true, 'con_error', true);
  end if;
  if p_lectura is null or jsonb_typeof(p_lectura) <> 'object' then
    raise exception 'Falta la lectura.' using errcode = '22023';
  end if;
  v_tipo := case when (p_lectura ->> 'tipoContabilidad') ~ '^[0-9]{1,4}$' then (p_lectura ->> 'tipoContabilidad')::smallint else null end;
  -- TipoContabilidad que falta = «sin dato» (§0): se guarda la lectura pero NO se toca si es autónomo o no.
  update public.conta_semaforo_autonomo set
      nombre = left(nullif(btrim(p_lectura ->> 'nombre'), ''), 200),
      nif = left(nullif(btrim(p_lectura ->> 'nif'), ''), 30),
      tipo_contabilidad = v_tipo,
      lectura = p_lectura - 'nombre' - 'nif' - 'tipoContabilidad',
      leido_en = now(),
      error = null,
      quitado_en = case when v_tipo is null then quitado_en
                        when v_tipo in (1, 2) then case when quitado_motivo = 'no_es_autonomo' then null else quitado_en end
                        else coalesce(quitado_en, now()) end,
      quitado_motivo = case when v_tipo is null then quitado_motivo
                            when v_tipo in (1, 2) then case when quitado_motivo = 'no_es_autonomo' then null else quitado_motivo end
                            else coalesce(quitado_motivo, 'no_es_autonomo') end
   where account_id = p_despacho and codigo = v_codigo;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'El código % no está en el semáforo de este despacho.', v_codigo using errcode = 'P0002'; end if;
  return jsonb_build_object('guardado', true, 'con_error', false, 'es_autonomo', case when v_tipo is null then null else v_tipo in (1, 2) end);
end $$;
comment on function public.conta_semaforo_guardar_lectura(uuid, text, jsonb, text) is
  'SEM1a · Guarda la lectura de ERP10 de un autónomo (o su error). Solo service_role: la llama la edge conta-erp10-semaforo.';
revoke all on function public.conta_semaforo_guardar_lectura(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_semaforo_guardar_lectura(uuid, text, jsonb, text) to service_role;
