-- supabase/migrations/20261230T2345_sthssp_cmp1_comprobar.sql
--
-- CMP1 · COMPROBAR LO QUE DICE LA CARTA (Julio, 30/12: «crees todos los procesos… que no envies nada a nadie»; tareas, solo en Sumied).
--   1. conta_cyn_comprobacion: lo que corrige una persona sobre lo leído en el documento (modelo, periodos, importes, NIF embargado…). La
--      lectura automática no se toca: manda lo corregido.
--   2. conta_cyn_comprobar(notificación): lo que hace falta para comprobarla, sin calcular nada. Una liquidación, con lo presentado y sus
--      casillas; un embargo a un proveedor, con lo que se le debe hoy; uno de sueldo, con su última nómina y el salario mínimo del año.
--   3. conta_cyn_aplazamientos(cuenta): las cuotas aplazadas de cada cliente, con el último saldo del banco y si se ve su cargo.
-- PROPUESTAS: no para ningún pago, no toca nóminas, libros ni modelos, y no avisa a nadie. Las cuentas las hace la pantalla
-- (src/modules/conta/notificaciones/comprobar/modelo.ts). Todo con los permisos de quien mira: lo que esa persona no ve, no sale (tampoco una nómina).
-- Va DESPUÉS de la lectura completa (conta_cyn_lectura y _conta_cyn_empresa). Solo añade. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2345_sthssp_cmp1_comprobar.down.sql

do $$ begin
  if to_regclass('public.conta_cyn_lectura') is null or to_regprocedure('public._conta_cyn_empresa(uuid,uuid)') is null then
    raise exception 'CMP1: falta delante la lectura completa de las notificaciones (conta_cyn_lectura y _conta_cyn_empresa).';
  end if;
end $$;

