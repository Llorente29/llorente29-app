-- cambia: public.conta_crm_identidad_calcular · prueba: supabase/staging/sql/20261214_crm25_relaciones_prueba.sql
--
-- supabase/migrations/20261214T2136_crm25_motor_uniones.sql
--
-- CRM25 · Módulo 3 del mapa del CRM (Fichas), PR 4: la parte que CAMBIA EN CALIENTE. La 2135 (que solo añade) va antes
-- y lo explica entero. Una función que existe, con la misma firma, guardada antes con _respaldar_funcion:
--   · conta_crm_identidad_calcular (el motor de identidad del CRM21, cada 10 minutos por pg_cron), tres cosas:
--       1. Una ficha juntada con otra (conta_cliente_union sin deshacer, desde el CRM o desde «Migrar Cegid») ya no recibe
--          fichas de Bitrix24: van a la que queda. Sin esto, la empresa de Bitrix24 de la ficha archivada (cuyo enlace de
--          gestoría se queda en ella, como manda el R23m) volvería a colgar de la archivada en cada pasada.
--       2. Lo que cuelga de una empresa o contacto unidos A MANO (negociaciones, prospectos, rentas nuevas) va a su
--          cliente también en las pasadas siguientes, no solo en el momento del alta o la unión.
--       3. Quita el estado estimado de las fichas archivadas y llama a conta_crm_relaciones_proponer (la 2135).
--   Lo demás, letra a letra como estaba. Medido en producción (14/12, antes de aplicar): las 11 juntas de «Migrar Cegid»
--   sin deshacer (R23m, todas de QBO) dejaron 17 fichas de Bitrix24 colgando de la ficha archivada; en la primera pasada
--   pasan a la que queda (es la corrección). 0 estados estimados de fichas archivadas.
-- Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261214T2136_crm25_motor_uniones.down.sql

select public._respaldar_funcion('public.conta_crm_identidad_calcular(uuid)', '20261214T2136_crm25_motor_uniones');

