-- supabase/migrations/20261219T1130_7f3n2p_cb1_cobro_comprobar.sql
--
-- CB1 · «Así se le cobra»: la comprobación del cobro de cada ficha (diseño aprobado por Julio 19/12, cobro_ficha_cb.md).
-- SOLO AÑADE funciones de LECTURA. No cambia ninguna tabla, fila ni función existente. Nada en el camino del pedido.
--
--   _conta_cobro_comprobar_filas(p_company, p_mes, p_party) · el cálculo, una sola vez (regla 31: la ficha, «Revisar el cobro» y el
--                                                              control nocturno leerán esta misma vara). Nadie la llama desde fuera.
--   conta_cobro_comprobar(p_company, p_mes)                 · todas las fichas con cuota ese mes + el resumen (listas, frenan, avisos).
--   conta_cobro_comprobar_ficha(p_company, p_mes, p_party)  · una ficha (la tarjeta «Así se le cobra»); mismo cálculo, mismas filas.
--
-- Las 10 comprobaciones (nivel: frena · frena_envio · aviso):
--   1 mandato firmado y vivo (frena) · 2 pagador de GoCardless atado a una ficha (frena) · 3 se factura a quien paga (frena)
--   4 cada cuota con servicio y precio (frena) · 5 correo para la factura (frena_envio) · 6 retención coherente con el tipo (frena)
--   7 NIF y dirección fiscal (frena) · 8 mismo titular que la última factura del pagador (aviso)
--   9 correo de la factura distinto del correo del pagador (aviso) · 10 tipo de cliente dicho (aviso)
-- «Paga por» (decisión guardada de que se factura a otra ficha) llega en CB3: hasta entonces, facturar a quien no paga frena siempre.
-- Cuota = línea viva de conta_linea en el mes (desde ≤ fin de mes, hasta ≥ inicio, sin baja antes del mes). Las cuotas de paquete
-- (conta_cliente_paquete) no se miran aquí: la población de Anny y de QBO es toda de líneas.
-- Regla 9: todo filtrado por la cuenta de la empresa. Permiso: quien es de la cuenta, o el servidor.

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
         (select count(*) filter (where pg.gc_party is not null and pg.gc_party <> f.party_id) from pg where pg.party_id = f.party_id) as otro_paga,
         (select string_agg(coalesce(pg.nombre, pg.gc_cliente_id), ' · ') filter (where pg.gc_party is not null and pg.gc_party <> f.party_id) from pg where pg.party_id = f.party_id) as otro_paga_nom,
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
         case when d.n_pagadores = 0 then 'Sus cuotas no cuelgan de ninguna suscripción de GoCardless.' else 'Sin mandato vivo: ' || coalesce(d.sin_mandato_nom, '') || '.' end, 'Pedir o renovar el mandato'),
      (2, 'pagador_atado', 'frena', d.sin_atar = 0 and d.n_pagadores > 0, 'El pagador de GoCardless está atado a una ficha',
         case when d.n_pagadores = 0 then 'Sin pagador de GoCardless.' else 'Sin atar a una ficha: ' || coalesce(d.sin_atar_nom, '') || '.' end, 'Aceptar o elegir el pagador'),
      (3, 'factura_a_quien_paga', 'frena', d.otro_paga = 0, 'Se factura a quien paga',
         'Paga ' || coalesce(d.otro_paga_nom, '') || '; la cuota está en la ficha de ' || d.nombre || '.', 'Pasar las cuotas a la ficha del pagador'),
      (4, 'cuota_con_precio', 'frena', not coalesce(d.cuota_sin_precio, false), 'Cada cuota tiene servicio y precio',
         'Sin servicio o sin precio: ' || coalesce(d.cuotas_mal, '') || '.', 'Poner el servicio o el precio'),
      (5, 'correo_factura', 'frena_envio', nullif(btrim(coalesce(d.email, '')), '') is not null, 'Hay correo para la factura',
         case when d.correos_pagador is not null then 'GoCardless tiene ' || d.correos_pagador || '.' else 'La ficha no tiene correo de facturas.' end, 'Usar el correo de GoCardless'),
      (6, 'retencion', 'frena',
         case when (select entity_kind from e) is distinct from 'self_employed' then true
              when d.tipo in ('company', 'self_employed') then d.ret_code in ('profesional', 'profesional_inicio')
              else true end,   -- sin tipo no se puede juzgar la retención: lo dice la comprobación 10
         'La retención casa con el tipo de cliente',
         'Es ' || case d.tipo when 'company' then 'una sociedad' else 'un autónomo' end || ' y no tiene retención profesional.', 'Corregir la retención'),
      (7, 'nif_direccion', 'frena', nullif(btrim(coalesce(d.nif, '')), '') is not null and d.calle is not null and d.cp is not null and d.ciudad is not null, 'Tiene NIF y dirección fiscal',
         'Falta ' || concat_ws(', ', case when nullif(btrim(coalesce(d.nif, '')), '') is null then 'el NIF' end, case when d.calle is null then 'la calle' end,
                               case when d.cp is null then 'el código postal' end, case when d.ciudad is null then 'la ciudad' end) || '.', 'Completar los datos fiscales'),
      (8, 'mismo_titular', 'aviso', d.titular_distinto = 0, 'Mismo titular que la última factura',
         case when coalesce(d.sin_factura_previa, false) then 'No hay una factura anterior de su pagador para comparar.' else 'La última factura de su pagador fue a otra ficha.' end, 'Confirmar a quién se factura'),
      (9, 'correo_distinto', 'aviso', d.correos_pagador is null or nullif(btrim(coalesce(d.email, '')), '') is null, 'El correo de la factura es el del pagador',
         'La factura irá a ' || coalesce(d.email, '') || ' y GoCardless tiene ' || coalesce(d.correos_pagador, '') || '.', 'Elegir el correo'),
      (10, 'tipo_cliente', 'aviso', d.tipo_dicho is not null, 'Tipo de cliente dicho',
         'Sin tipo de cliente' || case when d.tipo = 'company' then ' (el NIF parece de sociedad)' else '' end || '.', 'Elegir el tipo')
    ) as k(orden, clave, nivel, ok, titulo, detalle, arreglo)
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
                  'mandato', g.mandato_ultimo, 'cuenta_final', g.cuenta_final, 'banco', g.banco) from pg g where g.party_id = d.party_id order by g.cuotas desc, g.gc_cliente_id limit 1),
    'nota', (select jsonb_build_object('lineas', n.lineas, 'base_cent', n.base, 'iva_cent', n.iva, 'ret_cent', n.ret, 'total_cent', n.base + n.iva - n.ret) from nota n where n.party_id = d.party_id),
    'frenan', (select count(*) from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso'),
    'avisos', (select count(*) from c where c.party_id = d.party_id and not c.ok and c.nivel = 'aviso'),
    'estado', case when exists (select 1 from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso') then 'frena'
                   when exists (select 1 from c where c.party_id = d.party_id and not c.ok) then 'aviso' else 'lista' end,
    'comprobaciones', (select jsonb_agg(jsonb_build_object('orden', c.orden, 'clave', c.clave, 'nivel', c.nivel, 'ok', c.ok, 'titulo', c.titulo,
                          'detalle', case when c.ok then null else c.detalle end, 'arreglo', case when c.ok then null else c.arreglo end) order by c.orden)
                         from c where c.party_id = d.party_id)
  ) order by (exists (select 1 from c where c.party_id = d.party_id and not c.ok and c.nivel <> 'aviso')) desc, d.nombre), '[]'::jsonb)
  from d