-- ── 1 · Lo corregido ─────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cyn_comprobacion (
  notificacion_id  uuid primary key references public.conta_cyn_notificacion(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  datos            jsonb not null check (jsonb_typeof(datos) = 'object' and length(datos::text) <= 20000),
  hecho_por        uuid not null,
  hecho_at         timestamptz not null default now()
);
comment on table public.conta_cyn_comprobacion is
  'CMP1 · Lo que una persona ha corregido o completado de la carta para comprobarla: clase, modelo, ejercicio, periodos, importes, nif, deudor, importe, liquido y pagas. Manda sobre conta_cyn_lectura.';
create index if not exists conta_cyn_comprobacion_cuenta_idx on public.conta_cyn_comprobacion (account_id);
alter table public.conta_cyn_comprobacion enable row level security;
drop policy if exists conta_cyn_comprobacion_ver on public.conta_cyn_comprobacion;
create policy conta_cyn_comprobacion_ver on public.conta_cyn_comprobacion for select to authenticated using ((select public.belongs_to_account(account_id)));
revoke all on public.conta_cyn_comprobacion from anon, authenticated;
grant select on public.conta_cyn_comprobacion to authenticated;
grant all on public.conta_cyn_comprobacion to service_role;

create or replace function public.conta_cyn_comprobar_guardar(p_notificacion uuid, p_datos jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  if auth.uid() is null then raise exception 'Esto lo corrige una persona.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.conta_cyn_notificacion where id = p_notificacion;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then
    raise exception 'No existe esa notificación o no es de tu despacho.' using errcode = 'P0002';
  end if;
  if p_datos is null then
    delete from public.conta_cyn_comprobacion where notificacion_id = p_notificacion;
    return 'Vuelve a valer lo leído en el documento.';
  end if;
  if jsonb_typeof(p_datos) <> 'object' then raise exception 'Los datos no se entienden.' using errcode = '22023'; end if;
  insert into public.conta_cyn_comprobacion (notificacion_id, account_id, datos, hecho_por) values (p_notificacion, v_cuenta, p_datos, auth.uid())
    on conflict (notificacion_id) do update set datos = excluded.datos, hecho_por = excluded.hecho_por, hecho_at = now();
  return 'Guardado. La comprobación usa ya estos datos.';
end $$;

-- La lectura automática y la empresa del cliente, para quien ve la notificación (la sesión no las lee directamente).
create or replace function public._conta_cyn_comprobar_lectura(p_notificacion uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('lectura', case when l.notificacion_id is not null then jsonb_build_object('estado', l.estado, 'datos', l.datos) end,
                            'empresa', public._conta_cyn_empresa(n.account_id, n.party_id))
    from public.conta_cyn_notificacion n left join public.conta_cyn_lectura l on l.notificacion_id = n.id
   where n.id = p_notificacion and public.belongs_to_account(n.account_id)
$$;

-- El trabajador de una empresa por su NIF, con su última nómina. El DNI y las nóminas no los lee la sesión directamente: aquí se piden los MISMOS
-- permisos que en su ficha de Laboral (_lab_ficha_puede) y en Nóminas (_nom_puede). Sin permiso contesta lo mismo que si no existe.
create or replace function public._conta_cyn_comprobar_trabajador(p_empresa uuid, p_nif text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e record; v_nom jsonb;
begin
  select x.id, x.name, x.end_date, x.account_id into e from public.employees x
   where x.company_id = p_empresa and public.conta_nif_normal(x.dni) = public.conta_nif_normal(p_nif)
     and coalesce(public.current_user_ve_persona(x.id, x.account_id), false) and coalesce(public.current_user_ve_laboral(x.account_id), false)
   order by x.active desc nulls last, x.start_date desc nulls last limit 1;
  if e.id is null then return null; end if;
  -- La calculada en Sumied o la de Cegid, la más nueva. Un mes con varios recibos, sumados; sin finiquitos.
  select to_jsonb(m) into v_nom from (
    select q.anio::int, q.mes::int, 'sumied' origen, sum(r.liquido) liquido, bool_or(r.provisional or q.estado = 'borrador') provisional
      from public.nom_recibo r join public.nom_mes q on q.id = r.mes_id
     where r.employee_id = e.id and r.company_id = p_empresa and r.calculado and public._nom_puede(e.account_id, p_empresa, 1) group by q.anio, q.mes
    union all
    select (g ->> 'anio')::int, (g ->> 'mes')::int, 'cegid', sum((g ->> 'liquido')::numeric), false
      from jsonb_array_elements(public.lab_ficha_nominas(e.id) -> 'nominas') g
     where not coalesce((g ->> 'liquidacion')::boolean, false) and g ->> 'liquido' is not null group by 1, 2) m
   order by m.anio desc, m.mes desc, m.origen desc limit 1;
  return jsonb_build_object('nombre', e.name, 'baja', e.end_date, 'nomina', v_nom);
end $$;

-- ── 2 · Lo que hace falta para comprobar una ─────────────────────────────────────────────────────────────────────────

create or replace function public.conta_cyn_comprobar(p_notificacion uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  n public.conta_cyn_notificacion; k public.conta_cyn_comprobacion; v_lec jsonb; d jsonb; v_emb jsonb; v_empresa uuid; v_nif text; v_modelo text; v_anio int; v_per text[];
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_decl jsonb := '[]'; v_fact jsonb := '[]'; v_prov jsonb; v_trab jsonb; v_smi jsonb;
begin
  select * into n from public.conta_cyn_notificacion where id = p_notificacion;
  if n.id is null then raise exception 'No existe esa notificación o no es de tu despacho.' using errcode = 'P0002'; end if;
  select * into k from public.conta_cyn_comprobacion where notificacion_id = n.id;
  v_lec := public._conta_cyn_comprobar_lectura(n.id);
  select c.id into v_empresa from public.company c where c.id = (v_lec ->> 'empresa')::uuid;   -- solo la que quien mira puede ver
  v_lec := v_lec -> 'lectura';
  d := coalesce(k.datos, nullif(v_lec -> 'datos', 'null'), '{}');
  v_emb := case when jsonb_typeof(d -> 'embargo') = 'object' then d -> 'embargo' else '{}' end;
  v_nif := public.conta_nif_normal(v_emb ->> 'deudor_nif');
  v_modelo := substring(d ->> 'modelo' from '\d{3}');
  v_anio := substring(d ->> 'ejercicio' from '\d{4}')::int;
  v_per := array(select jsonb_array_elements_text(case when jsonb_typeof(d -> 'periodos') = 'array' then d -> 'periodos' else '[]' end));

  if v_empresa is not null and v_modelo is not null and v_anio is not null then
    select coalesce(jsonb_agg(x.j order by x.periodo, x.orden), '[]') into v_decl from (
      select r.period periodo, r.sequence::int orden, jsonb_build_object('periodo', r.period, 'secuencia', r.sequence, 'clase', r.kind,
               'presentada', r.status in ('filed', 'booked', 'paid', 'offset', 'refunded'), 'presentada_el', (r.filed_at at time zone 'Europe/Madrid')::date,
               'resultado', r.result_kind, 'importe', r.amount, 'csv', r.aeat_csv,
               'casillas', coalesce((select jsonb_object_agg(b.box, b.value) from public.tax_return_box b where b.tax_return_id = r.id and b.value is not null), '{}')) j
        from public.tax_return r
       where r.company_id = v_empresa and r.form_code = v_modelo and r.fiscal_year = v_anio and r.status <> 'not_required' and (cardinality(v_per) = 0 or r.period = any (v_per))
      union all
      -- El 130 y el 131 se guardan aparte.
      select f.trimestre || 'T', 1, jsonb_build_object('periodo', f.trimestre || 'T', 'secuencia', 1, 'clase', 'normal', 'presentada', f.estado = 'presentado',
               'presentada_el', f.presentado_el, 'resultado', null, 'importe', null, 'csv', f.csv, 'casillas', coalesce(f.casillas, '{}'))
        from public.conta_modelo_fraccionado f
       where f.company_id = v_empresa and f.modelo = v_modelo and f.ejercicio = v_anio and (cardinality(v_per) = 0 or f.trimestre || 'T' = any (v_per))
         and not exists (select 1 from public.tax_return r where r.company_id = v_empresa and r.form_code = v_modelo and r.fiscal_year = v_anio and r.period = f.trimestre || 'T')) x;
  end if;

  if v_empresa is not null and v_nif is not null then
    select jsonb_agg(jsonb_build_object('id', s.id, 'nombre', coalesce(s.legal_name, s.name)) order by s.name) into v_prov
      from public.supplier s join public.company c on c.id = v_empresa and c.account_id = s.account_id where public.conta_nif_normal(s.tax_id) = v_nif;
    -- Lo que sigue vivo: lo que falta por pagar y los abonos sin descontar (en negativo). «en_pago»: ya puesto en una remesa o en un pago del banco.
    select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'numero', i.invoice_number, 'fecha', i.invoice_date, 'vence', i.due_date, 'total', i.grand_total,
             'pendiente', z.pendiente, 'aprobada', i.status = 'aprobada',
             'en_pago', coalesce((select sum(l.amount) from public.conta_pago_remesa_linea_estado l where l.invoice_id = i.id and l.estado in ('pendiente', 'por_confirmar')), 0)
                        + coalesce((select sum(o.amount) from public.conta_pago_salida o where o.invoice_id = i.id and o.remesa_linea_id is null
                                      and o.estado in ('esperando_segunda', 'lista', 'enviando', 'enviada', 'esperando_banco')), 0))
             order by i.due_date nulls last, i.invoice_date), '[]') into v_fact
      from public.supplier_invoice i
      join public.company c on c.id = v_empresa and c.account_id = i.account_id
      left join public.supplier s on s.id = i.supplier_id
      join public.conta_recibida_pago p on p.invoice_id = i.id
      cross join lateral (select (p.total - p.pagado)::numeric(14, 2) pendiente) z
     where coalesce(i.company_id, v_empresa) = v_empresa and i.status not in ('pagada', 'anulada', 'descartada') and i.paid_at is null and z.pendiente <> 0
       and v_nif in (public.conta_nif_normal(s.tax_id), public.conta_nif_normal(i.issuer_tax_id));

    v_trab := public._conta_cyn_comprobar_trabajador(v_empresa, v_nif);
  end if;

  select jsonb_build_object('valor', r.valor, 'norma', r.norma, 'enlace', r.enlace, 'anio', extract(year from r.desde)::int) into v_smi
    from public.lab_regla r where r.clave = 'salario_minimo_mes' and r.estado = 'publicado' and r.desde <= v_hoy and (r.hasta is null or r.hasta >= v_hoy) order by r.desde desc limit 1;

  return jsonb_build_object('hoy', v_hoy, 'lectura', v_lec, 'corregido', k.datos, 'corregido_at', k.hecho_at,
    'corregido_por', case when k.hecho_por is not null then public._conta_crm_persona_nombre(n.account_id, k.hecho_por) end,
    'empresa', (select jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(c.legal_name, ''), c.trade_name)) from public.company c where c.id = v_empresa),
    'declaraciones', v_decl, 'proveedores', coalesce(v_prov, '[]'), 'facturas', v_fact, 'trabajador', v_trab, 'smi', v_smi);
