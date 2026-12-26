-- supabase/migrations/20261226T1200_150p72_hoy_por_cuenta.sql
--
-- Sumied (Julio, 26/12) · «Hoy» del despacho, «Revisar» y el número del menú leían CLIENTE A CLIENTE lo que espera en cada
-- uno: con más de doscientos clientes, más de mil lecturas cada vez. Aquí, lo mismo para muchas empresas de una sola vez.
--
-- Solo AÑADE dos funciones de lectura: no crea tablas ni columnas, no escribe en ninguna y no cambia ninguna función.
--
--   · conta_hoy_empresas(cuenta, empresas, desde): una fila por empresa con lo de conta_pendientes (20261216T0100: facturas
--     para mirar y por aclarar, asientos por validar, bancos por confirmar y por aclarar) y lo hecho desde `desde` (lo que
--     leía inicioService.hechoDesdeAyer). La misma vara (regla 31): su prueba compara las cifras con las de conta_pendientes
--     y conta_pasadas_solas empresa a empresa. Lo de Compras no va: es de la cuenta entera (compras_mirar) y se lee una vez.
--     Con los permisos de quien la llama (la RLS de asientos y bancos deja ver solo sus empresas).
--   · _conta_hoy_facturas (interna): lo de facturas recibidas, con los permisos de conta_documentos_recibidos y de
--     conta_pasadas_solas (security definer), y con su misma guarda de cuenta.
--
-- Una parte que no se puede contar va null, como en conta_pendientes. Regla 9: todo filtra por account_id.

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

create or replace function public.conta_hoy_empresas(p_account uuid, p_empresas uuid[], p_desde timestamptz)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_facturas jsonb; v_asientos jsonb; v_bancos jsonb; v_hecho jsonb;
begin
  if p_account is null or not public.belongs_to_account(p_account) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if p_desde is null then raise exception 'Falta desde cuándo.' using errcode = '22023'; end if;

  begin
    select coalesce(jsonb_object_agg(f.company_id, jsonb_build_object('mirar', f.para_mirar, 'aclarar', f.por_aclarar, 'solas', f.solas)), '{}')
      into v_facturas from public._conta_hoy_facturas(p_account, p_empresas, p_desde) f;
  exception when others then v_facturas := null;
  end;

  -- «Para revisar» de Asientos, menos lo propuesto de una recibida (se decide en su sitio) y menos lo que espera.
  begin
    select coalesce(jsonb_object_agg(x.company_id, x.n), '{}') into v_asientos from (
      select e.company_id, count(*) as n
        from public.journal_entry e
       where e.account_id = p_account and e.company_id = any(p_empresas)
         and e.status in ('propuesto', 'borrador')
         and not (e.status = 'propuesto' and e.source_type = 'supplier_invoice')
         and not exists (select 1 from public.conta_motivos_para_validar(e.id))
       group by e.company_id) x;
  exception when others then v_asientos := null;
  end;

  begin
    select coalesce(jsonb_object_agg(x.company_id, jsonb_build_object('confirmar', x.confirmar, 'aclarar', x.aclarar)), '{}') into v_bancos from (
      select m.company_id, count(*) filter (where m.status = 'propuesto') as confirmar, count(*) filter (where m.status <> 'propuesto') as aclarar
        from public.bank_movement m
       where m.account_id = p_account and m.company_id = any(p_empresas)
         and m.status in ('propuesto', 'por_aclarar', 'pendiente', 'posible_repetido')
       group by m.company_id) x;
  exception when others then v_bancos := null;
  end;

  -- Lo hecho desde esa hora. Los validados van por firma: cuál es automática lo dice el cliente (esFirmaAutomatica).
  begin
    select jsonb_build_object(
      'firmas', (select coalesce(jsonb_object_agg(x.company_id, x.firmas), '{}') from (
         select y.company_id, jsonb_object_agg(y.firma, y.n) as firmas from (
           select e.company_id, coalesce(e.validated_by_name, '') as firma, count(*) as n from public.journal_entry e
            where e.account_id = p_account and e.company_id = any(p_empresas) and e.status = 'validado' and e.validated_at >= p_desde
            group by 1, 2) y group by y.company_id) x),
      'propuestos', (select coalesce(jsonb_object_agg(x.company_id, x.n), '{}') from (
         select e.company_id, count(*) as n from public.journal_entry e
          where e.account_id = p_account and e.company_id = any(p_empresas) and e.status = 'propuesto' and e.created_by is null and e.created_at >= p_desde
          group by 1) x),
      'datos', (select coalesce(jsonb_object_agg(x.company_id, x.n), '{}') from (
         select l.company_id, count(*) as n from public.ai_action_log l
          where l.account_id = p_account and l.company_id = any(p_empresas) and l.done_at >= p_desde and l.undone_at is null
          group by 1) x)) into v_hecho;
  exception when others then v_hecho := null;
  end;

  return (
    select coalesce(jsonb_object_agg(c.id, jsonb_build_object(
      'pendientes', jsonb_build_object(
        'facturas_para_mirar', case when v_facturas is not null then coalesce((v_facturas->c.id::text->>'mirar')::int, 0) end,
        'facturas_por_aclarar', case when v_facturas is not null then coalesce((v_facturas->c.id::text->>'aclarar')::int, 0) end,
        'asientos_por_validar', case when v_asientos is not null then coalesce((v_asientos->>c.id::text)::int, 0) end,
        'bancos_confirmar', case when v_bancos is not null then coalesce((v_bancos->c.id::text->>'confirmar')::int, 0) end,
        'bancos_aclarar', case when v_bancos is not null then coalesce((v_bancos->c.id::text->>'aclarar')::int, 0) end),
      'hecho', case when v_hecho is not null then jsonb_build_object(
        'firmas', coalesce(v_hecho->'firmas'->c.id::text, '{}'),
        'propuestos', coalesce((v_hecho->'propuestos'->>c.id::text)::int, 0),
        'datos', coalesce((v_hecho->'datos'->>c.id::text)::int, 0),
        'solas', case when v_facturas is not null then coalesce((v_facturas->c.id::text->>'solas')::int, 0) end) end)), '{}')
      from public.company c where c.account_id = p_account and c.id = any(p_empresas));
end $$;
comment on function public.conta_hoy_empresas(uuid, uuid[], timestamptz) is
  'Sumied (26/12): lo que espera a una persona y lo hecho desde una hora, de muchas empresas de la cuenta a la vez: {empresa: {pendientes, hecho}}. La misma vara que conta_pendientes (sin lo de Compras, que es de la cuenta entera) y que hechoDesdeAyer. Null = no se ha podido contar. Solo lee. La usan Hoy del despacho, Revisar y el número del menú.';
revoke all on function public.conta_hoy_empresas(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public.conta_hoy_empresas(uuid, uuid[], timestamptz) to authenticated;
