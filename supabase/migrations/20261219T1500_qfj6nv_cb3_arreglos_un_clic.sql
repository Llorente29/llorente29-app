-- supabase/migrations/20261219T1500_qfj6nv_cb3_arreglos_un_clic.sql
-- cambia: public._conta_cobro_comprobar_filas · prueba: supabase/staging/sql/20261219_cb3_arreglos_un_clic_prueba.sql
--
-- CB3 · Los arreglos de un clic del cobro (plan CB1–CB5 aprobado por Julio 19/12, cobro_ficha_cb.md). Cada uno dice lo que hizo (regla 8).
--   1. AÑADE conta_cobro_paga_por: la decisión guardada «esta ficha tiene su cobro pagado por esa otra» (tipo 'pasadas' o 'facturar_aqui').
--   (Más tres funciones internas de apoyo.) 2. CAMBIA _conta_cobro_comprobar_filas (misma firma; función interna de solo lectura; respaldo antes): la comprobación 3 («se factura a quien
--      paga») da por buena la ficha con «paga por» decidido; cada comprobación fallida lleva su 'accion'; el pagador lleva su enlace y su propuesta.
--   3. AÑADE cinco funciones de persona (administrador o encargado de la empresa; el servidor solo en las cuatro que no llaman a conta_gc_enlace_confirmar):
--        conta_cobro_pasar_al_pagador(empresa, ficha, mes)    · las cuotas vivas del mes pasan a la ficha atada al pagador; guarda «paga por»
--        conta_cobro_facturar_aqui(empresa, ficha, mes, motivo) · se queda a esta ficha aunque pague otra, con motivo
--        conta_cobro_aceptar_pagador(empresa, ficha, mes)     · confirma la propuesta de ficha del pagador (conta_gc_enlace_confirmar)
--        conta_cobro_usar_correo_gc(empresa, ficha, mes)      · pone el correo de GoCardless a una ficha SIN correo (no pisa uno puesto)
--        conta_cobro_tipo_cliente(empresa, ficha, tipo)       · sociedad / autónomo / particular; sin tipo, el que dice el NIF si es de sociedad
--   Ninguna cambia nada al aplicarse la migración: solo cuando una persona pulsa. «Pasar» no se hace si un precio cambiaría ni si la ficha
--   (o la del pagador) ya tiene una nota con número o en curso ese mes. Vuelta atrás: supabase/vuelta-atras/20261219T1500_qfj6nv_cb3_arreglos_un_clic.down.sql

select public._respaldar_funcion('public._conta_cobro_comprobar_filas(uuid,text,uuid)', '20261219T1500_qfj6nv_cb3_arreglos_un_clic');

