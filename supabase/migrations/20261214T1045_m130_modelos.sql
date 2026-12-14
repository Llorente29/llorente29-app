-- supabase/migrations/20261214T1045_m130_modelos.sql
--
-- M130 (14/12) · EL MODELO 130 DE LOS AUTÓNOMOS EN ESTIMACIÓN DIRECTA, como la maqueta aprobada (#130/1 a #130/4): el
-- cálculo sale de los libros (src/modules/conta/estimacion/modelo130.ts, un solo sitio) y la base guarda su estado
-- —Borrador → Revisado → Presentado— y, al revisar y al presentar, las casillas tal como estaban (lo presentado se compara
-- después con lo de hoy: «Lo presentado ya no cuadra con los libros»).
--
-- Reglas de Julio (decision_130_131.md, 14/12) que tocan la base:
--   · Presentar en la AEAT no entra aquí: se marca presentado a mano con su fecha, su n.º de justificante y su CSV.
--   · Al presentar, Sumied PROPONE bloquear los meses del trimestre y lo hace el administrativo
--     (conta_modelo_bloquear_hasta, con el conta_cerrar_mes de siempre). Proponerlo o no es un valor por defecto del
--     despacho (conta_despacho_modelos) que hereda cada empresa y se cambia en su ficha (company_tax_profile.proponer_bloqueo).
--   · Casilla 05: de los 130 presentados; de una empresa importada, de las tablas de modelos de ERP10 (origen 'erp10',
--     conta_modelo_traer_erp10).
--   · La amortización del año se teclea en la ficha de la actividad hasta que haya fichas de bienes de inversión
--     (conta_estimacion_amortizacion); y el rendimiento neto del año anterior, para la minoración de la casilla 13
--     (conta_estimacion_ejercicio).
--
-- SOLO AÑADE (el analizador: «sigue»): tablas nuevas, una columna que admite nulos y funciones nuevas. No cambia ninguna
-- función ni ningún dato que exista. Nada en el camino del pedido. Se puede pasar dos veces seguidas.
-- El contador del banco (que cuente también las comisiones de GoCardless por aprobar) va aparte: 20261214T1046.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1045_m130_modelos.down.sql

-- ── 1. Los modelos de cada trimestre ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_modelo_fraccionado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  modelo text not null check (modelo in ('130', '131')),
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  trimestre smallint not null check (trimestre between 1 and 4),
  estado text not null default 'borrador' check (estado in ('borrador', 'revisado', 'presentado')),
  -- sumied: revisado y presentado aquí; erp10: presentado en ERP10 y traído de sus tablas de modelos (solo presentado).
  origen text not null default 'sumied' check (origen in ('sumied', 'erp10')),
  -- Las casillas tal como estaban al revisar o al presentar: {"01": 29223.12, …, "19": 102.89} (euros, con punto).
  casillas jsonb,
  tipo_declaracion text check (tipo_declaracion is null or tipo_declaracion in ('I', 'U', 'G', 'N', 'B')),
  iban text check (iban is null or iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$'),
  revisado_en timestamptz,
  revisado_por_nombre text,
  presentado_el date,
  justificante text check (justificante is null or justificante ~ '^[0-9]{13}$'),
  csv text check (csv is null or csv ~ '^[A-Z0-9]{16}$'),
  presentado_en timestamptz,
  presentado_por_nombre text,
  -- Lo que era antes de «Deshacer el presentado» (la última vez), para que quede dicho.
  antes jsonb,
  cambiado_en timestamptz not null default now(),
  unique (company_id, modelo, ejercicio, trimestre),
  constraint conta_modelo_fraccionado_casillas check (estado = 'borrador' or casillas is not null),
  constraint conta_modelo_fraccionado_presentado check (estado <> 'presentado' or (presentado_el is not null and presentado_en is not null))
);
create index if not exists conta_modelo_fraccionado_empresa on public.conta_modelo_fraccionado (company_id, modelo, ejercicio);
comment on table public.conta_modelo_fraccionado is
  'M130 · El modelo 130 (y 131) de cada trimestre de un autónomo: su estado (borrador, revisado, presentado), las casillas tal como estaban al revisar o presentar, y los datos de la presentación (fecha, justificante, CSV). origen erp10: presentado en ERP10 y traído de sus tablas de modelos. Lo escriben las funciones conta_modelo_*.';
alter table public.conta_modelo_fraccionado enable row level security;
drop policy if exists conta_modelo_fraccionado_leer on public.conta_modelo_fraccionado;
create policy conta_modelo_fraccionado_leer on public.conta_modelo_fraccionado for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_modelo_fraccionado from anon, authenticated;
grant select on public.conta_modelo_fraccionado to authenticated;
grant all on public.conta_modelo_fraccionado to service_role;

-- ── 2. La amortización del año, tecleada en la ficha de la actividad ─────────────────────────────────────────────────
create table if not exists public.conta_estimacion_amortizacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  importe numeric(14, 2) not null check (importe >= 0),
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  unique (actividad_id, ejercicio)
);
comment on table public.conta_estimacion_amortizacion is
  'M130 · La amortización del año de una actividad, tecleada en su ficha mientras no haya fichas de bienes de inversión. El 130 la reparte por trimestres, acumulada (una cuarta parte por trimestre), y avisa de que no sale de fichas.';
