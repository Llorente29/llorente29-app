-- supabase/migrations/20261213T1217_ban1_revisar_el_banco.sql
--
-- BAN1 (13/12) · «Revisar el banco» de un autónomo en estimación directa (maqueta aprobada de autónomos, #banco, y las
-- decisiones de Julio del 13/12). El despacho repasa el banco para saber si falta algún gasto o ingreso por meter; no es
-- para cuadrar el saldo.
--
-- La regla de Julio: NINGÚN gasto entra en los libros ni en el 130 sin que lo apruebe una persona del despacho. Lo que viene
-- del banco queda «Por aprobar»; las reglas normales («Hacer siempre así») proponen, no aprueban. Solo aprueba sola una
-- regla que aprobó una persona («Aprobar también los próximos iguales»), con quién y cuándo, dentro de su margen (± 10 % de
-- serie, configurable por regla); si se sale, vuelve a «Por aprobar» con su porqué. Un pago que se casa con una factura ya
-- metida y aprobada no se vuelve a aprobar: solo la marca como pagada.
--
-- Qué se aprovecha de lo que ya hay: los movimientos (bank_movement, con su extracto y su cuenta: se traen como siempre,
-- con «Subir extracto»), y lo que se aprueba acaba EN LOS MISMOS SITIOS de los que leen los libros de estimación, por sus
-- funciones de siempre: un gasto o ingreso sin factura es un «otro gasto / otro ingreso» (conta_otro_guardar_entero, del
-- AUT1b); una factura recibida que llega se guarda con conta_estimacion_guardar (AUT1b). No hay camino paralelo hacia los
-- libros.
-- Por qué tablas propias para la revisión y sus reglas, y no bank_match / bank_rule: esas son del plan general (casan con
-- un ASIENTO y sus reglas llevan una CUENTA del plan, con el agente de conciliación detrás, que las aplica solo). Con
-- estimación no hay asientos ni cuentas; mezclarlas haría que el agente del plan general aplicara reglas sin cuenta, y que
-- «casado» significara dos cosas. La revisión es una fila por movimiento (como conta_justificante_decision, del A22).
--
-- SOLO AÑADE (el analizador lo dice «sigue»): tres tablas nuevas y funciones nuevas. No cambia ninguna función ni ningún
-- dato que exista. Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace).
--   1. conta_banco_regla_est: las reglas del banco de estimación (aprueba sola / solo propone).
--   2. conta_banco_peticion: «Pedir la factura»: el correo PREPARADO (para, asunto, cuerpo, cargos, recordatorio). En este
--      encargo NO se envía ningún correo: queda «preparada» hasta que Julio apruebe el envío (no hay función que envíe).
--   3. conta_banco_revision: lo decidido de cada movimiento (por aprobar, aprobado, apartado, pedida, casado), con su
--      porqué, quién y cuándo, y lo que había antes (para Deshacer).
--   4. Las funciones: conta_banco_est_pasada (lo seguro y las reglas, al abrir la pantalla), conta_banco_est_procesar (el
--      bloque, todo o nada), conta_banco_est_deshacer, conta_banco_est_regla_guardar, conta_banco_est_regla_cambiar y
--      conta_banco_est_contador (los contadores; lo leerá el Modelo 130).
-- Vuelta atrás: supabase/vuelta-atras/20261213T1217_ban1_revisar_el_banco.down.sql

-- ── 1. Las reglas ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_banco_regla_est (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  numero integer not null check (numero > 0),
  -- «El concepto lleva»: el texto que tiene que estar en el concepto del banco (sin distinguir mayúsculas).
  contiene text not null check (char_length(btrim(contiene)) between 2 and 80),
  signo text not null check (signo in ('cargo', 'abono')),
  -- true: «Aprueba sola» (la aprobó una persona); false: «Solo propone».
  aprueba boolean not null default false,
  salida text not null check (salida in ('gasto', 'ingreso', 'personal', 'no_gasto', 'no_ingreso')),
  grupo text check (grupo is null or grupo ~ '^[0-9]{2}$'),
  concepto text check (concepto is null or char_length(btrim(concepto)) between 1 and 40),
  actividad_id uuid references public.company_activity(id) on delete set null,
  tercero_nombre text check (tercero_nombre is null or char_length(tercero_nombre) <= 40),
  tercero_nif text check (tercero_nif is null or char_length(tercero_nif) <= 15),
  -- El importe de referencia (en positivo) y el margen: «Igual» es 0 %. Sin importe, cualquiera.
  importe numeric(14,2) check (importe is null or importe > 0),
  margen_pct numeric(5,2) not null default 10 check (margen_pct between 0 and 50),
  aprobada_por uuid,
  aprobada_por_nombre text,
  aprobada_en timestamptz,
  quitada_por_nombre text,
  quitada_en timestamptz,
  creada_por_nombre text,
  creada_en timestamptz not null default now(),
  borrada_por_nombre text,
  borrada_en timestamptz,
  unique (company_id, numero),
  constraint conta_banco_regla_est_aprobada check (not aprueba or (aprobada_en is not null and aprobada_por_nombre is not null)),
  constraint conta_banco_regla_est_grupo check (salida not in ('gasto', 'ingreso') or grupo is not null),
  constraint conta_banco_regla_est_signo check ((salida in ('gasto', 'personal', 'no_gasto') and signo = 'cargo') or (salida in ('ingreso', 'no_ingreso') and signo = 'abono')
                                               or (salida = 'personal' and signo = 'abono'))
);
create index if not exists conta_banco_regla_est_empresa on public.conta_banco_regla_est (company_id) where borrada_en is null;
comment on table public.conta_banco_regla_est is
  'BAN1 · Las reglas de «Revisar el banco» de un autónomo en estimación. aprueba = true: «Aprueba sola», la creó una persona con «Aprobar también los próximos iguales» (aprobada_por/_en); lo que encaja (concepto, signo e importe dentro de margen_pct) entra en el libro solo. aprueba = false: «Solo propone»: deja el movimiento «Por aprobar». «Quitar la aprobación» la pasa a solo propone (quitada_*). Borrada: borrada_en.';

-- ── 2. «Pedir la factura»: el correo preparado ─────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_banco_peticion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  para text not null check (para ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
  asunto text not null check (char_length(btrim(asunto)) between 1 and 200),
  cuerpo text not null check (char_length(btrim(cuerpo)) between 1 and 8000),
  movimientos uuid[] not null check (cardinality(movimientos) > 0),
  -- preparada: escrito y guardado, SIN enviar (el envío está apagado hasta que lo apruebe Julio). Lo demás, para cuando exista.
  estado text not null default 'preparada' check (estado in ('preparada', 'enviada', 'recibida', 'anulada')),
  recordatorio boolean not null default true,
  recordatorio_el date,
  creada_por uuid,
  creada_por_nombre text,
  creada_en timestamptz not null default now(),
  enviada_en timestamptz
);
create index if not exists conta_banco_peticion_empresa on public.conta_banco_peticion (company_id, creada_en desc);
comment on table public.conta_banco_peticion is
  'BAN1 · «Pedir la factura» al autónomo desde «Revisar el banco»: el correo tal cual (para, asunto, cuerpo), los cargos que pide y el recordatorio a los 7 días. estado preparada = NO se ha enviado: el envío real está apagado hasta que Julio lo apruebe (no existe aún la función que envía).';