$$;

create or replace function public.conta_cobro_comprobar(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_filas jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_filas := public._conta_cobro_comprobar_filas(p_company, p_mes, null);
  return jsonb_build_object('mes', p_mes, 'empresa', p_company,
    'fichas', (select count(*) from jsonb_array_elements(v_filas)),
    'listas', (select count(*) from jsonb_array_elements(v_filas) x where x ->> 'estado' <> 'frena'),
    'frenan', (select count(*) from jsonb_array_elements(v_filas) x where x ->> 'estado' = 'frena'),
    'con_aviso', (select count(*) from jsonb_array_elements(v_filas) x where x ->> 'estado' = 'aviso'),
    'filas', v_filas);
end $$;

create or replace function public.conta_cobro_comprobar_ficha(p_company uuid, p_mes text, p_party uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_party is null then raise exception 'Falta la ficha.' using errcode = '22023'; end if;
  return coalesce(public._conta_cobro_comprobar_filas(p_company, p_mes, p_party) -> 0, 'null'::jsonb);
end $$;

revoke all on function public._conta_cobro_comprobar_filas(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.conta_cobro_comprobar(uuid, text) from public, anon;
grant execute on function public.conta_cobro_comprobar(uuid, text) to authenticated, service_role;
revoke all on function public.conta_cobro_comprobar_ficha(uuid, text, uuid) from public, anon;
grant execute on function public.conta_cobro_comprobar_ficha(uuid, text, uuid) to authenticated, service_role;
