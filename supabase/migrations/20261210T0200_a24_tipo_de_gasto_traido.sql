-- supabase/migrations/20261210T0200_a24_tipo_de_gasto_traido.sql
-- cambia: public.import_run · prueba: supabase/staging/sql/20261210_a24_tipo_de_gasto_traido_prueba.sql
--
-- A24 · El tipo de gasto y la subcuenta de gasto de cada proveedor, sacados de lo traído (Julio, 04/12 22:07).
--
-- Qué pasaba: en QBO las 13 recibidas de noviembre subidas el 04/12 salen «No encaja: a <proveedor> le falta el tipo de
-- gasto». Los proveedores vienen de la carga de ERP10 (2024–2026, dada por buena) sin «Subcuenta de gasto» en su ficha
-- (company_account_link, papel «gasto») ni tipo de gasto (supplier.expense_category_id). Lo aprendido de sus facturas
-- anteriores (conta_gasto_aprendido) no lo encuentra porque solo mira la serie 2 y lo traído de ERP10 está en la serie 8.
-- QBO usa una subcuenta concreta por proveedor (62900022, 62300000…), no la de la categoría genérica (629, 623…).
--
-- Lo que hace (genérico: cualquier empresa que se trae de ERP10, Diez u otro programa):
--   · _conta_gasto_traido_de(empresa): SOLO LEE. Por cada proveedor con facturas traídas (supplier_invoice 'traida' con su
--     asiento), la subcuenta de gasto (6…) a la que fueron: la de más facturas (empate: la más reciente) y el reparto
--     entero si fueron a varias («mezclada»). Y el tipo de gasto que le corresponde por sus tres primeras cifras, si hay
--     uno y solo uno (602 tiene dos: no se elige; 649 no tiene: tampoco).
--   · _conta_gasto_traido_poner(empresa, carga, quién): lo escribe en la ficha, sin pisar nada:
--       - «Subcuenta de gasto» (papel «gasto», source 'migrated') solo si no tiene ya una;
--       - tipo de gasto solo si su ficha no tiene ninguno;
--       - una línea en el historial del plan (company_account_log) con el porqué (y el reparto si está mezclada);
--       - una fila en conta_gasto_traido: lo que se puso a cada proveedor y por qué. Un proveedor que ya está ahí no se
--         vuelve a tocar (si una persona le quitó o cambió la subcuenta después, manda la persona).
--     Sin historia, nada: sigue preguntando, como hoy.
--   · Al dar por buena una carga (import_run carga → 'dada_por_buena', también la de «Traer lo nuevo» de cada mes):
--     un disparador diferido (al confirmar, cuando sus asientos ya están validados) llama a _poner para esa empresa.
--     Si falla, no para la carga: queda apuntado en conta_gasto_traido_vez con el error (y un aviso en el registro).
--     Cada pasada, con o sin error, queda en conta_gasto_traido_vez.
--
-- Las facturas en revisión no guardan su propuesta: se calcula al mirarlas (propuestasLibroService lee la «Subcuenta de
-- gasto» de la ficha primero). Con la ficha puesta, se proponen solas al abrirlas; no hay nada que recalcular.
--
-- Los datos de las empresas ya traídas (QBO) los pone la 0210 de esta misma tanda.
-- Añade dos tablas y tres funciones; el disparador nuevo en import_run (tabla de las cargas; fuera del camino del pedido)
-- es lo único que «cambia». No cambia ninguna fila al aplicarse.
-- Vuelta atrás: supabase/vuelta-atras/20261210T0200_a24_tipo_de_gasto_traido.down.sql (con la 0210 deshecha antes).

create table if not exists public.conta_gasto_traido (
  company_id          uuid not null,
  supplier_id         uuid not null,
  account_id          uuid not null,
  link_id             uuid not null,
  company_account_id  uuid not null,
  code                text not null,
  expense_category_id uuid,
  facturas            int  not null,
  cuentas             int  not null,
  reparto             jsonb not null,
  carga               uuid,
  porque              text not null,
  quien               text not null,
  el                  timestamptz not null default now(),
  primary key (company_id, supplier_id)
);
comment on table public.conta_gasto_traido is
  'A24 · La subcuenta de gasto (y el tipo de gasto) que Sumied puso en la ficha de cada proveedor a partir de sus facturas traídas de otro programa, con el porqué y el reparto si fueron a varias cuentas. expense_category_id: el tipo que puso (null si no puso ninguno). Un proveedor que está aquí no se vuelve a tocar.';
alter table public.conta_gasto_traido enable row level security;
revoke all on public.conta_gasto_traido from public, anon, authenticated;

