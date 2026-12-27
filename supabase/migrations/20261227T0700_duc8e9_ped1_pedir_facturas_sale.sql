-- supabase/migrations/20261227T0700_duc8e9_ped1_pedir_facturas_sale.sql
--
-- PED1 · «PEDIR LA FACTURA» SALE DE VERDAD, APAGADO (Julio, 27/12: «un usuario va rellenando, se cree que está terminado y resulta que le falta algo que
-- nadie sabe»). Desde BAN1 el correo se guardaba y nadie lo mandaba, con sus cargos marcados como pedidos.
--   1. conta_banco_pedir_ajuste: por cuenta, encendido o no. NACE APAGADO: sin fila, apagado. Lo enciende un administrador del CRM.
--   2. conta_banco_peticion: con qué mensaje salió, con cuál el recordatorio, y las líneas para escribirlo solo con lo que falte.
--   3. Sale por el correo del despacho conectado al CRM (la cola conta_crm_canal_mensaje, como todo lo que sale de ahí): si no puede salir, no se guarda
--      nada a medias y se dice por qué. Lo guardado antes de esto NO sale nunca solo: hay que volver a pedirlo.
--   4. Un recordatorio, uno solo, a los 7 días de salir, en laborable de 10 a 13. No sale si el cliente ha contestado (lo mira una persona) ni pide lo ya llegado.
--   5. Lo que el cliente contesta con un PDF o una foto entra en Facturas recibidas (función de borde conta-banco-respuestas).
--   6. Un cargo está en un solo correo: al volver a pedirlo, sale del anterior.
-- Aplicar esto no manda nada. Las filas de conta_banco_peticion no cambian (columnas nuevas, vacías).
-- cambia: public.conta_banco_est_procesar · prueba: supabase/staging/sql/20261227_duc8e9_ped1_pedir_facturas_prueba.sql
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261227T0700_duc8e9_ped1_pedir_facturas_sale.down.sql

select public._respaldar_funcion('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', '20261227T0700_duc8e9');