alter table public.conta_estimacion_amortizacion enable row level security;
drop policy if exists conta_estimacion_amortizacion_leer on public.conta_estimacion_amortizacion;
create policy conta_estimacion_amortizacion_leer on public.conta_estimacion_amortizacion for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_amortizacion from anon, authenticated;
grant select on public.conta_estimacion_amortizacion to authenticated;
grant all on public.conta_estimacion_amortizacion to service_role;

-- ── 3. Lo del año de la empresa: el rendimiento neto del año anterior (casilla 13) ────────────────────────────────────
create table if not exists public.conta_estimacion_ejercicio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  -- El rendimiento neto de las actividades del año anterior (nulo: sin poner; sin actividad el año anterior, 0).
  rendimiento_anterior numeric(14, 2),
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  unique (company_id, ejercicio)
);
comment on table public.conta_estimacion_ejercicio is
  'M130 · Lo del año de un autónomo que el 130 no saca de los libros: el rendimiento neto del año anterior, para la minoración de la casilla 13 (art. 110.3 c del Reglamento del IRPF).';
alter table public.conta_estimacion_ejercicio enable row level security;
drop policy if exists conta_estimacion_ejercicio_leer on public.conta_estimacion_ejercicio;
create policy conta_estimacion_ejercicio_leer on public.conta_estimacion_ejercicio for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_ejercicio from anon, authenticated;
grant select on public.conta_estimacion_ejercicio to authenticated;
grant all on public.conta_estimacion_ejercicio to service_role;

-- ── 4. Proponer bloquear los meses al presentar: el valor del despacho y el de cada empresa ───────────────────────────
create table if not exists public.conta_despacho_modelos (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  proponer_bloqueo boolean not null default true,
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text
);
comment on table public.conta_despacho_modelos is
  'M130 · Los valores por defecto del despacho para los modelos de sus autónomos (lo que no es norma): proponer_bloqueo, si al presentar un 130 Sumied propone bloquear los meses del trimestre. Sin fila: sí. Cada empresa lo hereda y lo cambia en su ficha (company_tax_profile.proponer_bloqueo).';
alter table public.conta_despacho_modelos enable row level security;
drop policy if exists conta_despacho_modelos_leer on public.conta_despacho_modelos;
create policy conta_despacho_modelos_leer on public.conta_despacho_modelos for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_despacho_modelos from anon, authenticated;
grant select on public.conta_despacho_modelos to authenticated;
grant all on public.conta_despacho_modelos to service_role;

