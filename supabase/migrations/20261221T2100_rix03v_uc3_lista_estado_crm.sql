-- supabase/migrations/20261221T2100_rix03v_uc3_lista_estado_crm.sql
-- cambia: public.conta_seleccion_empresas_de · prueba: supabase/staging/sql/20261221_uc3_lista_estado_crm_prueba.sql
--
-- UC3 · La lista de empresas del despacho enseña como no activos a los clientes que el CRM tiene por inactivos. La UC2
-- (1910) creó una fila del despacho por cada cliente del CRM con NIF que no estaba en Sumied (557), y la lista las daba por
-- activas porque no miraba el CRM. Cambia en caliente UNA función, con la misma firma y su respaldo:
-- conta_seleccion_empresas_de(uuid).
--   · La fila que solo está en el CRM (sin empresa de Sumied ni datos de ERP10): activa si conta_crm_cliente_estado dice
--     «activo»; sin estado, activa como antes. Se lee al momento: si el CRM cambia, la lista cambia.
--   · La que tiene empresa o datos de ERP10, igual que antes. A propósito: el estado del CRM es «tiene cobro activo en
--     GoCardless», y las 687 fichas que la UC2 creó desde ERP10 nacieron «inactivo» sin serlo en el despacho. Si mandara el
--     CRM, se esconderían empresas que el despacho lleva.
--   · El número de activas de cada despacho (su pestaña), con la misma cuenta. Lo demás, copiado de 20261217T0901.
-- No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2100_rix03v_uc3_lista_estado_crm.down.sql

