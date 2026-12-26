-- supabase/migrations/20261226T1700_150p72_precio_de_un_mes.sql
-- cambia: public.conta_linea_al_mes · prueba: supabase/staging/sql/20261226_150p72_precio_de_un_mes_prueba.sql
-- cambia: public._conta_cuota_candado · prueba: supabase/staging/sql/20261226_150p72_precio_de_un_mes_prueba.sql
-- cambia: public.conta_consulta_asignacion · prueba: supabase/staging/sql/20261226_150p72_precio_de_un_mes_prueba.sql
--
-- Sumied (Julio, 26/12) · En la ficha del cliente: cambiar lo que se le cobra un solo mes, hacerle un descuento unos meses, o
-- cambiar desde un mes el importe de una cuota que vino de GoCardless con su precio puesto.
--
--   · conta_linea_precio_mes (nueva, vacía): el precio de una cuota en unos meses. No se parte la cuota: su suscripción de
--     GoCardless es única por empresa y el cobro busca por ella a quien paga. Dos precios no se pisan. Lo que se quita no se
--     borra: queda con quién y cuándo.
--   · conta_linea_precio_guardar y conta_linea_precio_quitar: ensayan antes de guardar. Solo desde el mes en curso, y nunca en
--     un mes con la nota ya numerada o en curso. La nota solo preparada de esos meses se rehace al preparar el cobro.
--   · conta_linea_al_mes, conta_consulta_asignacion y el candado de las cuotas aprobadas lo tienen en cuenta. Con la tabla
--     vacía, las tres devuelven lo mismo que antes.
--
-- No cobra nada ni cambia nada en GoCardless. Nada en el camino del pedido. Regla 9: todo filtra por account_id.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1700_150p72_precio_de_un_mes.down.sql

create table if not exists public.conta_linea_precio_mes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  linea_id uuid not null references public.conta_linea(id) on delete cascade,
  desde date not null check (extract(day from desde) = 1),
  hasta date check (extract(day from hasta) = 1 and hasta >= desde),
  importe numeric(14,2) not null check (importe >= 0),
  motivo text not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_name text,
  quitado_at timestamptz,
  quitado_por_name text
);
create index if not exists conta_linea_precio_mes_linea on public.conta_linea_precio_mes (linea_id) where quitado_at is null;
create index if not exists conta_linea_precio_mes_empresa on public.conta_linea_precio_mes (company_id);
create index if not exists conta_linea_precio_mes_cuenta on public.conta_linea_precio_mes (account_id);
create index if not exists conta_linea_precio_mes_cliente on public.conta_linea_precio_mes (party_id);
comment on table public.conta_linea_precio_mes is
  'Sumied (26/12): el precio de una cuota en unos meses («hasta» nulo: en adelante). Manda sobre el de la cuota y el de la tarifa. Solo se escribe por conta_linea_precio_guardar y conta_linea_precio_quitar.';
alter table public.conta_linea_precio_mes enable row level security;
revoke all on public.conta_linea_precio_mes from public, anon, authenticated;
grant select on public.conta_linea_precio_mes to authenticated;
grant all on public.conta_linea_precio_mes to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_linea_precio_mes' and policyname = 'conta_linea_precio_mes_leer') then
    create policy conta_linea_precio_mes_leer on public.conta_linea_precio_mes for select to authenticated using (public.belongs_to_account(account_id));
  end if;
  -- El mismo límite por apartado y empresa que la cuota de la que cuelga.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_linea_precio_mes' and policyname = 'acc_limite') then
    create policy acc_limite on public.conta_linea_precio_mes as restrictive for all to authenticated
      using ((select public._acc_libre()) or ((select public._acc_lee_tabla('conta_linea')) and ((select public._acc_todas()) or (select public._acc_empresas()) @> array[company_id])));
  end if;
end $$;