create or replace function public.conta_crm_identidad_calcular(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_t0 timestamptz := clock_timestamp();
  v_fuentes_nuevas int := 0; v_fuentes_cambiadas int := 0; v_dup_nuevos int := 0; v_dup_ya_no int := 0; v_estados int := 0; v_relaciones int := 0;
  v_cifras jsonb;
begin
  if p_cuenta is null then raise exception 'CRM21: falta la cuenta.'; end if;
  if auth.uid() is not null and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'CRM21: solo un administrador del CRM de esta cuenta puede recalcular la identidad.' using errcode = '42501';
  end if;

  -- 4a · Lo que dice hoy cada ficha del CRM externo, con su cliente de Sumied.
  create temporary table if not exists _crm21_f (
    tipo text, externo_id text, party_id uuid, como text, nombre text, clave_nombre text, nif text, nif_estado text,
    correo text, telefono text, empresa_externo text, contacto_externo text, url text, creado_externo timestamptz,
    borrado_externo_at timestamptz) on commit drop;
  truncate _crm21_f;

  insert into _crm21_f
  with cr as (
    select c.tipo, c.bitrix_id,
           case c.tipo
             when 'contact' then nullif(btrim(concat_ws(' ', c.datos ->> 'NAME', c.datos ->> 'SECOND_NAME', c.datos ->> 'LAST_NAME')), '')
             when 'lead' then coalesce(nullif(btrim(concat_ws(' ', c.datos ->> 'NAME', c.datos ->> 'SECOND_NAME', c.datos ->> 'LAST_NAME')), ''), c.n ->> 'titulo')
             else c.n ->> 'titulo' end as nombre,
           public.party_nif(c.n ->> 'nif') as nif, public._conta_crm_nif_estado(c.n ->> 'nif') as nif_estado,
           public._conta_crm_correo(c.n ->> 'correo') as correo, public._conta_crm_tel(c.n ->> 'telefono') as telefono,
           nullif(nullif(coalesce(c.datos ->> 'COMPANY_ID', c.datos ->> 'companyId'), ''), '0') as empresa_externo,
           nullif(nullif(coalesce(c.datos ->> 'CONTACT_ID', c.datos ->> 'contactId'), ''), '0') as contacto_externo,
           c.n ->> 'url' as url, (c.n ->> 'creado')::timestamptz as creado_externo, c.borrado_bitrix_at
      from public.conta_crm_bitrix_crudo c
     where c.account_id = p_cuenta and c.tipo not in ('tipo', 'categoria', 'etapa', 'campos', 'productos')
  ), cr2 as (
    select cr.*, public._conta_crm_clave_nombre(cr.nombre) as clave_nombre from cr
  ), relleno as (
    -- El mismo NIF válido en 3 o más nombres distintos: es de relleno, no une nada.
    select nif from cr2 where tipo in ('company', 'contact') and nif_estado = 'valido' and borrado_bitrix_at is null
     group by nif having count(distinct clave_nombre) >= 3
  ), unida as (
    -- CRM25 · Las fichas juntadas (conta_cliente_union sin deshacer): la que se fue apunta a la que queda, al final de la cadena.
    with recursive c(gone, kept, n) as (
      select u.gone_party_id, u.kept_party_id, 1 from public.conta_cliente_union u where u.account_id = p_cuenta and u.deshecho_at is null
      union all
      select c.gone, u.kept_party_id, c.n + 1 from c join public.conta_cliente_union u on u.gone_party_id = c.kept and u.account_id = p_cuenta and u.deshecho_at is null
       where c.n < 10
    )
    select distinct on (gone) gone, kept from c order by gone, n desc
  ), p1 as (
    select cr2.tipo, cr2.bitrix_id, cr2.nombre, cr2.clave_nombre, cr2.nif,
           case when cr2.nif in (select nif from relleno) then 'relleno' else cr2.nif_estado end as nif_estado,
           cr2.correo, cr2.telefono, cr2.empresa_externo, cr2.contacto_externo, cr2.url, cr2.creado_externo, cr2.borrado_bitrix_at,
           coalesce(un.kept, g.party_id, pn.id) as party_id,
           case when g.party_id is not null then 'gestoria' when pn.id is not null then 'nif' end as como
      from cr2
      left join public.conta_gestoria_cliente g
        on g.account_id = p_cuenta and g.crm = 'bitrix24'
       and ((cr2.tipo = 'company' and g.tipo_ficha = 'empresa' and g.bitrix_id = cr2.bitrix_id)
         or (cr2.tipo = 'contact' and g.tipo_ficha = 'contacto' and g.id_externo = cr2.bitrix_id))
      left join public.party pn
        on g.party_id is null and cr2.tipo in ('company', 'contact', 'lead') and cr2.nif_estado = 'valido'
       and cr2.nif not in (select nif from relleno)
       and pn.account_id = p_cuenta and pn.tax_id = cr2.nif and pn.archived_at is null
      left join unida un on un.gone = coalesce(g.party_id, pn.id)
  ), mismo as (
    -- Mismo correo o teléfono Y mismo nombre que una empresa o contacto ya unido.
    select distinct on (x.tipo, x.bitrix_id) x.tipo, x.bitrix_id, y.party_id,
           case when x.correo is not null and x.correo = y.correo then 'correo' else 'telefono' end as como
      from p1 x
      join p1 y on y.party_id is not null and y.tipo in ('company', 'contact') and y.borrado_bitrix_at is null
               and x.clave_nombre is not null and y.clave_nombre = x.clave_nombre
               and ((x.correo is not null and x.correo = y.correo) or (x.telefono is not null and x.telefono = y.telefono))
     where x.party_id is null and x.tipo in ('company', 'contact', 'lead')
     order by x.tipo, x.bitrix_id, (y.tipo = 'company') desc, y.bitrix_id
  ), p2 as (
    select p1.tipo, p1.bitrix_id, p1.nombre, p1.clave_nombre, p1.nif, p1.nif_estado, p1.correo, p1.telefono,
           p1.empresa_externo, p1.contacto_externo, p1.url, p1.creado_externo, p1.borrado_bitrix_at,
           coalesce(p1.party_id, m.party_id) as party_id, coalesce(p1.como, m.como) as como
      from p1 left join mismo m on m.tipo = p1.tipo and m.bitrix_id = p1.bitrix_id
  )
  -- Lo que cuelga de una empresa o de un contacto (prospecto, negociación, proceso) es de su cliente.
  select p2.tipo, p2.bitrix_id,
         coalesce(p2.party_id, ce.party_id, me.party_id, cc.party_id, mc.party_id),
         coalesce(p2.como, case when coalesce(ce.party_id, me.party_id) is not null then 'empresa'
                                when coalesce(cc.party_id, mc.party_id) is not null then 'contacto' end),
         p2.nombre, p2.clave_nombre, p2.nif, p2.nif_estado, p2.correo, p2.telefono, p2.empresa_externo, p2.contacto_externo,
         p2.url, p2.creado_externo, p2.borrado_bitrix_at
    from p2
    left join p2 ce on p2.party_id is null and p2.tipo not in ('company', 'contact') and ce.tipo = 'company' and ce.bitrix_id = p2.empresa_externo
    left join p2 cc on p2.party_id is null and p2.tipo not in ('company', 'contact') and cc.tipo = 'contact' and cc.bitrix_id = p2.contacto_externo
    -- CRM25 · La empresa o el contacto unidos a mano (alta desde Bitrix24 o unión de duplicados) también arrastran lo suyo.
    left join public.conta_crm_fuente me on p2.party_id is null and p2.tipo not in ('company', 'contact') and me.account_id = p_cuenta and me.crm = 'bitrix24'
          and me.tipo = 'company' and me.externo_id = p2.empresa_externo and me.como = 'a_mano'
    left join public.conta_crm_fuente mc on p2.party_id is null and p2.tipo not in ('company', 'contact') and mc.account_id = p_cuenta and mc.crm = 'bitrix24'
          and mc.tipo = 'contact' and mc.externo_id = p2.contacto_externo and mc.como = 'a_mano';

  -- 4b · A la tabla, solo lo que cambia. Lo unido a mano se queda como está.
  with ins as (
    insert into public.conta_crm_fuente as f (account_id, crm, tipo, externo_id, party_id, como, nombre, clave_nombre, nif, nif_estado,
                                              correo, telefono, empresa_externo, contacto_externo, url, creado_externo, borrado_externo_at, unido_at)
    select p_cuenta, 'bitrix24', t.tipo, t.externo_id, t.party_id, t.como, t.nombre, t.clave_nombre, t.nif, t.nif_estado,
           t.correo, t.telefono, t.empresa_externo, t.contacto_externo, t.url, t.creado_externo, t.borrado_externo_at,
           case when t.party_id is not null then now() end
      from _crm21_f t
    on conflict (account_id, crm, tipo, externo_id) do update
       set party_id = case when f.como = 'a_mano' then f.party_id else excluded.party_id end,
           como = case when f.como = 'a_mano' then f.como else excluded.como end,
           unido_at = case when f.como = 'a_mano' then f.unido_at
                           when excluded.party_id is distinct from f.party_id then excluded.unido_at else f.unido_at end,
           nombre = excluded.nombre, clave_nombre = excluded.clave_nombre, nif = excluded.nif, nif_estado = excluded.nif_estado,
           correo = excluded.correo, telefono = excluded.telefono, empresa_externo = excluded.empresa_externo,
           contacto_externo = excluded.contacto_externo, url = excluded.url, creado_externo = excluded.creado_externo,
           borrado_externo_at = excluded.borrado_externo_at, actualizado_at = now()
     where (f.como is distinct from 'a_mano' and (f.party_id, f.como) is distinct from (excluded.party_id, excluded.como))
        or (f.nombre, f.clave_nombre, f.nif, f.nif_estado, f.correo, f.telefono, f.empresa_externo, f.contacto_externo, f.url,
            f.creado_externo, f.borrado_externo_at)
           is distinct from
           (excluded.nombre, excluded.clave_nombre, excluded.nif, excluded.nif_estado, excluded.correo, excluded.telefono,
            excluded.empresa_externo, excluded.contacto_externo, excluded.url, excluded.creado_externo, excluded.borrado_externo_at)
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_fuentes_nuevas, v_fuentes_cambiadas from ins;

  -- 4c · Duplicados entre empresas vivas (propuestas; nada se fusiona).
  create temporary table if not exists _crm21_d (
    clase text, a_fuente text, b_fuente text, a_party uuid, b_party uuid, motivo text, papel text) on commit drop;
  truncate _crm21_d;

  insert into _crm21_d
  with e as (
    select 'company:' || externo_id as clave, party_id, clave_nombre, nif, nif_estado, correo, telefono,
           public._conta_nif_clase(nif) as nif_clase
      from public.conta_crm_fuente
     where account_id = p_cuenta and crm = 'bitrix24' and tipo = 'company' and borrado_externo_at is null
  ), compartidos as (
    -- Un correo o teléfono en más de 4 empresas es del despacho o de una gestoría: no dice nada.
    select v from (select correo v from e where correo is not null union all select telefono from e where telefono is not null) z
     group by v having count(*) between 2 and 4
  ), nombre as (
    select a.clave a_f, b.clave b_f, a.party_id a_p, b.party_id b_p,
           case when a.nif_estado = 'valido' and b.nif_estado = 'valido' then 'revisar' else 'confirmar' end clase,
           case when a.nif_estado = 'valido' and b.nif_estado = 'valido' then 'Mismo nombre y NIF distinto'
                else 'Mismo nombre; ' || case when a.nif_estado <> 'valido' and b.nif_estado <> 'valido' then 'ninguna tiene NIF válido'
                                              else 'una de las dos no tiene NIF válido' end end motivo
      from e a join e b on a.clave < b.clave and a.clave_nombre is not null and a.clave_nombre = b.clave_nombre
     where a.party_id is distinct from b.party_id or a.party_id is null
  ), relacion as (
    select distinct on (a.clave, b.clave) a.clave a_f, b.clave b_f, a.party_id a_p, b.party_id b_p,
           case when (a.nif_clase in ('cif', 'klm')) <> (b.nif_clase in ('cif', 'klm')) and (a.nif_clase <> '' and b.nif_clase <> '')
                then 'administrador' else 'familia' end papel,
           case when a.correo is not null and a.correo = b.correo then 'Comparten correo' else 'Comparten teléfono' end motivo
      from e a join e b on a.clave < b.clave
               and ((a.correo is not null and a.correo = b.correo and a.correo in (select v from compartidos))
                 or (a.telefono is not null and a.telefono = b.telefono and a.telefono in (select v from compartidos)))
     where coalesce(a.clave_nombre, '') <> coalesce(b.clave_nombre, '') and a.party_id is distinct from b.party_id
     order by a.clave, b.clave, (a.correo is not null and a.correo = b.correo) desc
  )
  select clase, a_f, b_f, a_p, b_p, motivo, null from nombre
  union all
  select 'relacion', a_f, b_f, a_p, b_p, motivo || case papel when 'administrador' then ': persona y sociedad (¿administrador o socio?)'
                                                             else ': ¿familia o misma casa?' end, papel
    from relacion r where not exists (select 1 from nombre n where n.a_f = r.a_f and n.b_f = r.b_f);

  with up as (
    insert into public.conta_crm_duplicado as d (account_id, clase, a_fuente, b_fuente, a_party, b_party, motivo, papel)
    select p_cuenta, clase, a_fuente, b_fuente, a_party, b_party, motivo, papel from _crm21_d
    on conflict (account_id, a_fuente, b_fuente) do update
       set clase = excluded.clase, a_party = excluded.a_party, b_party = excluded.b_party, motivo = excluded.motivo,
           papel = excluded.papel, ya_no_at = null
     where (d.clase, d.a_party, d.b_party, d.motivo, d.papel) is distinct from
           (excluded.clase, excluded.a_party, excluded.b_party, excluded.motivo, excluded.papel) or d.ya_no_at is not null
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva) into v_dup_nuevos from up;

  update public.conta_crm_duplicado d set ya_no_at = now()
   where d.account_id = p_cuenta and d.ya_no_at is null and d.estado = 'abierta'
     and not exists (select 1 from _crm21_d t where t.a_fuente = d.a_fuente and t.b_fuente = d.b_fuente);
  get diagnostics v_dup_ya_no = row_count;

  -- 4d · El estado estimado de cada cliente (clientes facturables, unidos a una fuente o con ficha de gestoría).
  with base as (
    select p.id from public.party p
     where p.account_id = p_cuenta and p.archived_at is null
       and (exists (select 1 from public.party_role r where r.party_id = p.id and r.role = 'customer')
         or exists (select 1 from public.conta_gestoria_cliente g where g.party_id = p.id)
         or exists (select 1 from public.conta_crm_fuente f where f.party_id = p.id))
  ), gc as (
    select gc.party_id,
           string_agg(distinct coalesce(co.trade_name, co.legal_name, 'GoCardless'), ' y ') as empresas,
           sum((select coalesce(sum(s.al_mes), 0) from public.conta_gc_suscripcion s
                 where s.company_id = gc.company_id and s.gc_cliente_id = gc.gc_id and s.estado = 'active')) as al_mes
      from public.conta_gc_cliente gc
      left join public.company co on co.id = gc.company_id
     where gc.account_id = p_cuenta and gc.party_id is not null and gc.mandatos_vivos > 0 and gc.suscripciones_activas > 0
     group by gc.party_id
  ), calc as (
    select b.id as party_id, gc.party_id is not null as activo, gc.empresas, gc.al_mes, g.situacion,
           (select count(*) from public.conta_crm_fuente f where f.party_id = b.id)::int as fuentes
      from base b
      left join gc on gc.party_id = b.id
      left join public.conta_gestoria_cliente g on g.party_id = b.id
  ), ins as (
    insert into public.conta_crm_cliente_estado as s (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
    select c.party_id, p_cuenta,
           case when c.activo then 'activo' else 'inactivo' end, true,
           coalesce((c.activo and c.situacion = 'baja') or (not c.activo and c.situacion in ('activo', 'moroso')), false),
           case when c.activo
                then 'Cobro activo en GoCardless de ' || c.empresas ||
                     case when c.al_mes > 0 then ' (' || replace(to_char(round(c.al_mes, 2), 'FM999999990.00'), '.', ',') || ' €/mes)' else '' end ||
                     case when c.situacion = 'baja' then '. En Bitrix24 figura de baja' else '' end
                else 'Sin cobro activo en GoCardless' ||
                     case c.situacion when 'activo' then '. En Bitrix24 figura como activo'
                                      when 'moroso' then '. En Bitrix24 figura como moroso'
                                      when 'baja' then '. En Bitrix24 figura de baja'
                                      when 'solo_renta' then '. En Bitrix24 figura como solo renta'
                                      else '' end end,
           case when c.activo then round(c.al_mes, 2) end,
           coalesce(c.situacion = 'solo_renta', false),
           case when c.situacion = 'solo_renta' then 'En Bitrix24 figura como «solo renta»' ||
                case when c.activo then ', aunque tiene cobro activo en GoCardless' else '' end end,
           c.fuentes, now()
      from calc c
    on conflict (party_id) do update
       set estado = excluded.estado, revisar = excluded.revisar, porque = excluded.porque, cobro_al_mes = excluded.cobro_al_mes,
           solo_renta = excluded.solo_renta, solo_renta_porque = excluded.solo_renta_porque, fuentes = excluded.fuentes,
           calculado_at = excluded.calculado_at
     where (s.estado, s.revisar, s.porque, s.cobro_al_mes, s.solo_renta, s.solo_renta_porque, s.fuentes) is distinct from
           (excluded.estado, excluded.revisar, excluded.porque, excluded.cobro_al_mes, excluded.solo_renta, excluded.solo_renta_porque, excluded.fuentes)
    returning 1
  )
  select count(*) into v_estados from ins;

  -- CRM25 · Una ficha archivada (juntada con otra) ya no es un cliente con estado.
  delete from public.conta_crm_cliente_estado s using public.party p
   where s.account_id = p_cuenta and p.id = s.party_id and p.archived_at is not null;

  -- CRM25 · Las relaciones que dice Bitrix24 (administradores y socios), como propuestas.
  v_relaciones := public.conta_crm_relaciones_proponer(p_cuenta);

  -- 4e · Las cifras de la pasada.
  v_cifras := jsonb_build_object(
    'fuentes_nuevas', v_fuentes_nuevas, 'fuentes_cambiadas', v_fuentes_cambiadas,
    'duplicados_nuevos', v_dup_nuevos, 'duplicados_ya_no', v_dup_ya_no, 'estados_cambiados', v_estados, 'relaciones_propuestas', v_relaciones);
  insert into public.conta_crm_identidad (account_id, calculado_at, ms, cifras, error)
  values (p_cuenta, now(), (extract(epoch from clock_timestamp() - v_t0) * 1000)::int, v_cifras, null)
  on conflict (account_id) do update set calculado_at = excluded.calculado_at, ms = excluded.ms, cifras = excluded.cifras, error = null;
  return v_cifras;
end $$;