-- ── 1 · Las tablas ──
create table if not exists public.conta_banco_pedir_ajuste (
  account_id uuid primary key,
  encendido boolean not null default false,
  cambiado_por uuid default auth.uid(),
  cambiado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_banco_pedir_ajuste is 'PED1 · Si los correos de «Pedir la factura» de una cuenta salen. Sin fila, apagado.';

alter table public.conta_banco_peticion add column if not exists mensaje_id uuid;
alter table public.conta_banco_peticion add column if not exists recordatorio_mensaje_id uuid;
alter table public.conta_banco_peticion add column if not exists recordatorio_fallo text;
alter table public.conta_banco_peticion add column if not exists lineas jsonb;
alter table public.conta_banco_peticion add column if not exists saludo text;
alter table public.conta_banco_peticion add column if not exists firma text;
alter table public.conta_banco_peticion add column if not exists cuenta_texto text;
alter table public.conta_banco_peticion add column if not exists hilo_mirado_at timestamptz;
comment on column public.conta_banco_peticion.hilo_mirado_at is 'PED1 · Mandada a un correo del propio despacho: cuándo se miró su hilo en Gmail por última vez (la lectura del CRM no apunta los correos entre direcciones suyas).';
comment on column public.conta_banco_peticion.mensaje_id is 'PED1 · El mensaje (conta_crm_canal_mensaje) con el que salió: su estado dice si se ha enviado o ha fallado. Null: no ha salido nunca.';
comment on column public.conta_banco_peticion.recordatorio_mensaje_id is 'PED1 · El mensaje del recordatorio. Uno como mucho.';
comment on column public.conta_banco_peticion.lineas is 'PED1 · {movimiento: su línea en el correo}: el recordatorio lleva solo las de lo que siga faltando.';
create index if not exists conta_banco_peticion_mensaje on public.conta_banco_peticion (mensaje_id) where mensaje_id is not null;

create table if not exists public.conta_banco_respuesta (
  mensaje_id uuid primary key,
  account_id uuid not null,
  company_id uuid not null,
  peticion_id uuid not null references public.conta_banco_peticion(id) on delete cascade,
  estado text not null default 'leyendo' check (estado in ('leyendo', 'hecho', 'error')),
  intentos integer not null default 1,
  proximo_at timestamptz,
  papeles jsonb not null default '[]'::jsonb,
  texto text,
  cambiado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_banco_respuesta is 'PED1 · Cada correo con adjuntos con el que un cliente contesta a «Pedir la factura»: qué ha entrado de él en Facturas recibidas. Una vez cada uno.';
create index if not exists conta_banco_respuesta_peticion on public.conta_banco_respuesta (peticion_id);
alter table public.conta_banco_pedir_ajuste enable row level security;
alter table public.conta_banco_respuesta enable row level security;
revoke all on public.conta_banco_pedir_ajuste, public.conta_banco_respuesta from public, anon, authenticated;
grant all on public.conta_banco_pedir_ajuste, public.conta_banco_respuesta to service_role;

-- ── 2 · Mandar ──
-- Desde qué correo: el personal conectado de quien pulsa o, si no, el primero compartido del despacho (como _conta_crm_mandar_correo).
create or replace function public._conta_banco_pedir_buzon(p_cuenta uuid, p_quien uuid) returns public.conta_crm_canal_buzon
language sql stable security definer set search_path = public as $$
  select b from public.conta_crm_canal_buzon b
   where b.account_id = p_cuenta and b.estado = 'conectada' and b.correo is not null and (b.compartido is true or b.user_id = p_quien)
   order by b.compartido is true, b.conectado_at limit 1
$$;

-- Las direcciones que para Nexo son el propio despacho: sus buzones y las de sus reglas.
create or replace function public._conta_banco_pedir_propias(p_cuenta uuid) returns setof text
language sql stable security definer set search_path = public as $$
  select lower(btrim(b.correo)) from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.correo is not null
  union select lower(btrim(r.direccion)) from public.conta_crm_canal_correo_regla r join public.conta_crm_canal_buzon b on b.id = r.buzon_id where b.account_id = p_cuenta
$$;

create or replace function public._conta_banco_pedir_encolar(p_cuenta uuid, p_para text, p_asunto text, p_texto text, p_buzon public.conta_crm_canal_buzon, p_quien uuid, p_hilo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_para text := lower(btrim(p_para)); v_conv uuid; v_id uuid;
begin
  insert into public.conta_crm_canal_conversacion as cv (account_id, canal, contacto, registro_id, responsable, estado)
  values (p_cuenta, 'correo', v_para, public.conta_crm_buscar_registro_por_contacto(p_cuenta, null, v_para), p_quien, 'contestada')
  -- Una cerrada se vuelve a abrir: si no, lo que conteste no entraría.
  on conflict (account_id, canal, contacto) do update set registro_id = coalesce(cv.registro_id, excluded.registro_id),
    estado = case when cv.estado = 'cerrada' then 'contestada' else cv.estado end
  returning cv.id into v_conv;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, asunto, buzon_id, hilo, nuestra, estado, proximo_intento_at, creado_por, origen)
  values (p_cuenta, v_conv, 'salida', 'correo', btrim(p_texto), left(btrim(p_asunto), 500), p_buzon.id, p_hilo, p_buzon.correo, 'pendiente', now(), p_quien, 'envio')
  returning id into v_id;
  perform public._conta_crm_canal_despertar('conta-crm-correo-gmail');
  return v_id;
end $$;

-- Una petición recién guardada, a la cola. O sale o da un error en palabras (y no queda nada).
create or replace function public._conta_banco_pedir_mandar(p_peticion uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.conta_banco_peticion; v_buzon public.conta_crm_canal_buzon; v_id uuid;
begin
  select * into p from public.conta_banco_peticion where id = p_peticion for update;
  if p.mensaje_id is not null then raise exception 'Ese correo ya ha salido.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_banco_pedir_ajuste a where a.account_id = p.account_id and a.encendido) then
    raise exception 'No ha salido: el envío de estas peticiones está apagado. Lo enciende un administrador de Nexo.' using errcode = '22023';
  end if;
  if lower(btrim(p.para)) !~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+\.[^@[:space:],;<>]+$' then
    raise exception 'No ha salido: «%» no es un correo.', p.para using errcode = '22023';
  end if;
  if btrim(p.asunto) = '' or btrim(p.cuerpo) = '' then raise exception 'No ha salido: al correo le falta el asunto o el texto.' using errcode = '22023'; end if;
  v_buzon := public._conta_banco_pedir_buzon(p.account_id, auth.uid());
  if v_buzon.id is null then raise exception 'No ha salido: el despacho no tiene ningún correo conectado a Nexo.' using errcode = 'P0002'; end if;
  v_id := public._conta_banco_pedir_encolar(p.account_id, p.para, p.asunto, p.cuerpo, v_buzon, auth.uid());
  update public.conta_banco_peticion set mensaje_id = v_id, estado = 'enviada' where id = p.id;
  return v_id;
end $$;

-- Los cargos que se vuelven a pedir salen del correo que los pedía. Uno ya enviado del que no quedaría ninguno se deja como fue (lo que manda es la revisión).
create or replace function public._conta_banco_pedir_soltar(p_company uuid, p_movimientos uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.conta_banco_peticion set estado = 'anulada'
   where company_id = p_company and estado = 'preparada' and movimientos && p_movimientos and movimientos <@ p_movimientos;
  update public.conta_banco_peticion q set movimientos = array(select m from unnest(q.movimientos) with ordinality u(m, i) where m <> all(p_movimientos) order by i)
   where q.company_id = p_company and q.estado <> 'anulada' and q.movimientos && p_movimientos and not q.movimientos <@ p_movimientos;
end $$;

-- Lo mismo que BAN4, con lo de PED1.
CREATE OR REPLACE FUNCTION public.conta_banco_est_procesar(p_company uuid, p_lineas jsonb, p_pedir jsonb DEFAULT NULL::jsonb, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_sale boolean := false;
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
  -- Los que se piden: un solo correo. PED1 · Sale ahora si se pide (p_pedir.enviar); si no, queda guardado y sin enviar, y se dice.
  select coalesce(array_agg((value ->> 'movimiento')::uuid), '{}') into v_pedir from jsonb_array_elements(p_lineas) where value ->> 'accion' = 'pedir';
  if cardinality(v_pedir) > 0 then
    if p_pedir is null or nullif(btrim(coalesce(p_pedir ->> 'para', '')), '') is null then
      raise exception 'Para pedir la factura falta el correo del autónomo (ponlo en su ficha o escríbelo en el correo).' using errcode = '22023';
    end if;
    -- PED1 · Un cargo está en un solo correo: el que se vuelve a pedir sale del que lo pedía antes.
    perform public._conta_banco_pedir_soltar(p_company, v_pedir);
    insert into public.conta_banco_peticion (account_id, company_id, para, asunto, cuerpo, movimientos, recordatorio, recordatorio_el, creada_por, creada_por_nombre, lineas, saludo, firma, cuenta_texto)
    values (v_account, p_company, btrim(p_pedir ->> 'para'), btrim(coalesce(p_pedir ->> 'asunto', '')), btrim(coalesce(p_pedir ->> 'cuerpo', '')), v_pedir,
      coalesce((p_pedir ->> 'recordatorio')::boolean, true),
      case when coalesce((p_pedir ->> 'recordatorio')::boolean, true) then (now() at time zone 'Europe/Madrid')::date + 7 end, auth.uid(), v_quien,
      case when jsonb_typeof(p_pedir -> 'lineas') = 'object' then p_pedir -> 'lineas' end, nullif(btrim(p_pedir ->> 'saludo'), ''), nullif(btrim(p_pedir ->> 'firma'), ''), nullif(btrim(p_pedir ->> 'cuenta'), ''))
    returning id into v_peticion;
    v_sale := coalesce((p_pedir ->> 'enviar')::boolean, false);
    if v_sale then perform public._conta_banco_pedir_mandar(v_peticion); end if;
    if coalesce((p_pedir ->> 'guardar_correo')::boolean, false) then
      update public.company set email = lower(btrim(p_pedir ->> 'para')) where id = p_company and account_id = v_account and nullif(btrim(coalesce(email, '')), '') is null;
    end if;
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
    -- PED1 · Al volver a pedir, Deshacer lo deja como estaba antes de pedirlo la primera vez.
    if v_accion = 'pedir' and v_antes.estado = 'pedida' then
      v_antes := case when v_antes.antes is not null then jsonb_populate_record(null::public.conta_banco_revision, v_antes.antes) end;
    end if;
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
        select sum(case when doc_kind = 'credit_note' then -abs(grand_total) else grand_total end) /* ABO1: un abono resta */ into v_suma from public.supplier_invoice where id = any(v_ids);
      else
        if (select count(*) from public.customer_invoice where id = any(v_ids) and company_id = p_company and status = 'emitida')
           -- BAN4: también las del libro que vinieron de Cegid.
           + (select count(*) from public.conta_estimacion_emitida where id = any(v_ids) and company_id = p_company and account_id = v_account) <> cardinality(v_ids) then
          raise exception 'El movimiento del %: alguna de esas facturas expedidas no es de esta empresa o no está emitida. No se ha procesado ninguno.', to_char(m.op_date, 'DD/MM/YYYY') using errcode = '22023';
        end if;
        select sum(t.total) into v_suma from (select total from public.customer_invoice where id = any(v_ids) and company_id = p_company
          union all select total from public.conta_estimacion_emitida where id = any(v_ids) and company_id = p_company) t;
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
      v_porque := case when v_sale then format('Factura pedida al cliente el %s.', to_char(now() at time zone 'Europe/Madrid', 'DD/MM'))
                       else 'Correo para pedir la factura guardado, sin enviar: el cliente no ha recibido nada.' end;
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
  if n ? 'pedida' then v_partes := v_partes || case when v_sale
    then format('%s en un correo que sale ahora para %s', case when (n ->> 'pedida')::int = 1 then '1 factura pedida' else format('%s facturas pedidas', n ->> 'pedida') end, btrim(p_pedir ->> 'para'))
    else format('%s sin pedir todavía: el correo para %s está guardado y NO se ha enviado', case when (n ->> 'pedida')::int = 1 then '1 factura' else format('%s facturas', n ->> 'pedida') end, btrim(p_pedir ->> 'para')) end; end if;

  return jsonb_build_object('lote', v_lote, 'procesados', v_total, 'cuantos', n, 'importes', imp, 'peticion', v_peticion, 'enviando', v_sale,
    'texto', format('Procesados %s %s: %s.', v_total, case when v_total = 1 then 'movimiento' else 'movimientos' end, array_to_string(v_partes, '; ')));
end $function$;

-- ── 3 · Lo que ve la pantalla ──
-- Qué falta para poder enviar y qué ha pasado con cada correo de una empresa.
create or replace function public.conta_banco_pedir_como(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_buzon public.conta_crm_canal_buzon;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  v_buzon := public._conta_banco_pedir_buzon(v_cuenta, auth.uid());
  return jsonb_build_object(
    'encendido', exists (select 1 from public.conta_banco_pedir_ajuste a where a.account_id = v_cuenta and a.encendido),
    'puedo_encender', public._conta_crm_es_admin(v_cuenta),
    'desde', v_buzon.correo,
    'del_despacho', coalesce((select jsonb_agg(x order by x) from public._conta_banco_pedir_propias(v_cuenta) x), '[]'::jsonb),
    'guardados', (select count(*) from public.conta_banco_peticion q where q.account_id = v_cuenta and q.estado = 'preparada'),
    'peticiones', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'para', q.para, 'movimientos', q.movimientos, 'creada_en', q.creada_en,
        'estado', case when q.mensaje_id is null then 'sin_enviar' when m.id is null or m.estado = 'fallido' then 'fallida' when m.estado in ('pendiente', 'enviando') then 'saliendo' else 'enviada' end,
        'enviada_en', m.enviado_at, 'fallo', case when q.mensaje_id is not null and (m.id is null or m.estado in ('fallido', 'pendiente')) then coalesce(m.error, case when m.id is null then 'El correo ya no está en Nexo.' end) end,
        'recordatorio_el', case when q.recordatorio and q.recordatorio_mensaje_id is null and q.mensaje_id is not null then (coalesce(m.enviado_at, q.creada_en) at time zone 'Europe/Madrid')::date + 7 end,
        'recordada_en', rm.enviado_at, 'recordatorio_fallo', coalesce(q.recordatorio_fallo, case when rm.estado = 'fallido' then rm.error end),
        'contesto_en', public._conta_banco_pedir_contesto(q.id),
        'respuesta', (select jsonb_build_object('estado', r.estado, 'texto', r.texto) from public.conta_banco_respuesta r where r.peticion_id = q.id order by r.cambiado_at desc limit 1))
        order by q.creada_en desc)
      from public.conta_banco_peticion q left join public.conta_crm_canal_mensaje m on m.id = q.mensaje_id left join public.conta_crm_canal_mensaje rm on rm.id = q.recordatorio_mensaje_id
     where q.company_id = p_company and q.account_id = v_cuenta and q.estado <> 'anulada'), '[]'::jsonb));
end $$;

-- Encender o apagar. Encender no manda nada: lo guardado antes sigue guardado.
create or replace function public.conta_banco_pedir_encender(p_company uuid, p_si boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public._conta_crm_es_admin(v_cuenta) then raise exception 'Lo enciende un administrador de Nexo.' using errcode = '42501'; end if;
  if p_si and not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = v_cuenta and b.estado = 'conectada' and b.compartido is true) then
    raise exception 'Conecta antes el correo del despacho a Nexo: sin él no puede salir nada.' using errcode = 'P0002';
  end if;
  insert into public.conta_banco_pedir_ajuste as a (account_id, encendido) values (v_cuenta, p_si)
  on conflict (account_id) do update set encendido = excluded.encendido, cambiado_por = auth.uid(), cambiado_at = clock_timestamp();
  return case when p_si then 'Encendido: las peticiones de facturas ya se pueden enviar. No ha salido ninguna de las guardadas.' else 'Apagado: no sale ninguna petición ni ningún recordatorio.' end;
end $$;

-- ── 4 · El recordatorio ──
-- Cuándo contestó el cliente después de pedírselo (lo último que entró en esa conversación).
create or replace function public._conta_banco_pedir_contesto(p_peticion uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(e.momento_at) from public.conta_banco_peticion q join public.conta_crm_canal_mensaje m on m.id = q.mensaje_id
    join public.conta_crm_canal_mensaje e on e.conversacion_id = m.conversacion_id and e.direccion = 'entrada' and e.momento_at > coalesce(m.enviado_at, m.momento_at)
   where q.id = p_peticion
$$;

-- Lo que sigue faltando de una petición: pedido todavía y sin ninguna factura recibida de ese importe por esas fechas.
create or replace function public._conta_banco_pedir_faltan(p_peticion uuid) returns table (movimiento uuid, linea text, orden bigint)
language sql stable security definer set search_path = public as $$
  select b.id, q.lineas ->> b.id::text, u.i
    from public.conta_banco_peticion q cross join unnest(q.movimientos) with ordinality u(m, i)
    join public.bank_movement b on b.id = u.m and b.company_id = q.company_id
    join public.conta_banco_revision v on v.movement_id = b.id and v.estado = 'pedida' and v.peticion_id = q.id
   where q.id = p_peticion and nullif(btrim(q.lineas ->> b.id::text), '') is not null
     and not exists (select 1 from public.supplier_invoice s where s.company_id = q.company_id and s.account_id = q.account_id and s.discarded_at is null and s.status not in ('anulada', 'descartada')
                       and abs(s.grand_total - abs(b.amount)) < 0.005 and s.invoice_date between b.op_date - 90 and b.op_date + 30 and s.created_at > q.creada_en)
$$;

create or replace function public.conta_banco_pedir_pasada(p_ahora timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare q record; v_buzon public.conta_crm_canal_buzon; v_lineas text[]; v_n integer; v_id uuid; v_total integer := 0; v_fallo text; v_local timestamp := p_ahora at time zone 'Europe/Madrid';
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el reloj.' using errcode = '42501'; end if;
  if extract(hour from v_local) not between 10 and 12 or public._conta_crm_habiles(v_local::date - 1, 1) <> v_local::date then return 0; end if;
  for q in select p.*, m.buzon_id, m.hilo, m.creado_por mandado_por from public.conta_banco_peticion p join public.conta_crm_canal_mensaje m on m.id = p.mensaje_id
             join public.conta_banco_pedir_ajuste a on a.account_id = p.account_id and a.encendido
            where p.estado = 'enviada' and p.recordatorio and p.recordatorio_mensaje_id is null and p.recordatorio_fallo is null
              and m.enviado_at is not null and m.estado <> 'fallido' and (m.enviado_at at time zone 'Europe/Madrid')::date + 7 <= v_local::date
            order by m.enviado_at limit 20 for update of p skip locked loop
    -- Si ha contestado, lo mira una persona. Con el correo desconectado no se gasta: sale cuando vuelva.
    continue when public._conta_banco_pedir_contesto(q.id) is not null;
    select b.* into v_buzon from public.conta_crm_canal_buzon b where b.id = q.buzon_id and b.estado = 'conectada' and b.correo is not null;
    continue when v_buzon.id is null;
    select array_agg('  · ' || f.linea order by f.orden) into v_lineas from public._conta_banco_pedir_faltan(q.id) f;
    v_n := coalesce(cardinality(v_lineas), 0);
    continue when v_n = 0;
    v_fallo := null; v_id := null;
    begin
      v_id := public._conta_banco_pedir_encolar(q.account_id, q.para,
        case when v_n = 1 then 'Te recordamos que nos falta 1 factura de tu banco' else format('Te recordamos que nos faltan %s facturas de tu banco', v_n) end,
        concat_ws(E'\n\n', coalesce(q.saludo, 'Hola:'), format('De %s seguimos sin tener factura de %s:', case when q.cuenta_texto is null then 'tu cuenta' else 'tu ' || q.cuenta_texto end, case when v_n = 1 then 'este cargo' else 'estos cargos' end),
          array_to_string(v_lineas, E'\n'), E'Responde a este correo con el PDF o una foto.\nSi alguno no es un gasto del negocio, dínoslo y lo apartamos.', E'Un saludo,' || coalesce(E'\n' || q.firma, '')),
        v_buzon, q.mandado_por, q.hilo);
    exception when others then get stacked diagnostics v_fallo = message_text; end;
    update public.conta_banco_peticion set recordatorio_mensaje_id = v_id, recordatorio_fallo = left(v_fallo, 300) where id = q.id;
    if v_id is not null then v_total := v_total + 1; end if;
  end loop;
  return v_total;
end $$;

-- ── 5 · Lo que contestan ── Solo el servidor (la función de borde conta-banco-respuestas).
create or replace function public._conta_banco_respuestas_hay(p_ahora timestamptz default now()) returns table (mensaje_id uuid, account_id uuid, company_id uuid, peticion_id uuid, buzon_id uuid, gmail_id text, de text, asunto text, momento_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct on (e.id) e.id, q.account_id, q.company_id, q.id, e.buzon_id, e.gmail_id, c.contacto, e.asunto, e.momento_at
    from public.conta_banco_peticion q
    join public.conta_crm_canal_mensaje m on m.id in (q.mensaje_id, q.recordatorio_mensaje_id) and m.enviado_at is not null and m.hilo is not null
    -- En el mismo hilo: otro correo del cliente con un PDF no es de esto.
    join public.conta_crm_canal_mensaje e on e.conversacion_id = m.conversacion_id and e.direccion = 'entrada' and e.adjuntos is true and e.gmail_id is not null
                                         and e.buzon_id = m.buzon_id and e.hilo = m.hilo and e.momento_at > m.enviado_at
    join public.conta_crm_canal_conversacion c on c.id = e.conversacion_id
    join public.conta_crm_canal_buzon b on b.id = e.buzon_id and b.estado = 'conectada'
    left join public.conta_banco_respuesta r on r.mensaje_id = e.id
   where q.mensaje_id is not null and q.estado <> 'anulada' and (r.mensaje_id is null or (r.estado <> 'hecho' and r.intentos < 5 and r.proximo_at <= p_ahora))
   order by e.id, m.enviado_at desc
$$;

-- Las mandadas a un correo del propio despacho: lo que contesten no lo apunta la lectura del CRM (para ella no hay contacto), así que se mira su hilo.
create or replace function public._conta_banco_hilos_propios(p_ahora timestamptz default now()) returns table (peticion_id uuid, account_id uuid, buzon_id uuid, hilo text, nuestros text[], enviados timestamptz[])
language sql stable security definer set search_path = public as $$
  select q.id, q.account_id, m.buzon_id, m.hilo, array_remove(array[m.proveedor_id, r.proveedor_id], null), array_remove(array[m.enviado_at, r.enviado_at], null)
    from public.conta_banco_peticion q join public.conta_crm_canal_mensaje m on m.id = q.mensaje_id and m.enviado_at is not null and m.hilo is not null
    join public.conta_crm_canal_buzon b on b.id = m.buzon_id and b.estado = 'conectada'
    left join public.conta_crm_canal_mensaje r on r.id = q.recordatorio_mensaje_id
   where q.estado = 'enviada' and m.enviado_at > p_ahora - interval '45 days' and (q.hilo_mirado_at is null or q.hilo_mirado_at < p_ahora - interval '14 minutes')
     and lower(btrim(q.para)) in (select public._conta_banco_pedir_propias(q.account_id))
     and exists (select 1 from public.conta_banco_revision v where v.peticion_id = q.id and v.estado = 'pedida')
   order by q.hilo_mirado_at nulls first limit 20
$$;

create or replace function public.conta_banco_hilos_tomar() returns setof jsonb
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select * from public._conta_banco_hilos_propios() loop
    update public.conta_banco_peticion set hilo_mirado_at = now() where id = x.peticion_id;
    return next to_jsonb(x);
  end loop;
end $$;

-- Una respuesta vista en uno de esos hilos se apunta como cualquier otra que entra: desde ahí, el mismo camino (y el recordatorio ya no sale).
create or replace function public.conta_banco_hilo_apuntar(p_peticion uuid, p jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare m record; v_id uuid; v_ts timestamptz := (p ->> 'ts')::timestamptz;
begin
  select x.* into m from public.conta_banco_peticion q join public.conta_crm_canal_mensaje x on x.id = q.mensaje_id where q.id = p_peticion;
  if m.id is null or nullif(p ->> 'id', '') is null or nullif(p ->> 'gmail_id', '') is null or v_ts is null then raise exception 'Falta algo de esa respuesta.' using errcode = '22023'; end if;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, proveedor_id, tipo, texto, asunto, buzon_id, hilo, nuestra, estado, momento_at, origen, gmail_id, adjuntos)
  values (m.account_id, m.conversacion_id, 'entrada', p ->> 'id', 'correo', left(p ->> 'texto', 2000), left(p ->> 'asunto', 500), m.buzon_id, m.hilo, m.nuestra, 'recibido', v_ts, 'correo', p ->> 'gmail_id', coalesce((p ->> 'adjuntos')::boolean, false))
  on conflict (proveedor_id) where proveedor_id is not null do nothing returning id into v_id;
  if v_id is null then return false; end if;
  update public.conta_crm_canal_conversacion set ultima_entrada_at = greatest(coalesce(ultima_entrada_at, v_ts), v_ts), estado = 'sin_contestar' where id = m.conversacion_id;
  return true;
end $$;

create or replace function public.conta_banco_respuestas_tomar(p_limite integer default 3) returns setof jsonb
language plpgsql security definer set search_path = public as $$
declare x record; v_hecho uuid;
begin
  for x in select * from public._conta_banco_respuestas_hay() h order by h.momento_at limit greatest(1, least(p_limite, 20)) loop
    -- Si otra vuelta la acaba de coger, no se coge dos veces.
    insert into public.conta_banco_respuesta as r (mensaje_id, account_id, company_id, peticion_id, proximo_at) values (x.mensaje_id, x.account_id, x.company_id, x.peticion_id, now() + interval '10 minutes')
    on conflict (mensaje_id) do update set estado = 'leyendo', intentos = r.intentos + 1, proximo_at = now() + interval '10 minutes' * (r.intentos + 1), cambiado_at = clock_timestamp()
      where r.estado <> 'hecho' and r.proximo_at <= now()
    returning r.mensaje_id into v_hecho;
    if v_hecho is not null then return next to_jsonb(x); end if;
    v_hecho := null;
  end loop;
end $$;

-- Un adjunto, a la puerta de las recibidas de esa empresa (como los de Drive). Lo que ya está no entra dos veces.
create or replace function public.conta_banco_respuesta_llegada(p_mensaje uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.conta_banco_respuesta; e record; v_ya record; v_id uuid;
begin
  select * into r from public.conta_banco_respuesta where mensaje_id = p_mensaje;
  if r.mensaje_id is null then raise exception 'Esa respuesta no está.' using errcode = 'P0002'; end if;
  if p ->> 'sha256' is null or coalesce(p ->> 'ruta', '') not like r.account_id::text || '/%' then raise exception 'Falta el fichero.' using errcode = '22023'; end if;
  select id, status into v_ya from public.document_inbox where account_id = r.account_id and sha256 = p ->> 'sha256' and status <> 'descartado' limit 1;
  if v_ya.id is not null then return jsonb_build_object('id', v_ya.id, 'ya_estaba', true, 'estado', v_ya.status); end if;
  select m.asunto, m.momento_at, m.nuestra, c.contacto into e from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = p_mensaje;
  insert into public.document_inbox (account_id, company_id, channel, status, email_id, email_to, email_from, email_subject, email_received_at, file_path, file_name, mime_type, size_bytes, sha256)
  values (r.account_id, r.company_id, 'correo', 'recibido', 'pedida:' || p_mensaje::text, e.nuestra, e.contacto, e.asunto, e.momento_at, p ->> 'ruta', p ->> 'nombre', p ->> 'tipo', nullif(p ->> 'bytes', '')::int, p ->> 'sha256')
  returning id into v_id;
  insert into public.document_activity (account_id, company_id, inbox_id, actor, action, text, detail)
  values (r.account_id, r.company_id, v_id, 'folvy', 'recibida', 'Ha llegado ' || coalesce(p ->> 'nombre', 'un documento') || ' contestando a «Pedir la factura».', jsonb_build_object('mensaje', p_mensaje, 'peticion', r.peticion_id));
  return jsonb_build_object('id', v_id, 'ya_estaba', false);
end $$;

create or replace function public.conta_banco_respuesta_apuntar(p_mensaje uuid, p_estado text, p_papeles jsonb, p_texto text) returns void
language sql security definer set search_path = public as $$
  update public.conta_banco_respuesta set estado = p_estado, papeles = coalesce(p_papeles, papeles), texto = left(p_texto, 500), cambiado_at = clock_timestamp() where mensaje_id = p_mensaje
$$;

create or replace function public._conta_banco_respuestas_despertar() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public._conta_banco_respuestas_hay()) or exists (select 1 from public._conta_banco_hilos_propios()) then perform public._conta_crm_canal_despertar('conta-banco-respuestas'); end if;
end $$;

-- ── 6 · Permisos y reloj ──
revoke all on function public._conta_banco_pedir_propias(uuid), public._conta_banco_hilos_propios(timestamptz), public.conta_banco_hilos_tomar(), public.conta_banco_hilo_apuntar(uuid, jsonb), public._conta_banco_pedir_buzon(uuid, uuid), public._conta_banco_pedir_encolar(uuid, text, text, text, public.conta_crm_canal_buzon, uuid, text), public._conta_banco_pedir_mandar(uuid),
  public._conta_banco_pedir_soltar(uuid, uuid[]), public._conta_banco_pedir_contesto(uuid), public._conta_banco_pedir_faltan(uuid), public.conta_banco_pedir_pasada(timestamptz), public._conta_banco_respuestas_hay(timestamptz),
  public.conta_banco_respuestas_tomar(integer), public.conta_banco_respuesta_llegada(uuid, jsonb), public.conta_banco_respuesta_apuntar(uuid, text, jsonb, text), public._conta_banco_respuestas_despertar() from public, anon, authenticated;
grant execute on function public.conta_banco_hilos_tomar(), public.conta_banco_hilo_apuntar(uuid, jsonb), public.conta_banco_pedir_pasada(timestamptz), public.conta_banco_respuestas_tomar(integer), public.conta_banco_respuesta_llegada(uuid, jsonb), public.conta_banco_respuesta_apuntar(uuid, text, jsonb, text) to service_role;
revoke all on function public.conta_banco_pedir_como(uuid), public.conta_banco_pedir_encender(uuid, boolean) from public, anon;
grant execute on function public.conta_banco_pedir_como(uuid), public.conta_banco_pedir_encender(uuid, boolean) to authenticated, service_role;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-banco-pedir-recordatorios') then perform cron.unschedule('conta-banco-pedir-recordatorios'); end if;
    perform cron.schedule('conta-banco-pedir-recordatorios', '*/10 8-12 * * 1-5', $cron$select public.conta_banco_pedir_pasada()$cron$);
    if exists (select 1 from cron.job where jobname = 'conta-banco-respuestas') then perform cron.unschedule('conta-banco-respuestas'); end if;
    perform cron.schedule('conta-banco-respuestas', '*/5 * * * *', $cron$select public._conta_banco_respuestas_despertar()$cron$);
  end if;
end $$;