select public._respaldar_funcion('public._conta_cuota_candado()', '20261226T1700_150p72_precio_de_un_mes');
CREATE OR REPLACE FUNCTION public._conta_cuota_candado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_o jsonb; v_n jsonb; v_t text := tg_table_name; v_cuenta uuid; v_company uuid; v_parties uuid[]; v_linea uuid; v_a public.conta_cuota_aprobacion;
  v_uid uuid := auth.uid(); v_motivo text; v_origen text; v_quien text; v_toca boolean; v_ini date; v_fin date; v_x jsonb; v_comprobado boolean := false;
  v_fuera text[] := array['updated_at', 'updated_by_name', 'created_at', 'created_by_name', 'created_by', 'tax_id_checked_at', 'tax_id_verified_at'];
begin
  if tg_op <> 'INSERT' then v_o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_n := to_jsonb(new); end if;
  -- Solo lo que mueve el precio o el concepto.
  if v_t = 'conta_gestoria_ajustes' then
    -- Un INSERT … ON CONFLICT DO UPDATE dispara el BEFORE INSERT aunque acabe en UPDATE (el cambio lo mira el BEFORE UPDATE). Un INSERT
    -- solo cambia lo fiscal si trae algo distinto de lo que vale sin fila (_conta_cobro_ajustes: precios con IVA, 21 %, 0 %).
    if tg_op = 'INSERT' and coalesce((v_n->>'precios_con_iva')::boolean, true) and coalesce((v_n->>'iva_pct')::numeric, 21) = 21
       and coalesce((v_n->>'retencion_pct')::numeric, 0) = 0 then return new; end if;
    if tg_op = 'UPDATE' and (v_o->'precios_con_iva', v_o->'iva_pct', v_o->'retencion_pct') is not distinct from (v_n->'precios_con_iva', v_n->'iva_pct', v_n->'retencion_pct') then return new; end if;
  elsif v_t = 'customer_fiscal' then
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and v_o->'withholding_rate_id' is not distinct from v_n->'withholding_rate_id') then return new; end if;
  elsif tg_op = 'UPDATE' and (v_o - v_fuera) = (v_n - v_fuera) then
    return new;
  end if;
  -- Crear un servicio, un nivel o un paquete no cambia lo que ya se cobra.
  if tg_op = 'INSERT' and v_t in ('conta_servicio', 'conta_servicio_nivel', 'conta_paquete') then return new; end if;
  v_x := coalesce(v_n, v_o);
  v_cuenta := (v_x->>'account_id')::uuid;
  v_company := nullif(v_x->>'company_id', '')::uuid;
  v_parties := array_remove(array[nullif(v_o->>'party_id', '')::uuid, nullif(v_n->>'party_id', '')::uuid], null);
  if v_t in ('conta_linea', 'conta_cliente_paquete') then v_linea := (v_x->>'id')::uuid; end if;
  if v_t = 'conta_linea_precio_mes' then v_linea := (v_x->>'linea_id')::uuid; end if;
  if v_t = 'conta_precio_tramo' then
    select p.company_id, p.party_id into v_company, v_linea from public.conta_precio p where p.id = (v_x->>'precio_id')::uuid;
    v_parties := array_remove(array[v_linea], null); v_linea := null;
  elsif v_t = 'conta_paquete_linea' then
    select p.company_id into v_company from public.conta_paquete p where p.id = (v_x->>'paquete_id')::uuid;
  elsif v_t = 'customer_fiscal' then
    v_company := null;
  end if;
  for v_a in select * from public.conta_cuota_aprobacion a
              where a.account_id = v_cuenta and (v_company is null or a.company_id = v_company) and a.estado = 'vigente' and a.mes >= public._conta_cuota_mes_hoy()
  loop
    v_ini := to_date(v_a.mes || '-01', 'YYYY-MM-DD'); v_fin := (v_ini + interval '1 month - 1 day')::date;
    -- ¿Le toca a esta aprobación? Lo de un cliente, si ese cliente está aprobado; lo general, siempre.
    v_toca := cardinality(v_parties) = 0
           or exists (select 1 from jsonb_array_elements(v_a.clientes) c where (c->>'party_id')::uuid = any (v_parties));
    -- Las cuotas y los paquetes de un cliente, si cuentan ese mes; tarifas y precios, si valen ese mes.
    if v_toca and v_t in ('conta_linea', 'conta_cliente_paquete') then
      v_toca := (v_o is not null and public._conta_cuota_viva((v_o->>'desde')::date, (v_o->>'hasta')::date, (v_o->>'baja_el')::date, v_a.mes))
             or (v_n is not null and public._conta_cuota_viva((v_n->>'desde')::date, (v_n->>'hasta')::date, (v_n->>'baja_el')::date, v_a.mes));
    elsif v_toca and v_t in ('conta_tarifa', 'conta_precio', 'conta_linea_precio_mes') then
      v_toca := (v_o is not null and (v_o->>'desde')::date <= v_fin and ((v_o->>'hasta') is null or (v_o->>'hasta')::date >= v_ini))
             or (v_n is not null and (v_n->>'desde')::date <= v_fin and ((v_n->>'hasta') is null or (v_n->>'hasta')::date >= v_ini));
    end if;
    continue when not v_toca;
    if not v_comprobado then
      v_comprobado := true;
      if v_uid is not null then
        if not public._conta_cuota_es_aprobador_de(v_a.company_id, v_uid) then
          raise exception 'Cuota aprobada: solo la cambia quien tiene permiso para aprobar cuotas (cobro de %).', public._conta_cobro_mes_texto(v_a.mes) using errcode = '42501';
        end if;
        v_origen := 'persona'; v_quien := public.conta_nombre_actor();
      else
        v_motivo := nullif(current_setting('conta.cuota_tanda', true), '');
        if v_motivo is null and tg_op <> 'INSERT' then
          raise exception 'Cuota aprobada (cobro de %): el servidor no la cambia sin motivo; queda para revisar.', public._conta_cobro_mes_texto(v_a.mes) using errcode = '42501';
        end if;
        v_origen := case when v_motivo is null then 'servidor' else 'tanda' end;
        v_quien := coalesce(v_x->>'updated_by_name', v_x->>'created_by_name', 'Sumied');
      end if;
    end if;
    insert into public.conta_cuota_cambio_tras_aprobar (account_id, company_id, mes, aprobacion_id, tabla, linea_id, party_id, origen, motivo, antes, despues, quien, quien_name)
    select v_a.account_id, v_a.company_id, v_a.mes, v_a.id, v_t, v_linea, p, v_origen, v_motivo, v_o, v_n, v_uid, v_quien
      from unnest(case when cardinality(v_parties) = 0 then array[null::uuid] else array(select distinct x from unnest(v_parties) x) end) p;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;

