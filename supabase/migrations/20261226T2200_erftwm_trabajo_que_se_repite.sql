-- supabase/migrations/20261226T2200_erftwm_trabajo_que_se_repite.sql
--
-- TRR1 · El trabajo que se repite en cada cliente se crea solo (Julio, 26/12: «hay que terminar entero el crm»; punto 4 de la comparación con los
-- líderes). Diseño aprobado el 18/12: docs/conta/crm/plantillas_diseno.md, §3.2, §4.3 y decisiones J1 (primero propone; después, sola) y J9
-- (si Hacienda alarga un plazo, la fecha se mueve sola, salvo la que alguien fijó a mano).
--   · conta_crm_trabajo: qué plantilla de tarea se repite, a quién le toca (quien tiene un modelo apuntado en Obligaciones, o contratado un
--     servicio), cuándo nace y cuándo vence. NACE EN «propone»: nada se crea hasta que un administrador o encargado pulsa, o la pone en «sola».
--   · conta_crm_trabajo_tarea: cada tarea creada, una por cliente y periodo. La clave única impide que salga dos veces, y si alguien la cancela no vuelve.
--   · conta_crm_trabajo_fuera: «a este cliente, no».
--   · Nunca crea trabajo con el plazo pasado, ni de un cliente archivado, inactivo o suspendido, ni si ya tiene la tarea de Justo de ese modelo.
--   · Se quedan en Sumied: de_persona sale falso (la pone el sistema) y solo_sumied verdadero, así que no van a Bitrix24. Y a cada persona le llega un
--     aviso con todas, no uno por tarea.
--   · Al marcar un modelo como presentado (o que no procede) en Obligaciones, su tarea se cierra sola; si se desmarca, vuelve.
--   · Reloj «conta-crm-trabajo», cada día a las 07:00 UTC (8 o 9 en Madrid): solo toca las que alguien haya puesto en «sola».
-- cambia: public.conta_crm_cliente_modelo_periodo · prueba: supabase/staging/sql/20261226_erftwm_trabajo_que_se_repite_prueba.sql
--   (solo un disparador nuevo AFTER, que nunca impide marcar el modelo)
-- No cambia ninguna fila ni crea ninguna tarea al aplicarla. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2200_erftwm_trabajo_que_se_repite.down.sql

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_trabajo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  plantilla_id uuid not null references public.conta_crm_tarea_plantilla(id) on delete cascade,
  toca text not null check (toca in ('modelo', 'servicio')),
  modelo text check (modelo ~ '^[0-9]{3}$'),
  cadencia text check (cadencia in ('quarterly', 'monthly', 'annual', 'instalments_202')),
  servicios uuid[] not null default '{}',
  cada text check (cada in ('mes', 'trimestre', 'anio')),
  dia smallint check (dia between 1 and 31),
  mes_despues smallint not null default 0 check (mes_despues between 0 and 11),
  dias_antes smallint not null default 3 check (dias_antes between 0 and 30),
  nace_dias smallint not null default 25 check (nace_dias between 1 and 120),
  area text not null default 'general' check (area in ('general', 'fiscal', 'contable', 'laboral', 'renta')),
  modo text not null default 'propone' check (modo in ('propone', 'sola', 'parada')),
  modo_por uuid, modo_at timestamptz,
  ultima_at timestamptz, ultima_n integer, ultimo_error text,
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  archivado_at timestamptz,
  constraint conta_crm_trabajo_a_quien check (
    (toca = 'modelo' and modelo is not null and cada is null and dia is null and servicios = '{}')
    or (toca = 'servicio' and modelo is null and cadencia is null and cada is not null and dia is not null and cardinality(servicios) > 0))
);
create unique index if not exists conta_crm_trabajo_plantilla_viva on public.conta_crm_trabajo (account_id, plantilla_id) where archivado_at is null;
comment on table public.conta_crm_trabajo is
  'TRR1 · El trabajo que se repite: qué plantilla de tarea se crea, a qué clientes (modelo apuntado o servicio contratado) y cuándo. modo: propone (nada sin pulsar), sola (el reloj) o parada.';

create table if not exists public.conta_crm_trabajo_tarea (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  trabajo_id uuid not null references public.conta_crm_trabajo(id) on delete cascade,
  party_id uuid not null,
  clave text not null,
  tarea_id uuid references public.conta_crm_tarea(id) on delete set null,
  modelo text, cadencia text, ejercicio integer, periodo text,
  plazo date, vence_at timestamptz,
  lote uuid not null,
  por uuid,
  cerrada_sola_at timestamptz,
  creado_at timestamptz not null default now(),
  unique (account_id, party_id, clave)
);
create index if not exists conta_crm_trabajo_tarea_trabajo_idx on public.conta_crm_trabajo_tarea (account_id, trabajo_id);
create index if not exists conta_crm_trabajo_tarea_tarea_idx on public.conta_crm_trabajo_tarea (tarea_id);
create index if not exists conta_crm_trabajo_tarea_lote_idx on public.conta_crm_trabajo_tarea (account_id, lote);
comment on table public.conta_crm_trabajo_tarea is 'TRR1 · Cada tarea que ha nacido de un trabajo que se repite, una por cliente y periodo. por: quien pulsó; nulo = el reloj.';

