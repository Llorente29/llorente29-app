-- supabase/vuelta-atras/20261231T0100_ewktuk_hoy_facturas_ligera.down.sql
-- Deshace 20261231T0100_ewktuk_hoy_facturas_ligera.sql: _conta_hoy_facturas vuelve a llamar a conta_documentos_recibidos y se quita la ligera.

create or replace function public._conta_hoy_facturas(p_account uuid, p_empresas uuid[], p_desde timestamptz)
returns table (company_id uuid, para_mirar int, por_aclarar int, solas int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_ini date := (date_trunc('month', v_hoy) - interval '11 months')::date;
  v_fin date := (date_trunc('month', v_hoy) + interval '1 month' - interval '1 day')::date;
begin
  if p_account is null or not public.belongs_to_account(p_account) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  return query
  with e as materialized (
    select c.id from public.company c where c.account_id = p_account and c.id = any(p_empresas)
  ), con as materialized (
    -- Las que tienen alguna recibida de los 12 meses de ventanaParaRevisar sin su asiento validado: solo a esas se les
    -- pregunta a conta_documentos_recibidos, que es quien decide el estado de cada una (una vara, no dos). La que aún no
    -- tiene sociedad sale en todas, como en su pantalla. En las demás no espera ninguna.
    select e.id from e
     where exists (select 1 from public.supplier_invoice i
                    where i.account_id = p_account and (i.company_id = e.id or i.company_id is null)
                      and i.status not in ('anulada', 'descartada')
                      and coalesce(i.invoice_date, (i.created_at at time zone 'Europe/Madrid')::date) between v_ini and v_fin
                      and not exists (select 1 from public.journal_entry j
                                       where j.account_id = p_account and j.company_id = e.id and j.source_type = 'supplier_invoice'
                                         and j.source_id = i.id and j.status = 'validado'))
  ), n as materialized (
    select con.id, d.mirar, d.aclarar from con cross join lateral (
      select count(*) filter (where x->>'estado' = 'para_mirar')::int as mirar, count(*) filter (where x->>'estado' = 'por_aclarar')::int as aclarar
        from jsonb_array_elements(public.conta_documentos_recibidos(con.id, v_ini, v_fin)->'filas') x
       where x->>'tipo' = 'factura') d
  ), u as (
    -- conta_pasadas_solas: las que están hoy en esa sociedad y cuyo último cambio de sociedad, desde esa hora, lo hizo Sumied solo.
    select distinct on (si.id) si.id, si.company_id as de, c as x
      from public.supplier_invoice_change h
      join public.supplier_invoice si on si.id = h.supplier_invoice_id and si.account_id = p_account
      cross join lateral jsonb_array_elements(h.cambios) c
     where h.account_id = p_account and h.at >= p_desde and si.company_id = any(p_empresas) and c->>'campo' = 'sociedad'
     order by si.id, h.at desc
  ), s as (
    select u.de, count(*)::int as cuantas from u
     where coalesce((u.x->>'sola')::boolean, false) and (u.x->'ahora'->>'id')::uuid = u.de
     group by u.de
  )
  select e.id, coalesce(n.mirar, 0), coalesce(n.aclarar, 0), coalesce(s.cuantas, 0)
    from e left join n on n.id = e.id left join s on s.de = e.id;
end $$;
comment on function public._conta_hoy_facturas(uuid, uuid[], timestamptz) is
  'Interna de conta_hoy_empresas (26/12): por empresa, las facturas recibidas para mirar y por aclarar (la vara de conta_documentos_recibidos, 12 meses) y las que Sumied ha pasado solo de sociedad desde esa hora (la de conta_pasadas_solas). Solo lee.';
revoke all on function public._conta_hoy_facturas(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public._conta_hoy_facturas(uuid, uuid[], timestamptz) to authenticated;

drop function if exists public._conta_hoy_facturas_estado(uuid, uuid, date, date);