drop trigger if exists conta_linea_precio_mes_candado on public.conta_linea_precio_mes;
create trigger conta_linea_precio_mes_candado before insert or delete or update on public.conta_linea_precio_mes
  for each row execute function public._conta_cuota_candado();

select public._respaldar_funcion('public.conta_linea_al_mes(uuid, date)', '20261226T1700_150p72_precio_de_un_mes');
CREATE OR REPLACE FUNCTION public.conta_linea_al_mes(p_linea uuid, p_mes date)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l public.conta_linea; t public.conta_tarifa; v_mes date := date_trunc('month', p_mes)::date; v_su_mes boolean; v_puesto numeric;
begin
  select * into l from public.conta_linea where id = p_linea;
  if l.id is null then return null; end if;
  -- Una persona con sesión solo ve las líneas de sus cuentas; el servidor y la base, todas.
  if auth.uid() is not null and not public.belongs_to_account(l.account_id) then return null; end if;
  -- Fuera de sus meses, la línea no cuenta.
  if l.desde > v_mes or (l.hasta is not null and l.hasta < v_mes) then return 0; end if;
  -- 26/12 · El precio puesto para ese mes (uno solo, un descuento o desde un mes) manda sobre el suyo y sobre la tarifa.
  select m.importe into v_puesto from public.conta_linea_precio_mes m
   where m.linea_id = l.id and m.quitado_at is null and m.desde <= v_mes and (m.hasta is null or m.hasta >= v_mes) order by m.desde desc limit 1;
  if found then return v_puesto; end if;
  -- nº 89 · Una anual va entera en el mes del año de su «desde» y no cuenta en los demás.
  v_su_mes := extract(month from l.desde) = extract(month from v_mes);
  if l.importe_propio is not null then
    return case l.periodo when 'anio' then case when v_su_mes then l.importe_propio else 0 end when 'unidad' then null else l.importe_propio end;
  end if;
  select * into t from public.conta_tarifa x
   where x.company_id = l.company_id and x.servicio_id = l.servicio_id and x.party_id = l.party_id
     and x.desde <= v_mes and (x.hasta is null or x.hasta >= v_mes)
   order by x.desde desc limit 1;
  if t.id is null then
    select * into t from public.conta_tarifa x
     where x.company_id = l.company_id and x.servicio_id = l.servicio_id and x.party_id is null
       and x.desde <= v_mes and (x.hasta is null or x.hasta >= v_mes)
     order by x.desde desc limit 1;
  end if;
  if t.id is null then return null; end if;   -- sin tarifa: no se inventa un precio
  return case t.periodo when 'anio' then case when v_su_mes then t.importe else 0 end when 'unidad' then null else t.importe end;
