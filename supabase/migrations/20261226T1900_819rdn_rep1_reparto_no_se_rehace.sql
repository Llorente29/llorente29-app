-- supabase/migrations/20261226T1900_819rdn_rep1_reparto_no_se_rehace.sql
--
-- REP1 · EL REPARTO DE LOS PAGOS DEL BANCO NO SE REHACE, Y UNA CUOTA DEVUELTA PUEDE «NO DEBERSE» (Julio, 26/12/2026).
-- K14 recalculaba cada noche a qué recibo devuelto paga cada entrada del banco, siempre el más antiguo de la historia, y no se enteraba
-- del cliente elegido en «Facturar el mes»: pagos ya facturados dejaban su recibo como deuda. El motor (porBanco.ts) lee ahora de aquí
-- lo ya repartido, que se queda, y ese cliente.
--
--   1 · AÑADE la tabla conta_gc_cobro_no_debido: la cuota devuelta que una persona dice que no se debe (un trabajador ya de baja). No es un pago.
--   2 · AÑADE conta_banco_cobros_reparto(empresa): lo repartido, el cliente de «Facturar el mes» y lo que no se debe. Solo lee.
--   3 · CAMBIA, con su respaldo, _conta_cuota_devuelta_pagada (una cuota que no se debe deja de ser deuda, por «no_se_debe») y
--       _conta_recibo_via_en_palabras (cómo se dice).
-- La tabla nace vacía: ninguna cifra cambia al aplicarla. Nada en el camino del pedido. Se puede pasar dos veces.
-- cambia: public._conta_cuota_devuelta_pagada · prueba: supabase/staging/sql/20261226_rep1_reparto_prueba.sql
-- cambia: public._conta_recibo_via_en_palabras · prueba: supabase/staging/sql/20261226_rep1_reparto_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1900_819rdn_rep1_reparto_no_se_rehace.down.sql

-- 1 · Lo que no se debe -----------------------------------------------------------------------------------------------------------
create table if not exists public.conta_gc_cobro_no_debido (
  company_id uuid not null references public.company(id) on delete cascade,
  gc_id text not null check (length(gc_id) between 1 and 80),
  account_id uuid not null references public.accounts(id) on delete cascade,
  fecha date not null,
  motivo text not null check (length(btrim(motivo)) between 3 and 300),
  quien_name text not null,
  cuando timestamptz not null default now(),
  primary key (company_id, gc_id)
);
comment on table public.conta_gc_cobro_no_debido is 'REP1 · Cuotas devueltas de GoCardless que no se deben, con quién lo dijo y por qué. No es un pago: solo dejan de ser deuda.';
create index if not exists conta_gc_cobro_no_debido_cuenta on public.conta_gc_cobro_no_debido (account_id);
alter table public.conta_gc_cobro_no_debido enable row level security;
drop policy if exists conta_gc_cobro_no_debido_leer on public.conta_gc_cobro_no_debido;
create policy conta_gc_cobro_no_debido_leer on public.conta_gc_cobro_no_debido for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_gc_cobro_no_debido from public, anon, authenticated;
grant select on public.conta_gc_cobro_no_debido to authenticated;
grant all on public.conta_gc_cobro_no_debido to service_role;

-- 2 · Lo que el motor necesita para no rehacer ------------------------------------------------------------------------------------
create or replace function public.conta_banco_cobros_reparto(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_c public.company;
begin
  v_c := public._conta_banco_cobro_empresa(p_company);
  return jsonb_build_object(
    'repartidos', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', x.movement_id, 'party_id', x.party_id, 'recibos', x.recibos) order by x.movement_id)
        from (select b.movement_id, b.party_id, jsonb_agg(r.gc_id order by g.fecha nulls last, r.gc_id) recibos
                from public.conta_banco_cobro b
                join public.conta_banco_cobro_recibo r on r.company_id = b.company_id and r.movement_id = b.movement_id
                left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
               where b.company_id = v_c.id and b.estado = 'casado' and b.party_id is not null
               group by b.movement_id, b.party_id) x), '[]'::jsonb),
    -- El cliente que una persona eligió al facturar ese cobro, si su código es de una sola ficha; lo que facturó de recargo, y si es lo último que se decidió.
    'facturan', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', substr(d.clave, 5), 'party_id', c.party_id, 'el', (d.at at time zone 'Europe/Madrid')::date,
               'ultima', b.decidido_en is null or d.at > b.decidido_en,
               'recargo', coalesce((select sum(l.cent) from public.conta_banco_decision_linea l
                                     where l.company_id = d.company_id and l.clave = d.clave and l.concepto in ('0018', '00018')), 0) / 100.0) order by d.clave)
        from public.conta_banco_decision d
        join lateral (select min(k.party_id::text)::uuid party_id from public.conta_cobro_cliente k
                       where k.company_id = d.company_id and k.codigo_cliente = d.cliente and k.party_id is not null having count(distinct k.party_id) = 1) c on true
        left join public.conta_banco_cobro b on b.company_id = d.company_id and b.movement_id::text = substr(d.clave, 5)
       where d.company_id = v_c.id and d.decision = 'facturar' and d.clave like 'mov:%'), '[]'::jsonb),
    'no_debidos', coalesce((select jsonb_agg(n.gc_id order by n.gc_id) from public.conta_gc_cobro_no_debido n where n.company_id = v_c.id), '[]'::jsonb));
