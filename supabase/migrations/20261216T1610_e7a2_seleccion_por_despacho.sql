-- supabase/migrations/20261216T1610_e7a2_seleccion_por_despacho.sql
--
-- E7a2 · «Selección de empresa» con varios despachos y 1.000 empresas (08/12; Julio: «si hay 1000 clientes no sé cómo se
-- va a poder ver»). Calco de ERP10: el despacho, con su lista de empresas en filas.
--
--   · conta_seleccion_empresas_de(p_despacho) (NUEVA): la lista de UN despacho de quien entra, el que se pida (la pestaña
--     de un despacho que no es la cuenta abierta enseña su lista COMPLETA, con códigos, origen y responsable, igual que la
--     abierta; antes salían solo sus empresas de Sumied: QBO, 2 de 6). Con p_despacho nulo, lo de siempre: el despacho de
--     la cuenta abierta o el primero de los suyos. Si pide un despacho que no es suyo: 42501. Y dos datos para las
--     pestañas, en la misma lectura:
--       · despachos: los despachos de quien entra, con cuántas empresas activas tiene su lista;
--       · cuentas_en_despacho: sus cuentas que NO son despacho y cuyas empresas están TODAS en la lista de un despacho suyo
--         (Foodint y Piri Piri en la de QBO): no salen como pestaña aparte, se abren desde la lista del despacho.
--   · _conta_es_mi_despacho (NUEVA): ¿es un despacho vivo de quien entra?
-- Lo que cambia en caliente (la de antes llama a esta; la estrella en cualquier despacho suyo) va aparte, en la 1611.
--
-- SOLO AÑADE: dos funciones nuevas. No cambia ninguna fila ni ninguna función que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1610_e7a2_seleccion_por_despacho.down.sql

-- 1 · ¿Es un despacho de quien entra? ─────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_es_mi_despacho(p_account uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.accounts a
                  where a.id = p_account and a.tax_advisor_since is not null and a.deleted_at is null)
     and public._conta_es_de_la_cuenta(p_account)
$$;
comment on function public._conta_es_mi_despacho(uuid) is 'E7a2 · ¿Es esta cuenta un despacho (vivo) del que es quien entra (activo y sin suspender)?';
revoke all on function public._conta_es_mi_despacho(uuid) from public, anon;
grant execute on function public._conta_es_mi_despacho(uuid) to authenticated;

-- 2 · La lista de un despacho ──────────────────────────────────────────────────────────────────────────────────────────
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
    select d.id registro, d.codigo, d.origen, d.company_id, d.party_id, d.responsable_id
      from public.conta_despacho_empresa d where v_desp is not null and d.account_id = v_desp
    union all
    select null, null, 'sumied', c.id, null, null
      from public.company c
     where v_desp is not null and c.account_id = v_desp
       and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = c.id)
    union all
    -- Sin despacho: las empresas de las cuentas de quien entra (como mis_empresas).
    select null, null, 'sumied', c.id, null, null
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
      'nombre', coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), p.name),
      'comercial', nullif(c.trade_name, ''),
      'nif', coalesce(c.tax_id, p.tax_id),
      'poblacion', c.fiscal_city,
      'provincia', c.fiscal_province,
      'activa', coalesce(c.is_active, true),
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
                                'administrador', public.current_user_es_admin_de(a.id))
        from public.accounts a where a.id = v_desp) end,
    'empresas', v_filas,
    -- Los despachos de quien entra, con las empresas activas de su lista (las mismas que la lista: sus filas, sin las de
    -- una cuenta borrada, y las de su propia cuenta que aún no tienen fila).
    'despachos', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.name, 'activas', (
               select count(*) from (
                 select coalesce(c.is_active, true) activa
                   from public.conta_despacho_empresa d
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
  'E7a2 · La lista de «Selección de empresa» de UN despacho de quien entra (p_despacho; nulo: el de la cuenta abierta o el primero de los suyos; sin despacho, las empresas de sus cuentas), con lo de cada persona (fijada, última vez abierta). Y, para las pestañas: sus despachos con cuántas empresas activas tienen y sus cuentas cuyas empresas cuelgan todas de la lista de un despacho suyo.';
revoke all on function public.conta_seleccion_empresas_de(uuid) from public, anon;
grant execute on function public.conta_seleccion_empresas_de(uuid) to authenticated;