end $function$;

create or replace view public.conta_consulta_asignacion with (security_invoker = true) as
 SELECT l.account_id AS cuenta_id,
    l.company_id AS empresa_id,
    l.party_id AS cliente_id,
    'linea:'::text || l.id AS id,
    l.tipo,
    l.servicio_id,
    l.nivel_id,
    NULL::uuid AS paquete_id,
    l.detalle,
    l.empleado_nombre,
    l.importe_propio,
    l.periodo,
    l.desde,
    l.hasta,
    l.alta_el,
    l.baja_el,
    l.origen,
    l.suscripcion_gc_id,
    ( SELECT jsonb_agg(jsonb_build_object('id', m.id, 'desde', m.desde, 'hasta', m.hasta, 'importe', m.importe, 'motivo', m.motivo, 'por', m.created_by_name) ORDER BY m.desde)
           FROM conta_linea_precio_mes m
          WHERE m.linea_id = l.id AND m.quitado_at IS NULL) AS precios_mes
   FROM conta_linea l
UNION ALL
 SELECT c.account_id AS cuenta_id,
    c.company_id AS empresa_id,
    c.party_id AS cliente_id,
    'paquete:'::text || c.id AS id,
    'cuota'::text AS tipo,
    NULL::uuid AS servicio_id,
    NULL::uuid AS nivel_id,
    c.paquete_id,
    NULL::text AS detalle,
    NULL::text AS empleado_nombre,
    NULL::numeric AS importe_propio,
    'mes'::text AS periodo,
    c.desde,
    c.hasta,
    c.alta_el,
    c.baja_el,
    'manual'::text AS origen,
    NULL::text AS suscripcion_gc_id,
    NULL::jsonb AS precios_mes
   FROM conta_cliente_paquete c;

-- Lo que vale la cuota un mes sin mirar los precios puestos por meses: el suyo o el de la tarifa. Null: no es un importe fijo al mes.
create or replace function public._conta_linea_precio_base(l public.conta_linea, p_mes date)
returns numeric language sql stable security definer set search_path = public as $$
  select case when l.importe_propio is not null then case when l.periodo = 'mes' then l.importe_propio end
    else (select case when p.forma = 'fijo' and p.periodo = 'mes' then p.importe end from public.conta_consulta_tarifa_precio p
           where p.cuenta_id = l.account_id and p.empresa_id = l.company_id and p.servicio_id = l.servicio_id and p.nivel_id is not distinct from l.nivel_id
             and p.paquete_id is null and (p.cliente_id is null or p.cliente_id = l.party_id) and p.desde <= p_mes and (p.hasta is null or p.hasta >= p_mes)
           order by (p.cliente_id is not null) desc, p.desde desc limit 1) end
$$;
revoke all on function public._conta_linea_precio_base(public.conta_linea, date) from public, anon, authenticated;