alter table public.company_tax_profile add column if not exists proponer_bloqueo boolean;
comment on column public.company_tax_profile.proponer_bloqueo is
  'M130 · Al presentar un 130, ¿propone Sumied bloquear los meses del trimestre? Nulo: lo que diga el despacho (conta_despacho_modelos).';

-- ── 5. Las funciones ───────────────────────────────────────────────────────────────────────────────────────────────────

-- Las casillas que llegan: un objeto con las 19 claves «01»…«19», números con dos decimales como mucho, y que cuadran
-- (07 = 04 − 05 − 06; 17 = 14 − 15 − 16; 19 = 17 − 18). Devuelve el mensaje de lo que falla, o nulo.
create or replace function public._conta_modelo_casillas_mal(p jsonb, p_modelo text)
returns text language plpgsql immutable set search_path = public as $$
declare k text; n integer := case p_modelo when '130' then 19 else 15 end; v numeric;
  c jsonb := coalesce(p, 'null'::jsonb);
begin
  if jsonb_typeof(c) <> 'object' then return 'Faltan las casillas del modelo.'; end if;
  for i in 1..n loop
    k := lpad(i::text, 2, '0');
    if jsonb_typeof(c -> k) is distinct from 'number' then return format('Falta la casilla %s.', k); end if;
    v := (c ->> k)::numeric;
    if v <> round(v, 2) then return format('La casilla %s lleva más de dos decimales.', k); end if;
  end loop;
  if p_modelo = '130' then
    if (c ->> '07')::numeric <> (c ->> '04')::numeric - (c ->> '05')::numeric - (c ->> '06')::numeric then return 'La casilla 07 no es 04 − 05 − 06.'; end if;
    if (c ->> '17')::numeric <> (c ->> '14')::numeric - (c ->> '15')::numeric - (c ->> '16')::numeric then return 'La casilla 17 no es 14 − 15 − 16.'; end if;
    if (c ->> '19')::numeric <> (c ->> '17')::numeric - (c ->> '18')::numeric then return 'La casilla 19 no es 17 − 18.'; end if;
  end if;
  return null;
end $$;
revoke all on function public._conta_modelo_casillas_mal(jsonb, text) from public, anon, authenticated;

-- El trimestre en palabras: «el 130 del 3T de 2026».
create or replace function public._conta_modelo_nombre(p_modelo text, p_ejercicio integer, p_trimestre integer)
returns text language sql immutable set search_path = public as $$ select format('el %s del %sT de %s', p_modelo, p_trimestre, p_ejercicio) $$;
revoke all on function public._conta_modelo_nombre(text, integer, integer) from public, anon, authenticated;

