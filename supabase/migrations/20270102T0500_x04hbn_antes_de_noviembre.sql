-- supabase/migrations/20270102T0500_x04hbn_antes_de_noviembre.sql
--
-- CLI30 · Los recibos de GoCardless de antes del 1/11/2026 sin pago comprobado no son «Debe» (Julio: «antes, la verdad es ERP10»), pero al quitar la
-- cifra antigua de las pantallas dejaban de verse. Se enseñan aparte, «Antes de noviembre, sin confirmar», con la misma cifra en todas partes.
--   conta_clientes_antes_de_noviembre(cuenta)   nueva, solo lee: la ÚNICA cuenta, para la lista, la ficha, las pantallas de la gestoría y la pestaña
--       de Bitrix24. Devueltos o fallidos antes de noviembre (sin un único cliente, con party_id vacío), sin cobrar después, sin marcar «cobrado por otra vía» ni «no se debe»,
--       sin recibo pagado en el banco, y de quien no tiene ya «deuda anterior» apuntada en esa empresa (esa sí es «Debe»).
-- No la lee ningún recibo, aviso ni recobro: es solo para enseñar. Nada en el camino del pedido. Sin tablas nuevas.
-- Además, apunta como «no se debe» el pendiente de la empresa cerrada que Julio dijo que quedara fuera (26/12).
-- Vuelta atrás: supabase/vuelta-atras/20270102T0500_x04hbn_antes_de_noviembre.down.sql

create or replace function public.conta_clientes_antes_de_noviembre(p_cuenta uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with permiso as (
    select p_cuenta as cuenta where coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(p_cuenta)
  ), cargo as (
    select d.empresa_id, d.gc_id, d.fecha, d.estado, round(d.importe * 100)::bigint as cent,
           case when array_length(d.clientes, 1) = 1 then d.clientes[1] end as party_id
      from public.conta_consulta_cargo_devuelto d
     where d.cuenta_id = (select cuenta from permiso) and d.fecha < date '2026-11-01'
       and d.otra_via is null and not d.cobrado_despues
       and not exists (select 1 from public.conta_banco_cobro_recibo r where r.company_id = d.empresa_id and r.gc_id = d.gc_id)
       and not exists (select 1 from public.conta_gc_cobro_no_debido n where n.company_id = d.empresa_id and n.gc_id = d.gc_id)
  )
  select coalesce(jsonb_agg(jsonb_build_object('party_id', c.party_id, 'empresa_id', c.empresa_id, 'gc_id', c.gc_id, 'fecha', c.fecha, 'cent', c.cent,
           'estado', c.estado) order by c.party_id, c.fecha, c.gc_id), '[]'::jsonb)
    from cargo c
   where not exists (select 1 from public.conta_deuda_anterior x where x.company_id = c.empresa_id and x.party_id = c.party_id and x.quitada_at is null)
$$;
revoke all on function public.conta_clientes_antes_de_noviembre(uuid) from public, anon;
grant execute on function public.conta_clientes_antes_de_noviembre(uuid) to authenticated, service_role;
comment on function public.conta_clientes_antes_de_noviembre(uuid) is
  'CLI30 · Recibos de GoCardless de antes del 1/11/2026 sin pago comprobado, uno a uno. Solo para enseñarlos aparte: no suman en «Debe» ni se reclaman.';

insert into public.conta_gc_cobro_no_debido (company_id, gc_id, account_id, fecha, motivo, quien_name)
select d.empresa_id, d.gc_id, d.cuenta_id, date '2026-12-26', 'Empresa cerrada: su pendiente queda fuera.', 'Julio (26/12/2026)'
  from public.conta_consulta_cargo_devuelto d
 where d.cuenta_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and d.clientes = array['e4b4dbcf-576d-449e-bee1-a2dac2835435'::uuid]
   and d.fecha < date '2026-11-01' and d.otra_via is null and not d.cobrado_despues
   and not exists (select 1 from public.conta_banco_cobro_recibo r where r.company_id = d.empresa_id and r.gc_id = d.gc_id)
on conflict do nothing;