-- Las dos comprobaciones de guardar y quitar: los meses no tienen nota emitida, y su nota solo preparada se rehace.
create or replace function public._conta_linea_precio_notas(l public.conta_linea, p_desde date, p_hasta date, p_borrar boolean)
returns int language plpgsql security definer set search_path = public as $$
declare v_mes text; v_n int := 0;
begin
  select r.mes into v_mes from public.conta_recibo r
   where r.company_id = l.company_id and r.party_id = l.party_id and r.mes >= to_char(p_desde, 'YYYY-MM') and (p_hasta is null or r.mes <= to_char(p_hasta, 'YYYY-MM'))
     and ((r.numero is not null and r.estado <> 'cancelado') or r.estado not in ('preparado', 'cancelado', 'retrocedido')) order by r.mes limit 1;
  if v_mes is not null then
    raise exception 'La nota de % ya está emitida o en curso: ese mes ya no se cambia. Elige un mes posterior.', public._conta_cobro_mes_texto(v_mes) using errcode = 'P0001';
  end if;
  if p_borrar then
    delete from public.conta_recibo r where r.company_id = l.company_id and r.party_id = l.party_id and r.numero is null and r.estado = 'preparado'
       and r.mes >= to_char(p_desde, 'YYYY-MM') and (p_hasta is null or r.mes <= to_char(p_hasta, 'YYYY-MM'));
    get diagnostics v_n = row_count;
  end if;
  return v_n;
end $$;
revoke all on function public._conta_linea_precio_notas(public.conta_linea, date, date, boolean) from public, anon, authenticated;

-- Hace sitio: lo que ya había puesto en esos meses se quita, y si asomaba por delante o por detrás, ese trozo se queda.
create or replace function public._conta_linea_precio_hueco(p_linea uuid, p_desde date, p_hasta date, p_quien text)
returns int language plpgsql security definer set search_path = public as $$
declare m public.conta_linea_precio_mes; v_n int := 0;
begin
  for m in select * from public.conta_linea_precio_mes x where x.linea_id = p_linea and x.quitado_at is null
             and (p_hasta is null or x.desde <= p_hasta) and (x.hasta is null or x.hasta >= p_desde) for update loop
    update public.conta_linea_precio_mes set quitado_at = now(), quitado_por_name = p_quien where id = m.id;
    if m.desde < p_desde then
      insert into public.conta_linea_precio_mes (account_id, company_id, party_id, linea_id, desde, hasta, importe, motivo, created_by, created_by_name, created_at)
      values (m.account_id, m.company_id, m.party_id, m.linea_id, m.desde, (p_desde - interval '1 month')::date, m.importe, m.motivo, m.created_by, m.created_by_name, m.created_at);
    end if;
    if p_hasta is not null and (m.hasta is null or m.hasta > p_hasta) then
      insert into public.conta_linea_precio_mes (account_id, company_id, party_id, linea_id, desde, hasta, importe, motivo, created_by, created_by_name, created_at)
      values (m.account_id, m.company_id, m.party_id, m.linea_id, (p_hasta + interval '1 month')::date, m.hasta, m.importe, m.motivo, m.created_by, m.created_by_name, m.created_at);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_linea_precio_hueco(uuid, date, date, text) from public, anon, authenticated;

create or replace function public._conta_linea_precio_meses(p_desde date, p_hasta date)
returns text language sql immutable set search_path = public as $$
  select case when p_hasta = p_desde then public._conta_cobro_mes_texto(to_char(p_desde, 'YYYY-MM'))
              when p_hasta is null then 'desde ' || public._conta_cobro_mes_texto(to_char(p_desde, 'YYYY-MM')) || ' en adelante'
              else 'de ' || public._conta_cobro_mes_texto(to_char(p_desde, 'YYYY-MM')) || ' a ' || public._conta_cobro_mes_texto(to_char(p_hasta, 'YYYY-MM')) end
$$;
revoke all on function public._conta_linea_precio_meses(date, date) from public, anon, authenticated;

