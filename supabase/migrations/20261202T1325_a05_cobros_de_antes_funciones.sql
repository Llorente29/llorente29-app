-- supabase/migrations/20261202T1325_a05_cobros_de_antes_funciones.sql
--
-- A05 · Lo cobrado en el mes lleva factura del mes (Julio, 02/12). SOLO AÑADE dos funciones (la 1330, que va después,
-- las usa en conta_qbo_relacion_del_mes; la pantalla «Facturar el mes» y la edge conta-cegid-mandar, también):
--   · _conta_gc_cobros_de_antes(empresa, mes): los cobros de GoCardless de antes del mes (confirmed o paid_out) que se
--     pagan en una remesa del mes (conta_gc_payout.llegada) y no tienen factura: sin incidencia viva en Cegid de otro mes,
--     sin factura de Sumied (conta_gc_cobro_factura) y sin factura de Cegid de su cliente por ese importe desde el mes del
--     cobro. Si ya se mandó en este mes, sigue siendo de este mes. Solo desde el primer mes que la empresa factura con
--     Sumied (como R23n). Solo service_role.
--   · conta_gc_cobros_de_antes(empresa, mes): lo mismo para la pantalla, con su permiso.
-- No escribe en ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1325_a05_cobros_de_antes_funciones.down.sql

-- 1 · Los cobros de antes que se facturan en este mes.
create or replace function public._conta_gc_cobros_de_antes(p_company uuid, p_mes date)
returns table (gc_id text, fecha date, llegada date, importe numeric, cliente integer)
language sql stable security definer set search_path = public as $$
  with desde as (
    -- El primer mes que la empresa factura con Sumied (algo mandado a Cegid desde aquí); sin nada, este.
    select coalesce((select min((i.mes || '-01')::date) from public.conta_cegid_incidencia i where i.company_id = p_company), p_mes) d
  ), c as (
    select g.gc_id, g.fecha, p.llegada, g.importe,
           (select cc.codigo_cliente from public.conta_gc_mandato mm
              join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
              join public.conta_cobro_cliente cc on cc.company_id = mm.company_id and cc.party_id = gcl.party_id
             where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id and cc.codigo_cliente is not null limit 1) cliente
      from public.conta_gc_cobro g
      join public.conta_gc_payout p on p.company_id = g.company_id and p.gc_id = g.payout_gc_id
     where g.company_id = p_company and g.estado in ('confirmed', 'paid_out')
       and p_mes = date_trunc('month', p_mes)::date and p_mes >= (select d from desde)
       and g.fecha < p_mes and p.llegada >= p_mes and p.llegada < (p_mes + interval '1 month')::date
  )
  -- Ya mandado en ESTE mes: es de este mes (sigue en la lista aunque luego tenga su factura). Si no: sin incidencia viva de
  -- otro mes, sin factura de Sumied y sin factura de Cegid de su cliente por ese importe desde el mes del cobro.
  select c.gc_id, c.fecha, c.llegada, c.importe, c.cliente from c
   where exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.gc_cobro_id = c.gc_id
                   and i.estado in ('mandando', 'mandada', 'facturada') and i.mes = to_char(p_mes, 'YYYY-MM'))
      or (not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.gc_cobro_id = c.gc_id
                        and i.estado in ('mandando', 'mandada', 'facturada'))
          and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = p_company and f.gc_id = c.gc_id)
          and not exists (select 1 from public.conta_cegid_factura f where f.company_id = p_company and c.cliente is not null and f.cliente = c.cliente
                            and round(f.total * 100) = round(c.importe * 100)
                            and f.fecha_cegid >= to_char(date_trunc('month', c.fecha), 'YYYYMMDD')::bigint))
   order by c.fecha, c.gc_id
$$;
comment on function public._conta_gc_cobros_de_antes(uuid, date) is
  'A05 (Julio, 02/12) · Lo cobrado en el mes lleva factura del mes: los cobros de GoCardless de antes del mes que se pagan en una remesa del mes y no tienen factura (ni incidencia viva de otro mes, ni factura de Sumied, ni factura de Cegid de su cliente por ese importe desde el mes del cobro). Desde el primer mes que la empresa factura con Sumied. Lo usan conta_qbo_relacion_del_mes, conta_gc_cobros_de_antes y la edge conta-cegid-mandar.';
revoke all on function public._conta_gc_cobros_de_antes(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_gc_cobros_de_antes(uuid, date) to service_role;

create or replace function public.conta_gc_cobros_de_antes(p_company uuid, p_mes date)
returns table (gc_id text, fecha date, llegada date, importe numeric, cliente integer)
language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  return query select * from public._conta_gc_cobros_de_antes(p_company, p_mes);
end $$;
comment on function public.conta_gc_cobros_de_antes(uuid, date) is
  'A05 · Para «Facturar el mes»: los cobros de GoCardless de antes del mes, pagados en una remesa del mes y sin factura, que se facturan en este mes (_conta_gc_cobros_de_antes). Solo quien es de la cuenta.';
revoke all on function public.conta_gc_cobros_de_antes(uuid, date) from public, anon;
grant execute on function public.conta_gc_cobros_de_antes(uuid, date) to authenticated, service_role;