-- Revisar (p_estado «revisado», con las casillas que se han revisado) o volver a borrador. Lo presentado no se toca aquí.
create or replace function public.conta_modelo_estado(
  p_company uuid, p_modelo text, p_ejercicio integer, p_trimestre integer, p_estado text, p_casillas jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  v_m public.conta_modelo_fraccionado;
  v_mal text;
begin
  if p_modelo not in ('130', '131') or p_trimestre not between 1 and 4 then raise exception 'Es el 130 o el 131 de un trimestre (1 a 4).' using errcode = '22023'; end if;
  if p_estado not in ('revisado', 'borrador') then raise exception 'El estado es «revisado» o «borrador»; para presentar, «Marcar como presentado».' using errcode = '22023'; end if;
  select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre = p_trimestre for update;
  if v_m.estado = 'presentado' then
    raise exception '% ya está presentado (%): para cambiarlo, primero «Deshacer el presentado».', initcap(public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre)),
      to_char(v_m.presentado_el, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if p_estado = 'revisado' then
    v_mal := public._conta_modelo_casillas_mal(p_casillas, p_modelo);
    if v_mal is not null then raise exception '%', v_mal using errcode = '22023'; end if;
  end if;
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, casillas, revisado_en, revisado_por_nombre, cambiado_en)
  values (v_account, p_company, p_modelo, p_ejercicio, p_trimestre, p_estado, case when p_estado = 'revisado' then p_casillas end,
          case when p_estado = 'revisado' then now() end, case when p_estado = 'revisado' then v_quien end, now())
  on conflict (company_id, modelo, ejercicio, trimestre) do update set estado = excluded.estado, casillas = excluded.casillas,
    revisado_en = excluded.revisado_en, revisado_por_nombre = excluded.revisado_por_nombre, cambiado_en = now()
  returning * into v_m;
  return jsonb_build_object('estado', v_m.estado, 'texto',
    case when p_estado = 'revisado'
      then format('Revisado: %s, %s € (casilla %s). Ya se puede marcar como presentado.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre),
                  replace(replace(replace(to_char((p_casillas ->> case p_modelo when '130' then '19' else '15' end)::numeric, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.'),
                  case p_modelo when '130' then '19' else '15' end)
      else format('Vuelto a borrador: %s.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre)) end);
end $$;
comment on function public.conta_modelo_estado(uuid, text, integer, integer, text, jsonb) is
  'M130 · Marca un 130 o 131 como revisado (guarda las casillas revisadas, que tienen que cuadrar) o lo vuelve a borrador. No toca uno presentado. Devuelve la frase de lo que ha quedado.';
revoke all on function public.conta_modelo_estado(uuid, text, integer, integer, text, jsonb) from public, anon;
grant execute on function public.conta_modelo_estado(uuid, text, integer, integer, text, jsonb) to authenticated, service_role;

-- Marcar como presentado a mano (presentado en la AEAT fuera de Sumied): solo uno revisado, con las casillas de hoy (que
-- tienen que ser las revisadas), su fecha, su justificante (13 cifras) y su CSV (16 letras y cifras). Dice si Sumied
-- propone bloquear los meses (el valor de la empresa o, sin él, el del despacho) y hasta qué mes.
create or replace function public.conta_modelo_presentar(
  p_company uuid, p_modelo text, p_ejercicio integer, p_trimestre integer, p_casillas jsonb, p_fecha date, p_justificante text, p_csv text,
  p_tipo text default null, p_iban text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  v_m public.conta_modelo_fraccionado;
  v_just text := regexp_replace(coalesce(p_justificante, ''), '\s', '', 'g');
  v_csv text := upper(regexp_replace(coalesce(p_csv, ''), '\s', '', 'g'));
  v_iban text := nullif(upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g')), '');
  v_proponer boolean;
  v_hasta date := make_date(p_ejercicio, p_trimestre * 3, 1);
  v_mal text;
begin
  select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre = p_trimestre for update;
  if v_m.estado is distinct from 'revisado' then
    raise exception '% tiene que estar revisado antes de presentarlo.', initcap(public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre)) using errcode = '23514';
  end if;
  v_mal := public._conta_modelo_casillas_mal(p_casillas, p_modelo);
  if v_mal is not null then raise exception '%', v_mal using errcode = '22023'; end if;
  if p_casillas <> v_m.casillas then
    raise exception 'Los libros han cambiado desde que se revisó: vuelve a borrador, mira lo que ha cambiado y revísalo otra vez.' using errcode = '23514';
  end if;
  if p_fecha is null or p_fecha < (make_date(p_ejercicio, p_trimestre * 3, 1) + interval '1 month')::date or p_fecha > current_date then
    raise exception 'La fecha de presentación va después del trimestre y no puede ser de un día que aún no ha llegado.' using errcode = '22023';
  end if;
  if v_just !~ '^[0-9]{13}$' then raise exception 'El n.º de justificante son 13 cifras (está en el justificante de la AEAT).' using errcode = '22023'; end if;
  if v_csv !~ '^[A-Z0-9]{16}$' then raise exception 'El CSV son 16 letras y cifras (está en el justificante de la AEAT).' using errcode = '22023'; end if;
  if p_tipo is not null and p_tipo not in ('I', 'U', 'G', 'N', 'B') then raise exception 'Tipo de declaración desconocido.' using errcode = '22023'; end if;
  update public.conta_modelo_fraccionado set estado = 'presentado', presentado_el = p_fecha, justificante = v_just, csv = v_csv, tipo_declaracion = p_tipo,
    iban = v_iban, presentado_en = now(), presentado_por_nombre = v_quien, cambiado_en = now()
   where id = v_m.id returning * into v_m;
  select coalesce(t.proponer_bloqueo, d.proponer_bloqueo, true) into v_proponer
    from public.company c left join public.company_tax_profile t on t.company_id = c.id left join public.conta_despacho_modelos d on d.account_id = c.account_id
   where c.id = p_company;
  return jsonb_build_object('estado', 'presentado', 'proponer_bloqueo', coalesce(v_proponer, true), 'bloquear_hasta', v_hasta,
    'texto', format('Presentado: %s, el %s, justificante %s, CSV %s.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre), to_char(p_fecha, 'DD/MM/YYYY'), v_just, v_csv));
end $$;
comment on function public.conta_modelo_presentar(uuid, text, integer, integer, jsonb, date, text, text, text, text) is
  'M130 · Marca presentado (a mano: la presentación en la AEAT es fuera de Sumied) un 130 o 131 revisado, con su fecha, justificante y CSV. Las casillas tienen que ser las revisadas. Devuelve la frase y si se propone bloquear los meses del trimestre (proponer_bloqueo, bloquear_hasta).';
revoke all on function public.conta_modelo_presentar(uuid, text, integer, integer, jsonb, date, text, text, text, text) from public, anon;
grant execute on function public.conta_modelo_presentar(uuid, text, integer, integer, jsonb, date, text, text, text, text) to authenticated, service_role;

-- Deshacer el presentado: vuelve a revisado (con las mismas casillas) y guarda lo que era. No, si un trimestre posterior ya
-- está presentado (su casilla 05 contó éste): primero el de después.
create or replace function public.conta_modelo_deshacer_presentado(p_company uuid, p_modelo text, p_ejercicio integer, p_trimestre integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_m public.conta_modelo_fraccionado;
  v_despues integer;
begin
  select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre = p_trimestre and account_id = v_account for update;
  if v_m.estado is distinct from 'presentado' then raise exception '% no está presentado.', initcap(public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre)) using errcode = '23514'; end if;
  select min(trimestre) into v_despues from public.conta_modelo_fraccionado
   where company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre > p_trimestre and estado = 'presentado';
  if v_despues is not null then
    raise exception 'El %sT ya está presentado y su casilla 05 cuenta éste: deshaz primero el del %sT.', v_despues, v_despues using errcode = '23514';
  end if;
  update public.conta_modelo_fraccionado set
    antes = jsonb_build_object('presentado_el', presentado_el, 'justificante', justificante, 'csv', csv, 'origen', origen, 'presentado_por_nombre', presentado_por_nombre,
                               'deshecho_en', now(), 'deshecho_por_nombre', public.conta_nombre_actor()),
    estado = case when origen = 'erp10' then 'borrador' else 'revisado' end, casillas = case when origen = 'erp10' then null else casillas end,
    origen = 'sumied', presentado_el = null, justificante = null, csv = null, presentado_en = null, presentado_por_nombre = null, cambiado_en = now()
   where id = v_m.id returning * into v_m;
  return jsonb_build_object('estado', v_m.estado, 'texto', format('Deshecho: %s ya no está presentado (era del %s, justificante %s); vuelve a %s.',
    public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre), to_char((v_m.antes ->> 'presentado_el')::date, 'DD/MM/YYYY'), v_m.antes ->> 'justificante', v_m.estado));
end $$;
comment on function public.conta_modelo_deshacer_presentado(uuid, text, integer, integer) is
  'M130 · Deshace el «presentado» de un 130 o 131 (vuelve a revisado con sus casillas; el traído de ERP10, a borrador) y guarda lo que era en antes. No si un trimestre posterior del mismo año está presentado.';
revoke all on function public.conta_modelo_deshacer_presentado(uuid, text, integer, integer) from public, anon;
grant execute on function public.conta_modelo_deshacer_presentado(uuid, text, integer, integer) to authenticated, service_role;

-- Bloquear los meses hasta el que se dice (el último del trimestre presentado), en orden, con el conta_cerrar_mes de
-- siempre (que pide administrador y cierra el primero abierto). Todo o nada.
create or replace function public.conta_modelo_bloquear_hasta(p_company uuid, p_hasta date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_hasta date := date_trunc('month', p_hasta)::date;
  v_mes date;
  v_n integer := 0;
  v_desde date;
begin
  perform public._conta_estimacion_empresa(p_company);
  loop
    select min(m)::date into v_mes
      from public.fiscal_year y, generate_series(date_trunc('month', y.starts_on), y.ends_on, interval '1 month') m
     where y.company_id = p_company and m::date <= v_hasta and date_trunc('year', m) = date_trunc('year', v_hasta)
       and not exists (select 1 from public.fiscal_period_lock l where l.company_id = p_company and l.month = m::date and l.reopened_at is null);
    exit when v_mes is null;
    perform public.conta_cerrar_mes(p_company, v_mes);
    v_desde := coalesce(v_desde, v_mes);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('meses', v_n, 'texto', case when v_n = 0 then format('Ya estaba bloqueado hasta %s.', to_char(v_hasta, 'TMmonth "de" YYYY'))
    else format('Bloqueado: %s %s, de %s a %s. Para cambiar algo de esos meses, primero se desbloquea el mes (queda anotado quién y cuándo).',
      v_n, case when v_n = 1 then 'mes' else 'meses' end, to_char(v_desde, 'TMmonth'), to_char(v_hasta, 'TMmonth "de" YYYY')) end);
end $$;
comment on function public.conta_modelo_bloquear_hasta(uuid, date) is
  'M130 · Bloquea (conta_cerrar_mes, en orden) los meses del año que siguen abiertos hasta el mes dado: lo que propone el 130 al presentar. Todo o nada; devuelve cuántos y la frase.';
revoke all on function public.conta_modelo_bloquear_hasta(uuid, date) from public, anon;
grant execute on function public.conta_modelo_bloquear_hasta(uuid, date) to authenticated, service_role;

-- La amortización del año de una actividad (nula o 0: sin amortización).
create or replace function public.conta_estimacion_amortizacion_poner(p_company uuid, p_actividad uuid, p_ejercicio integer, p_importe numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_act text;
begin
  select coalesce(erp10_number::text || ' ', '') || description into v_act from public.company_activity where id = p_actividad and company_id = p_company;
  if v_act is null then raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023'; end if;
  if p_importe is not null and (p_importe < 0 or p_importe <> round(p_importe, 2)) then raise exception 'La amortización es un importe positivo con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_importe, 0) = 0 then
    delete from public.conta_estimacion_amortizacion where actividad_id = p_actividad and ejercicio = p_ejercicio;
    return jsonb_build_object('texto', format('Guardado: sin amortización en %s para la actividad «%s».', p_ejercicio, v_act));
  end if;
  insert into public.conta_estimacion_amortizacion (account_id, company_id, actividad_id, ejercicio, importe, cambiado_por_nombre)
  values (v_account, p_company, p_actividad, p_ejercicio, p_importe, public.conta_nombre_actor())
  on conflict (actividad_id, ejercicio) do update set importe = excluded.importe, cambiado_en = now(), cambiado_por_nombre = excluded.cambiado_por_nombre;
  return jsonb_build_object('texto', format('Guardado: amortización de %s de la actividad «%s», %s € (el 130 pone una cuarta parte por trimestre).', p_ejercicio, v_act,
    replace(replace(replace(to_char(p_importe, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.')));
end $$;
comment on function public.conta_estimacion_amortizacion_poner(uuid, uuid, integer, numeric) is 'M130 · Guarda (o quita, con 0 o nulo) la amortización del año de una actividad. Devuelve la frase.';
revoke all on function public.conta_estimacion_amortizacion_poner(uuid, uuid, integer, numeric) from public, anon;
grant execute on function public.conta_estimacion_amortizacion_poner(uuid, uuid, integer, numeric) to authenticated, service_role;

-- El rendimiento neto del año anterior (nulo: sin poner) y si se propone bloquear al presentar (nulo: como el despacho).
create or replace function public.conta_estimacion_ajustes_130(p_company uuid, p_ejercicio integer, p_rendimiento_anterior numeric, p_proponer_bloqueo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_desp boolean;
begin
  if p_rendimiento_anterior is not null and p_rendimiento_anterior <> round(p_rendimiento_anterior, 2) then raise exception 'El rendimiento lleva dos decimales como mucho.' using errcode = '22023'; end if;
  insert into public.conta_estimacion_ejercicio (account_id, company_id, ejercicio, rendimiento_anterior, cambiado_por_nombre)
  values (v_account, p_company, p_ejercicio, p_rendimiento_anterior, public.conta_nombre_actor())
  on conflict (company_id, ejercicio) do update set rendimiento_anterior = excluded.rendimiento_anterior, cambiado_en = now(), cambiado_por_nombre = excluded.cambiado_por_nombre;
  update public.company_tax_profile set proponer_bloqueo = p_proponer_bloqueo where company_id = p_company;
  select proponer_bloqueo into v_desp from public.conta_despacho_modelos where account_id = v_account;
  return jsonb_build_object('texto', format('Guardado: rendimiento neto de %s %s; al presentar el 130, %s.', p_ejercicio - 1,
    coalesce(replace(replace(replace(to_char(p_rendimiento_anterior, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.') || ' €', 'sin poner'),
    case when p_proponer_bloqueo is null then format('lo que diga el despacho (%s)', case when coalesce(v_desp, true) then 'proponer bloquear los meses' else 'no proponerlo' end)
         when p_proponer_bloqueo then 'proponer bloquear los meses' else 'no proponer bloquear los meses' end));
end $$;
comment on function public.conta_estimacion_ajustes_130(uuid, integer, numeric, boolean) is
  'M130 · Lo del 130 en la ficha de la empresa: el rendimiento neto del año anterior (casilla 13) y si se propone bloquear los meses al presentar (nulo: el valor del despacho). Devuelve la frase.';
revoke all on function public.conta_estimacion_ajustes_130(uuid, integer, numeric, boolean) from public, anon;
grant execute on function public.conta_estimacion_ajustes_130(uuid, integer, numeric, boolean) to authenticated, service_role;

-- El valor del despacho (un administrador de la cuenta).
create or replace function public.conta_despacho_modelos_poner(p_account uuid, p_proponer_bloqueo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_account is null or not public.current_user_is_admin_of(p_account) then
    raise exception 'Solo un administrador de la cuenta cambia los valores del despacho.' using errcode = '42501';
  end if;
  insert into public.conta_despacho_modelos (account_id, proponer_bloqueo, cambiado_por_nombre) values (p_account, coalesce(p_proponer_bloqueo, true), public.conta_nombre_actor())
  on conflict (account_id) do update set proponer_bloqueo = excluded.proponer_bloqueo, cambiado_en = now(), cambiado_por_nombre = excluded.cambiado_por_nombre;
  return jsonb_build_object('texto', format('Guardado para todo el despacho: al presentar un 130, %s. Cada empresa puede cambiarlo en su ficha.',
    case when coalesce(p_proponer_bloqueo, true) then 'Sumied propone bloquear los meses del trimestre' else 'Sumied no propone bloquear los meses' end));
end $$;
comment on function public.conta_despacho_modelos_poner(uuid, boolean) is 'M130 · El valor por defecto del despacho: proponer bloquear los meses al presentar un 130. Devuelve la frase.';
revoke all on function public.conta_despacho_modelos_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_despacho_modelos_poner(uuid, boolean) to authenticated, service_role;

-- Los 130 presentados en ERP10, de sus tablas de modelos (Importación empresa): [{ejercicio, trimestre, casillas:{"01"…"19"},
-- presentado_el, justificante, csv}]. No pisa lo que ya está en Sumied (revisado o presentado aquí); vuelve a traer los de
-- ERP10. Los que no están presentados en ERP10 (sin fecha) no entran y se cuentan.
create or replace function public.conta_modelo_traer_erp10(p_company uuid, p_modelos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x jsonb;
  v_n integer := 0; v_ya integer := 0; v_sin integer := 0; v_mal integer := 0;
  v_m public.conta_modelo_fraccionado;
  v_t integer; v_e integer;
begin
  if p_modelos is null or jsonb_typeof(p_modelos) <> 'array' then return jsonb_build_object('traidos', 0, 'texto', 'Ningún 130 presentado en ERP10.'); end if;
  for x in select value from jsonb_array_elements(p_modelos) loop
    v_e := (x ->> 'ejercicio')::integer; v_t := (x ->> 'trimestre')::integer;
    if v_e is null or v_t is null or v_t not between 1 and 4 or public._conta_modelo_casillas_mal(x -> 'casillas', '130') is not null then v_mal := v_mal + 1; continue; end if;
    if nullif(x ->> 'presentado_el', '') is null then v_sin := v_sin + 1; continue; end if;
    select * into v_m from public.conta_modelo_fraccionado where company_id = p_company and modelo = '130' and ejercicio = v_e and trimestre = v_t;
    if v_m.id is not null and v_m.origen = 'sumied' and v_m.estado <> 'borrador' then v_ya := v_ya + 1; continue; end if;
    insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, justificante, csv,
      presentado_en, presentado_por_nombre, cambiado_en)
    values (v_account, p_company, '130', v_e, v_t, 'presentado', 'erp10', x -> 'casillas', (x ->> 'presentado_el')::date,
      case when (x ->> 'justificante') ~ '^[0-9]{13}$' then x ->> 'justificante' end, case when upper(x ->> 'csv') ~ '^[A-Z0-9]{16}$' then upper(x ->> 'csv') end,
      now(), coalesce(nullif(btrim(coalesce(p_quien_nombre, '')), ''), public.conta_nombre_actor(), 'ERP10'), now())
    on conflict (company_id, modelo, ejercicio, trimestre) do update set estado = 'presentado', origen = 'erp10', casillas = excluded.casillas,
      presentado_el = excluded.presentado_el, justificante = excluded.justificante, csv = excluded.csv, presentado_en = excluded.presentado_en,
      presentado_por_nombre = excluded.presentado_por_nombre, cambiado_en = now();
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('traidos', v_n, 'ya', v_ya, 'sin_presentar', v_sin, 'mal', v_mal,
    'texto', format('Modelos 130 de ERP10: %s presentados traídos%s%s%s.', v_n,
      case when v_ya > 0 then format(', %s ya estaban en Sumied (no se tocan)', v_ya) else '' end,
      case when v_sin > 0 then format(', %s sin presentar en ERP10 (no entran)', v_sin) else '' end,
      case when v_mal > 0 then format(', %s con casillas que no cuadran (no entran)', v_mal) else '' end));
end $$;
comment on function public.conta_modelo_traer_erp10(uuid, jsonb, text) is
  'M130 · Trae los 130 presentados en ERP10 (sus tablas de modelos, por Importación empresa) como presentados de origen erp10: de ahí sale la casilla 05 de una empresa importada. No pisa lo revisado o presentado en Sumied. Devuelve lo traído y la frase.';
revoke all on function public.conta_modelo_traer_erp10(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_modelo_traer_erp10(uuid, jsonb, text) to authenticated, service_role;