create or replace function public.conta_linea_precio_guardar(p_company uuid, p_linea uuid, p_desde date, p_hasta date, p_importe numeric,
  p_motivo text, p_ensayo boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); l public.conta_linea; v_desde date := public._conta_tarifa_mes(p_desde);
        v_hasta date := public._conta_tarifa_mes(p_hasta); v_importe numeric := round(p_importe, 2); v_base numeric; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
        v_quien text := coalesce(public.conta_nombre_actor(), 'Sumied'); v_id uuid; v_pisa int; v_notas int; v_frase text; v_cliente text; v_m date;
begin
  if v_desde is null then raise exception 'Di desde qué mes vale el precio.' using errcode = '22023'; end if;
  if to_char(v_desde, 'YYYY-MM') < public._conta_cuota_mes_hoy() then raise exception 'Un mes pasado ya no se cambia.' using errcode = '22023'; end if;
  if v_hasta < v_desde then raise exception 'El último mes no puede ser anterior al primero.' using errcode = '22023'; end if;
  if v_hasta > v_desde + interval '35 months' then raise exception 'Como mucho, tres años. Si es para siempre, elige «en adelante».' using errcode = '22023'; end if;
  if v_importe is null or v_importe < 0 then raise exception 'El importe tiene que ser cero o más.' using errcode = '22023'; end if;
  if v_motivo is null then raise exception 'Escribe el motivo: queda apuntado con el precio.' using errcode = '22023'; end if;
  -- Nadie prepara ni numera el cobro de esos meses mientras se guarda.
  if not p_ensayo then
    for v_m in select generate_series(v_desde, least(coalesce(v_hasta, v_desde + interval '12 months'), v_desde + interval '12 months'), interval '1 month')::date loop
      perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || to_char(v_m, 'YYYY-MM'), 0));
    end loop;
  end if;
  select * into l from public.conta_linea where id = p_linea and account_id = v_cuenta and company_id = p_company for update;
  if l.id is null then raise exception 'Esa cuota no es de esta empresa.' using errcode = 'P0002'; end if;
  if l.tipo <> 'cuota' then raise exception 'Eso es un trabajo suelto, no una cuota: se cambia donde se apuntó.' using errcode = 'P0001'; end if;
  if v_desde < date_trunc('month', l.desde)::date then raise exception 'Esa cuota empieza en %: elige ese mes o uno posterior.', public._conta_cobro_mes_texto(to_char(l.desde, 'YYYY-MM')) using errcode = 'P0001'; end if;
  if l.hasta is not null and coalesce(v_hasta, 'infinity'::date) > l.hasta and v_desde > l.hasta then raise exception 'Esa cuota acaba en %.', public._conta_cobro_mes_texto(to_char(l.hasta, 'YYYY-MM')) using errcode = 'P0001'; end if;
  if l.empleado_nombre is not null and l.importe_propio is null then raise exception 'Va por trabajador: cambia el precio por trabajador de este cliente.' using errcode = 'P0001'; end if;
  if l.empleado_nombre is null and l.importe_propio is not null and exists (select 1 from public.conta_servicio s where s.id = l.servicio_id and s.forma = 'por_empleado') then
    raise exception 'Ese servicio va por trabajador y esta cuota no dice de quién es: ponle el trabajador desde «Añadir o quitar un servicio».' using errcode = 'P0001';
  end if;
  v_base := public._conta_linea_precio_base(l, v_desde);
  if v_base is null then raise exception 'Esa cuota no tiene un importe fijo al mes (es anual, por trabajador, por tramos o aún no tiene precio).' using errcode = 'P0001'; end if;
  if exists (select 1 from public.conta_linea_precio_mes x where x.linea_id = l.id and x.quitado_at is null and x.desde = v_desde and x.hasta is not distinct from v_hasta and x.importe = v_importe) then
    raise exception 'Ya tiene ese precio puesto para esos meses.' using errcode = 'P0001';
  end if;
  v_notas := public._conta_linea_precio_notas(l, v_desde, v_hasta, not p_ensayo);
  select count(*) into v_pisa from public.conta_linea_precio_mes x where x.linea_id = l.id and x.quitado_at is null
     and (v_hasta is null or x.desde <= v_hasta) and (x.hasta is null or x.hasta >= v_desde);
  select name into v_cliente from public.party where id = l.party_id and account_id = v_cuenta;
  v_frase := format('%s para %s, %s: %s en vez de %s al mes.', public._conta_tarifa_nombre(l.servicio_id, l.nivel_id, null), coalesce(v_cliente, 'este cliente'),
      public._conta_linea_precio_meses(v_desde, v_hasta), public._conta_gestoria_euros(v_importe), public._conta_gestoria_euros(v_base))
    || case when v_hasta is not null and (l.hasta is null or l.hasta > v_hasta)
            then format(' Después vuelve a %s.', public._conta_gestoria_euros(coalesce(public._conta_linea_precio_base(l, (v_hasta + interval '1 month')::date), v_base))) else '' end
    || case when v_pisa > 0 then ' Sustituye lo que ya había puesto en esos meses.' else '' end;
  if p_ensayo then return jsonb_build_object('ensayo', true, 'frase', 'Se guardará ' || v_frase); end if;
  perform public._conta_linea_precio_hueco(l.id, v_desde, v_hasta, v_quien);
  insert into public.conta_linea_precio_mes (account_id, company_id, party_id, linea_id, desde, hasta, importe, motivo, created_by_name)
  values (v_cuenta, p_company, l.party_id, l.id, v_desde, v_hasta, v_importe, left(v_motivo, 200), v_quien) returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', 'Guardado ' || v_frase || case when v_notas > 0 then ' Su nota estaba preparada: vuelve a preparar el cobro.' else '' end);