create table if not exists public.conta_crm_trabajo_fuera (
  account_id uuid not null references public.accounts(id) on delete cascade,
  trabajo_id uuid not null references public.conta_crm_trabajo(id) on delete cascade,
  party_id uuid not null,
  por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  primary key (trabajo_id, party_id)
);
comment on table public.conta_crm_trabajo_fuera is 'TRR1 · Los clientes a los que no se les crea un trabajo aunque les toque.';

do $$
declare t text;
begin
  foreach t in array array['conta_crm_trabajo', 'conta_crm_trabajo_tarea', 'conta_crm_trabajo_fuera'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (account_id = any ((select current_user_account_ids())::uuid[]))', t || '_leer', t);
  end loop;
end $$;

-- ── 2 · Piezas ──
create or replace function public._conta_crm_trabajo_puedo(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null or auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if coalesce(public._conta_crm_rol_de(p_cuenta, auth.uid()), '') not in ('administrador', 'encargado') then
    raise exception 'El trabajo que se repite lo preparan los administradores y los encargados.' using errcode = '42501';
  end if;
end $$;

-- N días hábiles antes de un día; con 0, ese día o el hábil anterior. Sin los festivos de ese año cargados, cuenta de lunes a viernes.
create or replace function public._conta_crm_trabajo_habil(p_dia date, p_antes integer, p_scopes text[]) returns date
language plpgsql stable set search_path = public as $$
declare d date := p_dia; k integer := p_antes; v_ok boolean;
begin
  loop
    begin v_ok := public.conta_impuesto_habil(d, p_scopes);
    exception when others then v_ok := extract(isodow from d) < 6; end;
    if v_ok then
      if k <= 0 then return d; end if;
      k := k - 1;
    end if;
    d := d - 1;
  end loop;
end $$;

-- Lo que toca: cada cliente y periodo de cada trabajo, que nace hasta dentro de p_dias. situacion: toca, luego, fuera, suspendido o ya_tiene (la
-- tarea de Justo o una parecida puesta a mano o traída de Bitrix24). Las ya creadas no salen. Las fechas se calculan una vez por periodo, no por cliente.
create or replace function public._conta_crm_trabajo_lista(p_cuenta uuid, p_dias integer, p_trabajo uuid default null)
returns table (trabajo_id uuid, party_id uuid, cliente text, clave text, periodo_texto text, modelo text, cadencia text, ejercicio integer, periodo text,
               plazo date, domiciliacion date, vence date, nace date, situacion text, parecida text)
language plpgsql stable security definer set search_path = public set jit = off as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_hasta date := v_hoy + greatest(coalesce(p_dias, 0), 0);
  v_scopes text[] := array['ES', coalesce(public._conta_crm_comunidad_de(p_cuenta), 'ES-MD')];
  c_mes constant text[] := array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
begin
  return query
  with reglas as materialized (
    select t.*, p.titulo from public.conta_crm_trabajo t join public.conta_crm_tarea_plantilla p on p.id = t.plantilla_id and p.account_id = p_cuenta
     where t.account_id = p_cuenta and t.archivado_at is null and p.archivado_at is null and (p_trabajo is null or t.id = p_trabajo)
  ), clientes as materialized (
    select p.id, btrim(p.name) nombre from public.party p
     where p.account_id = p_cuenta and p.archived_at is null
       and not exists (select 1 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p.id and e.estado = 'inactivo')
  ), fechas_modelo as materialized (
    select r.id rid, f.form_code, f.cadence, e.ej, per.periodo per, x.presentacion, x.domiciliacion,
           (make_date(e.ej, public.conta_impuesto_fin_periodo(f.cadence, per.periodo), 1) + interval '1 month - 1 day')::date acaba,
           greatest(v_hoy, public._conta_crm_trabajo_habil(x.presentacion, r.dias_antes, v_scopes)) vence, x.presentacion - r.nace_dias nace
      from reglas r
      join (select distinct m.form_code, m.cadence from public.conta_crm_cliente_modelo m where m.account_id = p_cuenta and m.valid_to is null) f
        on f.form_code = r.modelo and (r.cadencia is null or r.cadencia = f.cadence)
      cross join generate_series(extract(year from v_hoy)::int - 1, extract(year from v_hasta + 120)::int) e(ej)
      cross join lateral public._conta_crm_periodos(f.cadence) per(periodo)
      cross join lateral public.conta_crm_plazo(f.form_code, f.cadence, e.ej, per.periodo) x
     where r.toca = 'modelo' and x.presentacion >= v_hoy and x.presentacion - r.nace_dias <= v_hasta
  ), fechas_servicio as materialized (
    select r.id rid, s.fin, s.ini, y.vence, y.vence - r.nace_dias nace
      from reglas r
      cross join lateral (
        select (g + interval '1 month - 1 day')::date fin, (g - make_interval(months => case r.cada when 'mes' then 0 when 'trimestre' then 2 else 11 end))::date ini, g::date g
          from generate_series(date_trunc('month', v_hoy::timestamp) - interval '12 months', date_trunc('month', (v_hasta + 120)::timestamp), interval '1 month') g
         where r.cada = 'mes' or (r.cada = 'trimestre' and extract(month from g)::int % 3 = 0) or (r.cada = 'anio' and extract(month from g) = 12)) s
      cross join lateral (
        select public._conta_crm_trabajo_habil((s.g + make_interval(months => r.mes_despues)
          + make_interval(days => least(r.dia, extract(day from s.g + make_interval(months => r.mes_despues + 1) - interval '1 day')::int) - 1))::date, 0, v_scopes) vence) y
     where r.toca = 'servicio' and y.vence >= v_hoy and y.vence - r.nace_dias <= v_hasta
  ), tocan as (
    select f.rid, m.party_id pid,
           f.form_code || ' ' || case when f.per = '0A' then 'año' when f.per ~ '^\d\d$' then 'mes ' || f.per else f.per end || ' ' || f.ej cla,
           case when f.per = '0A' then f.ej::text when f.per ~ '^\d\d$' then c_mes[f.per::int] || ' ' || f.ej else f.per || ' ' || f.ej end txt,
           f.form_code fc, f.cadence cad, f.ej, f.per, f.presentacion, f.domiciliacion, f.vence, f.nace
      from fechas_modelo f
      join public.conta_crm_cliente_modelo m on m.account_id = p_cuenta and m.valid_to is null and m.form_code = f.form_code and m.cadence = f.cadence and m.valid_from <= f.acaba
     where not exists (select 1 from public.conta_crm_cliente_modelo_periodo o where o.account_id = p_cuenta and o.party_id = m.party_id
                          and o.form_code = f.form_code and o.ejercicio = f.ej and o.periodo = f.per and o.estado in ('presentada', 'no_procede'))
    union all
    select s.rid, l.party_id, 'trabajo ' || s.rid || ' ' || to_char(s.fin, 'YYYY-MM'),
           case r.cada when 'mes' then c_mes[extract(month from s.fin)::int] || ' ' || extract(year from s.fin)::int
                       when 'trimestre' then (extract(month from s.fin)::int / 3) || 'T ' || extract(year from s.fin)::int else extract(year from s.fin)::int::text end,
           null, null, null, null, null, null, s.vence, s.nace
      from fechas_servicio s join reglas r on r.id = s.rid
      join lateral (select distinct c.party_id from public.conta_linea c where c.account_id = p_cuenta and c.tipo = 'cuota' and c.servicio_id = any (r.servicios)
                       and c.desde <= s.fin and (c.baja_el is null or c.baja_el >= s.ini) and (c.hasta is null or c.hasta >= s.ini)) l on true
  ), tareas as materialized (
    select coalesce(t.party_id, g.party_id) pid, t.titulo, translate(lower(t.titulo), 'áéíóúü', 'aeiouu') plano, t.externo_id is not null traida,
           (coalesce(t.vence_at, t.creado_at) at time zone 'Europe/Madrid')::date dia
      from public.conta_crm_tarea t left join public.conta_crm_registro g on g.id = t.registro_id and g.account_id = p_cuenta
     where t.account_id = p_cuenta and t.archivado_at is null and t.padre_id is null and coalesce(t.party_id, g.party_id) is not null
       and coalesce(t.vence_at, t.creado_at) > now() - interval '150 days'
       and not exists (select 1 from public.conta_crm_trabajo_tarea n where n.tarea_id = t.id)
  )
  select k.rid, k.pid, c.nombre, k.cla, k.txt, k.fc, k.cad, k.ej, k.per, k.presentacion, k.domiciliacion, k.vence, k.nace,
         case when exists (select 1 from public.conta_crm_trabajo_fuera x where x.trabajo_id = k.rid and x.party_id = k.pid) then 'fuera'
              when exists (select 1 from public.conta_cliente_suspension s where s.account_id = p_cuenta and s.party_id = k.pid and s.levantada_at is null) then 'suspendido'
              when q.titulo is not null then 'ya_tiene'
              when k.nace <= v_hoy then 'toca' else 'luego' end, q.titulo
    from tocan k join clientes c on c.id = k.pid join reglas r on r.id = k.rid
    left join lateral (
      select t.titulo from tareas t
       where t.pid = k.pid
         and case when k.fc is not null then t.titulo ~ ('(^|[ ,])' || k.cla || '($|,)')
                    or (t.titulo not like 'Fiscal · %' and t.titulo ~ ('(^|\D)' || k.fc || '(\D|$)') and t.dia between k.nace - 10 and k.presentacion + 10)
                  else t.plano like '%' || split_part(translate(lower(r.titulo), 'áéíóúü', 'aeiouu'), ' ', 1) || '%' and t.dia between k.nace and k.vence + 5 end
       order by t.dia desc limit 1) q on true
   where not exists (select 1 from public.conta_crm_trabajo_tarea n where n.account_id = p_cuenta and n.party_id = k.pid and n.clave = k.cla);
end $$;

-- ── 3 · Crear ──
-- Crea lo que toca. p_claves: [{"party_id","clave"}] = solo esas (y también las «ya_tiene» que se hayan marcado a propósito); nulo = todas las que tocan.
-- Se crean sin sesión: así no avisan una a una, no cuentan como puestas por una persona (no van a Bitrix24) y el aviso va junto, al final.
create or replace function public._conta_crm_trabajo_hacer(p_cuenta uuid, p_trabajo uuid, p_claves jsonb, p_por uuid, p_lote uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_claims text := current_setting('request.jwt.claims', true); v_sub text := current_setting('request.jwt.claim.sub', true);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  k record; l jsonb; st jsonb; x text; v_i integer; v_n integer := 0; v_sin integer := 0; v_fallos jsonb := '[]'; v_fila uuid; v_id uuid; v_vence timestamptz; q record; s record; v_motivo text;
begin
  perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('conta_crm.trayendo', 'si', true); perform set_config('conta_crm.sin_avisos', '1', true);
  for k in
    select f.*, r.area, r.toca, p.id plantilla, p.titulo, p.detalle, p.prioridad, p.etiquetas, p.estimado_min, p.pide_aprobacion, p.listas, p.subtareas
      from public._conta_crm_trabajo_lista(p_cuenta, 0, p_trabajo) f
      join public.conta_crm_trabajo r on r.id = f.trabajo_id
      join public.conta_crm_tarea_plantilla p on p.id = r.plantilla_id
     where (f.situacion = 'toca' or (f.situacion = 'ya_tiene' and p_claves is not null))
       and (p_claves is null or exists (select 1 from jsonb_array_elements(p_claves) c where c ->> 'party_id' = f.party_id::text and c ->> 'clave' = f.clave))
     order by f.vence, f.cliente
  loop
    begin
      v_vence := (k.vence + time '18:00') at time zone 'Europe/Madrid';
      insert into public.conta_crm_trabajo_tarea (account_id, trabajo_id, party_id, clave, modelo, cadencia, ejercicio, periodo, plazo, vence_at, lote, por)
      values (p_cuenta, k.trabajo_id, k.party_id, k.clave, k.modelo, k.cadencia, k.ejercicio, k.periodo, k.plazo, v_vence, p_lote, p_por)
      on conflict (account_id, party_id, clave) do nothing returning id into v_fila;
      if v_fila is null then continue; end if;
      select * into q from public.conta_crm_responsable_de(p_cuenta, k.party_id, k.area);
      v_motivo := case q.fuente when 'area' then 'Lleva el área ' || k.area || ' de este cliente.' when 'general' then 'Es el responsable general de este cliente.'
                                when 'fichas' then 'Lleva las fichas de este cliente.' else 'Nadie lleva todavía a este cliente.' end;
      if q.user_id is not null then
        select * into s from public._conta_crm_tarea_suplente(p_cuenta, q.user_id, k.vence);
        if s.motivo is not null then q.user_id := s.user_id; v_motivo := s.motivo; end if;
      end if;
      insert into public.conta_crm_tarea (account_id, party_id, titulo, detalle, vence_at, responsable_id, responsable_motivo, prioridad, etiquetas, estimado_min,
                                          pide_aprobacion, plantilla_id, area, solo_sumied)
      values (p_cuenta, k.party_id,
              -- El título de un modelo acaba en su clave («Fiscal · … : 303 4T 2026»): así Justo sabe que ya tiene su tarea.
              case when k.modelo is not null then 'Fiscal · ' || left(replace(k.titulo, ' (' || k.modelo || ')', ''), 140) || ': ' || k.clave
                   else left(k.titulo, 160) || ': ' || k.periodo_texto end,
              concat_ws(E'\n\n', nullif(btrim(coalesce(k.detalle, '')), ''),
                case when k.plazo is not null then 'Plazo de Hacienda: ' || to_char(k.plazo, 'DD/MM/YYYY')
                     || coalesce('. Para domiciliar: ' || to_char(k.domiciliacion, 'DD/MM/YYYY'), '') || '.' end,
                'La ha creado Sumied porque el cliente tiene ' || case when k.modelo is not null then 'apuntado el ' || k.modelo else 'contratado el servicio' end || '.'),
              v_vence, q.user_id, left(v_motivo, 300), k.prioridad, k.etiquetas, k.estimado_min, k.pide_aprobacion, k.plantilla, k.area, true)
      returning id into v_id;
      v_i := 0;
      for l in select * from jsonb_array_elements(k.listas) loop
        for x in select * from jsonb_array_elements_text(coalesce(l -> 'puntos', '[]')) loop
          v_i := v_i + 1;
          insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto) values (p_cuenta, v_id, coalesce(nullif(l ->> 'nombre', ''), 'Lista de verificación'), v_i, x);
        end loop;
      end loop;
      for st in select * from jsonb_array_elements(k.subtareas) loop
        insert into public.conta_crm_tarea (account_id, party_id, padre_id, titulo, vence_at, responsable_id, area, solo_sumied)
        values (p_cuenta, k.party_id, v_id, st ->> 'titulo',
                case when st ->> 'dias_vence' is not null then least(v_vence, (v_hoy + (st ->> 'dias_vence')::int + time '18:00') at time zone 'Europe/Madrid') end, q.user_id, k.area, true);
      end loop;
      update public.conta_crm_trabajo_tarea set tarea_id = v_id where id = v_fila;
      v_n := v_n + 1; if q.user_id is null then v_sin := v_sin + 1; end if;
    exception when others then
      -- Una que falla no para las demás: se deshace ella sola y se dice cuál.
      v_fallos := v_fallos || jsonb_build_object('cliente', k.cliente, 'periodo', k.periodo_texto, 'error', sqlerrm);
    end;
  end loop;
  perform set_config('conta_crm.trayendo', '', true); perform set_config('conta_crm.sin_avisos', '', true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true); perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return jsonb_build_object('creadas', v_n, 'sin_nadie', v_sin, 'fallos', v_fallos);
end $$;

-- Un aviso por persona con todo lo suyo de esa vez. A quien ha pulsado no se le avisa.
create or replace function public._conta_crm_trabajo_avisar(p_cuenta uuid, p_lote uuid, p_por uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  insert into public.conta_crm_aviso (account_id, user_id, texto, url)
  select p_cuenta, y.responsable_id, left(case when sum(y.n) = 1 then 'Tienes 1 tarea nueva: ' else 'Tienes ' || sum(y.n) || ' tareas nuevas: ' end
         || string_agg(y.n || ' de ' || y.nombre, ', ' order by y.n desc, y.nombre) || '.', 1000), '/conta/crm/tareas'
    from (select t.responsable_id, p.nombre, count(*) n from public.conta_crm_trabajo_tarea n
            join public.conta_crm_tarea t on t.id = n.tarea_id join public.conta_crm_tarea_plantilla p on p.id = t.plantilla_id
           where n.account_id = p_cuenta and n.lote = p_lote and t.responsable_id is not null and t.responsable_id is distinct from p_por group by 1, 2) y
   group by y.responsable_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.conta_crm_trabajo_crear(p_cuenta uuid, p_trabajo uuid, p_claves jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_lote uuid := gen_random_uuid(); j jsonb; v_personas integer;
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  if p_claves is not null and jsonb_typeof(p_claves) <> 'array' then raise exception 'La lista de clientes no se entiende.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_trabajo t where t.id = p_trabajo and t.account_id = p_cuenta and t.archivado_at is null) then
    raise exception 'Ese trabajo no está en tu cuenta.' using errcode = 'P0002';
  end if;
  j := public._conta_crm_trabajo_hacer(p_cuenta, p_trabajo, p_claves, auth.uid(), v_lote);
  perform public._conta_crm_trabajo_avisar(p_cuenta, v_lote, auth.uid());
  select count(distinct t.responsable_id) into v_personas from public.conta_crm_trabajo_tarea n join public.conta_crm_tarea t on t.id = n.tarea_id where n.account_id = p_cuenta and n.lote = v_lote;
  update public.conta_crm_trabajo set ultima_at = now(), ultima_n = (j ->> 'creadas')::int, ultimo_error = j -> 'fallos' -> 0 ->> 'error' where id = p_trabajo;
  return j || jsonb_build_object('lote', v_lote, 'personas', v_personas);
end $$;

-- Deshacer una tanda: cancela las que nadie ha empezado y las deja otra vez por crear. Las empezadas se quedan.
create or replace function public.conta_crm_trabajo_deshacer(p_cuenta uuid, p_lote uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_total integer;
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  select count(*), coalesce(array_agg(t.id) filter (where t.hecha_at is null and t.archivado_at is null and coalesce(t.estado, 'pendiente') = 'pendiente'
           and not exists (select 1 from public.conta_crm_tarea_punto u where u.tarea_id = t.id and u.hecho_at is not null)
           and not exists (select 1 from public.conta_crm_tarea_tiempo u where u.tarea_id = t.id)
           and not exists (select 1 from public.conta_crm_tarea h where h.padre_id = t.id and h.hecha_at is not null)
           and not exists (select 1 from public.conta_crm_comentario u where u.objeto = 'tarea' and u.objeto_id = t.id and u.tipo = 'mensaje')), '{}')
    into v_total, v_ids
    from public.conta_crm_trabajo_tarea n join public.conta_crm_tarea t on t.id = n.tarea_id where n.account_id = p_cuenta and n.lote = p_lote;
  update public.conta_crm_tarea set archivado_at = now() where account_id = p_cuenta and (id = any (v_ids) or padre_id = any (v_ids)) and archivado_at is null;
  delete from public.conta_crm_trabajo_tarea where account_id = p_cuenta and tarea_id = any (v_ids);
  return jsonb_build_object('quitadas', cardinality(v_ids), 'siguen', v_total - cardinality(v_ids));
end $$;

-- ── 4 · Lo que ve y cambia la pantalla ──
create or replace function public.conta_crm_trabajos(p_cuenta uuid, p_dias integer default 45) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  return (
    with filas as materialized (select * from public._conta_crm_trabajo_lista(p_cuenta, least(greatest(coalesce(p_dias, 45), 0), 120))),
    llevan as materialized (
      select z.party_id, z.area, q.user_id, public._conta_crm_persona_nombre(p_cuenta, q.user_id) nombre
        from (select distinct f.party_id, r.area from filas f join public.conta_crm_trabajo r on r.id = f.trabajo_id) z
        left join lateral public.conta_crm_responsable_de(p_cuenta, z.party_id, z.area) q on true
    ), activos as (
      select p.id from public.party p join public.conta_crm_cliente_estado e on e.party_id = p.id and e.account_id = p_cuenta and e.estado = 'activo'
       where p.account_id = p_cuenta and p.archived_at is null
    )
    select jsonb_build_object('hoy', v_hoy,
      'reglas', coalesce((
        select jsonb_agg(jsonb_build_object('id', r.id, 'plantilla_id', r.plantilla_id, 'nombre', p.nombre, 'plantilla_archivada', p.archivado_at is not null, 'toca', r.toca, 'modelo', r.modelo, 'cadencia', r.cadencia,
                 'servicios', r.servicios, 'cada', r.cada, 'dia', r.dia, 'mes_despues', r.mes_despues, 'dias_antes', r.dias_antes, 'nace_dias', r.nace_dias, 'area', r.area, 'modo', r.modo,
                 'modo_por', case when r.modo_por is not null then public._conta_crm_persona_nombre(p_cuenta, r.modo_por) end, 'modo_at', r.modo_at,
                 'ultima_at', r.ultima_at, 'ultima_n', r.ultima_n, 'ultimo_error', r.ultimo_error,
                 'abiertas', n.abiertas, 'vencidas', n.vencidas, 'hechas', n.hechas,
                 'fuera', coalesce((select jsonb_agg(jsonb_build_object('party_id', x.party_id, 'cliente', btrim(c.name)) order by c.name)
                                      from public.conta_crm_trabajo_fuera x join public.party c on c.id = x.party_id and c.account_id = p_cuenta where x.trabajo_id = r.id), '[]')) order by p.nombre)
          from public.conta_crm_trabajo r join public.conta_crm_tarea_plantilla p on p.id = r.plantilla_id
          cross join lateral (select count(*) filter (where t.hecha_at is null and t.archivado_at is null) abiertas, count(*) filter (where t.hecha_at is not null) hechas,
                                     count(*) filter (where t.hecha_at is null and t.archivado_at is null and t.vence_at < now()) vencidas
                                from public.conta_crm_trabajo_tarea h join public.conta_crm_tarea t on t.id = h.tarea_id where h.trabajo_id = r.id) n
         where r.account_id = p_cuenta and r.archivado_at is null), '[]'),
      'filas', coalesce((
        select jsonb_agg(jsonb_build_object('trabajo_id', f.trabajo_id, 'party_id', f.party_id, 'cliente', f.cliente, 'clave', f.clave, 'periodo', f.periodo_texto, 'plazo', f.plazo,
                 'vence', f.vence, 'nace', f.nace, 'situacion', f.situacion, 'parecida', f.parecida, 'para', l.user_id, 'para_nombre', case when l.user_id is not null then l.nombre end) order by f.nace, f.cliente)
          from filas f join public.conta_crm_trabajo r on r.id = f.trabajo_id left join llevan l on l.party_id = f.party_id and l.area = r.area), '[]'),
      'servicios', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'empresa', coalesce(nullif(btrim(co.trade_name), ''), co.legal_name),
                 'clientes', (select count(distinct l.party_id) from public.conta_linea l where l.account_id = p_cuenta and l.servicio_id = s.id and l.tipo = 'cuota' and l.desde <= v_hoy
                                and (l.baja_el is null or l.baja_el >= v_hoy) and (l.hasta is null or l.hasta >= date_trunc('month', v_hoy)::date))) order by s.nombre, co.legal_name)
          from public.conta_servicio s join public.company co on co.id = s.company_id where s.account_id = p_cuenta and s.activo), '[]'),
      'modelos', coalesce((
        select jsonb_agg(jsonb_build_object('modelo', m.form_code, 'cadencia', m.cadence, 'clientes', m.n) order by m.form_code, m.cadence)
          from (select x.form_code, x.cadence, count(*) n from public.conta_crm_cliente_modelo x where x.account_id = p_cuenta and x.valid_to is null group by 1, 2) m), '[]'),
      'clientes', (select count(*) from activos),
      'sin_modelos', (select count(*) from activos a where not exists (select 1 from public.conta_crm_cliente_modelo m where m.account_id = p_cuenta and m.party_id = a.id and m.valid_to is null))));
end $$;

create or replace function public.conta_crm_trabajo_guardar(p_cuenta uuid, p_id uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_serv uuid[]; v_pl uuid := nullif(p_datos ->> 'plantilla_id', '')::uuid; v_toca text := p_datos ->> 'toca';
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  if not exists (select 1 from public.conta_crm_tarea_plantilla p where p.id = v_pl and p.account_id = p_cuenta and p.archivado_at is null) then
    raise exception 'Esa plantilla no está en tu despacho o está archivada.' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(distinct e::uuid), '{}') into v_serv from jsonb_array_elements_text(coalesce(p_datos -> 'servicios', '[]')) e;
  if v_toca = 'servicio' and (cardinality(v_serv) = 0 or exists (select 1 from unnest(v_serv) u where not exists (select 1 from public.conta_servicio s where s.id = u and s.account_id = p_cuenta))) then
    raise exception 'Elige al menos un servicio de tu despacho.' using errcode = '22023';
  end if;
  if v_toca = 'modelo' and not exists (select 1 from public.tax_form_deadline d where d.form_code = p_datos ->> 'modelo' union all select 1 from public.conta_crm_plazo_regla d where d.form_code = p_datos ->> 'modelo') then
    raise exception 'No hay calendario de plazos para el modelo %.', coalesce(p_datos ->> 'modelo', '(sin elegir)') using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.conta_crm_trabajo (account_id, plantilla_id, toca, modelo, cadencia, servicios, cada, dia, mes_despues, dias_antes, nace_dias, area)
    values (p_cuenta, v_pl, v_toca, nullif(p_datos ->> 'modelo', ''), nullif(p_datos ->> 'cadencia', ''), v_serv, nullif(p_datos ->> 'cada', ''), (p_datos ->> 'dia')::smallint,
            coalesce((p_datos ->> 'mes_despues')::smallint, 0), coalesce((p_datos ->> 'dias_antes')::smallint, 3), coalesce((p_datos ->> 'nace_dias')::smallint, 25), coalesce(nullif(p_datos ->> 'area', ''), 'general'))
    returning id into v_id;
  else
    update public.conta_crm_trabajo set plantilla_id = v_pl, toca = v_toca, modelo = nullif(p_datos ->> 'modelo', ''), cadencia = nullif(p_datos ->> 'cadencia', ''), servicios = v_serv,
           cada = nullif(p_datos ->> 'cada', ''), dia = (p_datos ->> 'dia')::smallint, mes_despues = coalesce((p_datos ->> 'mes_despues')::smallint, 0),
           dias_antes = coalesce((p_datos ->> 'dias_antes')::smallint, 3), nace_dias = coalesce((p_datos ->> 'nace_dias')::smallint, 25), area = coalesce(nullif(p_datos ->> 'area', ''), 'general'), cambiado_at = now()
     where id = p_id and account_id = p_cuenta and archivado_at is null returning id into v_id;
    if v_id is null then raise exception 'Ese trabajo no está en tu cuenta.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'Esa plantilla ya se repite: cambia la que hay.' using errcode = '23505';
  when check_violation then raise exception 'Falta algún dato o hay un número fuera de lo que se admite.' using errcode = '22023';
end $$;

create or replace function public.conta_crm_trabajo_modo(p_cuenta uuid, p_id uuid, p_modo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  if p_modo is null or p_modo not in ('propone', 'sola', 'parada', 'quitar') then raise exception 'Elige: proponer, crear sola o parar.' using errcode = '22023'; end if;
  -- Quitar no borra lo creado: sus tareas siguen.
  update public.conta_crm_trabajo set modo = case p_modo when 'quitar' then 'parada' else p_modo end, archivado_at = case when p_modo = 'quitar' then now() end, modo_por = auth.uid(), modo_at = now()
   where id = p_id and account_id = p_cuenta and archivado_at is null;
  if not found then raise exception 'Ese trabajo no está en tu cuenta.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.conta_crm_trabajo_cliente(p_cuenta uuid, p_id uuid, p_party uuid, p_fuera boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm_trabajo_puedo(p_cuenta);
  if not exists (select 1 from public.conta_crm_trabajo t where t.id = p_id and t.account_id = p_cuenta) or not exists (select 1 from public.party p where p.id = p_party and p.account_id = p_cuenta) then
    raise exception 'Ese trabajo o ese cliente no está en tu cuenta.' using errcode = 'P0002';
  end if;
  if coalesce(p_fuera, true) then
    insert into public.conta_crm_trabajo_fuera (account_id, trabajo_id, party_id) values (p_cuenta, p_id, p_party) on conflict do nothing;
  else
    delete from public.conta_crm_trabajo_fuera where account_id = p_cuenta and trabajo_id = p_id and party_id = p_party;
  end if;
end $$;

-- ── 5 · El modelo presentado cierra su tarea ──
create or replace function public._conta_crm_trabajo_t_presentada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.estado in ('presentada', 'no_procede') then
      with c as (
        update public.conta_crm_tarea t set estado = case new.estado when 'presentada' then 'hecha' else 'cancelada' end
          from public.conta_crm_trabajo_tarea n
         where n.account_id = new.account_id and n.party_id = new.party_id and n.modelo = new.form_code and n.ejercicio = new.ejercicio and n.periodo = new.periodo
           and t.id = n.tarea_id and t.hecha_at is null and t.archivado_at is null
        returning n.id)
      update public.conta_crm_trabajo_tarea n set cerrada_sola_at = now() from c where c.id = n.id;
    else
      with c as (
        update public.conta_crm_tarea t set estado = 'pendiente' from public.conta_crm_trabajo_tarea n
         where n.account_id = new.account_id and n.party_id = new.party_id and n.modelo = new.form_code and n.ejercicio = new.ejercicio and n.periodo = new.periodo
           and n.cerrada_sola_at is not null and t.id = n.tarea_id and coalesce(t.estado, '') in ('hecha', 'cancelada')
        returning n.id)
      update public.conta_crm_trabajo_tarea n set cerrada_sola_at = null from c where c.id = n.id;
    end if;
  exception when others then
    raise log 'TRR1 · el % % de % no ha podido mover su tarea: %', new.form_code, new.periodo, new.party_id, sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists conta_crm_cliente_modelo_periodo_trabajo on public.conta_crm_cliente_modelo_periodo;
create trigger conta_crm_cliente_modelo_periodo_trabajo after insert or update of estado on public.conta_crm_cliente_modelo_periodo
  for each row execute function public._conta_crm_trabajo_t_presentada();

-- ── 6 · El reloj ──
create or replace function public.conta_crm_trabajo_pasar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; c record; j jsonb; v_lote uuid; v_n integer := 0; v_mal integer := 0; v_mov integer := 0; p record; v_dia timestamptz; v_id uuid;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el servidor.' using errcode = '42501'; end if;
  for c in select distinct t.account_id from public.conta_crm_trabajo t join public.accounts a on a.id = t.account_id
            where t.modo = 'sola' and t.archivado_at is null and a.deleted_at is null and a.archived_at is null and coalesce(a.status, 'active') <> 'suspended' loop
    v_lote := gen_random_uuid();
    for r in select t.id from public.conta_crm_trabajo t where t.account_id = c.account_id and t.modo = 'sola' and t.archivado_at is null order by t.creado_at loop
      begin
        j := public._conta_crm_trabajo_hacer(c.account_id, r.id, null, null, v_lote);
        v_n := v_n + (j ->> 'creadas')::int; v_mal := v_mal + jsonb_array_length(j -> 'fallos');
        update public.conta_crm_trabajo set ultima_at = now(), ultima_n = (j ->> 'creadas')::int, ultimo_error = j -> 'fallos' -> 0 ->> 'error' where id = r.id;
      exception when others then
        v_mal := v_mal + 1;
        update public.conta_crm_trabajo set ultima_at = now(), ultima_n = 0, ultimo_error = left(sqlerrm, 500) where id = r.id;
      end;
    end loop;
    perform public._conta_crm_trabajo_avisar(c.account_id, v_lote, null);
  end loop;
  -- J9 · Hacienda alarga un plazo: se mueven las abiertas que siguen con la fecha que se les puso. Nunca hacia atrás.
  perform set_config('conta_crm.trayendo', 'si', true);
  for p in select n.id, n.account_id, n.tarea_id, n.vence_at, w.dias_antes, x.presentacion
             from public.conta_crm_trabajo_tarea n join public.conta_crm_trabajo w on w.id = n.trabajo_id
             join public.conta_crm_tarea t on t.id = n.tarea_id and t.hecha_at is null and t.archivado_at is null
             cross join lateral public.conta_crm_plazo(n.modelo, n.cadencia, n.ejercicio, n.periodo) x
            where n.modelo is not null and x.presentacion > n.plazo loop
    v_dia := (public._conta_crm_trabajo_habil(p.presentacion, p.dias_antes, array['ES', coalesce(public._conta_crm_comunidad_de(p.account_id), 'ES-MD')]) + time '18:00') at time zone 'Europe/Madrid';
    update public.conta_crm_tarea set vence_at = v_dia where id = p.tarea_id and vence_at = p.vence_at returning id into v_id;
    if v_id is not null then v_mov := v_mov + 1; end if;
    update public.conta_crm_trabajo_tarea set plazo = p.presentacion, vence_at = case when v_id is not null then v_dia else vence_at end where id = p.id;
  end loop;
  perform set_config('conta_crm.trayendo', '', true);
  return jsonb_build_object('creadas', v_n, 'fallos', v_mal, 'movidas', v_mov);
end $$;

-- ── 7 · Permisos y reloj ──
do $$
declare f text;
begin
  foreach f in array array['_conta_crm_trabajo_puedo(uuid)', '_conta_crm_trabajo_habil(date,integer,text[])', '_conta_crm_trabajo_lista(uuid,integer,uuid)', '_conta_crm_trabajo_hacer(uuid,uuid,jsonb,uuid,uuid)',
                           '_conta_crm_trabajo_avisar(uuid,uuid,uuid)', '_conta_crm_trabajo_t_presentada()', 'conta_crm_trabajo_pasar()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['conta_crm_trabajos(uuid,integer)', 'conta_crm_trabajo_guardar(uuid,uuid,jsonb)', 'conta_crm_trabajo_modo(uuid,uuid,text)', 'conta_crm_trabajo_cliente(uuid,uuid,uuid,boolean)',
                           'conta_crm_trabajo_crear(uuid,uuid,jsonb)', 'conta_crm_trabajo_deshacer(uuid,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
grant execute on function public.conta_crm_trabajo_pasar() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('conta-crm-trabajo', '0 7 * * *', $cron$select public.conta_crm_trabajo_pasar()$cron$);
  end if;
end $$;