end $$;
comment on function public.conta_banco_cobros_reparto(uuid) is 'REP1 · Lo que cada entrada del banco ya paga, el cliente elegido en «Facturar el mes» y las cuotas que no se deben. Lo lee K14 (porBancoBd.ts).';
revoke all on function public.conta_banco_cobros_reparto(uuid) from public, anon;
grant execute on function public.conta_banco_cobros_reparto(uuid) to authenticated, service_role;

-- 3 · Una cuota que no se debe no es deuda ----------------------------------------------------------------------------------------
select public._respaldar_funcion('public._conta_cuota_devuelta_pagada(uuid,text)', '20261226T1900_819rdn_rep1_reparto_no_se_rehace');
select public._respaldar_funcion('public._conta_recibo_via_en_palabras(text)', '20261226T1900_819rdn_rep1_reparto_no_se_rehace');

create or replace function public._conta_cuota_devuelta_pagada(p_company uuid, p_gc_id text)
returns table (el date, por text, via text)
language sql stable set search_path = public as $pagada$
  with b as (
    select g.company_id, g.gc_id, g.mandato_gc_id, g.fecha, round(g.importe * 100)::int cent,
           lower(btrim(coalesce(s.nombre, g.descripcion))) concepto
      from public.conta_gc_cobro g
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
     where g.company_id = p_company and g.gc_id = p_gc_id
  )
  select p.el, p.por, p.via from (
    -- «Pagado por otra vía», apuntado a mano
    select o.fecha el, 'otra_via'::text por,
           case o.via when 'efectivo' then 'efectivo' when 'portal_tarjeta' then 'tarjeta' else 'transferencia' end via, 1 orden
      from public.conta_gc_cobro_otra_via o where o.company_id = p_company and o.gc_id = p_gc_id
    union all
    -- REP1 · No se debe (lo dijo una persona): no es un pago, pero deja de ser deuda.
    select n.fecha, 'no_se_debe', 'no_se_debe', 0
      from public.conta_gc_cobro_no_debido n where n.company_id = p_company and n.gc_id = p_gc_id
    union all
    -- Un cobro del banco casado a ESTA cuota (K14)
    select bc.fecha, 'banco', case when bc.via in ('tarjeta', 'bizum') then bc.via else 'transferencia' end, 2
      from public.conta_banco_cobro_recibo br
      join public.conta_banco_cobro bc on bc.company_id = br.company_id and bc.movement_id = br.movement_id
     where br.company_id = p_company and br.gc_id = p_gc_id
    union all
    -- Un cargo NUEVO de GoCardless por ella: suelto, del mismo mandato, posterior, cobrado, mismo importe y concepto, y que
    -- no encaje con ninguna otra devuelta (si encaja con dos, hay duda y no paga ninguna).
    select n.fecha, 'gocardless', 'gocardless', 3
      from b
      join public.conta_gc_cobro n on n.company_id = b.company_id and n.mandato_gc_id = b.mandato_gc_id and n.suscripcion_gc_id is null
       and n.gc_id <> b.gc_id and n.fecha > b.fecha and n.estado in ('confirmed', 'paid_out')
       and round(n.importe * 100)::int = b.cent and b.concepto is not null and b.concepto <> '' and lower(btrim(n.descripcion)) = b.concepto
     where (select count(*) from public.conta_gc_cobro d
              left join public.conta_gc_suscripcion ds on ds.company_id = d.company_id and ds.gc_id = d.suscripcion_gc_id
             where d.company_id = n.company_id and d.mandato_gc_id = n.mandato_gc_id and d.gc_id <> n.gc_id and d.fecha < n.fecha
               and d.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled')
               and round(d.importe * 100)::int = round(n.importe * 100)::int
               and lower(btrim(coalesce(ds.nombre, d.descripcion))) = lower(btrim(n.descripcion))) = 1
  ) p
  order by p.el, p.orden
  limit 1
$pagada$;

CREATE OR REPLACE FUNCTION public._conta_recibo_via_en_palabras(p_via text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case p_via
    when 'transferencia' then 'por transferencia' when 'bizum' then 'por Bizum' when 'tarjeta' then 'con tarjeta'
    when 'efectivo' then 'en efectivo' when 'gocardless' then 'con un cargo nuevo de GoCardless'
    when 'no_se_debe' then 'nadie, porque no se debe: lo quitó el despacho'
    else 'por ' || coalesce(nullif(btrim(p_via), ''), 'otra vía') end
$function$;