create table if not exists public.conta_cobro_paga_por (
  company_id    uuid not null references public.company(id) on delete cascade,
  party_id      uuid not null references public.party(id) on delete cascade,
  paga_party_id uuid not null references public.party(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  tipo          text not null check (tipo in ('pasadas', 'facturar_aqui')),
  motivo        text not null check (length(btrim(motivo)) >= 3),
  quien         uuid,
  quien_name    text,
  cuando        timestamptz not null default now(),
  primary key (company_id, party_id, paga_party_id),
  check (party_id <> paga_party_id)
);
comment on table public.conta_cobro_paga_por is
  'CB3 · «Paga por»: la ficha party_id tiene su cobro pagado por la ficha paga_party_id y alguien lo decidió. pasadas = sus cuotas se pasaron a la que paga; facturar_aqui = se queda a su nombre aunque pague otra. La comprobación 3 de CB1 lo da por bueno.';
create index if not exists conta_cobro_paga_por_cuenta_idx on public.conta_cobro_paga_por (account_id, company_id);
alter table public.conta_cobro_paga_por enable row level security;
revoke all on table public.conta_cobro_paga_por from public, anon, authenticated;
grant select on table public.conta_cobro_paga_por to authenticated;
drop policy if exists conta_cobro_paga_por_leer on public.conta_cobro_paga_por;
create policy conta_cobro_paga_por_leer on public.conta_cobro_paga_por for select to authenticated using (public.belongs_to_account(account_id));
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then grant select on table public.conta_cobro_paga_por to conta_lectura; end if;
end $$;

create or replace function public._conta_cobro_comprobar_filas(p_company uuid, p_mes text, p_party uuid)
returns jsonb language sql stable security definer set search_path = public as $$
with e as (
  select c.id, c.account_id, c.entity_kind, coalesce(nullif(c.trade_name, ''), c.legal_name) as nombre,
         coalesce(a.precios_con_iva, true) as con_iva, coalesce(a.iva_pct, 21) as iva, coalesce(a.retencion_pct, 15) as ret_pct, a.dia_cargo
    from public.company c left join public.conta_gestoria_ajustes a on a.company_id = c.id
   where c.id = p_company
), m as (
  select to_date(p_mes || '-01', 'YYYY-MM-DD') as ini, (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date as fin
), l as (
  select x.id, x.party_id, x.servicio_id, x.detalle, x.periodo, x.suscripcion_gc_id, s.nombre as servicio, coalesce(s.sin_retencion, false) as sin_ret,
         su.gc_cliente_id, public.conta_linea_al_mes(x.id, (select ini from m)) as al_mes
    from public.conta_linea x cross join e cross join m
    left join public.conta_servicio s on s.id = x.servicio_id and s.account_id = e.account_id
    left join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id
   where x.company_id = p_company and x.account_id = e.account_id
     and x.desde <= m.fin and (x.hasta is null or x.hasta >= m.ini) and (x.baja_el is null or x.baja_el >= m.ini)
     and (p_party is null or x.party_id = p_party)
), pg as (   -- los pagadores de GoCardless de cada ficha (una fila por ficha y pagador)
  select l.party_id, l.gc_cliente_id, count(*) as cuotas, g.nombre, g.nif, g.correo, g.party_id as gc_party,
         coalesce((select en.estado from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = l.gc_cliente_id limit 1), 'sin_enlace') as enlace,
         (select en.party_id from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = l.gc_cliente_id limit 1) as en_party,
         (select en.candidatas from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = l.gc_cliente_id limit 1) as candidatas,
         exists (select 1 from public.conta_cobro_paga_por pp where pp.company_id = p_company and pp.party_id = l.party_id and pp.paga_party_id = g.party_id and pp.tipo = 'facturar_aqui') as paga_por_decidido,
         (select mm.estado from public.conta_gc_mandato mm where mm.company_id = p_company and mm.gc_cliente_id = l.gc_cliente_id
             and mm.estado in ('active', 'submitted', 'pending_submission') order by mm.creado desc nulls last limit 1) as mandato_vivo,
         (select mm.estado from public.conta_gc_mandato mm where mm.company_id = p_company and mm.gc_cliente_id = l.gc_cliente_id
             order by (mm.estado in ('active', 'submitted', 'pending_submission')) desc, mm.creado desc nulls last limit 1) as mandato_ultimo,
         (select mm.cuenta_final from public.conta_gc_mandato mm where mm.company_id = p_company and mm.gc_cliente_id = l.gc_cliente_id
             order by (mm.estado in ('active', 'submitted', 'pending_submission')) desc, mm.creado desc nulls last limit 1) as cuenta_final,
         (select mm.banco from public.conta_gc_mandato mm where mm.company_id = p_company and mm.gc_cliente_id = l.gc_cliente_id
             order by (mm.estado in ('active', 'submitted', 'pending_submission')) desc, mm.creado desc nulls last limit 1) as banco,
         (select i.party_id from public.conta_gc_cobro_factura f
            join public.conta_gc_cobro b on b.company_id = f.company_id and b.gc_id = f.gc_id
            join public.conta_gc_mandato mm on mm.company_id = b.company_id and mm.gc_id = b.mandato_gc_id
            join public.customer_invoice i on i.id = f.invoice_id and i.account_id = (select account_id from e)
           where f.company_id = p_company and mm.gc_cliente_id = l.gc_cliente_id and i.status = 'emitida'
           order by i.issue_date desc, i.number desc nulls last limit 1) as ultima_factura_party
    from l left join public.conta_gc_cliente g on g.company_id = p_company and g.gc_id = l.gc_cliente_id
   where l.gc_cliente_id is not null
   group by l.party_id, l.gc_cliente_id, g.nombre, g.nif, g.correo, g.party_id
), f as (    -- una fila por ficha con cuotas
  select l.party_id, count(*) as cuotas,
         coalesce(sum(round(coalesce(l.al_mes, 0) * 100)), 0)::bigint as mes_cent,
         bool_or(l.servicio_id is null or (l.al_mes is null and l.periodo <> 'unidad')) as cuota_sin_precio,
         string_agg(distinct coalesce(l.servicio, 'sin servicio'), ' · ') filter (where l.servicio_id is null or (l.al_mes is null and l.periodo <> 'unidad')) as cuotas_mal
    from l group by l.party_id
), d as (
  select f.party_id, f.cuotas, f.mes_cent, f.cuota_sin_precio, f.cuotas_mal,
         p.name as nombre, p.tax_id as nif, cf.email, nullif(btrim(coalesce(cf.fiscal_street, '')), '') as calle, nullif(btrim(coalesce(cf.fiscal_postal_code, '')), '') as cp,
         nullif(btrim(coalesce(cf.fiscal_city, '')), '') as ciudad, cf.entity_kind as tipo_dicho, w.code as ret_code, w.rate as ret_rate,
         case when cf.entity_kind in ('company', 'self_employed') then cf.entity_kind
              when cf.entity_kind is null and upper(left(coalesce(p.tax_id, ''), 1)) ~ '^[ABCDEFGHJNPQRSUVW]$' then 'company' else null end as tipo,
         (select count(*) from pg where pg.party_id = f.party_id) as n_pagadores,
         (select count(*) filter (where pg.mandato_vivo is null) from pg where pg.party_id = f.party_id) as sin_mandato,
         (select string_agg(coalesce(pg.nombre, pg.gc_cliente_id), ' · ') filter (where pg.mandato_vivo is null) from pg where pg.party_id = f.party_id) as sin_mandato_nom,
         (select count(*) filter (where pg.gc_party is null or pg.enlace not in ('atado')) from pg where pg.party_id = f.party_id) as sin_atar,
         (select string_agg(coalesce(pg.nombre, pg.gc_cliente_id), ' · ') filter (where pg.gc_party is null or pg.enlace not in ('atado')) from pg where pg.party_id = f.party_id) as sin_atar_nom,
         (select count(*) filter (where pg.gc_party is not null and pg.gc_party <> f.party_id and not pg.paga_por_decidido) from pg where pg.party_id = f.party_id) as otro_paga,
         (select string_agg(coalesce(pg.nombre, pg.gc_cliente_id), ' · ') filter (where pg.gc_party is not null and pg.gc_party <> f.party_id and not pg.paga_por_decidido) from pg where pg.party_id = f.party_id) as otro_paga_nom,
         (select count(*) filter (where pg.ultima_factura_party is distinct from f.party_id) from pg where pg.party_id = f.party_id) as titular_distinto,
         (select bool_or(pg.ultima_factura_party is null) from pg where pg.party_id = f.party_id) as sin_factura_previa,
         (select string_agg(pg.correo, ' · ') filter (where nullif(btrim(coalesce(pg.correo, '')), '') is not null and lower(btrim(pg.correo)) is distinct from lower(btrim(coalesce(cf.email, ''))) ) from pg where pg.party_id = f.party_id) as correos_pagador
    from f join public.party p on p.id = f.party_id and p.account_id = (select account_id from e)
    left join public.customer_fiscal cf on cf.party_id = f.party_id and cf.account_id = (select account_id from e)
    left join public.withholding_rate w on w.id = cf.withholding_rate_id
), c as (    -- las 10 comprobaciones: (orden, clave, nivel, ok, título, detalle, arreglo)
  select d.party_id, k.*
    from d cross join lateral (values
      (1, 'mandato', 'frena', d.n_pagadores > 0 and d.sin_mandato = 0, 'Hay mandato firmado y vivo',
         case when d.n_pagadores = 0 then 'Sus cuotas no cuelgan de ninguna suscripción de GoCardless.' else 'Sin mandato vivo: ' || coalesce(d.sin_mandato_nom, '') || '.' end, 'Pedir o renovar el mandato', null),
      (2, 'pagador_atado', 'frena', d.sin_atar = 0 and d.n_pagadores > 0, 'El pagador de GoCardless está atado a una ficha',
         case when d.n_pagadores = 0 then 'Sin pagador de GoCardless.' else 'Sin atar a una ficha: ' || coalesce(d.sin_atar_nom, '') || '.' end, 'Aceptar o elegir el pagador', 'aceptar_pagador'),
      (3, 'factura_a_quien_paga', 'frena', d.otro_paga = 0, 'Se factura a quien paga',
         'Paga ' || coalesce(d.otro_paga_nom, '') || '; la cuota está en la ficha de ' || d.nombre || '.', 'Pasar las cuotas a la ficha del pagador', 'pasar_al_pagador'),
      (4, 'cuota_con_precio', 'frena', not coalesce(d.cuota_sin_precio, false), 'Cada cuota tiene servicio y precio',
         'Sin servicio o sin precio: ' || coalesce(d.cuotas_mal, '') || '.', 'Poner el servicio o el precio', null),
      (5, 'correo_factura', 'frena_envio', nullif(btrim(coalesce(d.email, '')), '') is not null, 'Hay correo para la factura',
         case when d.correos_pagador is not null then 'GoCardless tiene ' || d.correos_pagador || '.' else 'La ficha no tiene correo de facturas.' end, 'Usar el correo de GoCardless', case when d.correos_pagador is not null then 'usar_correo_gc' end),
      (6, 'retencion', 'frena',
         case when (select entity_kind from e) is distinct from 'self_employed' then true
              when d.tipo in ('company', 'self_employed') then d.ret_code in ('profesional', 'profesional_inicio')
              else true end,   -- sin tipo no se puede juzgar la retención: lo dice la comprobación 10
         'La retención casa con el tipo de cliente',
         'Es ' || case d.tipo when 'company' then 'una sociedad' else 'un autónomo' end || ' y no tiene retención profesional.', 'Corregir la retención', null),
      (7, 'nif_direccion', 'frena', nullif(btrim(coalesce(d.nif, '')), '') is not null and d.calle is not null and d.cp is not null and d.ciudad is not null, 'Tiene NIF y dirección fiscal',
         'Falta ' || concat_ws(', ', case when nullif(btrim(coalesce(d.nif, '')), '') is null then 'el NIF' end, case when d.calle is null then 'la calle' end,
                               case when d.cp is null then 'el código postal' end, case when d.ciudad is null then 'la ciudad' end) || '.', 'Completar los datos fiscales', null),
      (8, 'mismo_titular', 'aviso', d.titular_distinto = 0, 'Mismo titular que la última factura',
         case when coalesce(d.sin_factura_previa, false) then 'No hay una factura anterior de su pagador para comparar.' else 'La última factura de su pagador fue a otra ficha.' end, 'Confirmar a quién se factura', null),
      (9, 'correo_distinto', 'aviso', d.correos_pagador is null or nullif(btrim(coalesce(d.email, '')), '') is null, 'El correo de la factura es el del pagador',
         'La factura irá a ' || coalesce(d.email, '') || ' y GoCardless tiene ' || coalesce(d.correos_pagador, '') || '.', 'Elegir el correo', null),
      (10, 'tipo_cliente', 'aviso', d.tipo_dicho is not null, 'Tipo de cliente dicho',
         'Sin tipo de cliente' || case when d.tipo = 'company' then ' (el NIF parece de sociedad)' else '' end || '.', 'Elegir el tipo', 'tipo_cliente')
    ) as k(orden, clave, nivel, ok, titulo, detalle, arreglo, accion)
), nota as (   -- la nota de cargo del mes (base, IVA y retención por línea), con el mismo criterio que el recibo
  select l.party_id,
         jsonb_agg(jsonb_build_object('servicio', coalesce(l.servicio, 'Sin servicio'), 'detalle', l.detalle, 'base_cent', t.base, 'iva_cent', t.iva, 'ret_cent', t.ret, 'total_cent', t.base + t.iva - t.ret) order by l.id) as lineas,
         sum(t.base) as base, sum(t.iva) as iva, sum(t.ret) as ret
    from l join d on d.party_id = l.party_id cross join e
    cross join lateral (select
        round(case when e.con_iva then coalesce(l.al_mes, 0) / (1 + e.iva / 100.0) else coalesce(l.al_mes, 0) end * 100)::bigint as base) b
    cross join lateral (select b.base, round(b.base * e.iva / 100.0)::bigint as iva,
        case when e.entity_kind = 'self_employed' and d.ret_code in ('profesional', 'profesional_inicio') and not l.sin_ret then round(b.base * d.ret_rate / 100.0)::bigint else 0 end as ret) t
   group by l.party_id
)
select coalesce(jsonb_agg(jsonb_build_object(
    'party_id', d.party_id, 'nombre', d.nombre, 'nif', d.nif, 'tipo', d.tipo, 'tipo_dicho', d.tipo_dicho,
    'cuotas', d.cuotas, 'mes_cent', d.mes_cent, 'correo', d.email, 'retencion', d.ret_rate,
    'emite', (select nombre from e), 'dia_cargo', coalesce((select x.dia from public.conta_cobro_dia_cargo x where x.company_id = p_company and x.party_id = d.party_id), (select dia_cargo from e)),
    'pagador', (select jsonb_build_object('gc_cliente_id', g.gc_cliente_id, 'nombre', g.nombre, 'nif', g.nif, 'party_id', g.gc_party, 'correo', g.correo,
                  'mandato', g.mandato_ultimo, 'cuenta_final', g.cuenta_final, 'banco', g.banco,
                  'enlace', g.enlace, 'paga_por', g.paga_por_decidido,
                  'ficha_nombre', (select fp.name from public.party fp where fp.id = g.gc_party and fp.account_id = (select account_id from e)),
                  'propuesta_party', coalesce(g.en_party, case when cardinality(coalesce(g.candidatas, '{}')) = 1 then g.candidatas[1] end),
                  'propuesta_nombre', (select pr.name from public.party pr where pr.id = coalesce(g.en_party, case when cardinality(coalesce(g.candidatas, '{}')) = 1 then g.candidatas[1] end) and pr.account_id = (select account_id from e))) from pg g where g.party_id = d.party_id order by g.cuotas desc, g.gc_cliente_id limit 1),
    'nota', (select jsonb_build_object('lineas', n.lineas, 'base_cent', n.base, 'iva_cent', n.iva, 'ret_cent', n.ret, 'total_cent', n.base + n.iva - n.ret) from nota n where n.party_id = d.party_id),
    'frenan', (select count(*) from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso'),
    'avisos', (select count(*) from c where c.party_id = d.party_id and not c.ok and c.nivel = 'aviso'),
    'estado', case when exists (select 1 from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso') then 'frena'
                   when exists (select 1 from c where c.party_id = d.party_id and not c.ok) then 'aviso' else 'lista' end,
    'comprobaciones', (select jsonb_agg(jsonb_build_object('orden', c.orden, 'clave', c.clave, 'nivel', c.nivel, 'ok', c.ok, 'titulo', c.titulo,
                          'detalle', case when c.ok then null else c.detalle end, 'arreglo', case when c.ok then null else c.arreglo end,
                          'accion', case when c.ok then null else c.accion end) order by c.orden)
                         from c where c.party_id = d.party_id)
  ) order by (exists (select 1 from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso')) desc, d.nombre), '[]'::jsonb)
  from d
$$;


-- Quién puede arreglar: administrador o encargado de la cuenta de la empresa, o el servidor. Devuelve la cuenta.
create or replace function public._conta_cobro_arreglo_puede(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  -- La persona pasa por la misma puerta que «cambiar lo que se cobra a un cliente» (administrador o encargado, y solo de sus empresas).
  if coalesce(auth.role(), '') <> 'service_role' then return public._conta_gestoria_puede(p_company); end if;
  return v_cuenta;
end $$;
revoke all on function public._conta_cobro_arreglo_puede(uuid) from public, anon, authenticated;

-- «enero de 2027».
create or replace function public._conta_cobro_mes_texto(p_mes text)
returns text language sql immutable set search_path = public as $$
  select public._conta_gestoria_mes(to_date(p_mes || '-01', 'YYYY-MM-DD')) || ' de ' || substr(p_mes, 1, 4)
$$;
revoke all on function public._conta_cobro_mes_texto(text) from public, anon, authenticated;

-- Las cuotas vivas del mes de una ficha (la misma población que CB1) con el pagador de GoCardless de cada una.
create or replace function public._conta_cobro_cuotas_vivas(p_company uuid, p_party uuid, p_mes text)
returns table (linea uuid, gc_cliente_id text, gc_party uuid, enlace text, en_party uuid, pagador text)
language sql stable security definer set search_path = public as $$
  select x.id, su.gc_cliente_id, g.party_id,
         coalesce((select en.estado from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = su.gc_cliente_id limit 1), 'sin_enlace'),
         (select en.party_id from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = su.gc_cliente_id limit 1),
         coalesce(g.nombre, su.gc_cliente_id)
    from public.conta_linea x
    left join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id
    left join public.conta_gc_cliente g on g.company_id = x.company_id and g.gc_id = su.gc_cliente_id
   where x.company_id = p_company and x.party_id = p_party
     and x.desde <= (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date
     and (x.hasta is null or x.hasta >= to_date(p_mes || '-01', 'YYYY-MM-DD'))
     and (x.baja_el is null or x.baja_el >= to_date(p_mes || '-01', 'YYYY-MM-DD'))
$$;
revoke all on function public._conta_cobro_cuotas_vivas(uuid, uuid, text) from public, anon, authenticated;

-- 1 · Pasar las cuotas a la ficha del pagador.
create or replace function public.conta_cobro_pasar_al_pagador(p_company uuid, p_party uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_ini date; v_x record; v_n int := 0; v_destinos uuid[] := '{}'; v_dest uuid; v_nom text; v_nombres text[] := '{}';
  v_antes numeric; v_despues numeric; v_quien text; v_origen text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_ini := to_date(p_mes || '-01', 'YYYY-MM-DD');
  select name into v_origen from public.party where id = p_party and account_id = v_cuenta;
  if v_origen is null then raise exception 'Esa ficha no es de esta cuenta.' using errcode = 'P0002'; end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  -- Cada cuota va a la ficha a la que está atado el cliente de GoCardless que la paga. Sin atar, no se mueve nada.
  for v_x in select * from public._conta_cobro_cuotas_vivas(p_company, p_party, p_mes) loop
    if v_x.gc_cliente_id is null then continue; end if;
    if v_x.enlace <> 'atado' or v_x.en_party is null then
      raise exception 'El pagador % no está atado a una ficha: primero acepta el pagador.', v_x.pagador using errcode = 'P0001';
    end if;
    if v_x.en_party = p_party then continue; end if;
    if v_x.gc_party is distinct from v_x.en_party then
      raise exception 'GoCardless y el enlace de % no dicen la misma ficha: míralo en «Asignar pagadores».', v_x.pagador using errcode = 'P0001';
    end if;
    v_dest := v_x.en_party;
    if not exists (select 1 from public.party where id = v_dest and account_id = v_cuenta) then raise exception 'La ficha del pagador no es de esta cuenta.' using errcode = 'P0002'; end if;
    -- Una cuota sin precio propio cuyo precio viene de una tarifa propia de una de las dos fichas (de cualquier mes) no se pasa: el precio podría cambiar.
    if exists (select 1 from public.conta_linea l where l.id = v_x.linea and l.importe_propio is null
                 and exists (select 1 from public.conta_tarifa t where t.company_id = p_company and t.servicio_id = l.servicio_id and t.party_id in (p_party, v_dest))) then
      raise exception 'Una cuota de % tiene la tarifa propia de una de las dos fichas: al pasarla su precio podría cambiar. Pon antes su precio propio.', v_origen using errcode = 'P0001';
    end if;
    v_antes := public.conta_linea_al_mes(v_x.linea, v_ini);
    update public.conta_linea set party_id = v_dest, updated_at = now(), updated_by_name = v_quien where id = v_x.linea and party_id = p_party;
    v_despues := public.conta_linea_al_mes(v_x.linea, v_ini);
    if v_antes is distinct from v_despues then
      raise exception 'Al pasar una cuota su precio cambiaría (% → %): no se pasa nada. Pon antes su precio propio.', coalesce(v_antes::text, 'sin precio'), coalesce(v_despues::text, 'sin precio') using errcode = 'P0001';
    end if;
    v_n := v_n + 1;
    if not (v_dest = any (v_destinos)) then
      v_destinos := v_destinos || v_dest;
      select name into v_nom from public.party where id = v_dest; v_nombres := v_nombres || coalesce(v_nom, '—');
    end if;
  end loop;
  if v_n = 0 then raise exception 'No hay cuotas de % que pasar este mes: ninguna la paga otra ficha.', v_origen using errcode = 'P0001'; end if;
  -- Ninguna ficha tocada puede tener ya una nota con número o en curso ese mes (la preparada sin número se rehace al volver a preparar).
  if exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.party_id = any (v_destinos || p_party)
               and (r.numero is not null or r.estado not in ('preparado', 'cancelado', 'retrocedido'))) then
    raise exception 'Alguna de las fichas ya tiene una nota con número o en curso en %: no se pasan cuotas (anula la nota antes).', public._conta_cobro_mes_texto(p_mes) using errcode = 'P0001';
  end if;
  -- Las notas solo preparadas (sin número) de esas fichas, de este mes en adelante, se descartan: se rehacen al volver a preparar el cobro,
  -- y así la de la ficha de origen no se cobra con las cuotas que ya no son suyas.
  delete from public.conta_recibo r where r.company_id = p_company and r.mes >= p_mes and r.party_id = any (v_destinos || p_party)
     and r.numero is null and r.estado = 'preparado';
  foreach v_dest in array v_destinos loop
    insert into public.conta_cobro_paga_por (company_id, party_id, paga_party_id, account_id, tipo, motivo, quien, quien_name)
    values (p_company, p_party, v_dest, v_cuenta, 'pasadas', format('Pasadas %s cuota(s) a la ficha que paga (%s).', v_n, p_mes), auth.uid(), v_quien)
    on conflict (company_id, party_id, paga_party_id) do update set tipo = 'pasadas', motivo = excluded.motivo, quien = excluded.quien, quien_name = excluded.quien_name, cuando = now();
  end loop;
  return jsonb_build_object('cuotas', v_n, 'fichas', to_jsonb(v_nombres),
    'frase', format('Pasadas %s cuota%s de %s a %s. Vuelve a preparar el cobro de %s: las notas sin número de estas fichas se han descartado y se rehacen.',
                    v_n, case when v_n = 1 then '' else 's' end, v_origen, array_to_string(v_nombres, ' y '), public._conta_cobro_mes_texto(p_mes)));
end $$;

-- 2 · Facturar a esta ficha aunque pague otra.
create or replace function public.conta_cobro_facturar_aqui(p_company uuid, p_party uuid, p_mes text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_x record; v_n int := 0; v_quien text; v_origen text; v_ya uuid[] := '{}';
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Di por qué se factura a esta ficha aunque pague otra (3 letras como mínimo).' using errcode = '22023'; end if;
  select name into v_origen from public.party where id = p_party and account_id = v_cuenta;
  if v_origen is null then raise exception 'Esa ficha no es de esta cuenta.' using errcode = 'P0002'; end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  for v_x in select distinct on (gc_party) * from public._conta_cobro_cuotas_vivas(p_company, p_party, p_mes) where gc_party is not null and gc_party <> p_party loop
    insert into public.conta_cobro_paga_por (company_id, party_id, paga_party_id, account_id, tipo, motivo, quien, quien_name)
    values (p_company, p_party, v_x.gc_party, v_cuenta, 'facturar_aqui', btrim(p_motivo), auth.uid(), v_quien)
    on conflict (company_id, party_id, paga_party_id) do update set tipo = 'facturar_aqui', motivo = excluded.motivo, quien = excluded.quien, quien_name = excluded.quien_name, cuando = now();
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Nadie más paga las cuotas de % este mes: no hay nada que decidir.', v_origen using errcode = 'P0001'; end if;
  return jsonb_build_object('pagadores', v_n,
    'frase', format('Queda decidido: %s sigue siendo a quien se factura en %s, aunque pague otra ficha. Motivo: %s.', v_origen, public._conta_cobro_mes_texto(p_mes), btrim(p_motivo)));
end $$;

-- 3 · Aceptar el pagador propuesto.
create or replace function public.conta_cobro_aceptar_pagador(p_company uuid, p_party uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_x record; v_ficha uuid; v_nom text; v_n int := 0; v_frases text[] := '{}'; v_origen text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  select name into v_origen from public.party where id = p_party and account_id = v_cuenta;
  if v_origen is null then raise exception 'Esa ficha no es de esta cuenta.' using errcode = 'P0002'; end if;
  for v_x in select distinct on (gc_cliente_id) * from public._conta_cobro_cuotas_vivas(p_company, p_party, p_mes)
              where gc_cliente_id is not null and (enlace <> 'atado' or en_party is null) order by gc_cliente_id loop
    -- La propuesta: la ficha del enlace propuesto o, si solo hay una candidata, esa. Con varias, que la elija una persona.
    select coalesce(en.party_id, case when cardinality(en.candidatas) = 1 then en.candidatas[1] end) into v_ficha
      from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = v_x.gc_cliente_id and en.estado <> 'sin_ficha';
    if v_ficha is null then
      raise exception 'Para el pagador % no hay una propuesta única: elige su ficha en «Asignar pagadores».', v_x.pagador using errcode = 'P0001';
    end if;
    select name into v_nom from public.party where id = v_ficha and account_id = v_cuenta;
    if v_nom is null then raise exception 'La ficha propuesta para % no es de esta cuenta.', v_x.pagador using errcode = 'P0002'; end if;
    perform public.conta_gc_enlace_confirmar(p_company, v_x.gc_cliente_id, v_ficha);
    v_n := v_n + 1; v_frases := v_frases || format('%s atado a la ficha «%s»', v_x.pagador, v_nom);
  end loop;
  if v_n = 0 then raise exception 'Los pagadores de % ya están atados: no hay nada que aceptar.', v_origen using errcode = 'P0001'; end if;
  return jsonb_build_object('pagadores', v_n, 'frase', array_to_string(v_frases, '; ') || '.');
end $$;

-- 4 · Usar el correo de GoCardless en una ficha sin correo.
create or replace function public.conta_cobro_usar_correo_gc(p_company uuid, p_party uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_correo text; v_actual text; v_nom text; v_origen text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  select name into v_origen from public.party where id = p_party and account_id = v_cuenta;
  if v_origen is null then raise exception 'Esa ficha no es de esta cuenta.' using errcode = 'P0002'; end if;
  select nullif(btrim(coalesce(email, '')), '') into v_actual from public.customer_fiscal where party_id = p_party and account_id = v_cuenta;
  if v_actual is not null then raise exception '% ya tiene correo para la factura (%): no se cambia.', v_origen, v_actual using errcode = 'P0001'; end if;
  -- El del pagador al que van más cuotas; sin correo útil no se inventa nada.
  select lower(btrim(g.correo)), g.nombre into v_correo, v_nom
    from public._conta_cobro_cuotas_vivas(p_company, p_party, p_mes) c
    join public.conta_gc_cliente g on g.company_id = p_company and g.gc_id = c.gc_cliente_id
   where nullif(btrim(coalesce(g.correo, '')), '') is not null and g.correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
   group by g.correo, g.nombre order by count(*) desc, g.correo limit 1;
  if v_correo is null then raise exception 'GoCardless no tiene un correo válido para el pagador de %.', v_origen using errcode = 'P0001'; end if;
  insert into public.customer_fiscal (party_id, account_id, email) values (p_party, v_cuenta, v_correo)
  on conflict (party_id) do update set email = excluded.email where public.customer_fiscal.account_id = v_cuenta;
  return jsonb_build_object('correo', v_correo, 'frase', format('La factura de %s irá a %s, el correo de %s en GoCardless.', v_origen, v_correo, coalesce(v_nom, 'su pagador')));
end $$;

-- 5 · Tipo de cliente. Sin p_tipo, el que dice el NIF si empieza por letra de sociedad; si no, hay que elegir.
create or replace function public.conta_cobro_tipo_cliente(p_company uuid, p_party uuid, p_tipo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nif text; v_tipo text := p_tipo; v_origen text; v_texto text; v_ya text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  select name, upper(btrim(coalesce(tax_id, ''))) into v_origen, v_nif from public.party where id = p_party and account_id = v_cuenta;
  if v_origen is null then raise exception 'Esa ficha no es de esta cuenta.' using errcode = 'P0002'; end if;
  if v_tipo is not null and v_tipo not in ('company', 'self_employed', 'person') then raise exception 'El tipo es sociedad, autónomo o particular.' using errcode = '22023'; end if;
  select entity_kind into v_ya from public.customer_fiscal where party_id = p_party and account_id = v_cuenta;
  if v_ya is not null then raise exception '% ya tiene el tipo de cliente dicho: no se cambia aquí.', v_origen using errcode = 'P0001'; end if;
  if v_tipo is null then
    if left(v_nif, 1) ~ '^[ABCDEFGHJNPQRSUVW]$' then v_tipo := 'company';
    else raise exception 'El NIF de % no dice si es autónomo o particular: elige uno.', v_origen using errcode = 'P0001'; end if;
  end if;
  insert into public.customer_fiscal (party_id, account_id, entity_kind) values (p_party, v_cuenta, v_tipo)
  on conflict (party_id) do update set entity_kind = excluded.entity_kind where public.customer_fiscal.account_id = v_cuenta;
  v_texto := case v_tipo when 'company' then 'sociedad' when 'self_employed' then 'autónomo' else 'particular' end;
  return jsonb_build_object('tipo', v_tipo, 'frase', format('%s queda como %s%s.', v_origen, v_texto, case when p_tipo is null then ' (por su NIF)' else '' end));
end $$;

revoke all on function public.conta_cobro_pasar_al_pagador(uuid, uuid, text) from public, anon;
revoke all on function public.conta_cobro_facturar_aqui(uuid, uuid, text, text) from public, anon;
revoke all on function public.conta_cobro_aceptar_pagador(uuid, uuid, text) from public, anon;
revoke all on function public.conta_cobro_usar_correo_gc(uuid, uuid, text) from public, anon;
revoke all on function public.conta_cobro_tipo_cliente(uuid, uuid, text) from public, anon;
grant execute on function public.conta_cobro_pasar_al_pagador(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_cobro_facturar_aqui(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function public.conta_cobro_aceptar_pagador(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_cobro_usar_correo_gc(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_cobro_tipo_cliente(uuid, uuid, text) to authenticated, service_role;