end $$;

-- ── 3 · Los aplazamientos, con el saldo ──────────────────────────────────────────────────────────────────────────────

-- Cada cuota de los últimos 45 días y de los 60 siguientes. «saldo»: el del último extracto de la cuenta por la que se paga o, si no se sabe cuál es,
-- la suma de las cuentas de banco de la empresa (con la fecha del más viejo). «antes»: las cuotas de esa misma cuenta entre el extracto y esta.
-- «cargo»: el día en que se ve en el banco un cargo de ese importe, de tres días antes a diez después. «mirado»: hay extractos hasta tres días después.
create or replace function public.conta_cyn_aplazamientos(p_cuenta uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (
    with empresas as materialized (
      select c.id, c.account_id, coalesce(nullif(c.legal_name, ''), c.trade_name) nombre, public.conta_nif_normal(c.tax_id) nif,
             (select d.party_id from public.conta_despacho_empresa d where d.account_id = p_cuenta and d.company_id = c.id and d.party_id is not null limit 1) party
        from public.company c
       where c.account_id = p_cuenta or exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_cuenta and d.company_id = c.id)
          or c.account_id in (select g.cuenta_propia_account_id from public.conta_gestoria_cliente g where g.account_id = p_cuenta)
    ), contratos as materialized (
      select r.id, r.name, r.company_id, r.schedule, t.id cuenta_id, coalesce(t.id, r.company_id) bolsa
        from public.recurring_contract r join empresas e on e.id = r.company_id
        left join public.treasury_account t on t.id = r.treasury_account_id and t.is_active
       where r.kind = 'aplazamiento' and r.is_active
    ), saldos as materialized (
      -- Por cuenta y, para lo que no dice la suya, por empresa: solo si todas sus cuentas de banco tienen saldo.
      select b.bolsa, case when count(*) = count(u.closing_balance) then sum(u.closing_balance) end saldo, min(u.period_to) saldo_el, count(*) cuentas
        from (select distinct bolsa, company_id, cuenta_id from contratos) b
        join public.treasury_account t on t.company_id = b.company_id and t.kind = 'bank' and t.is_active and (b.cuenta_id is null or t.id = b.cuenta_id)
        left join lateral (select s.closing_balance, s.period_to from public.bank_statement s
                            where s.treasury_account_id = t.id and s.closing_balance is not null and s.period_to <= v_hoy order by s.period_to desc, s.imported_at desc limit 1) u on true
       group by b.bolsa
    ), cuotas as (
      select x.*, row_number() over (partition by x.company_id, x.importe, x.fecha order by x.id)::int puesto from (
        select c.id, c.company_id, c.bolsa, (s ->> 'fecha')::date fecha, coalesce((s ->> 'cuota')::numeric, coalesce((s ->> 'capital')::numeric, 0) + coalesce((s ->> 'intereses')::numeric, 0)) importe
          from contratos c, jsonb_array_elements(case when jsonb_typeof(c.schedule) = 'array' then c.schedule else '[]' end) s
         where s ->> 'fecha' is not null) x
    ), vistas as (
      select q.*, g.cargo,
             exists (select 1 from public.bank_statement s where s.company_id = q.company_id and (s.treasury_account_id = q.bolsa or q.bolsa = q.company_id) and s.period_to >= q.fecha + 3) mirado
        from cuotas q
        -- Dos cuotas iguales el mismo día necesitan dos cargos.
        left join lateral (select m.op_date cargo from public.bank_movement m
                            where m.company_id = q.company_id and m.amount = -q.importe and m.op_date between q.fecha - 3 and q.fecha + 10
                            order by m.op_date, m.id offset q.puesto - 1 limit 1) g on true
       where q.fecha between v_hoy - 45 and v_hoy + 60 and q.importe > 0
    ), sumadas as (
      select v.*, z.saldo, z.saldo_el,
             coalesce(sum(v.importe) filter (where v.cargo is null and v.fecha > z.saldo_el) over (partition by v.bolsa order by v.fecha, v.id rows between unbounded preceding and 1 preceding), 0) antes
        from vistas v left join saldos z on z.bolsa = v.bolsa
    )
    select jsonb_build_object('hoy', v_hoy,
      'empresas', (select count(*) from empresas),
      'cuotas', coalesce((select jsonb_agg(jsonb_build_object('contrato', u.id, 'nombre', c.name, 'empresa', u.company_id, 'cliente', e.nombre, 'nif', e.nif,
                    'party_id', coalesce(e.party, (select min(p.id::text)::uuid from public.party p
                                                    where p.account_id = p_cuenta and p.archived_at is null and e.nif is not null and public.conta_nif_normal(p.tax_id) = e.nif having count(*) = 1)),
                    'fecha', u.fecha, 'importe', u.importe, 'saldo', u.saldo, 'saldo_el', u.saldo_el, 'antes', u.antes, 'cargo', u.cargo, 'mirado', u.mirado) order by u.fecha, e.nombre, u.id)
                  from sumadas u join contratos c on c.id = u.id join empresas e on e.id = u.company_id), '[]'),
      'sin_cuadro', coalesce((select jsonb_agg(jsonb_build_object('contrato', c.id, 'nombre', c.name, 'cliente', e.nombre) order by e.nombre, c.name)
                  from contratos c join empresas e on e.id = c.company_id
                 where not exists (select 1 from cuotas q where q.id = c.id)), '[]')));
