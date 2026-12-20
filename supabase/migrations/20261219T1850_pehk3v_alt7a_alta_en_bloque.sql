-- supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
--
-- ALT7a · El alta nocturna en bloque de los autónomos en verde: LA BASE (ALT7_especificacion.md §2.2 y §3–§6). SOLO AÑADE:
-- una columna nullable, tres tablas y nueve funciones. No cambia ninguna fila ni ninguna función que exista. Sin cron, sin edge,
-- sin pantalla (eso es ALT7b–d). Nada en el camino del pedido.
--
--   conta_erp10_salida_empresa.en_prueba_item   la empresa está «en prueba» (salida apagada) por este ítem de un lote. Nadie lo escribe
--                                               todavía: lo rellenará ALT2 en ALT7b. Aquí solo lo pone a NULL conta_alta_bloque_encender.
--   conta_alta_bloque        el lote: quién dio el OK, cuándo y con qué frase; un solo lote abierto por despacho
--   conta_alta_bloque_ok     cada OK (lanzar, seguir, anular); solo se añaden filas
--   conta_alta_bloque_item   cada código del lote, con su estado, sus pasos (recuentos), su causa (catálogo cerrado) y su cuadre
--
--   conta_alta_bloque_crear(despacho, items, texto)   administrador: valida y guarda el lote (todos o ninguno) y el OK
--   conta_alta_bloque_anular(lote) / _seguir(lote)    administrador: anula lo que falta / reanuda un lote frenado (OK nuevo)
--   conta_alta_bloque_encender(item)                  administrador: «Pasar a salida real» (solo con el último cuadre en «cuadra»)
--   conta_alta_bloque_reservar(ahora)                 SOLO service_role: da el siguiente ítem (ventana, orden, uno a la vez, «nada cambió»)
--   conta_alta_bloque_apuntar(item, resultado, ahora) SOLO service_role: estado, causa y pasos; calcula el freno (§6)
--
-- Privacidad (RGPD, T11): ni el lote ni los ítems guardan nombres, NIF ni importes; solo códigos de ERP10, recuentos y causas.
-- El nombre de quien da el OK sí se guarda (es de la propia persona, para el «quién y cuándo»).
-- Todo por account_id del despacho: nada de un despacho concreto. Leer: administradores del despacho (RLS). Escribir: solo por las funciones.
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T1850_pehk3v_alt7a_alta_en_bloque.down.sql
-- Prueba (rollback): supabase/staging/sql/20261219_alt7a_alta_en_bloque_prueba.sql

-- 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_alta_bloque (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  estado text not null default 'esperando' check (estado in ('esperando', 'en_marcha', 'frenado', 'acabado', 'anulado')),
  n_items integer not null check (n_items between 1 and 30),
  ok_por uuid not null,
  ok_por_nombre text not null check (btrim(ok_por_nombre) <> ''),
  ok_en timestamptz not null default now(),
  ok_texto text not null check (btrim(ok_texto) <> ''),
  frenado_causa text,
  frenado_n integer,
  frenado_en timestamptz,
  acabado_en timestamptz,
  creado_en timestamptz not null default now()
);
-- Un lote abierto por despacho.
create unique index if not exists conta_alta_bloque_abierto_uq on public.conta_alta_bloque (account_id) where estado in ('esperando', 'en_marcha', 'frenado');
comment on table public.conta_alta_bloque is
  'ALT7a · Un lote de alta nocturna de autónomos en verde (máx. 30), con el OK expreso de un administrador y la frase exacta que se confirmó. Un lote abierto por despacho. Se escribe solo con conta_alta_bloque_*.';

create table if not exists public.conta_alta_bloque_ok (
  id bigint generated always as identity primary key,
  lote_id uuid not null references public.conta_alta_bloque(id) on delete cascade,
  que text not null check (que in ('lanzar', 'seguir', 'anular')),
  por uuid not null,
  por_nombre text not null,
  en timestamptz not null default now(),
  texto text not null
);
create index if not exists conta_alta_bloque_ok_lote_idx on public.conta_alta_bloque_ok (lote_id, en);
comment on table public.conta_alta_bloque_ok is 'ALT7a · Cada OK de un lote (lanzar, seguir tras un freno, anular), con quién, cuándo y la frase. Solo se añaden filas.';