-- ── 3. Lo decidido de cada movimiento ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_banco_revision (
  movement_id uuid primary key references public.bank_movement(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- sin_casar: una persona deshizo lo que hizo Sumied o una regla; queda para ella (la pasada no lo vuelve a tocar).
  estado text not null check (estado in ('por_aprobar', 'aprobado', 'apartado', 'pedida', 'casado', 'sin_casar')),
  salida text check (salida is null or salida in ('gasto', 'ingreso', 'personal', 'no_gasto', 'no_ingreso', 'factura')),
  fuente text not null check (fuente in ('persona', 'regla', 'sumied')),
  regla_id uuid references public.conta_banco_regla_est(id) on delete set null,
  -- El otro gasto / otro ingreso que creó la aprobación (es lo que está en el libro).
  otro_id uuid references public.conta_otro_movimiento(id) on delete set null,
  -- Las facturas con las que se casó (casado) o la recibida que se guardó en el libro al aprobar.
  documento text check (documento is null or documento in ('emitida', 'recibida')),
  documento_ids uuid[],
  -- Este casado puso el pago de la recibida (Deshacer lo quita); esta aprobación guardó la recibida en el libro.
  cobro_puesto boolean not null default false,
  guardo_factura boolean not null default false,
  -- Por aprobar: lo que Sumied o la regla han rellenado ({grupo, concepto, actividad, tercero, nif, destino, documento_id}).
  propuesta jsonb,
  porque text not null check (char_length(btrim(porque)) > 0),
  fuera_margen boolean not null default false,
  peticion_id uuid references public.conta_banco_peticion(id) on delete set null,
  regla_creada_id uuid references public.conta_banco_regla_est(id) on delete set null,
  lote uuid,
  -- La fila de antes (por aprobar o pedida), para que Deshacer la devuelva tal cual.
  antes jsonb,
  quien uuid,
  quien_nombre text,
  cuando timestamptz not null default now(),
  constraint conta_banco_revision_propuesta check (estado <> 'por_aprobar' or propuesta is not null),
  constraint conta_banco_revision_casado check (estado <> 'casado' or (documento is not null and cardinality(documento_ids) > 0))
);
create index if not exists conta_banco_revision_empresa on public.conta_banco_revision (company_id, estado);
create index if not exists conta_banco_revision_lote on public.conta_banco_revision (lote) where lote is not null;
create index if not exists conta_banco_revision_otro on public.conta_banco_revision (otro_id) where otro_id is not null;
comment on table public.conta_banco_revision is
  'BAN1 · Lo decidido de cada movimiento del banco de un autónomo en estimación: por_aprobar (lo rellenó Sumied o una regla que solo propone; NO está en el libro), aprobado (una persona o una regla que aprobó una persona: está en el libro, otro_id o la recibida guardada), apartado (personal, no es gasto, no es ingreso), pedida (factura pedida), casado (con facturas que ya estaban en el libro: solo las marca pagadas), sin_casar (deshecho por una persona). Sin fila: sin casar.';

alter table public.conta_banco_regla_est enable row level security;
alter table public.conta_banco_peticion enable row level security;
alter table public.conta_banco_revision enable row level security;
drop policy if exists conta_banco_regla_est_leer on public.conta_banco_regla_est;
create policy conta_banco_regla_est_leer on public.conta_banco_regla_est for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_banco_peticion_leer on public.conta_banco_peticion;
create policy conta_banco_peticion_leer on public.conta_banco_peticion for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_banco_revision_leer on public.conta_banco_revision;
create policy conta_banco_revision_leer on public.conta_banco_revision for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_banco_regla_est, public.conta_banco_peticion, public.conta_banco_revision from anon, authenticated;
grant select on public.conta_banco_regla_est, public.conta_banco_peticion, public.conta_banco_revision to authenticated;
grant all on public.conta_banco_regla_est, public.conta_banco_peticion, public.conta_banco_revision to service_role;

-- ── 4. Las funciones ───────────────────────────────────────────────────────────────────────────────────────────────────

-- Un importe para una frase: 1.234,56 €.
create or replace function public._conta_banco_est_eur(p numeric)
returns text language sql immutable set search_path = public as $$
  select translate(to_char(abs(coalesce(p, 0)), 'FM999G999G990D00'), ',.', '.,') || ' €'
$$;
revoke all on function public._conta_banco_est_eur(numeric) from public, anon, authenticated;

-- Los últimos cuatro de la cuenta del movimiento, para los datos del pago: «cuenta ··1234».
create or replace function public._conta_banco_est_cuenta(p_treasury uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce('cuenta ··' || right(iban, 4), name) from public.treasury_account where id = p_treasury
$$;
revoke all on function public._conta_banco_est_cuenta(uuid) from public, anon, authenticated;

-- Mete en el libro un movimiento como otro gasto / otro ingreso, por la función de siempre (conta_otro_guardar_entero),
-- con el pago casado con el cargo. Devuelve el id del otro.
create or replace function public._conta_banco_est_al_libro(
  p_company uuid, p_m public.bank_movement, p_grupo text, p_concepto text, p_actividad uuid, p_tercero text, p_nif text, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r jsonb; v_tipo text := case when p_m.amount < 0 then 'gasto' else 'ingreso' end;
begin
  r := public.conta_otro_guardar_entero(p_company, v_tipo, null, p_m.op_date, p_actividad,
    jsonb_build_array(jsonb_build_object('grupo', p_grupo,
      'concepto', left(btrim(coalesce(nullif(btrim(coalesce(p_concepto, '')), ''), nullif(btrim(p_m.clean_concept), ''), nullif(btrim(p_m.bank_concept), ''), 'Movimiento del banco')), 40),
      'importe', abs(p_m.amount)::text)),
    left(nullif(btrim(coalesce(p_tercero, '')), ''), 40), left(nullif(btrim(coalesce(p_nif, '')), ''), 15), p_m.op_date,
    case when p_m.amount < 0 then 'Cargo en cuenta' else 'Abono en cuenta' end, null,
    left(public._conta_banco_est_cuenta(p_m.treasury_account_id) || ' · ' || coalesce(nullif(btrim(p_m.bank_concept), ''), p_m.clean_concept), 200), p_quien);
  return (r ->> 'id')::uuid;
end $$;
revoke all on function public._conta_banco_est_al_libro(uuid, public.bank_movement, text, text, uuid, text, text, text) from public, anon, authenticated;

-- ¿Encaja el importe en la regla? (sin importe, cualquiera).
create or replace function public._conta_banco_est_en_margen(p_regla public.conta_banco_regla_est, p_importe numeric)
returns boolean language sql immutable set search_path = public as $$
  select p_regla.importe is null or abs(abs(p_importe) - p_regla.importe) <= round(p_regla.importe * p_regla.margen_pct / 100, 2) + 0.005
$$;
revoke all on function public._conta_banco_est_en_margen(public.conta_banco_regla_est, numeric) from public, anon, authenticated;

-- La regla para un movimiento: la de texto más largo que esté en el concepto, con su signo; a igualdad, la que aprueba y la
-- más antigua.
create or replace function public._conta_banco_est_regla_de(p_m public.bank_movement)
returns public.conta_banco_regla_est language sql stable security definer set search_path = public as $$
  select r.* from public.conta_banco_regla_est r
   where r.company_id = p_m.company_id and r.borrada_en is null
     and r.signo = case when p_m.amount < 0 then 'cargo' else 'abono' end
     and position(upper(btrim(r.contiene)) in upper(coalesce(p_m.bank_concept, '') || ' ' || coalesce(p_m.clean_concept, ''))) > 0
   order by char_length(r.contiene) desc, r.aprueba desc, r.numero
   limit 1
$$;
revoke all on function public._conta_banco_est_regla_de(public.bank_movement) from public, anon, authenticated;

-- La frase de lo que hace una regla: «Otros gastos · grupo 08 Seguridad Social empresa» / «Apartar: es personal».
create or replace function public._conta_banco_est_texto_regla(p public.conta_banco_regla_est)
returns text language sql stable security definer set search_path = public as $$
  select case p.salida
    when 'gasto' then 'Otros gastos · grupo ' || p.grupo || coalesce(' ' || (select initcap(lower(descripcion)) from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = p.grupo), '')
    when 'ingreso' then 'Otros ingresos · grupo ' || p.grupo || coalesce(' ' || (select initcap(lower(descripcion)) from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = p.grupo), '')
    when 'personal' then 'Apartar: es personal'
    when 'no_gasto' then 'Apartar: no es un gasto'
    else 'Apartar: no es un ingreso' end
$$;
revoke all on function public._conta_banco_est_texto_regla(public.conta_banco_regla_est) from public, anon, authenticated;

-- ── La pasada: lo seguro y las reglas ──────────────────────────────────────────────────────────────────────────────────
-- Al abrir «Revisar el banco» (y al importar un extracto). Solo toca los movimientos SIN fila de revisión del periodo, y
-- los pedidos cuya factura ha llegado:
--   1. una factura pedida que llega (una recibida de la empresa por el mismo importe) completa ESE cargo: pasa a «Por
--      aprobar» con esa factura (no se crea otro gasto); si la factura ya está guardada en el libro, se casa;
--   2. una regla que aprueba sola, dentro de su margen: entra en el libro (otro gasto / ingreso) o se aparta; fuera del
--      margen, «Por aprobar» con su porqué;
--   3. una regla que solo propone: «Por aprobar»;
--   4. lo seguro: un cargo o un abono con UNA sola factura del libro por el mismo importe (recibida guardada o expedida),
--      en una ventana de fechas, que no esté casada: se casa (solo la marca como pagada; no añade nada al libro).
create or replace function public.conta_banco_est_pasada(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := coalesce(public.conta_nombre_actor(), 'Sumied');
  m public.bank_movement;
  r public.conta_banco_regla_est;
  v_rev public.conta_banco_revision;
  v_otro uuid;
  v_ids uuid[];
  v_doc text;
  v_txt text;
  n_regla int := 0; n_fuera int := 0; n_propone int := 0; n_casados int := 0; n_llegadas int := 0;
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta then raise exception 'El periodo no vale.' using errcode = '22023'; end if;

  -- 1 · Las facturas pedidas que han llegado.
  for v_rev in select v.* from public.conta_banco_revision v join public.bank_movement b on b.id = v.movement_id
                where v.company_id = p_company and v.estado = 'pedida' and b.amount < 0 loop
    select * into m from public.bank_movement where id = v_rev.movement_id;
    select array_agg(s.id order by s.invoice_date desc) into v_ids from public.supplier_invoice s
     where s.company_id = p_company and s.account_id = v_account and s.discarded_at is null and s.status not in ('anulada', 'descartada', 'borrador')
       and coalesce(s.doc_kind, '') <> 'credit_note' and abs(s.grand_total - abs(m.amount)) < 0.005
       and s.invoice_date between m.op_date - 90 and m.op_date + 30
       and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'recibida' and x.documento_ids @> array[s.id]
                         and x.estado in ('aprobado', 'casado', 'por_aprobar'));
    if cardinality(v_ids) = 1 then
      select format('%s n.º %s', coalesce(issuer_name, 'proveedor'), coalesce(invoice_number, code, 'sin número')) into v_txt from public.supplier_invoice where id = v_ids[1];
      if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v_ids[1]) then
        update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = abs(m.amount),
               cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
         where documento = 'recibida' and documento_id = v_ids[1] and cobro_fecha is null;
        update public.conta_banco_revision set estado = 'casado', salida = 'factura', fuente = 'sumied', documento = 'recibida', documento_ids = v_ids,
               cobro_puesto = found, antes = to_jsonb(v_rev), cuando = now(), quien = null, quien_nombre = 'Sumied',
               porque = format('Llegó la factura pedida (%s) y ya está en el libro: casarla solo la marca como pagada. No se crea otro gasto.', v_txt)
         where movement_id = m.id;
        n_casados := n_casados + 1;
      else
        update public.conta_banco_revision set estado = 'por_aprobar', fuente = 'sumied', documento = 'recibida', documento_ids = v_ids, antes = to_jsonb(v_rev),
               propuesta = coalesce(v_rev.propuesta, '{}'::jsonb) || jsonb_build_object('destino', 'recibida', 'documento_id', v_ids[1]),
               porque = format('Llegó la factura pedida (%s, mismo importe): completa este cargo; no se crea otro gasto. Entra en el libro al aprobarla.', v_txt),
               cuando = now(), quien = null, quien_nombre = 'Sumied'
         where movement_id = m.id;
        n_llegadas := n_llegadas + 1;
      end if;
    end if;
  end loop;

  -- 2 a 4 · Los movimientos del periodo sin fila de revisión.
  for m in select b.* from public.bank_movement b
            where b.company_id = p_company and b.account_id = v_account and b.op_date between p_desde and p_hasta and b.amount <> 0
              and b.status <> 'posible_repetido'
              and not exists (select 1 from public.conta_banco_revision v where v.movement_id = b.id)
            order by b.op_date, b.id loop
    r := public._conta_banco_est_regla_de(m);
    if r.id is not null and r.aprueba and public._conta_banco_est_en_margen(r, m.amount) then
      v_otro := null;
      if r.salida in ('gasto', 'ingreso') then
        v_otro := public._conta_banco_est_al_libro(p_company, m, r.grupo, r.concepto, r.actividad_id, r.tercero_nombre, r.tercero_nif, v_quien);
      end if;
      insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, regla_id, otro_id, porque, quien_nombre)
      values (m.id, v_account, p_company, case when r.salida in ('gasto', 'ingreso') then 'aprobado' else 'apartado' end, r.salida, 'regla', r.id, v_otro,
        format('Regla %s: «%s»%s, dentro del margen. La aprobó %s el %s.', r.numero, r.contiene,
          case when r.importe is null then '' else format(' de %s ± %s %%', public._conta_banco_est_eur(r.importe), trim(to_char(r.margen_pct, 'FM990D##'))) end,
          r.aprobada_por_nombre, to_char(r.aprobada_en at time zone 'Europe/Madrid', 'DD/MM/YYYY')),
        'Regla ' || r.numero);
      n_regla := n_regla + 1;
    elsif r.id is not null then
      insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, regla_id, propuesta, porque, fuera_margen, quien_nombre)
      values (m.id, v_account, p_company, 'por_aprobar', r.salida, 'regla', r.id,
        jsonb_build_object('salida', r.salida, 'grupo', r.grupo, 'concepto', r.concepto, 'actividad', r.actividad_id, 'tercero', r.tercero_nombre, 'nif', r.tercero_nif, 'destino', 'otro'),
        case when r.aprueba then format('Regla %s aprueba sola %s ± %s %%: este importe (%s) se sale del margen. Revísalo.', r.numero, public._conta_banco_est_eur(r.importe),
               trim(to_char(r.margen_pct, 'FM990D##')), public._conta_banco_est_eur(m.amount))
             else format('Regla %s (solo propone): «%s» → %s. No entra en el libro hasta que una persona lo apruebe.', r.numero, r.contiene, public._conta_banco_est_texto_regla(r)) end,
        r.aprueba, 'Regla ' || r.numero);
      if r.aprueba then n_fuera := n_fuera + 1; else n_propone := n_propone + 1; end if;
    else
      -- 4 · Lo seguro: una sola factura del libro por el mismo importe.
      v_ids := null; v_doc := null;
      if m.amount < 0 then
        select array_agg(s.id) into v_ids from public.supplier_invoice s join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = s.id
         where s.company_id = p_company and s.account_id = v_account and s.discarded_at is null and coalesce(s.doc_kind, '') <> 'credit_note'
           and abs(s.grand_total - abs(m.amount)) < 0.005 and s.invoice_date between m.op_date - 90 and m.op_date + 30
           and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'recibida' and x.documento_ids @> array[s.id] and x.estado in ('aprobado', 'casado'));
        v_doc := 'recibida';
      else
        select array_agg(c.id) into v_ids from public.customer_invoice c
         where c.company_id = p_company and c.account_id = v_account and c.status = 'emitida'
           and abs(c.total - m.amount) < 0.005 and c.issue_date between m.op_date - 120 and m.op_date + 10
           and not exists (select 1 from public.conta_banco_revision x where x.company_id = p_company and x.documento = 'emitida' and x.documento_ids @> array[c.id] and x.estado = 'casado');
        v_doc := 'emitida';
      end if;
      if cardinality(v_ids) = 1 then
        if v_doc = 'recibida' then
          select format('Mismo importe (%s) que la factura recibida %s de %s, y es la única: ya está en el libro; casarla solo la marca como pagada.',
                        public._conta_banco_est_eur(m.amount), coalesce(invoice_number, code, 'sin número'), coalesce(issuer_name, 'su proveedor'))
            into v_txt from public.supplier_invoice where id = v_ids[1];
          update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = abs(m.amount),
                 cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
           where documento = 'recibida' and documento_id = v_ids[1] and cobro_fecha is null;
        else
          select format('Mismo importe (%s) que la factura expedida %s de %s, y es la única: ya está en el libro; casarla solo la marca como cobrada.',
                        public._conta_banco_est_eur(m.amount), coalesce(number_text, series_code || '/' || number), coalesce(customer ->> 'nombre', 'su cliente'))
            into v_txt from public.customer_invoice where id = v_ids[1];
        end if;
        insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, cobro_puesto, porque, quien_nombre)
        values (m.id, v_account, p_company, 'casado', 'factura', 'sumied', v_doc, v_ids, v_doc = 'recibida' and found, v_txt, 'Sumied');
        n_casados := n_casados + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('por_regla', n_regla, 'fuera_margen', n_fuera, 'propuestos', n_propone, 'casados', n_casados, 'llegadas', n_llegadas,
    'texto', format('Pasada hecha: %s por reglas que aprueban solas, %s fuera de su margen y %s propuestos por reglas (por aprobar), %s casados con lo que ya está en el libro y %s facturas pedidas que han llegado.',
      n_regla, n_fuera, n_propone, n_casados, n_llegadas));