create table if not exists public.conta_gasto_traido_vez (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  carga       uuid,
  enlaces     int  not null default 0,
  tipos       int  not null default 0,
  mezcladas   int  not null default 0,
  error       text,
  quien       text not null,
  el          timestamptz not null default now()
);
comment on table public.conta_gasto_traido_vez is
  'A24 · Cada pasada de «el tipo de gasto de lo traído» por una empresa (al dar por buena una carga, o la de la tanda): cuántas subcuentas de gasto y tipos de gasto puso, cuántas estaban mezcladas y, si falló, el error.';
alter table public.conta_gasto_traido_vez enable row level security;
revoke all on public.conta_gasto_traido_vez from public, anon, authenticated;

-- ── Solo lee: lo que dicen las facturas traídas de cada proveedor ────────────────────────────────────────────────────
create or replace function public._conta_gasto_traido_de(p_company uuid)
returns table (supplier_id uuid, company_account_id uuid, code text, nombre text, expense_category_id uuid,
               facturas int, cuentas int, reparto jsonb)
language sql stable security definer set search_path = public as $$
  with emp as (select c.id, c.account_id from public.company c where c.id = p_company),
  b as (
    -- Cada factura traída, una vez por cada subcuenta de gasto (6…) a la que fue su asiento.
    select t.supplier_id, e.id as entry_id, e.entry_date, a.id as cuenta_id, a.code, a.name, sum(l.debit) as importe
      from emp
      join public.supplier_invoice t on t.company_id = emp.id and t.account_id = emp.account_id and t.source = 'traida' and t.supplier_id is not null
      join public.journal_entry e on e.id = t.journal_entry_id and e.company_id = emp.id and e.status <> 'anulado'
      join public.journal_line l on l.entry_id = e.id and l.debit > 0
      join public.company_account a on a.id = l.company_account_id and a.company_id = emp.id and a.code like '6%'
                                    and a.template_code like '6%' and a.status = 'activa'
      join public.supplier s on s.id = t.supplier_id and s.account_id = emp.account_id
     group by t.supplier_id, e.id, e.entry_date, a.id, a.code, a.name
  ),
  g as (
    select b.supplier_id, b.cuenta_id, b.code, b.name, count(distinct b.entry_id)::int as n, max(b.entry_date) as ultima, sum(b.importe) as importe
      from b group by b.supplier_id, b.cuenta_id, b.code, b.name
  ),
  r as (
    select g.supplier_id, count(*)::int as cuentas,
           jsonb_agg(jsonb_build_object('cuenta', g.code, 'nombre', g.name, 'facturas', g.n, 'ultima', g.ultima)
                     order by g.n desc, g.ultima desc, g.importe desc, g.code) as reparto
      from g group by g.supplier_id
  ),
  dom as (
    select distinct on (g.supplier_id) g.supplier_id, g.cuenta_id, g.code, g.name
      from g order by g.supplier_id, g.n desc, g.ultima desc, g.importe desc, g.code
  ),
  n as (
    -- Las facturas que fueron a alguna subcuenta de gasto (las de inmovilizado u otras, no cuentan aquí).
    select b.supplier_id, count(distinct b.entry_id)::int as facturas from b group by b.supplier_id
  )
  select dom.supplier_id, dom.cuenta_id, dom.code, dom.name,
         -- El tipo de gasto por las tres primeras cifras: solo si hay uno y solo uno (del sistema o de la cuenta).
         (select min(ec.id::text)::uuid from public.expense_category ec, emp
           where ec.is_active and ec.pgc_account_hint = left(dom.code, 3)
             and (ec.account_id is null or ec.account_id = emp.account_id) and (ec.company_id is null or ec.company_id = emp.id)
          having count(*) = 1),
         n.facturas, r.cuentas, r.reparto
    from dom join r on r.supplier_id = dom.supplier_id join n on n.supplier_id = dom.supplier_id
$$;
revoke all on function public._conta_gasto_traido_de(uuid) from public, anon, authenticated;

