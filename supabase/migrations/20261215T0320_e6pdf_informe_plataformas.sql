-- supabase/migrations/20261215T0320_e6pdf_informe_plataformas.sql
--
-- E6pdf · Lo que cuestan las plataformas y lo que vende cada marca en un mes, para la página «Marcas, locales y
-- plataformas» del «Informe para el cliente» (maqueta E6, PDF Informe_octubre_2026_LLORENTE29_FOOD.pdf, aprobada por
-- Julio el 07/12). conta_informe_cliente da la analítica por marca neta y sin las subcuentas; esto da lo que falta, a
-- nivel de subcuenta. Una función nueva que SOLO LEE (security invoker, con la RLS de quien lee). No cambia ninguna
-- tabla ni ninguna función que ya exista.
--
-- De dónde sale cada cosa (lo validado del mes, sin regularización ni cierre: _conta_informe_apuntes, clase «normal»):
--   · Comisión: cada subcuenta de la 623 con saldo cuya plataforma se conoce: el canal del tercero con papel de
--     plataforma (party_role «platform» con canal) que más asientos tiene con esa subcuenta en los 12 meses hasta el mes.
--     La 623 que NO es de una plataforma (Julio, 08/12: Catcher es reparto, «el market que envía los pedidos a los
--     repartidores», no una plataforma) sale aparte, en «otros_623», con el tercero que más asientos tiene con ella (o el
--     nombre de la subcuenta): no cuenta en lo que cuestan las plataformas.
--   · Promociones: lo apuntado en la subcuenta de promociones de cada canal (conta_ventas_canal_cuenta, papel
--     «promociones»), en positivo (lo que cuesta).
--   · Ventas de marcas (antes de promociones): las 700 sin las subcuentas de promociones, por la marca del apunte; sin
--     marca, aparte. Las devoluciones (708) no restan aquí: es lo vendido, como la maqueta.

create or replace function public.conta_informe_plataformas(p_company uuid, p_mes date)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_desde date := date_trunc('month', p_mes)::date;
  v_hasta date := (date_trunc('month', p_mes) + interval '1 month' - interval '1 day')::date;
  v_plat jsonb; v_otros jsonb; v_marcas jsonb;