end $$;
comment on function public.conta_banco_est_pasada(uuid, date, date) is
  'BAN1 · La pasada de «Revisar el banco» (estimación): facturas pedidas que llegan, reglas que aprueban solas (dentro del margen) o solo proponen, y lo seguro (una sola factura del libro por el mismo importe). Solo toca movimientos sin fila de revisión. Devuelve los recuentos y la frase.';
revoke all on function public.conta_banco_est_pasada(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_est_pasada(uuid, date, date) to authenticated, service_role;

-- ── Procesar en bloque: todo o nada ────────────────────────────────────────────────────────────────────────────────────
-- p_lineas: [{movimiento, accion, grupo?, concepto?, actividad?, tercero?, nif?, documento?, facturas?, proximos?: {contiene, margen}}]
--   accion: gasto | ingreso (al libro, como otro gasto / ingreso; o la recibida que llegó, si la propuesta es «recibida»),
--           aprobar (lo propuesto de un «Por aprobar», con lo que la línea cambie), personal | no_gasto | no_ingreso
--           (se apartan), buscar (casar con facturas que ya están en el libro), pedir (en el correo de p_pedir).
-- p_pedir: {para, asunto, cuerpo, recordatorio} si alguna línea es «pedir» (un solo correo con todas). NO se envía.
create or replace function public.conta_banco_est_procesar(p_company uuid, p_lineas jsonb, p_pedir jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_lote uuid := gen_random_uuid();
  x record;
  l jsonb;
  m public.bank_movement;
  v_antes public.conta_banco_revision;
  v_accion text;
  v_salida text;
  v_prop jsonb;
  v_grupo text;
  v_act uuid;
  v_otro uuid;
  v_ids uuid[];
  v_doc text;
  v_suma numeric;
  v_puesto boolean;
  v_guardo boolean;
  v_regla uuid;
  v_peticion uuid;
  v_pedir uuid[] := '{}';
  v_estado text;
  v_porque text;
  n jsonb := '{}'::jsonb;
  imp jsonb := '{}'::jsonb;
  v_partes text[] := '{}';
  v_total int := 0;
begin
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'No hay ningún movimiento marcado.' using errcode = '22023';
  end if;
  -- Los que se piden: un solo correo, preparado (no se envía).
  select coalesce(array_agg((value ->> 'movimiento')::uuid), '{}') into v_pedir from jsonb_array_elements(p_lineas) where value ->> 'accion' = 'pedir';
  if cardinality(v_pedir) > 0 then
    if p_pedir is null or nullif(btrim(coalesce(p_pedir ->> 'para', '')), '') is null then
      raise exception 'Para pedir la factura falta el correo del autónomo (ponlo en su ficha o escríbelo en el correo).' using errcode = '22023';
    end if;
    insert into public.conta_banco_peticion (account_id, company_id, para, asunto, cuerpo, movimientos, recordatorio, recordatorio_el, creada_por, creada_por_nombre)
    values (v_account, p_company, btrim(p_pedir ->> 'para'), btrim(coalesce(p_pedir ->> 'asunto', '')), btrim(coalesce(p_pedir ->> 'cuerpo', '')), v_pedir,
      coalesce((p_pedir ->> 'recordatorio')::boolean, true),
      case when coalesce((p_pedir ->> 'recordatorio')::boolean, true) then (now() at time zone 'Europe/Madrid')::date + 7 end, auth.uid(), v_quien)
    returning id into v_peticion;
  end if;

  for x in select value, ordinality from jsonb_array_elements(p_lineas) with ordinality loop
    l := x.value;
    v_accion := l ->> 'accion';
    select * into m from public.bank_movement where id = nullif(l ->> 'movimiento', '')::uuid and company_id = p_company and account_id = v_account for update;
    if m.id is null then raise exception 'Línea %: ese movimiento no es de esta empresa. No se ha procesado ninguno.', x.ordinality using errcode = 'P0002'; end if;
    select * into v_antes from public.conta_banco_revision where movement_id = m.id for update;
    if v_antes.movement_id is not null and v_antes.estado in ('aprobado', 'apartado', 'casado') then
      raise exception 'El movimiento del % (%) ya está %: deshazlo antes. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
        public._conta_banco_est_eur(m.amount), case v_antes.estado when 'aprobado' then 'aprobado' when 'apartado' then 'apartado' else 'casado' end using errcode = '22023';
    end if;
    v_prop := coalesce(v_antes.propuesta, '{}'::jsonb);
    if v_accion = 'aprobar' then
      if v_antes.estado is distinct from 'por_aprobar' then
        raise exception 'El movimiento del % no está por aprobar. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      v_accion := coalesce(v_prop ->> 'salida', case when m.amount < 0 then 'gasto' else 'ingreso' end);
      if v_prop ->> 'destino' = 'recibida' then v_accion := 'gasto'; end if;
    end if;
    v_otro := null; v_ids := null; v_doc := null; v_puesto := false; v_guardo := false; v_regla := null;

    if v_accion in ('gasto', 'ingreso') then
      if (v_accion = 'gasto') <> (m.amount < 0) then
        raise exception 'El movimiento del % es un %: no se puede aprobar como %. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          case when m.amount < 0 then 'cargo' else 'abono' end, v_accion using errcode = '22023';
      end if;
      v_act := coalesce(nullif(l ->> 'actividad', '')::uuid, nullif(v_prop ->> 'actividad', '')::uuid,
        (select id from public.company_activity where company_id = p_company and ended_on is null order by is_main desc, started_on limit 1));
      v_grupo := coalesce(nullif(l ->> 'grupo', ''), nullif(v_prop ->> 'grupo', ''),
        (select case when v_accion = 'gasto' then expense_group else income_group end from public.company_activity where id = v_act));
      if v_grupo is null then
        raise exception 'El movimiento del % (%) no tiene grupo: elígelo en la línea. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          public._conta_banco_est_eur(m.amount) using errcode = '22023';
      end if;
      if v_prop ->> 'destino' = 'recibida' and nullif(v_prop ->> 'documento_id', '') is not null and v_accion = 'gasto' then
        -- La factura pedida que llegó: se guarda ESA recibida en el libro, con su pago; no se crea otro gasto.
        perform public.conta_estimacion_guardar(p_company, 'recibida', (v_prop ->> 'documento_id')::uuid, v_grupo, v_act,
          jsonb_build_object('fecha', m.op_date, 'medio', 'Cargo en cuenta', 'importe', abs(m.amount)::text,
            'datos', left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)), v_quien);
        v_doc := 'recibida'; v_ids := array[(v_prop ->> 'documento_id')::uuid]; v_guardo := true; v_salida := 'factura';
      else
        v_otro := public._conta_banco_est_al_libro(p_company, m, v_grupo, coalesce(nullif(l ->> 'concepto', ''), v_prop ->> 'concepto'), v_act,
          coalesce(nullif(l ->> 'tercero', ''), v_prop ->> 'tercero'), coalesce(nullif(l ->> 'nif', ''), v_prop ->> 'nif'), v_quien);
        v_salida := v_accion;
      end if;
      v_estado := 'aprobado';
      v_porque := format('Aprobado a mano por %s.', coalesce(v_quien, 'una persona del despacho'));
    elsif v_accion in ('personal', 'no_gasto', 'no_ingreso') then
      if (v_accion = 'no_gasto' and m.amount > 0) or (v_accion = 'no_ingreso' and m.amount < 0) then
        raise exception 'El movimiento del % es un %: «%» no le va. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          case when m.amount < 0 then 'cargo' else 'abono' end, case v_accion when 'no_gasto' then 'No es un gasto' else 'No es un ingreso' end using errcode = '22023';
      end if;
      v_estado := 'apartado'; v_salida := v_accion;
      v_porque := format('%s, por %s. No va al libro.', case v_accion when 'personal' then 'Es personal' when 'no_gasto' then 'No es un gasto' else 'No es un ingreso' end,
        coalesce(v_quien, 'una persona del despacho'));
    elsif v_accion = 'buscar' then
      v_doc := l ->> 'documento';
      select coalesce(array_agg(value::uuid), '{}') into v_ids from jsonb_array_elements_text(coalesce(l -> 'facturas', '[]'::jsonb));
      if v_doc not in ('recibida', 'emitida') or cardinality(v_ids) = 0 then
        raise exception 'El movimiento del %: falta la factura con la que casarlo («Buscar la factura»). No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if (v_doc = 'recibida') <> (m.amount < 0) then
        raise exception 'El movimiento del %: un cargo se casa con facturas recibidas y un abono con expedidas. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if v_doc = 'recibida' then
        if (select count(*) from public.supplier_invoice s join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = s.id
             where s.id = any(v_ids) and s.company_id = p_company) <> cardinality(v_ids) then
          raise exception 'El movimiento del %: alguna de esas facturas recibidas no está en el libro (guárdala antes en Facturas recibidas). No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
        end if;
        select sum(case when doc_kind = 'credit_note' then -grand_total else grand_total end) into v_suma from public.supplier_invoice where id = any(v_ids);
      else
        if (select count(*) from public.customer_invoice where id = any(v_ids) and company_id = p_company and status = 'emitida') <> cardinality(v_ids) then
          raise exception 'El movimiento del %: alguna de esas facturas expedidas no es de esta empresa o no está emitida. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
        end if;
        select sum(total) into v_suma from public.customer_invoice where id = any(v_ids);
      end if;
      if abs(coalesce(v_suma, 0) - abs(m.amount)) >= 0.005 then
        raise exception 'El movimiento del % es de %, y las facturas suman %: no cuadra. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY'),
          public._conta_banco_est_eur(m.amount), public._conta_banco_est_eur(v_suma) using errcode = '22023';
      end if;
      if exists (select 1 from public.conta_banco_revision z where z.company_id = p_company and z.movement_id <> m.id and z.documento = v_doc
                   and z.documento_ids && v_ids and z.estado in ('aprobado', 'casado')) then
        raise exception 'El movimiento del %: alguna de esas facturas ya está casada con otro movimiento. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      if v_doc = 'recibida' then
        update public.conta_estimacion_grupo set cobro_fecha = m.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = grand_total_de.t,
               cobro_datos = left(public._conta_banco_est_cuenta(m.treasury_account_id) || ' · ' || m.bank_concept, 200)
          from (select id, grand_total t from public.supplier_invoice where id = any(v_ids)) grand_total_de
         where documento = 'recibida' and documento_id = grand_total_de.id and cobro_fecha is null;
        v_puesto := found;
      end if;
      v_estado := 'casado'; v_salida := 'factura';
      v_porque := format('Casado a mano por %s con %s %s que ya estaba%s en el libro: solo %s.', coalesce(v_quien, 'una persona del despacho'),
        cardinality(v_ids), case when cardinality(v_ids) = 1 then 'factura' else 'facturas' end, case when cardinality(v_ids) = 1 then '' else 'n' end,
        case when v_doc = 'recibida' then 'las marca como pagadas' else 'las marca como cobradas' end);
    elsif v_accion = 'pedir' then
      if m.amount > 0 then raise exception 'El movimiento del % es un abono: la factura se pide de los cargos. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023'; end if;
      v_estado := 'pedida'; v_salida := null;
      v_porque := format('Factura pedida el %s al autónomo (correo preparado; aún no se envía).', to_char(now() at time zone 'Europe/Madrid', 'DD/MM'));
    else
      raise exception 'Línea %: la acción «%» no existe.', x.ordinality, coalesce(v_accion, '') using errcode = '22023';
    end if;

    -- «Aprobar también los próximos iguales»: una regla que aprueba sola, aprobada por esta persona.
    if l ? 'proximos' and jsonb_typeof(l -> 'proximos') = 'object' and v_salida in ('gasto', 'ingreso', 'personal', 'no_gasto', 'no_ingreso') then
      perform 1 from public.company where id = p_company for update;
      insert into public.conta_banco_regla_est (account_id, company_id, numero, contiene, signo, aprueba, salida, grupo, concepto, actividad_id, tercero_nombre, tercero_nif,
        importe, margen_pct, aprobada_por, aprobada_por_nombre, aprobada_en, creada_por_nombre)
      values (v_account, p_company, coalesce((select max(numero) from public.conta_banco_regla_est where company_id = p_company), 0) + 1,
        btrim(coalesce(nullif(l -> 'proximos' ->> 'contiene', ''), left(m.clean_concept, 40))), case when m.amount < 0 then 'cargo' else 'abono' end, true, v_salida,
        case when v_salida in ('gasto', 'ingreso') then v_grupo end, case when v_salida in ('gasto', 'ingreso') then left(coalesce(nullif(l ->> 'concepto', ''), v_prop ->> 'concepto', m.clean_concept), 40) end,
        case when v_salida in ('gasto', 'ingreso') then v_act end, left(coalesce(nullif(l ->> 'tercero', ''), v_prop ->> 'tercero'), 40), left(coalesce(nullif(l ->> 'nif', ''), v_prop ->> 'nif'), 15),
        abs(m.amount), coalesce((l -> 'proximos' ->> 'margen')::numeric, 10), auth.uid(), coalesce(v_quien, 'una persona del despacho'), now(), v_quien)
      returning id into v_regla;
    end if;

    insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, otro_id, documento, documento_ids, cobro_puesto, guardo_factura,
      porque, peticion_id, regla_creada_id, lote, antes, quien, quien_nombre, cuando, propuesta)
    values (m.id, v_account, p_company, v_estado, v_salida, 'persona', v_otro, v_doc, v_ids, v_puesto, v_guardo, v_porque,
      case when v_estado = 'pedida' then v_peticion end, v_regla, v_lote, case when v_antes.movement_id is not null then to_jsonb(v_antes) end, auth.uid(), v_quien, now(),
      case when v_estado = 'pedida' then v_antes.propuesta end)
    on conflict (movement_id) do update set estado = excluded.estado, salida = excluded.salida, fuente = excluded.fuente, regla_id = null, otro_id = excluded.otro_id,
      documento = excluded.documento, documento_ids = excluded.documento_ids, cobro_puesto = excluded.cobro_puesto, guardo_factura = excluded.guardo_factura,
      porque = excluded.porque, fuera_margen = false, peticion_id = excluded.peticion_id, regla_creada_id = excluded.regla_creada_id, lote = excluded.lote,
      antes = excluded.antes, quien = excluded.quien, quien_nombre = excluded.quien_nombre, cuando = excluded.cuando, propuesta = excluded.propuesta;

    v_accion := case when v_estado = 'aprobado' then v_salida when v_estado = 'apartado' then 'apartado' else v_estado end;
    if v_accion = 'factura' then v_accion := 'gasto'; end if;
    n := jsonb_set(n, array[v_accion], to_jsonb(coalesce((n ->> v_accion)::int, 0) + 1));
    imp := jsonb_set(imp, array[v_accion], to_jsonb(coalesce((imp ->> v_accion)::numeric, 0) + abs(m.amount)));
    v_total := v_total + 1;
  end loop;

  if n ? 'gasto' then v_partes := v_partes || format('aprobados %s %s · %s', n ->> 'gasto', case when (n ->> 'gasto')::int = 1 then 'gasto' else 'gastos' end, public._conta_banco_est_eur((imp ->> 'gasto')::numeric)); end if;
  if n ? 'ingreso' then v_partes := v_partes || format('aprobados %s %s · %s', n ->> 'ingreso', case when (n ->> 'ingreso')::int = 1 then 'ingreso' else 'ingresos' end, public._conta_banco_est_eur((imp ->> 'ingreso')::numeric)); end if;
  if n ? 'apartado' then v_partes := v_partes || format('apartados %s · %s', n ->> 'apartado', public._conta_banco_est_eur((imp ->> 'apartado')::numeric)); end if;
  if n ? 'casado' then v_partes := v_partes || format('casados con facturas del libro %s · %s', n ->> 'casado', public._conta_banco_est_eur((imp ->> 'casado')::numeric)); end if;
  if n ? 'pedida' then v_partes := v_partes || format('%s %s en un correo preparado para %s (no se ha enviado: el envío está apagado)', n ->> 'pedida',
    case when (n ->> 'pedida')::int = 1 then 'factura pedida' else 'facturas pedidas' end, btrim(p_pedir ->> 'para')); end if;

  return jsonb_build_object('lote', v_lote, 'procesados', v_total, 'cuantos', n, 'importes', imp, 'peticion', v_peticion,
    'texto', format('Procesados %s %s: %s.', v_total, case when v_total = 1 then 'movimiento' else 'movimientos' end, array_to_string(v_partes, '; ')));
