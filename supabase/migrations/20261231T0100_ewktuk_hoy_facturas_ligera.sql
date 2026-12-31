-- supabase/migrations/20261231T0100_ewktuk_hoy_facturas_ligera.sql
-- cambia: public._conta_hoy_facturas · prueba: supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql
--
-- TIEMPOS (31/12) · «Hoy»: conta_hoy_empresas sigue dando 500 por pasar de 8 s cuando otra cosa carga la base (una lectura completa de 385
-- empresas cuesta ~40 s de CPU). Por cada empresa, _conta_hoy_facturas llama a conta_documentos_recibidos, que arma TODA la pantalla de documentos
-- (fila con 20 campos, cuenta entendida, lo aprendido por proveedor, facturas previas, recepciones de compra, esperadas, correo…) para quedarse
-- solo con dos números: las facturas «para mirar» y «por aclarar».
--
-- 1. AÑADE _conta_hoy_facturas_estado(cuenta, empresa, desde, hasta): esos dos números, con LA MISMA REGLA de estado que el `case` de
--    conta_documentos_recibidos (descartada, traída en prueba, ya estaba, en Diez, apuntada, apuntada en libros, por aclarar, ¿de quién es?, para mirar),
--    mismas filas de partida y misma guarda de cuenta, sin armar lo que no cuenta.
-- 2. CAMBIA _conta_hoy_facturas (misma firma, mismo resultado): llama a la nueva en vez de a conta_documentos_recibidos.
--
-- conta_documentos_recibidos NO se toca (la usan Revisar, Documentos y el menú). La pantalla de Hoy no cambia: mismas cifras.
-- Medido en local (387 empresas, 48.000 facturas, con facturas descartadas, dudosas, con discrepancias, sin proveedor, traídas, ya estaba, con
-- asiento validado, propuesto o borrador y enlace de Diez): 0 diferencias en las 387 (14.015 para mirar y 1.738 por aclarar) y de 19,6 s a 5,7 s.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0100_ewktuk_hoy_facturas_ligera.down.sql

set local lock_timeout = '10s';

-- Respaldo de la función que se cambia (byte a byte): la vuelta atrás la deja como estaba (_restaurar_funcion).
select public._respaldar_funcion('public._conta_hoy_facturas(uuid,uuid[],timestamptz)', '20261231T0100_ewktuk_hoy_facturas_ligera');

create or replace function public._conta_hoy_facturas_estado(p_account uuid, p_company uuid, p_desde date, p_hasta date)
returns table (mirar int, aclarar int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_acc uuid := p_account;
  v_libros boolean := public._conta_303_estimacion(p_company);
begin
  -- Misma guarda que conta_documentos_recibidos: la empresa es de la cuenta y la cuenta es del usuario.
  if v_acc is null or not public.belongs_to_account(v_acc)
     or not exists (select 1 from public.company c where c.id = p_company and c.account_id = v_acc) then
    raise exception 'Esa empresa no es tuya.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'El periodo no es válido.' using errcode = '22023';
  end if;
  return query
  with f as materialized (
    select i.id, i.status, i.source, i.import_run_id, i.import_mark, i.before_start_answer, i.journal_entry_id, i.supplier_id, i.reading_confidence,
           (select e.status from public.journal_entry e
             where e.account_id = v_acc and e.company_id = p_company and e.source_type = 'supplier_invoice' and e.source_id = i.id
               and e.status in ('propuesto', 'borrador', 'validado')
             order by (e.status = 'validado') desc, e.created_at desc limit 1) as asiento_estado
      from public.supplier_invoice i
     where i.account_id = v_acc and (i.company_id = p_company or i.company_id is null)
       and i.status <> 'anulada'
       and coalesce(i.invoice_date, (i.created_at at time zone 'Europe/Madrid')::date) between p_desde and p_hasta
  ), g as (
    select f.*,
           (f.asiento_estado is null and f.journal_entry_id is not null and exists (
              select 1 from public.journal_entry e where e.id = f.journal_entry_id and e.account_id = v_acc and e.company_id = p_company and e.status = 'validado')) as hay_diez
      from f
  ), est as (
    select g.id,
      case when g.status = 'descartada' then 'descartada'
           when public._conta_traida_en_prueba(g.source, g.import_run_id, g.import_mark) then 'traida_en_prueba'
           when g.asiento_estado is null and g.before_start_answer = 'ya_estaba' then 'ya_contabilizada'
           when g.asiento_estado is null and g.hay_diez then 'en_diez'
           when g.asiento_estado = 'validado' then 'apuntada'
           when v_libros and exists (select 1 from public.conta_estimacion_grupo lg where lg.documento = 'recibida' and lg.documento_id = g.id and lg.company_id = p_company) then 'apuntada'
           when g.supplier_id is null or g.reading_confidence = 'duda' or g.status = 'con_discrepancias' then 'por_aclarar'
           when coalesce((public._conta_de_quien(g.id)->>'pregunta')::boolean, false) then 'por_aclarar'
           else 'para_mirar' end as estado
      from g
  )
  select (count(*) filter (where estado = 'para_mirar'))::int, (count(*) filter (where estado = 'por_aclarar'))::int from est;
end $$;
comment on function public._conta_hoy_facturas_estado(uuid, uuid, date, date) is
  '31/12: de una empresa, las facturas recibidas para mirar y por aclarar con la regla de estado de conta_documentos_recibidos, sin armar la pantalla. La usa _conta_hoy_facturas. Si cambia el case de estado de conta_documentos_recibidos, cambia también aquí (lo vigila supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql).';
-- Solo la llama _conta_hoy_facturas (security definer): no se expone como RPC.
revoke all on function public._conta_hoy_facturas_estado(uuid, uuid, date, date) from public, anon, authenticated;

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
    -- pregunta a _conta_hoy_facturas_estado, que aplica la regla de estado de conta_documentos_recibidos (dos copias de la misma vara: las vigilan
    -- tests/conta/hoyFacturasLigera.test.ts y supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql). La que aún no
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
      select l.mirar, l.aclarar from public._conta_hoy_facturas_estado(p_account, con.id, v_ini, v_fin) l) d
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
  'Interna de conta_hoy_empresas (26/12): por empresa, las facturas recibidas para mirar y por aclarar (la misma vara que conta_documentos_recibidos, 12 meses, calculada solo con lo que decide el estado) y las que Sumied ha pasado solo de sociedad desde esa hora (la de conta_pasadas_solas). Solo lee.';
revoke all on function public._conta_hoy_facturas(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public._conta_hoy_facturas(uuid, uuid[], timestamptz) to authenticated;