-- ── Lo escribe en la ficha, sin pisar nada ───────────────────────────────────────────────────────────────────────────
create or replace function public._conta_gasto_traido_poner(p_company uuid, p_carga uuid, p_quien text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid; v_prog text; v_enl int := 0; v_tip int := 0; v_mez int := 0;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'A24: esa empresa no existe.' using errcode = 'P0002'; end if;
  select case r.program when 'erp10' then 'ERP10' when 'diez' then 'Diez' else 'el programa de antes' end into v_prog
    from public.import_run r where r.company_id = p_company and r.kind = 'carga' order by (r.id = p_carga) desc, r.started_at desc nulls last limit 1;
  v_prog := coalesce(v_prog, 'el programa de antes');

  with d as materialized (
    select x.*, s.name as proveedor
      from public._conta_gasto_traido_de(p_company) x
      join public.supplier s on s.id = x.supplier_id and s.account_id = v_acc
     where not exists (select 1 from public.company_account_link k where k.company_id = p_company and k.entity = 'supplier'
                                                                     and k.entity_id = x.supplier_id::text and k.role = 'gasto')
       and not exists (select 1 from public.conta_gasto_traido g where g.company_id = p_company and g.supplier_id = x.supplier_id)
  ),
  p as materialized (
    select d.*, case when d.cuentas = 1 and d.facturas = 1 then format('Su factura traída de %s fue a %s · %s.', v_prog, d.code, d.nombre)
                     when d.cuentas = 1 then format('Sus %s facturas traídas de %s fueron a %s · %s.', d.facturas, v_prog, d.code, d.nombre)
                     else format('Sus %s facturas traídas de %s fueron a %s cuentas; la que más, %s · %s (%s). Las demás: %s.',
                                 d.facturas, v_prog, d.cuentas, d.code, d.nombre, (d.reparto->0->>'facturas'),
                                 (select string_agg(format('%s (%s)', e->>'cuenta', e->>'facturas'), ', ' order by o)
                                    from jsonb_array_elements(d.reparto) with ordinality as z(e, o) where o > 1)) end as porque
      from d
  ),
  l as (
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select v_acc, p_company, p.company_account_id, 'supplier', p.supplier_id::text, 'gasto', 'migrated' from p
    returning id, entity_id
  ),
  s as (
    update public.supplier su set expense_category_id = p.expense_category_id
      from p where su.id = p.supplier_id and su.account_id = v_acc and su.expense_category_id is null and p.expense_category_id is not null
    returning su.id, su.expense_category_id
  ),
  h as (
    insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by_name)
    select v_acc, p_company, 'enlace_cambiado', p.code, format('Subcuenta de gasto de %s → %s. %s', p.proveedor, p.code, p.porque),
           jsonb_build_object('code', null),
           jsonb_build_object('code', p.code, 'entity', 'supplier', 'entity_id', p.supplier_id, 'role', 'gasto', 'de', 'a24_lo_traido',
                              'reparto', case when p.cuentas > 1 then p.reparto end),
           'migrated', p_quien
      from p
    returning 1
  ),
  g as (
    insert into public.conta_gasto_traido (company_id, supplier_id, account_id, link_id, company_account_id, code, expense_category_id,
                                           facturas, cuentas, reparto, carga, porque, quien)
    select p_company, p.supplier_id, v_acc, l.id, p.company_account_id, p.code, s.expense_category_id,
           p.facturas, p.cuentas, p.reparto, p_carga, p.porque, p_quien
      from p join l on l.entity_id = p.supplier_id::text left join s on s.id = p.supplier_id
    returning cuentas, expense_category_id
  )
  select count(*), count(*) filter (where expense_category_id is not null), count(*) filter (where cuentas > 1)
    into v_enl, v_tip, v_mez
    from g;

  insert into public.conta_gasto_traido_vez (company_id, carga, enlaces, tipos, mezcladas, quien)
  values (p_company, p_carga, v_enl, v_tip, v_mez, p_quien);
  return jsonb_build_object('enlaces', v_enl, 'tipos', v_tip, 'mezcladas', v_mez);
end $$;
revoke all on function public._conta_gasto_traido_poner(uuid, uuid, text) from public, anon, authenticated;

-- ── Al dar por buena una carga ───────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_gasto_traido_al_dar_por_buena()
returns trigger
language plpgsql security definer set search_path = public as $$
declare v_msg text;
begin
  begin
    perform public._conta_gasto_traido_poner(new.company_id, new.id, 'Sumied · de lo traído');
  exception when others then
    -- No para la carga (ya está dada por buena): queda apuntado, con el error, para mirarlo.
    get stacked diagnostics v_msg = message_text;
    insert into public.conta_gasto_traido_vez (company_id, carga, error, quien) values (new.company_id, new.id, v_msg, 'Sumied · de lo traído');
    raise warning 'A24: no se ha podido poner el tipo de gasto de lo traído en la empresa %: %', new.company_id, v_msg;
  end;
  return null;
end $$;
revoke all on function public._conta_gasto_traido_al_dar_por_buena() from public, anon, authenticated;

drop trigger if exists a24_gasto_traido_al_dar_por_buena on public.import_run;
create constraint trigger a24_gasto_traido_al_dar_por_buena after update of status on public.import_run
  deferrable initially deferred
  for each row when (new.kind = 'carga' and new.status = 'dada_por_buena' and old.status is distinct from new.status)
  execute function public._conta_gasto_traido_al_dar_por_buena();