end $$;
comment on function public.conta_banco_est_procesar(uuid, jsonb, jsonb, text) is
  'BAN1 · «Procesar N marcados» de «Revisar el banco» (estimación), todo o nada: aprobar como gasto o ingreso (al libro, por conta_otro_guardar_entero o guardando la recibida que llegó), apartar (personal, no es gasto, no es ingreso), casar con facturas del libro (solo las marca pagadas), pedir la factura (un correo PREPARADO, no se envía) y «Aprobar también los próximos iguales» (una regla que aprueba sola). Devuelve el lote (para Deshacer), los recuentos y la frase.';
revoke all on function public.conta_banco_est_procesar(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_banco_est_procesar(uuid, jsonb, jsonb, text) to authenticated, service_role;

-- ── Deshacer: devuelve cada movimiento como estaba ─────────────────────────────────────────────────────────────────────
-- Por lote (el resultado de un «Procesar») o por movimientos sueltos. Quita del libro lo que puso (el otro gasto o
-- ingreso, la recibida que guardó, el pago que puso en una recibida), borra la regla que creó en ese momento y devuelve la
-- fila de antes (por aprobar o pedida). Lo que hizo una regla o Sumied queda «sin casar» (la pasada no lo vuelve a hacer).
create or replace function public.conta_banco_est_deshacer(p_company uuid, p_lote uuid default null, p_movimientos uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  v public.conta_banco_revision;
  v_antes public.conta_banco_revision;
  v_n int := 0;
  v_imp numeric := 0;
begin
  if p_lote is null and coalesce(cardinality(p_movimientos), 0) = 0 then raise exception 'No hay nada que deshacer.' using errcode = '22023'; end if;
  for v in select * from public.conta_banco_revision
            where company_id = p_company and account_id = v_account and estado <> 'sin_casar'
              and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')))
            for update loop
    if v.otro_id is not null then
      delete from public.conta_otro_movimiento where id = v.otro_id and company_id = p_company;
    end if;
    if v.guardo_factura and v.documento = 'recibida' then
      delete from public.conta_estimacion_grupo where company_id = p_company and documento = 'recibida' and documento_id = any(v.documento_ids);
    elsif v.cobro_puesto and v.documento = 'recibida' then
      update public.conta_estimacion_grupo set cobro_fecha = null, cobro_medio = null, cobro_importe = null, cobro_datos = null
       where company_id = p_company and documento = 'recibida' and documento_id = any(v.documento_ids);
    end if;
    if v.regla_creada_id is not null then
      update public.conta_banco_regla_est set borrada_en = now(), borrada_por_nombre = coalesce(v_quien, 'Deshacer')
       where id = v.regla_creada_id and borrada_en is null;
    end if;
    if v.peticion_id is not null and v.estado = 'pedida' then
      -- El correo preparado deja de pedir ese cargo; si era el último, queda anulado (con sus cargos, para saber qué pedía).
      update public.conta_banco_peticion set estado = 'anulada' where id = v.peticion_id and movimientos = array[v.movement_id] and estado = 'preparada';
      update public.conta_banco_peticion set movimientos = array_remove(movimientos, v.movement_id) where id = v.peticion_id and cardinality(movimientos) > 1;
    end if;
    select abs(amount) into v_imp from public.bank_movement where id = v.movement_id;
    if v.antes is not null then
      v_antes := jsonb_populate_record(null::public.conta_banco_revision, v.antes);
      update public.conta_banco_revision set estado = v_antes.estado, salida = v_antes.salida, fuente = v_antes.fuente, regla_id = v_antes.regla_id,
        otro_id = v_antes.otro_id, documento = v_antes.documento, documento_ids = v_antes.documento_ids, cobro_puesto = v_antes.cobro_puesto,
        guardo_factura = v_antes.guardo_factura, propuesta = v_antes.propuesta, porque = v_antes.porque, fuera_margen = v_antes.fuera_margen,
        peticion_id = v_antes.peticion_id, regla_creada_id = v_antes.regla_creada_id, lote = v_antes.lote, antes = v_antes.antes,
        quien = v_antes.quien, quien_nombre = v_antes.quien_nombre, cuando = v_antes.cuando
       where movement_id = v.movement_id;
    elsif v.fuente in ('regla', 'sumied') then
      update public.conta_banco_revision set estado = 'sin_casar', salida = null, otro_id = null, documento = null, documento_ids = null, cobro_puesto = false,
        guardo_factura = false, propuesta = null, fuera_margen = false, lote = null,
        porque = format('Deshecho por %s el %s: lo que hizo %s no se vuelve a hacer solo.', coalesce(v_quien, 'una persona del despacho'),
          to_char(now() at time zone 'Europe/Madrid', 'DD/MM/YYYY'), case v.fuente when 'regla' then 'la regla' else 'Sumied' end),
        quien = auth.uid(), quien_nombre = v_quien, cuando = now()
       where movement_id = v.movement_id;
    else
      delete from public.conta_banco_revision where movement_id = v.movement_id;
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'No hay nada que deshacer: ya estaba deshecho.' using errcode = 'P0002'; end if;
  return jsonb_build_object('deshechos', v_n, 'texto', format('Deshecho: %s %s como estaba%s; lo que había entrado en el libro ya no está.',
    v_n, case when v_n = 1 then 'movimiento vuelve' else 'movimientos vuelven' end, case when v_n = 1 then '' else 'n' end));
end $$;
comment on function public.conta_banco_est_deshacer(uuid, uuid, uuid[]) is
  'BAN1 · Deshacer de «Revisar el banco» (estimación), por lote o por movimientos: quita del libro lo que puso, borra la regla creada en ese momento y devuelve la fila de antes; lo hecho por una regla o por Sumied queda «sin casar». Devuelve cuántos y la frase.';
revoke all on function public.conta_banco_est_deshacer(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.conta_banco_est_deshacer(uuid, uuid, uuid[]) to authenticated, service_role;

-- ── Las reglas: crear (solo propone) y cambiar ─────────────────────────────────────────────────────────────────────────
-- «Hacer siempre así» del panel: una regla que SOLO PROPONE ({contiene, signo, salida, grupo, concepto, actividad, tercero, nif}).
create or replace function public.conta_banco_est_regla_guardar(p_company uuid, p_regla jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  r public.conta_banco_regla_est;
begin
  if p_regla ->> 'salida' in ('gasto', 'ingreso') and not exists (select 1 from public.conta_grupo_estimacion
       where tipo = case p_regla ->> 'salida' when 'gasto' then 'gastos' else 'ingresos' end and codigo = p_regla ->> 'grupo') then
    raise exception 'El grupo «%» no existe.', coalesce(p_regla ->> 'grupo', '') using errcode = '22023';
  end if;
  perform 1 from public.company where id = p_company for update;
  insert into public.conta_banco_regla_est (account_id, company_id, numero, contiene, signo, aprueba, salida, grupo, concepto, actividad_id, tercero_nombre, tercero_nif, creada_por_nombre)
  values (v_account, p_company, coalesce((select max(numero) from public.conta_banco_regla_est where company_id = p_company), 0) + 1,
    btrim(coalesce(p_regla ->> 'contiene', '')), p_regla ->> 'signo', false, p_regla ->> 'salida', nullif(p_regla ->> 'grupo', ''),
    left(nullif(btrim(coalesce(p_regla ->> 'concepto', '')), ''), 40), nullif(p_regla ->> 'actividad', '')::uuid,
    left(nullif(btrim(coalesce(p_regla ->> 'tercero', '')), ''), 40), left(nullif(btrim(coalesce(p_regla ->> 'nif', '')), ''), 15), v_quien)
  returning * into r;
  return jsonb_build_object('id', r.id, 'numero', r.numero,
    'texto', format('Regla %s guardada (solo propone): cada %s con «%s» → %s. Quedará «Por aprobar» hasta que una persona lo apruebe.',
      r.numero, r.signo, r.contiene, public._conta_banco_est_texto_regla(r)));
end $$;
comment on function public.conta_banco_est_regla_guardar(uuid, jsonb, text) is
  'BAN1 · «Hacer siempre así»: guarda una regla de «Revisar el banco» que SOLO PROPONE (deja el movimiento «Por aprobar»). Devuelve el número y la frase.';
revoke all on function public.conta_banco_est_regla_guardar(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_banco_est_regla_guardar(uuid, jsonb, text) to authenticated, service_role;

-- p_accion: quitar_aprobacion (pasa a solo propone, con quién y cuándo) · borrar · margen (p_margen, 0 a 50).
create or replace function public.conta_banco_est_regla_cambiar(p_company uuid, p_id uuid, p_accion text, p_margen numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := coalesce(nullif(btrim(coalesce(public.conta_nombre_actor(), '')), ''), 'una persona del despacho');
  r public.conta_banco_regla_est;
begin
  select * into r from public.conta_banco_regla_est where id = p_id and company_id = p_company and account_id = v_account and borrada_en is null for update;
  if r.id is null then raise exception 'Esa regla no está.' using errcode = 'P0002'; end if;
  if p_accion = 'quitar_aprobacion' then
    if not r.aprueba then raise exception 'La regla % ya solo propone.', r.numero using errcode = '22023'; end if;
    update public.conta_banco_regla_est set aprueba = false, quitada_en = now(), quitada_por_nombre = v_quien where id = r.id;
    return jsonb_build_object('texto', format('Regla %s: quitada la aprobación. Desde ahora solo propone: lo que encaje quedará «Por aprobar». Lo ya aprobado sigue en el libro (se deshace en «Aprobados por regla»).', r.numero));
  elsif p_accion = 'borrar' then
    update public.conta_banco_regla_est set borrada_en = now(), borrada_por_nombre = v_quien where id = r.id;
    return jsonb_build_object('texto', format('Regla %s borrada. Lo que ya hizo sigue como está.', r.numero));
  elsif p_accion = 'margen' then
    if p_margen is null or p_margen < 0 or p_margen > 50 then raise exception 'El margen va de 0 %% a 50 %%.' using errcode = '22023'; end if;
    update public.conta_banco_regla_est set margen_pct = p_margen where id = r.id;
    return jsonb_build_object('texto', format('Regla %s: margen ± %s %%.', r.numero, trim(to_char(p_margen, 'FM990D##'))));
  end if;
  raise exception 'La acción «%» no existe.', coalesce(p_accion, '') using errcode = '22023';
end $$;
comment on function public.conta_banco_est_regla_cambiar(uuid, uuid, text, numeric) is
  'BAN1 · Cambia una regla de «Revisar el banco»: quitar_aprobacion (pasa a solo propone), borrar, margen. Devuelve la frase.';
revoke all on function public.conta_banco_est_regla_cambiar(uuid, uuid, text, numeric) from public, anon;
grant execute on function public.conta_banco_est_regla_cambiar(uuid, uuid, text, numeric) to authenticated, service_role;

-- ── Los contadores (los lee la pantalla y los leerá el Modelo 130) ─────────────────────────────────────────────────────
-- Cargos sin gasto (sin fila, sin casar o con la factura pedida), Por aprobar (cargos) y Abonos sin ingreso, del periodo.
create or replace function public.conta_banco_est_contador(p_company uuid, p_desde date, p_hasta date)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (
    select b.amount, v.estado from public.bank_movement b left join public.conta_banco_revision v on v.movement_id = b.id
     where b.company_id = p_company and b.op_date between p_desde and p_hasta and b.amount <> 0 and b.status <> 'posible_repetido'
       and public.belongs_to_account(b.account_id)
  )
  select jsonb_build_object(
    'cargos_sin_gasto', jsonb_build_object('n', count(*) filter (where amount < 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida')),
                                           'importe', coalesce(sum(-amount) filter (where amount < 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida')), 0)),
    'por_aprobar', jsonb_build_object('n', count(*) filter (where amount < 0 and estado = 'por_aprobar'),
                                      'importe', coalesce(sum(-amount) filter (where amount < 0 and estado = 'por_aprobar'), 0)),
    'abonos_sin_ingreso', jsonb_build_object('n', count(*) filter (where amount > 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida', 'por_aprobar')),
                                             'importe', coalesce(sum(amount) filter (where amount > 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida', 'por_aprobar')), 0)))
    from m
$$;
comment on function public.conta_banco_est_contador(uuid, date, date) is
  'BAN1 · Los contadores de «Revisar el banco» de un periodo: cargos sin gasto (n, importe), gastos por aprobar y abonos sin ingreso. Lo que está por aprobar NO está en el libro ni en el 130: el Modelo 130 lo leerá de aquí para avisar antes de presentar.';
revoke all on function public.conta_banco_est_contador(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_est_contador(uuid, date, date) to authenticated, service_role;