create table if not exists public.conta_alta_bloque_item (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.conta_alta_bloque(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null check (codigo ~ '^[1-9][0-9]{0,8}$'),
  orden integer not null check (orden > 0),
  regimen text not null check (regimen in ('simplificada', 'normal')),
  -- La foto en el momento del OK (de la lectura del semáforo).
  leido_en timestamptz not null,
  tramo smallint,
  movimientos integer,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_curso', 'en_prueba', 'en_salida', 'saltado', 'fallo', 'anulado')),
  -- Solo recuentos: {"alta":{"ok":true,"n":1},"recibidas":{"ok":true,"n":964}, …}
  pasos jsonb not null default '{}'::jsonb check (jsonb_typeof(pasos) = 'object'),
  intentos smallint not null default 0 check (intentos >= 0),
  reservado_desde timestamptz,
  siguiente_intento timestamptz,
  -- Catálogo cerrado (nunca el texto del error) y su explicación en palabras (sin nombres, NIF ni importes).
  causa text,
  causa_texto text check (causa_texto is null or char_length(causa_texto) <= 300),
  -- ¿Cuenta para el freno? Un «Seguir» los deja a falso para que el freno vuelva a contar desde cero.
  cuenta_freno boolean not null default true,
  company_id uuid references public.company(id) on delete set null,
  alta_en timestamptz,
  noche_cuadre date,
  cuadre_id uuid,
  cuadre_estado text,
  cuadre_diferencias integer,
  en_salida_en timestamptz,
  en_salida_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint conta_alta_bloque_item_lote_codigo_key unique (lote_id, codigo),
  constraint conta_alta_bloque_item_causa_ck check (causa is null or causa ~
    '^(erp10_claves|cuenta_demo|ok_sin_permiso|sin_cron_secret|base_caida|erp10_tarde|erp10_5xx|erp10_repetidas|erp10_no_existe|cortada|ya_en_sumied|nif_en_cuenta|territorio|modalidad_600k|modulos|cambio_desde_ok|propuesta_[a-z0-9_]+|alta_[0-9a-z]{5}|traer_(recibidas|ingresos|bienes)_[0-9a-z]{5}|cuadre_[a-z_]+)$')
);
-- Un código no está en dos lotes a la vez.
create unique index if not exists conta_alta_bloque_item_vivo_uq on public.conta_alta_bloque_item (account_id, codigo) where estado in ('pendiente', 'en_curso');
create index if not exists conta_alta_bloque_item_lote_idx on public.conta_alta_bloque_item (lote_id, orden);
create index if not exists conta_alta_bloque_item_empresa_idx on public.conta_alta_bloque_item (company_id) where company_id is not null;
comment on table public.conta_alta_bloque_item is
  'ALT7a · Cada código de ERP10 de un lote de alta nocturna: estado, pasos (solo recuentos), causa de un catálogo cerrado y cuadre de la primera noche. Se escribe solo con conta_alta_bloque_*.';

-- La empresa «en prueba»: salida apagada (los cuatro caminos que escriben a ERP10 ya cortan con encendida = false) + el ítem que la tiene en prueba.
alter table public.conta_erp10_salida_empresa add column if not exists en_prueba_item uuid references public.conta_alta_bloque_item(id) on delete set null;
comment on column public.conta_erp10_salida_empresa.en_prueba_item is
  'ALT7a · Si no es nulo, la empresa está EN PRUEBA por un alta en bloque: encendida = false (no sale nada a ERP10) y se cuadra cada noche hasta que pase a salida real.';

alter table public.conta_alta_bloque enable row level security;
alter table public.conta_alta_bloque_ok enable row level security;
alter table public.conta_alta_bloque_item enable row level security;
drop policy if exists conta_alta_bloque_leer on public.conta_alta_bloque;
create policy conta_alta_bloque_leer on public.conta_alta_bloque for select to authenticated using (public.current_user_es_admin_de(account_id));
drop policy if exists conta_alta_bloque_item_leer on public.conta_alta_bloque_item;
create policy conta_alta_bloque_item_leer on public.conta_alta_bloque_item for select to authenticated using (public.current_user_es_admin_de(account_id));
drop policy if exists conta_alta_bloque_ok_leer on public.conta_alta_bloque_ok;
create policy conta_alta_bloque_ok_leer on public.conta_alta_bloque_ok for select to authenticated
  using (exists (select 1 from public.conta_alta_bloque b where b.id = lote_id and public.current_user_es_admin_de(b.account_id)));
revoke all on public.conta_alta_bloque, public.conta_alta_bloque_ok, public.conta_alta_bloque_item from anon, authenticated;
grant select on public.conta_alta_bloque, public.conta_alta_bloque_ok, public.conta_alta_bloque_item to authenticated;

-- 2 · Piezas internas ──────────────────────────────────────────────────────────────────────────────────────────────────
-- El administrador activo de un despacho que no es de demostración. Devuelve su nombre (para guardarlo con el OK).
create or replace function public._conta_alta_bloque_admin(p_despacho uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_nombre text;
begin
  if not public.current_user_es_admin_de(p_despacho)
     or not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    raise exception 'El alta en bloque la hace el administrador del despacho.' using errcode = '42501';
  end if;
  if public.cuenta_puede_salir(p_despacho) is false then
    raise exception 'En la demo no se da de alta desde ERP10.' using errcode = '42501';
  end if;
  select coalesce(nullif(btrim(p.display_name), ''), 'Sumied') into v_nombre from public.user_profiles p
   where p.user_id = auth.uid() and p.account_id = p_despacho limit 1;
  return coalesce(v_nombre, 'Sumied');
end $$;
revoke all on function public._conta_alta_bloque_admin(uuid) from public, anon, authenticated;

-- ¿Ese código ya tiene empresa en el despacho? (misma mirada que el freno 1 de ALT2: fila del despacho, conexión o salida). Devuelve la empresa.
create or replace function public._conta_alta_bloque_empresa_de(p_despacho uuid, p_codigo text)
returns uuid language sql stable security definer set search_path = public as $$
  select x.id from (
    select d.company_id as id from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo = p_codigo and d.company_id is not null
    union all
    select c.id from public.company c
     where c.account_id = p_despacho
       and (exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                     where ac.company_id = c.id and k.code = 'erp10' and ac.scope = 'company' and upper(btrim(ac.external_account_id)) = p_codigo)
         or exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and upper(z.codigo_erp10) = p_codigo))
  ) x limit 1