end $$;

create or replace function public.conta_linea_precio_quitar(p_company uuid, p_id uuid, p_ensayo boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); m public.conta_linea_precio_mes; l public.conta_linea; v_desde date; v_m date;
        v_quien text := coalesce(public.conta_nombre_actor(), 'Sumied'); v_frase text; v_notas int; v_base numeric;
begin
  select * into m from public.conta_linea_precio_mes where id = p_id and account_id = v_cuenta and company_id = p_company and quitado_at is null for update;
  if m.id is null then raise exception 'Ese precio ya no está puesto.' using errcode = 'P0002'; end if;
  select * into l from public.conta_linea where id = m.linea_id and account_id = v_cuenta;
  -- Lo ya pasado se queda como se cobró: se quita desde el mes en curso.
  v_desde := greatest(m.desde, to_date(public._conta_cuota_mes_hoy() || '-01', 'YYYY-MM-DD'));
  if m.hasta < v_desde then raise exception 'Ese precio es de un mes pasado: ya no se cambia.' using errcode = 'P0001'; end if;
  if not p_ensayo then
    for v_m in select generate_series(v_desde, least(coalesce(m.hasta, v_desde + interval '12 months'), v_desde + interval '12 months'), interval '1 month')::date loop
      perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || to_char(v_m, 'YYYY-MM'), 0));
    end loop;
  end if;
  v_notas := public._conta_linea_precio_notas(l, v_desde, m.hasta, not p_ensayo);
  v_base := public._conta_linea_precio_base(l, v_desde);
  v_frase := format('%s, %s: vuelve a %s al mes.', public._conta_tarifa_nombre(l.servicio_id, l.nivel_id, null), public._conta_linea_precio_meses(v_desde, m.hasta),
                    coalesce(public._conta_gestoria_euros(v_base), 'su precio de siempre'));
  if p_ensayo then return jsonb_build_object('ensayo', true, 'frase', 'Se quitará el precio de ' || v_frase); end if;
  perform public._conta_linea_precio_hueco(l.id, v_desde, m.hasta, v_quien);
  return jsonb_build_object('frase', 'Quitado el precio de ' || v_frase || case when v_notas > 0 then ' Su nota estaba preparada: vuelve a preparar el cobro.' else '' end);
end $$;

revoke all on function public.conta_linea_precio_guardar(uuid, uuid, date, date, numeric, text, boolean) from public, anon;
revoke all on function public.conta_linea_precio_quitar(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_linea_precio_guardar(uuid, uuid, date, date, numeric, text, boolean) to authenticated, service_role;
grant execute on function public.conta_linea_precio_quitar(uuid, uuid, boolean) to authenticated, service_role;