select public._respaldar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261221T2100_rix03v_uc3_lista_estado_crm');
create or replace function public.conta_seleccion_empresas_de(p_despacho uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_desp uuid;
  v_filas jsonb;
begin
  if v_uid is null then raise exception 'Hay que entrar para elegir empresa.' using errcode = '42501'; end if;
  if p_despacho is not null then
    if not public._conta_es_mi_despacho(p_despacho) then
      raise exception 'No eres de ese despacho.' using errcode = '42501';
    end if;
    v_desp := p_despacho;
  else
    v_desp := public._conta_mi_despacho();
  end if;

  with base as (
    -- Con despacho: sus filas y las empresas de su propia cuenta que aún no tienen fila.
    select d.id registro, d.codigo, d.origen, d.company_id, d.party_id, d.responsable_id, d.erp10, d.erp10_falta_desde
      from public.conta_despacho_empresa d where v_desp is not null and d.account_id = v_desp
    union all
    select null, null, 'sumied', c.id, null, null, null::jsonb, null::timestamptz
      from public.company c
     where v_desp is not null and c.account_id = v_desp
       and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = c.id)
    union all
    -- Sin despacho: las empresas de las cuentas de quien entra (como mis_empresas).
    select null, null, 'sumied', c.id, null, null, null::jsonb, null::timestamptz
      from public.company c join public.user_profiles up on up.account_id = c.account_id
     where v_desp is null and up.user_id = v_uid and coalesce(up.active, true) and up.suspended_at is null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'registro', b.registro,
      'codigo', b.codigo,
      'origen', b.origen,
      'empresa', c.id,
      'cuenta', c.account_id,
      'cuenta_nombre', a.name,
      -- E7b · Con la lista de ERP10, sus datos (la rejilla calca la de ERP10); sin ella, los de Sumied.
      'nombre', coalesce(b.erp10 ->> 'nombre', nullif(c.legal_name, ''), nullif(c.trade_name, ''), p.name),
      'comercial', coalesce(b.erp10 ->> 'comercial', nullif(c.trade_name, '')),
      'nif', coalesce(c.tax_id, b.erp10 ->> 'nif', p.tax_id),
      'poblacion', coalesce(b.erp10 ->> 'poblacion', c.fiscal_city),
      'provincia', coalesce(b.erp10 ->> 'provincia', c.fiscal_province),
      -- Activa: en Sumied (si está), sin fecha de baja pasada en ERP10 y sin faltar en la última lectura.
      -- UC3 · La que solo está en el CRM (sin empresa de Sumied ni datos de ERP10), lo que diga su estado en el CRM.
      'activa', coalesce(c.is_active, true) and coalesce((b.erp10 ->> 'baja')::date > current_date, true) and b.erp10_falta_desde is null
                and (b.company_id is not null or b.erp10 is not null or coalesce(ce.estado = 'activo', true)),
      -- E7b · Lo que le lleva el despacho (ERP10): laboral, contabilidad, obligaciones, renta, facturación; y alta y baja.
      'erp10', b.erp10 - 'nif' - 'nombre' - 'comercial' - 'poblacion' - 'provincia',
      'erp10_falta_desde', b.erp10_falta_desde,
      'puede_abrir', c.id is not null and public._conta_es_de_la_cuenta(c.account_id),
      'contabilidad_desde', (select min(f.starts_on) from public.fiscal_year f where f.company_id = c.id),
      'ejercicio_abierto', (select max(f.code) from public.fiscal_year f where f.company_id = c.id and f.status <> 'closed'),
      -- El responsable, solo si sigue siendo del despacho (si se fue, la empresa sale sin responsable).
      'responsable', (select up.user_id from public.user_profiles up where up.user_id = b.responsable_id and up.account_id = v_desp limit 1),
      'responsable_nombre', (select coalesce(nullif(up.display_name, ''), 'Sin nombre') from public.user_profiles up where up.user_id = b.responsable_id and up.account_id = v_desp limit 1),
      'fijada', coalesce(eu.fijada, false),
      'abierta_en', eu.abierta_en,
      'ultima_en', ult.abierta_en,
      'ultima_quien', ult.quien)
    order by b.codigo nulls last, coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), p.name)), '[]'::jsonb)
    into v_filas
    from base b
    left join public.company c on c.id = b.company_id
    left join public.accounts a on a.id = c.account_id
    left join public.party p on p.id = b.party_id
    left join public.conta_crm_cliente_estado ce on ce.party_id = b.party_id and ce.account_id = v_desp
    left join public.conta_empresa_usuario eu on eu.user_id = v_uid and eu.company_id = c.id
    left join lateral (
      select x.abierta_en, coalesce(up.display_name, 'otra persona') quien
        from public.conta_empresa_usuario x
        left join public.user_profiles up on up.user_id = x.user_id and up.account_id = coalesce(v_desp, c.account_id)
       where x.company_id = c.id and x.abierta_en is not null
       order by x.abierta_en desc limit 1) ult on true
   where a.deleted_at is null or c.id is null;

  return jsonb_build_object(
    'despacho', case when v_desp is null then null else (
      select jsonb_build_object('id', a.id, 'nombre', a.name, 'logo', a.logo_url, 'empresas_de', a.despacho_empresas_de,
                                'administrador', public.current_user_es_admin_de(a.id),
                                -- E7b · ¿Tiene la conexión con la lista de ERP10? (sin las claves: eso lo sabe el Vault)
                                'erp10_conexion', exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                                                           where ac.account_id = a.id and ac.scope = 'account' and k.code = 'erp10_empresas'),
                                -- E7b · La última lectura de la lista de ERP10.
                                'erp10_lectura', (select jsonb_build_object('leida_en', l.leida_en, 'total', l.total, 'nuevas', l.nuevas,
                                                    'cambiadas', l.cambiadas, 'bajas', l.bajas, 'faltan', l.faltan, 'codigo_repetido', to_jsonb(l.codigo_repetido))
                                                    from public.conta_despacho_erp10_lectura l where l.account_id = a.id))
        from public.accounts a where a.id = v_desp) end,
    'empresas', v_filas,
    -- Los despachos de quien entra, con las empresas activas de su lista (las mismas que la lista: sus filas, sin las de
    -- una cuenta borrada, y las de su propia cuenta que aún no tienen fila).
    'despachos', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.name, 'activas', (
               select count(*) from (
                 select coalesce(c.is_active, true) and coalesce((d.erp10 ->> 'baja')::date > current_date, true) and d.erp10_falta_desde is null
                        and (d.company_id is not null or d.erp10 is not null or coalesce(ce.estado = 'activo', true)) activa
                   from public.conta_despacho_empresa d
                   left join public.conta_crm_cliente_estado ce on ce.party_id = d.party_id and ce.account_id = d.account_id
                   left join public.company c on c.id = d.company_id
                   left join public.accounts ca on ca.id = c.account_id
                  where d.account_id = a.id and (c.id is null or ca.deleted_at is null)
                 union all
                 select coalesce(c.is_active, true)
                   from public.company c
                  where c.account_id = a.id
                    and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = a.id and d.company_id = c.id)) t
                where t.activa)) order by a.name)
        from public.accounts a
       where a.tax_advisor_since is not null and a.deleted_at is null and public._conta_es_de_la_cuenta(a.id)), '[]'::jsonb),
    -- Sus cuentas que no son despacho y cuyas empresas (una o más) están todas en la lista de un despacho suyo: se abren
    -- desde esa lista. El despacho, el que lleva más de sus empresas (y a igualdad, por nombre).
    'cuentas_en_despacho', coalesce((
      select jsonb_agg(jsonb_build_object('cuenta', x.cuenta, 'despacho', x.despacho) order by x.cuenta)
        from (
          select up.account_id cuenta,
                 (select d.account_id
                    from public.conta_despacho_empresa d
                    join public.company c2 on c2.id = d.company_id
                    join public.accounts da on da.id = d.account_id
                   where c2.account_id = up.account_id and public._conta_es_mi_despacho(d.account_id)
                   group by d.account_id order by count(*) desc, min(da.name) limit 1) despacho
            from public.user_profiles up
            join public.accounts ac on ac.id = up.account_id
           where up.user_id = v_uid and coalesce(up.active, true) and up.suspended_at is null
             and ac.deleted_at is null and ac.tax_advisor_since is null
             and exists (select 1 from public.company c where c.account_id = up.account_id)
             and not exists (
               select 1 from public.company c
                where c.account_id = up.account_id
                  and not exists (select 1 from public.conta_despacho_empresa d
                                   where d.company_id = c.id and public._conta_es_mi_despacho(d.account_id)))) x), '[]'::jsonb));
end $$;
comment on function public.conta_seleccion_empresas_de(uuid) is
  'E7a2 y E7b · La lista de «Selección de empresa» de UN despacho de quien entra (p_despacho; nulo: el de la cuenta abierta o el primero de los suyos; sin despacho, las empresas de sus cuentas), con lo de cada persona (fijada, última vez abierta). Y, para las pestañas: sus despachos con cuántas empresas activas tienen y sus cuentas cuyas empresas cuelgan todas de la lista de un despacho suyo. E7b: con lo leído de ERP10 (sus datos, lo que le lleva el despacho, baja y si ya no está) y, en el despacho, su conexión y su última lectura. UC3: la que solo está en el CRM (sin empresa ni ERP10) sale activa o no según conta_crm_cliente_estado.';
revoke all on function public.conta_seleccion_empresas_de(uuid) from public, anon;
grant execute on function public.conta_seleccion_empresas_de(uuid) to authenticated;