$$;
revoke all on function public._conta_alta_bloque_empresa_de(uuid, text) from public, anon, authenticated;

-- La frase de una persona y una fecha, en Madrid.
create or replace function public._conta_alta_bloque_cuando(p_en timestamptz)
returns text language sql immutable set search_path = public as $$ select to_char(p_en at time zone 'Europe/Madrid', 'DD/MM HH24:MI') $$;
revoke all on function public._conta_alta_bloque_cuando(timestamptz) from public, anon, authenticated;

-- Las causas que paran el lote a la primera, y las que necesitan una persona y no cuentan para el freno (§6).
create or replace function public._conta_alta_bloque_clase(p_causa text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_causa in ('erp10_claves', 'cuenta_demo', 'ok_sin_permiso', 'sin_cron_secret', 'base_caida') then 'lote'
    when p_causa in ('ya_en_sumied', 'nif_en_cuenta', 'territorio', 'modalidad_600k', 'modulos', 'cambio_desde_ok') then 'saltado'
    when p_causa is null then null
    when p_causa !~ '^(erp10_tarde|erp10_5xx|erp10_repetidas|erp10_no_existe|cortada|propuesta_[a-z0-9_]+|alta_[0-9a-z]{5}|traer_(recibidas|ingresos|bienes)_[0-9a-z]{5}|cuadre_[a-z_]+)$' then 'invalida'
    else 'fallo' end
$$;
revoke all on function public._conta_alta_bloque_clase(text) from public, anon, authenticated;

-- ¿Se ha acabado el lote? (ya no queda ningún ítem pendiente ni en curso) → acabado. Un lote frenado o anulado no se toca.
create or replace function public._conta_alta_bloque_cerrar(p_lote uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.conta_alta_bloque b set estado = 'acabado', acabado_en = now()
   where b.id = p_lote and b.estado in ('esperando', 'en_marcha')
     and not exists (select 1 from public.conta_alta_bloque_item i where i.lote_id = b.id and i.estado in ('pendiente', 'en_curso'));
end $$;
revoke all on function public._conta_alta_bloque_cerrar(uuid) from public, anon, authenticated;

-- El freno (§6): una causa de lote frena a la primera; una causa de fallo, cuando n > 3 o n > 10 % del lote (gana el que salte antes).
-- Solo cuentan los fallos desde el último «Seguir» (cuenta_freno). Los saltados no cuentan. Devuelve true si frenó ahora.
create or replace function public._conta_alta_bloque_freno(p_lote uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_b public.conta_alta_bloque; v_causa text; v_n integer; v_id uuid;
begin
  select * into v_b from public.conta_alta_bloque where id = p_lote for update;
  if not found or v_b.estado not in ('esperando', 'en_marcha') then return false; end if;
  select i.causa, count(*)::integer into v_causa, v_n
    from public.conta_alta_bloque_item i
   where i.lote_id = p_lote and i.estado = 'fallo' and i.cuenta_freno and public._conta_alta_bloque_clase(i.causa) = 'lote'
   group by i.causa order by count(*) desc, i.causa limit 1;
  if v_causa is null then
    select i.causa, count(*)::integer into v_causa, v_n
      from public.conta_alta_bloque_item i
     where i.lote_id = p_lote and i.estado = 'fallo' and i.cuenta_freno and public._conta_alta_bloque_clase(i.causa) = 'fallo'
     group by i.causa having count(*) > 3 or count(*) > 0.10 * v_b.n_items
     order by count(*) desc, i.causa limit 1;
  end if;
  if v_causa is null then return false; end if;
  update public.conta_alta_bloque set estado = 'frenado', frenado_causa = v_causa, frenado_n = v_n, frenado_en = now() where id = p_lote;
  -- Un solo aviso crítico por lote y freno (clave con la causa y el número). Si el correo falla, el freno vale igual.
  begin
    perform public.encolar_alerta('alta_bloque', 'Alta en bloque parada: ' || v_n || ' fallos por «' || v_causa || '»',
      'El lote de alta nocturna de autónomos (' || v_b.n_items || ' códigos) se ha parado: ' || v_n || ' han fallado por la misma causa («' || v_causa
        || E'»). No se da de alta nada más hasta que un administrador pulse «Seguir» (con un OK nuevo) o anule lo que falta.',
      'alta_bloque-freno-' || p_lote::text || '-' || v_causa || '-' || v_n, interval '20 hours', null, null, null, 'critico');
  exception when others then null;
  end;
  return true;
end $$;
revoke all on function public._conta_alta_bloque_freno(uuid) from public, anon, authenticated;

-- 3 · Crear el lote ────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_items = [{"codigo":"22","regimen":"simplificada"}, …]. El servidor vuelve a mirar, código a código, que sigue pasando:
-- está en la lista del semáforo, no quitado, TipoContabilidad 1 (directa), leído hace 30 días o menos y sin error, y sin empresa
-- en Sumied. O entran todos o ninguno (el mensaje dice cuáles ya no pasan). El veredicto de color se calcula en el navegador y NO se copia aquí.
create or replace function public.conta_alta_bloque_crear(p_despacho uuid, p_items jsonb, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nombre text;
  v_lote uuid;
  v_n integer;
  v_malos text[] := '{}';
  v_vistos text[] := '{}';
  r record;
  v_cod text;
  v_reg text;
  v_s public.conta_semaforo_autonomo;
begin
  v_nombre := public._conta_alta_bloque_admin(p_despacho);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'No hay ningún autónomo que dar de alta.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Como mucho 30 autónomos por lote.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_texto, '')), '') is null then
    raise exception 'Falta la frase que se confirmó.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_alta_bloque b where b.account_id = p_despacho and b.estado in ('esperando', 'en_marcha', 'frenado')) then
    raise exception 'Ya hay un lote abierto en este despacho: espera a que acabe, o anúlalo.' using errcode = '55006';
  end if;

  -- Validar todos antes de escribir nada.
  for r in select e.value as it from jsonb_array_elements(p_items) e loop
    v_cod := public._conta_semaforo_codigo(r.it ->> 'codigo');
    v_reg := r.it ->> 'regimen';
    if v_cod is null then v_malos := v_malos || ('«' || coalesce(r.it ->> 'codigo', '?') || '» (código no válido)'); continue; end if;
    if v_cod = any (v_vistos) then v_malos := v_malos || (v_cod || ' (repetido)'); continue; end if;
    v_vistos := v_vistos || v_cod;
    if v_reg is null or v_reg not in ('simplificada', 'normal') then v_malos := v_malos || (v_cod || ' (falta elegir la modalidad)'); continue; end if;
    select * into v_s from public.conta_semaforo_autonomo s where s.account_id = p_despacho and s.codigo = v_cod;
    if not found then v_malos := v_malos || (v_cod || ' (no está en el semáforo)');
    elsif v_s.quitado_en is not null then v_malos := v_malos || (v_cod || ' (quitado del semáforo)');
    elsif v_s.tipo_contabilidad is distinct from 1 then v_malos := v_malos || (v_cod || ' (módulos o sin tipo)');
    elsif v_s.error is not null then v_malos := v_malos || (v_cod || ' (la última lectura falló)');
    elsif v_s.leido_en is null or v_s.leido_en < now() - interval '30 days' then
      v_malos := v_malos || (v_cod || ' (leído hace ' || coalesce((extract(day from now() - v_s.leido_en))::integer::text, '?') || ' días)');
    elsif public._conta_alta_bloque_empresa_de(p_despacho, v_cod) is not null then v_malos := v_malos || (v_cod || ' (ya está en Sumied)');
    elsif exists (select 1 from public.conta_alta_bloque_item i where i.account_id = p_despacho and i.codigo = v_cod and i.estado in ('pendiente', 'en_curso')) then
      v_malos := v_malos || (v_cod || ' (ya está en otro lote)');
    end if;
  end loop;
  if cardinality(v_malos) > 0 then
    raise exception 'Estos % ya no pasan: %. Quítalos y vuelve a darle.', cardinality(v_malos), array_to_string(v_malos, ', ') using errcode = '22023';
  end if;

  v_n := jsonb_array_length(p_items);
  begin
    insert into public.conta_alta_bloque (account_id, n_items, ok_por, ok_por_nombre, ok_texto)
      values (p_despacho, v_n, auth.uid(), v_nombre, btrim(p_texto)) returning id into v_lote;
  exception when unique_violation then
    raise exception 'Ya hay un lote abierto en este despacho: espera a que acabe, o anúlalo.' using errcode = '55006';
  end;
  insert into public.conta_alta_bloque_ok (lote_id, que, por, por_nombre, texto) values (v_lote, 'lanzar', auth.uid(), v_nombre, btrim(p_texto));

  -- Orden: de menos a más movimientos y después por código (los pequeños destapan pronto un fallo de sistema).
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, tramo, movimientos)
  select v_lote, p_despacho, x.codigo, row_number() over (order by x.mov, x.codigo::bigint), x.regimen, x.leido_en, x.tramo, x.mov
    from (
      select s.codigo, e.value ->> 'regimen' as regimen, s.leido_en,
             nullif(s.lectura #>> '{actividad,tramo}', '')::smallint as tramo,
             coalesce(nullif(s.lectura #>> '{actividad,movimientos}', '')::integer, 0) as mov
        from jsonb_array_elements(p_items) e
        join public.conta_semaforo_autonomo s on s.account_id = p_despacho and s.codigo = public._conta_semaforo_codigo(e.value ->> 'codigo')
    ) x;

  return jsonb_build_object('lote_id', v_lote, 'n', v_n,
    'texto', format('Lote preparado: %s autónomos, esta noche entre las 00:00 y las 02:45. OK de %s, %s.', v_n, v_nombre, public._conta_alta_bloque_cuando(now())));
end $$;
comment on function public.conta_alta_bloque_crear(uuid, jsonb, text) is
  'ALT7a · Prepara un lote de alta nocturna (máx. 30) con el OK del administrador: valida código a código (todos o ninguno) y guarda el OK con quién, cuándo y la frase. Devuelve {lote_id, n, texto}.';
revoke all on function public.conta_alta_bloque_crear(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_alta_bloque_crear(uuid, jsonb, text) to authenticated;

-- 4 · Anular y seguir ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_bloque_anular(p_lote uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_b public.conta_alta_bloque; v_nombre text; v_n integer;
begin
  select * into v_b from public.conta_alta_bloque where id = p_lote for update;
  if not found then raise exception 'Ese lote no existe.' using errcode = '22023'; end if;
  v_nombre := public._conta_alta_bloque_admin(v_b.account_id);
  if v_b.estado in ('acabado', 'anulado') then raise exception 'Ese lote ya está %.', v_b.estado using errcode = '55006'; end if;
  -- Lo que falta pasa a anulado. Un ítem que está dándose de alta en este momento termina lo suyo (no se corta a medias).
  update public.conta_alta_bloque_item set estado = 'anulado', actualizado_en = now() where lote_id = p_lote and estado = 'pendiente';
  get diagnostics v_n = row_count;
  update public.conta_alta_bloque set estado = 'anulado', acabado_en = now() where id = p_lote;
  insert into public.conta_alta_bloque_ok (lote_id, que, por, por_nombre, texto)
    values (p_lote, 'anular', auth.uid(), v_nombre, format('Anulado: %s sin hacer.', v_n));
  return jsonb_build_object('lote_id', p_lote, 'anulados', v_n,
    'texto', format('Lote anulado: %s autónomos sin hacer. Anulado por %s, %s.', v_n, v_nombre, public._conta_alta_bloque_cuando(now())));
end $$;
revoke all on function public.conta_alta_bloque_anular(uuid) from public, anon;
grant execute on function public.conta_alta_bloque_anular(uuid) to authenticated;

create or replace function public.conta_alta_bloque_seguir(p_lote uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_b public.conta_alta_bloque; v_nombre text; v_texto text;
begin
  select * into v_b from public.conta_alta_bloque where id = p_lote for update;
  if not found then raise exception 'Ese lote no existe.' using errcode = '22023'; end if;
  v_nombre := public._conta_alta_bloque_admin(v_b.account_id);
  if v_b.estado <> 'frenado' then raise exception 'Solo se sigue un lote parado (este está %).', v_b.estado using errcode = '55006'; end if;
  v_texto := format('Seguir tras el freno por «%s» (%s fallos).', v_b.frenado_causa, v_b.frenado_n);
  -- Los fallos de antes dejan de contar para el freno: se vuelve a contar desde este OK. No se borra ni se reintenta ninguno.
  update public.conta_alta_bloque_item set cuenta_freno = false where lote_id = p_lote and estado = 'fallo';
  update public.conta_alta_bloque set estado = 'en_marcha' where id = p_lote;
  insert into public.conta_alta_bloque_ok (lote_id, que, por, por_nombre, texto) values (p_lote, 'seguir', auth.uid(), v_nombre, v_texto);
  perform public._conta_alta_bloque_cerrar(p_lote);
  return jsonb_build_object('lote_id', p_lote,
    'texto', format('Lote reanudado. OK de %s, %s.', v_nombre, public._conta_alta_bloque_cuando(now())));
end $$;
revoke all on function public.conta_alta_bloque_seguir(uuid) from public, anon;
grant execute on function public.conta_alta_bloque_seguir(uuid) to authenticated;

-- 5 · Reservar el siguiente ítem (solo la noche) ───────────────────────────────────────────────────────────────────────
-- Devuelve null si no toca nada. Ventana: de 00:00 a 02:45 de Madrid (después, nada: el cuadre de las 03:00 no coge nada a medio traer).
-- Una sola alta a la vez por lote. La reserva dura 5 minutos; una reserva cortada cuenta como un intento (a la tercera, fallo «cortada»).
-- Antes de dar un ítem nuevo comprueba que nada cambió desde el OK; si cambió, queda «saltado» y no cuenta para el freno.
create or replace function public.conta_alta_bloque_reservar(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_hora time := (v_ahora at time zone 'Europe/Madrid')::time;
  v_it public.conta_alta_bloque_item;
  v_b public.conta_alta_bloque;
  v_s public.conta_semaforo_autonomo;
  v_motivo text;
  v_lotes uuid[];
  v_l uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor reserva el alta en bloque.' using errcode = '42501';
  end if;
  if v_hora >= time '02:45' then return null; end if;

  -- Las reservas cortadas (más de 5 minutos): un intento; a la tercera, fallo «cortada».
  for v_it in select * from public.conta_alta_bloque_item where estado = 'en_curso' and reservado_desde < v_ahora - interval '5 minutes' for update skip locked loop
    if v_it.intentos + 1 >= 3 then
      update public.conta_alta_bloque_item set estado = 'fallo', intentos = intentos + 1, reservado_desde = null, causa = 'cortada',
             causa_texto = 'La función se cortó tres veces seguidas.', actualizado_en = now() where id = v_it.id;
      perform public._conta_alta_bloque_freno(v_it.lote_id);
    else
      update public.conta_alta_bloque_item set estado = 'pendiente', intentos = intentos + 1, reservado_desde = null,
             siguiente_intento = v_ahora + interval '10 minutes', actualizado_en = now() where id = v_it.id;
    end if;
    perform public._conta_alta_bloque_cerrar(v_it.lote_id);
  end loop;

  select coalesce(array_agg(b.id order by b.creado_en), '{}') into v_lotes from public.conta_alta_bloque b where b.estado in ('esperando', 'en_marcha');
  foreach v_l in array v_lotes loop
    -- Una sola alta a la vez: si hay otro ítem de este lote con reserva viva, nada.
    if exists (select 1 from public.conta_alta_bloque_item i where i.lote_id = v_l and i.estado = 'en_curso') then continue; end if;
    loop
      select * into v_it from public.conta_alta_bloque_item i
       where i.lote_id = v_l and i.estado = 'pendiente' and (i.siguiente_intento is null or i.siguiente_intento <= v_ahora)
       order by i.orden limit 1 for update skip locked;
      exit when not found;
      select * into v_b from public.conta_alta_bloque where id = v_l;
      v_motivo := null;
      -- «Nada cambió desde el OK». Un ítem que ya tiene empresa (se reparte en varias vueltas) no se vuelve a comprobar.
      if v_it.company_id is null and coalesce((v_it.pasos #>> '{alta,ok}')::boolean, false) is not true then
        select * into v_s from public.conta_semaforo_autonomo s where s.account_id = v_it.account_id and s.codigo = v_it.codigo;
        if not found or v_s.quitado_en is not null then v_motivo := 'Se quitó del semáforo desde el OK: vuelve a mirarlo.';
        elsif v_s.leido_en is distinct from v_it.leido_en then v_motivo := 'Se volvió a leer desde el OK: vuelve a mirarlo.';
        elsif exists (select 1 from public.conta_semaforo_marca m where m.account_id = v_it.account_id and m.codigo = v_it.codigo and m.marcado_en > v_b.ok_en) then
          v_motivo := 'Alguien marcó una situación desde el OK: vuelve a mirarlo.';
        elsif public._conta_alta_bloque_empresa_de(v_it.account_id, v_it.codigo) is not null
              and public._conta_alta_bloque_empresa_de(v_it.account_id, v_it.codigo) is distinct from v_it.company_id then
          v_motivo := 'Ya está en Sumied: vuelve a mirarlo.';
        end if;
      end if;
      if v_motivo is not null then
        update public.conta_alta_bloque_item set estado = 'saltado', causa = 'cambio_desde_ok', causa_texto = 'Cambió desde el OK: ' || v_motivo, actualizado_en = now() where id = v_it.id;
        continue;
      end if;
      update public.conta_alta_bloque_item set estado = 'en_curso', reservado_desde = v_ahora, actualizado_en = now() where id = v_it.id;
      update public.conta_alta_bloque set estado = 'en_marcha' where id = v_l and estado = 'esperando';
      perform public._conta_alta_bloque_cerrar(v_l);
      return jsonb_build_object('item_id', v_it.id, 'lote_id', v_l, 'despacho', v_it.account_id, 'codigo', v_it.codigo, 'regimen', v_it.regimen,
        'pasos', v_it.pasos, 'intentos', v_it.intentos, 'company_id', v_it.company_id,
        'ok_por', v_b.ok_por, 'ok_por_nombre', v_b.ok_por_nombre, 'ok_en', v_b.ok_en);
    end loop;
    perform public._conta_alta_bloque_cerrar(v_l);
  end loop;
  return null;
end $$;
comment on function public.conta_alta_bloque_reservar(timestamptz) is
  'ALT7a · SOLO service_role. Da el siguiente ítem del alta nocturna (ventana 00:00–02:45 de Madrid, de menos a más movimientos, uno a la vez por lote) o null. p_ahora solo para probar.';
revoke all on function public.conta_alta_bloque_reservar(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_alta_bloque_reservar(timestamptz) to service_role;

-- 6 · Apuntar el resultado de una vuelta ───────────────────────────────────────────────────────────────────────────────
-- p_resultado = { pasos: {alta:{ok,n}, recibidas:{…}, ingresos:{…}, bienes:{…}}, company_id?,
--                 fallo?: {causa, texto, pasajero?}  |  saltado?: {causa, texto} }
-- Sin fallo ni saltado: si están hechos los cuatro pasos → en_prueba (y noche_cuadre = el próximo 03:00); si no, vuelve a pendiente
-- para otra vuelta. Un fallo pasajero se reintenta 3 veces con 10 minutos de espera; uno fijo falla a la primera. Después, el freno.
create or replace function public.conta_alta_bloque_apuntar(p_item uuid, p_resultado jsonb, p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_it public.conta_alta_bloque_item;
  v_pasos jsonb;
  v_company uuid;
  v_f jsonb := p_resultado -> 'fallo';
  v_sa jsonb := p_resultado -> 'saltado';
  v_causa text;
  v_texto text;
  v_pasajero boolean;
  v_estado text;
  v_hechos boolean;
  v_frenado boolean := false;
  v_madrid timestamp := v_ahora at time zone 'Europe/Madrid';
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor apunta el alta en bloque.' using errcode = '42501';
  end if;
  select * into v_it from public.conta_alta_bloque_item where id = p_item for update;
  if not found then raise exception 'Ese ítem no existe.' using errcode = '22023'; end if;
  if v_it.estado <> 'en_curso' then raise exception 'Ese ítem no está en curso (está %).', v_it.estado using errcode = '55006'; end if;

  v_pasos := v_it.pasos || coalesce(p_resultado -> 'pasos', '{}'::jsonb);
  begin v_company := coalesce(nullif(p_resultado ->> 'company_id', '')::uuid, v_it.company_id); exception when others then
    raise exception 'La empresa que se apunta no es válida.' using errcode = '22023'; end;
  v_hechos := coalesce((v_pasos #>> '{alta,ok}')::boolean, false) and coalesce((v_pasos #>> '{recibidas,ok}')::boolean, false)
          and coalesce((v_pasos #>> '{ingresos,ok}')::boolean, false) and coalesce((v_pasos #>> '{bienes,ok}')::boolean, false);

  if v_sa is not null and jsonb_typeof(v_sa) = 'object' then
    v_causa := v_sa ->> 'causa'; v_texto := left(coalesce(v_sa ->> 'texto', ''), 300);
    if coalesce(public._conta_alta_bloque_clase(v_causa), 'invalida') <> 'saltado' then
      raise exception 'La causa «%» no es de las que se saltan.', v_causa using errcode = '22023'; end if;
    v_estado := 'saltado';
  elsif v_f is not null and jsonb_typeof(v_f) = 'object' then
    v_causa := v_f ->> 'causa'; v_texto := left(coalesce(v_f ->> 'texto', ''), 300);
    if coalesce(public._conta_alta_bloque_clase(v_causa), 'invalida') not in ('lote', 'fallo') then
      raise exception 'La causa «%» no es de las que fallan.', v_causa using errcode = '22023'; end if;
    v_pasajero := coalesce((v_f ->> 'pasajero')::boolean, false) and public._conta_alta_bloque_clase(v_causa) = 'fallo';
    if v_pasajero and v_it.intentos + 1 < 3 then v_estado := 'pendiente'; else v_estado := 'fallo'; end if;
  elsif v_hechos then
    v_estado := 'en_prueba';
  else
    v_estado := 'pendiente';
  end if;

  update public.conta_alta_bloque_item set
    estado = v_estado,
    pasos = v_pasos,
    company_id = v_company,
    alta_en = case when alta_en is null and coalesce((v_pasos #>> '{alta,ok}')::boolean, false) then v_ahora else alta_en end,
    intentos = case when v_f is not null and v_pasajero then intentos + 1 else intentos end,
    reservado_desde = null,
    siguiente_intento = case when v_estado = 'pendiente' and v_f is not null then v_ahora + interval '10 minutes' else null end,
    causa = case when v_estado in ('fallo', 'saltado') or (v_estado = 'pendiente' and v_f is not null) then v_causa else null end,
    causa_texto = case when v_estado in ('fallo', 'saltado') or (v_estado = 'pendiente' and v_f is not null) then v_texto else null end,
    noche_cuadre = case when v_estado = 'en_prueba' then (v_madrid::date + case when v_madrid::time < time '03:00' then 0 else 1 end) else noche_cuadre end,
    actualizado_en = now()
   where id = p_item;

  if v_estado = 'fallo' then v_frenado := public._conta_alta_bloque_freno(v_it.lote_id); end if;
  perform public._conta_alta_bloque_cerrar(v_it.lote_id);
  return jsonb_build_object('item_id', p_item, 'estado', v_estado, 'frenado', v_frenado,
    'lote_estado', (select b.estado from public.conta_alta_bloque b where b.id = v_it.lote_id));
end $$;
comment on function public.conta_alta_bloque_apuntar(uuid, jsonb, timestamptz) is
  'ALT7a · SOLO service_role. Apunta el resultado de una vuelta del alta nocturna (pasos como recuentos, causa del catálogo) y calcula el freno: una causa de lote a la primera; una de fallo si n > 3 o n > 10 % del lote.';
revoke all on function public.conta_alta_bloque_apuntar(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.conta_alta_bloque_apuntar(uuid, jsonb, timestamptz) to service_role;

-- 7 · «Pasar a salida real» (el botón) ─────────────────────────────────────────────────────────────────────────────────
-- Solo un administrador, y solo si el ÚLTIMO cuadre después del alta (de noche o «ahora») es «cuadra», sin diferencias, con los cuatro
-- libros y el nivel 1. Si ERP10 no tiene documentos de esa empresa no hay nada que cuadrar y no se exige. Enciende la salida (no
-- toca libro_sola: su OK SYN2 es aparte), quita la marca de prueba y guarda quién y cuándo.
create or replace function public.conta_alta_bloque_encender(p_item uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_it public.conta_alta_bloque_item; v_nombre text; v_c public.conta_erp10_cuadre; v_sin_docs boolean;
begin
  select * into v_it from public.conta_alta_bloque_item where id = p_item for update;
  if not found then raise exception 'Ese ítem no existe.' using errcode = '22023'; end if;
  v_nombre := public._conta_alta_bloque_admin(v_it.account_id);
  if v_it.estado <> 'en_prueba' or v_it.company_id is null then
    raise exception 'Esa empresa no está en prueba (está %).', v_it.estado using errcode = '55006'; end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_it.company_id and s.en_prueba_item = v_it.id) then
    raise exception 'La salida de esa empresa ya no está en prueba por este alta.' using errcode = '55006'; end if;

  v_sin_docs := not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v_it.company_id);
  select * into v_c from public.conta_erp10_cuadre c where c.company_id = v_it.company_id and c.empezado_en >= v_it.alta_en
     and c.estado in ('cuadra', 'no_cuadra') order by c.empezado_en desc limit 1;
  if not v_sin_docs then
    if not found then raise exception 'Todavía no hay un cuadre después del alta: espera al de esta noche.' using errcode = '55006'; end if;
    if v_c.estado <> 'cuadra' or v_c.diferencias <> 0 or not (v_c.libros @> array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto'])
       or not (1 = any (v_c.niveles)) then
      raise exception 'El último cuadre no está limpio (% diferencias): corrígelas y vuelve a cuadrar.', v_c.diferencias using errcode = '55006';
    end if;
  end if;

  update public.conta_erp10_salida_empresa set encendida = true, en_prueba_item = null, cambiado_por = auth.uid(), cambiado_por_nombre = v_nombre, cambiado_en = now()
   where company_id = v_it.company_id;
  update public.conta_alta_bloque_item set estado = 'en_salida', en_salida_en = now(), en_salida_por = auth.uid(),
         cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, actualizado_en = now() where id = p_item;
  return jsonb_build_object('item_id', p_item, 'company_id', v_it.company_id,
    'texto', format('Salida a ERP10 encendida para el código %s. OK de %s, %s.', v_it.codigo, v_nombre, public._conta_alta_bloque_cuando(now())));
end $$;
comment on function public.conta_alta_bloque_encender(uuid) is
  'ALT7a · «Pasar a salida real»: solo un administrador y solo si el último cuadre tras el alta es «cuadra» (0 diferencias, los 4 libros, nivel 1), o si ERP10 no tiene documentos. No toca libro_sola.';
revoke all on function public.conta_alta_bloque_encender(uuid) from public, anon;
grant execute on function public.conta_alta_bloque_encender(uuid) to authenticated;