begin
  if not exists (select 1 from public.company where id = p_company) then
    raise exception 'No ves esa empresa.' using errcode = '42501';
  end if;

  with ap as (
    select a.* from public._conta_informe_apuntes(p_company, v_desde, v_hasta) a where a.clase = 'normal'
  ), promo as (
    select v.channel_id, v.company_account_id from public.conta_ventas_canal_cuenta v where v.company_id = p_company and v.papel = 'promociones'
  ), com as (
    select company_account_id, code, name, round(sum(debe - haber), 2) as importe
      from ap where tc like '623%' group by 1, 2, 3 having round(sum(debe - haber), 2) <> 0
  ), quien as (
    select l.company_account_id, pr.channel_id, p.name as tercero, count(distinct l.entry_id) as n
      from public.journal_line l
      join public.journal_entry e on e.id = l.entry_id
      join public.journal_line l2 on l2.entry_id = l.entry_id and l2.party_id is not null
      join public.party p on p.id = l2.party_id
      left join public.party_role pr on pr.party_id = p.id and pr.role = 'platform' and pr.channel_id is not null
     where e.company_id = p_company and e.status in ('validado', 'anulado')
       and e.entry_date between (v_desde - interval '11 months')::date and v_hasta
       and l.company_account_id in (select company_account_id from com)
     group by 1, 2, 3
  ), eleg as (
    select distinct on (company_account_id) company_account_id, channel_id, tercero
      from quien order by company_account_id, (channel_id is not null) desc, n desc, tercero
  ), filas as (
    -- Solo la 623 de una plataforma (con canal); la demás va en «otros_623».
    select el.channel_id::text as clave, el.channel_id, ch.name as nombre, ch.slug, c.importe as comision, 0::numeric as promociones, c.code as cuenta
      from com c
      join eleg el on el.company_account_id = c.company_account_id and el.channel_id is not null
      join public.sales_channel ch on ch.id = el.channel_id
    union all
    select pm.channel_id::text, pm.channel_id, ch.name, ch.slug, 0, round(sum(ap.debe - ap.haber), 2), min(ap.code)
      from promo pm
      join ap on ap.company_account_id = pm.company_account_id
      join public.sales_channel ch on ch.id = pm.channel_id
     group by pm.channel_id, ch.name, ch.slug
  ), plat as (
    select clave, max(channel_id::text) as canal_id, max(nombre) as nombre, max(slug) as slug, sum(comision) as comision, sum(promociones) as promociones,
           jsonb_agg(distinct cuenta) filter (where cuenta is not null) as cuentas
      from filas group by clave
     having round(sum(comision), 2) <> 0 or round(sum(promociones), 2) <> 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('clave', clave, 'canal_id', canal_id, 'nombre', nombre, 'slug', slug, 'comision', comision,
                                               'promociones', promociones, 'cuentas', cuentas)
                            order by comision + promociones desc, nombre), '[]')
    into v_plat from plat;

  -- La 623 que no es de ninguna plataforma (reparto, otros servicios): aparte.
  with ap as (
    select a.* from public._conta_informe_apuntes(p_company, v_desde, v_hasta) a where a.clase = 'normal'
  ), com as (
    select company_account_id, code, name, round(sum(debe - haber), 2) as importe
      from ap where tc like '623%' group by 1, 2, 3 having round(sum(debe - haber), 2) <> 0
  ), quien as (
    select l.company_account_id, pr.channel_id, p.name as tercero, count(distinct l.entry_id) as n
      from public.journal_line l
      join public.journal_entry e on e.id = l.entry_id
      join public.journal_line l2 on l2.entry_id = l.entry_id and l2.party_id is not null
      join public.party p on p.id = l2.party_id
      left join public.party_role pr on pr.party_id = p.id and pr.role = 'platform' and pr.channel_id is not null
     where e.company_id = p_company and e.status in ('validado', 'anulado')
       and e.entry_date between (v_desde - interval '11 months')::date and v_hasta
       and l.company_account_id in (select company_account_id from com)
     group by 1, 2, 3
  ), eleg as (
    select distinct on (company_account_id) company_account_id, channel_id, tercero
      from quien order by company_account_id, (channel_id is not null) desc, n desc, tercero
  )
  select coalesce(jsonb_agg(jsonb_build_object('cuenta', c.code, 'nombre', coalesce(el.tercero, c.name), 'importe', c.importe) order by c.importe desc), '[]')
    into v_otros
    from com c left join eleg el on el.company_account_id = c.company_account_id
   where el.channel_id is null;

  with ap as (
    select a.* from public._conta_informe_apuntes(p_company, v_desde, v_hasta) a where a.clase = 'normal'
  ), m as (
    select ap.brand_id, b.name, round(sum(ap.haber - ap.debe), 2) as ventas
      from ap left join public.brand b on b.id = ap.brand_id
     where ap.tc like '700%'
       and ap.company_account_id not in (select v.company_account_id from public.conta_ventas_canal_cuenta v where v.company_id = p_company and v.papel = 'promociones')
     group by 1, 2 having round(sum(ap.haber - ap.debe), 2) <> 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', brand_id, 'nombre', name, 'ventas', ventas) order by (brand_id is null), ventas desc), '[]')
    into v_marcas from m;

  return jsonb_build_object('mes', to_char(v_desde, 'YYYY-MM'), 'plataformas', v_plat, 'otros_623', v_otros, 'marcas', v_marcas);
end;
$$;
comment on function public.conta_informe_plataformas(uuid, date) is
  'E6pdf. Para el «Informe para el cliente» de un mes: lo que cuesta cada plataforma (comisión: cada subcuenta de la 623 con su canal, por el tercero plataforma que más asientos tiene con ella en 12 meses; promociones: la subcuenta de promociones de cada canal), la 623 que no es de ninguna plataforma aparte (otros_623: reparto, otros servicios) y lo que vende cada marca antes de promociones (las 700 sin las de promociones, por la marca del apunte; sin marca aparte). Lo validado del mes, sin regularización ni cierre. Solo lee; con la RLS de quien lee.';
revoke all on function public.conta_informe_plataformas(uuid, date) from public, anon;
grant execute on function public.conta_informe_plataformas(uuid, date) to authenticated;