end $$;

comment on function public.conta_cyn_comprobar(uuid) is 'CMP1 · Para comprobar una notificación: lo leído, lo corregido, lo presentado con sus casillas, lo que se debe al embargado, su última nómina y el salario mínimo. Solo lee, con los permisos de quien mira.';
comment on function public.conta_cyn_comprobar_guardar(uuid, jsonb) is 'CMP1 · Guarda lo que una persona corrige de la carta para comprobarla; con nulo vuelve a valer lo leído.';
comment on function public.conta_cyn_aplazamientos(uuid) is 'CMP1 · Las cuotas de los aplazamientos de los clientes, con el último saldo del banco y su cargo si se ve. Solo lee, con los permisos de quien mira.';
revoke all on function public.conta_cyn_comprobar(uuid), public.conta_cyn_comprobar_guardar(uuid, jsonb), public._conta_cyn_comprobar_lectura(uuid), public._conta_cyn_comprobar_trabajador(uuid, text), public.conta_cyn_aplazamientos(uuid) from public, anon;
grant execute on function public.conta_cyn_comprobar(uuid), public.conta_cyn_comprobar_guardar(uuid, jsonb), public._conta_cyn_comprobar_lectura(uuid), public._conta_cyn_comprobar_trabajador(uuid, text), public.conta_cyn_aplazamientos(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
