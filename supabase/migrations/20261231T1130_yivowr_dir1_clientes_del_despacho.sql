-- supabase/migrations/20261231T1130_yivowr_dir1_clientes_del_despacho.sql
--
-- DIR1 · El Directorio, solo con los clientes del despacho (Julio, 31/12: «no debería mezclarse unos con otros. No tiene nada que ver un
-- cliente de mi cliente con QBO»). Al traer los libros de cada empresa, sus clientes entraban como si fueran del despacho: 13.824 fichas.
--   1. Una sola regla de quién es cliente del despacho: _conta_clientes_del_despacho. Quien está en su CRM o en su gestoría, en su lista de
--      empresas, o a quien facturan o cobran las empresas con las que factura el despacho (en QBO INTEGRITY, QBO y Anny).
--   2. El motor (cada 10 minutos) calcula el estado solo de esos. A los demás les quita la fila calculada del Directorio y la de la lista de
--      empresas que nació de ella. NO se borra ninguna ficha, factura ni asiento: siguen en los libros de su empresa.
--   3. Es activo también quien tiene su cuota en vigor en Sumied con la suscripción de GoCardless en pausa (Anny desde el 29/12), y quien
--      tiene la cuota en Sumied aunque su cliente de GoCardless no esté unido a la ficha. Los trabajos automáticos del CRM, que saltan a los
--      inactivos, vuelven a contar con ellos (hoy no hay ninguno encendido).
--   4. Los agentes del CRM y su buscador miran esa misma lista.
--
-- Una cuenta que no es despacho, o que no tiene con qué facturar, se queda como estaba. No toca cuotas, cargos ni facturas, y no avisa a nadie.
-- Nada en el camino del pedido. Sin tablas nuevas.
-- cambia: public.conta_crm_identidad_calcular(uuid) · prueba: supabase/staging/sql/20261231_yivowr_dir1_clientes_del_despacho_prueba.sql
-- cambia: public.conta_crm_agente_clientes(uuid) · prueba: supabase/staging/sql/20261231_yivowr_dir1_clientes_del_despacho_prueba.sql
-- cambia: public.conta_crm_agente_fiscal_base(uuid) · prueba: supabase/staging/sql/20261231_yivowr_dir1_clientes_del_despacho_prueba.sql
-- cambia: public.conta_crm_conector_buscar(uuid,text) · prueba: supabase/staging/sql/20261231_yivowr_dir1_clientes_del_despacho_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261231T1130_yivowr_dir1_clientes_del_despacho.down.sql (con el motor de antes, las filas quitadas vuelven solas en su pasada).

select public._respaldar_funcion('public.conta_crm_identidad_calcular(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._respaldar_funcion('public.conta_crm_agente_clientes(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._respaldar_funcion('public.conta_crm_agente_fiscal_base(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._respaldar_funcion('public.conta_crm_conector_buscar(uuid,text)', '20261231T1130_yivowr_dir1_clientes_del_despacho');

-- ── 1 · Quién es cliente del despacho ────────────────────────────────────────────────────────────────────────────────

-- Las empresas con las que factura el despacho: la suya y las que tienen sus servicios y cuotas.
create or replace function public._conta_despacho_empresas_que_facturan(p_cuenta uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct c.id), '{}'::uuid[]) from public.company c join public.accounts a on a.id = c.account_id
   where a.id = p_cuenta and a.tax_advisor_since is not null
     and (c.id = a.despacho_empresa_id or exists (select 1 from public.conta_servicio s where s.company_id = c.id and s.account_id = p_cuenta))
$$;

create or replace function public._conta_clientes_del_despacho(p_cuenta uuid) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
declare v_suyas uuid[] := public._conta_despacho_empresas_que_facturan(p_cuenta);
begin
  if cardinality(v_suyas) = 0 then
    -- No es un despacho, o no se sabe con qué empresa factura: como antes, todos los clientes de la cuenta.
    return query select p.id from public.party p
     where p.account_id = p_cuenta and p.archived_at is null
       and (exists (select 1 from public.party_role r where r.party_id = p.id and r.role = 'customer')
         or exists (select 1 from public.conta_gestoria_cliente g where g.party_id = p.id)
         or exists (select 1 from public.conta_crm_fuente f where f.party_id = p.id));
    return;
  end if;
  return query
    with x(id) as (
      -- Su CRM y su gestoría.
      select g.party_id from public.conta_gestoria_cliente g where g.account_id = p_cuenta
      union select f.party_id from public.conta_crm_fuente f where f.account_id = p_cuenta and f.party_id is not null
      union select n.party_id from public.conta_crm_cliente_nota n where n.account_id = p_cuenta
      union select t.party_id from public.conta_crm_tarea t where t.account_id = p_cuenta and t.party_id is not null
      union select d.party_id from public.conta_crm_cliente_decision d where d.account_id = p_cuenta
      union select r.party_id from public.conta_crm_registro r where r.account_id = p_cuenta and r.party_id is not null
      union select m.party_id from public.conta_crm_cliente_modelo m where m.account_id = p_cuenta
      union select o.party_id from public.conta_crm_cliente_responsable o where o.account_id = p_cuenta
      union select c.party_id from public.conta_crm_cartera_cliente c where c.account_id = p_cuenta
      union select y.quien from public.conta_crm_relacion z cross join lateral (values (z.party_id), (z.con_party)) y(quien)
             where z.account_id = p_cuenta and z.estado = 'confirmada' and z.borrado_at is null and y.quien is not null
      -- Le hace la renta, o le lleva el certificado o las notificaciones.
      union select t.titular_party_id from public.conta_renta_declaracion t where t.account_id = p_cuenta
      union select h.party_id from public.conta_cyn_certificado h where h.account_id = p_cuenta
      union select h.party_id from public.conta_cyn_apoderamiento h where h.account_id = p_cuenta
      union select h.party_id from public.conta_cyn_dehu h where h.account_id = p_cuenta
      union select h.party_id from public.conta_cyn_notificacion h where h.account_id = p_cuenta
      -- Su lista de empresas (con código de Cegid o con su empresa en Sumied).
      union select e.party_id from public.conta_despacho_empresa e where e.account_id = p_cuenta and e.party_id is not null and (e.codigo is not null or e.company_id is not null)
      -- Con el NIF de una empresa que lleva el despacho, aunque su fila esté sin unir a la ficha.
      union select p.id from public.party p where p.account_id = p_cuenta and p.tax_id in (
              select public.party_nif(c.tax_id) from public.company c where c.account_id = p_cuenta and nullif(btrim(c.tax_id), '') is not null
              union all
              select public.party_nif(e.erp10 ->> 'nif') from public.conta_despacho_empresa e
               where e.account_id = p_cuenta and (e.codigo is not null or e.company_id is not null) and nullif(btrim(e.erp10 ->> 'nif'), '') is not null)
      -- A quien facturan o cobran las empresas del despacho.
      union select i.party_id from public.customer_invoice i where i.company_id = any (v_suyas) and i.party_id is not null
      union select l.party_id from public.conta_linea l where l.company_id = any (v_suyas) and l.party_id is not null
      union select k.party_id from public.conta_gc_cliente k where k.company_id = any (v_suyas) and k.party_id is not null
      -- Dado de alta en el CRM, o a mano y sin facturas de otra empresa: uno nuevo sale antes de su primera factura.
      union select p.id from public.party p where p.account_id = p_cuenta and p.source = 'crm'
      union select p.id from public.party p where p.account_id = p_cuenta and p.source = 'manual'
         and exists (select 1 from public.party_role r where r.party_id = p.id and r.role = 'customer')
         and not exists (select 1 from public.customer_invoice i where i.party_id = p.id and i.company_id <> all (v_suyas)))
    select p.id from x join public.party p on p.id = x.id and p.account_id = p_cuenta and p.archived_at is null;
end $$;
revoke all on function public._conta_despacho_empresas_que_facturan(uuid), public._conta_clientes_del_despacho(uuid) from public, anon, authenticated;

-- ── 2 y 3 · El motor ─────────────────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.conta_crm_identidad_calcular(p_cuenta uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_t0 timestamptz := clock_timestamp();
  v_fuentes_nuevas int := 0; v_fuentes_cambiadas int := 0; v_dup_nuevos int := 0; v_dup_ya_no int := 0; v_estados int := 0; v_relaciones int := 0; v_terceros int := 0;
  v_mes date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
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

  -- 4d · El estado estimado de cada cliente DEL DESPACHO (DIR1: los clientes de sus clientes son de los libros de cada empresa, no suyos).
  create temporary table if not exists _dir1_b (id uuid primary key) on commit drop;
  truncate _dir1_b;
  insert into _dir1_b select x from public._conta_clientes_del_despacho(p_cuenta) x;
  analyze _dir1_b;

  with base as (
    select id from _dir1_b
  ), cuota as (
    -- DIR1 · Las cuotas en vigor de Sumied, con la suscripción que las cobraba (una por suscripción: conta_linea_suscripcion_idx). «hasta» es su
    -- último mes, entero, como en _conta_cuota_viva; la que empieza el mes que viene ya cuenta: es el paso de GoCardless a Sumied.
    select l.company_id, l.suscripcion_gc_id as gc_id, l.party_id from public.conta_linea l
     where l.account_id = p_cuenta and l.party_id is not null and l.suscripcion_gc_id is not null
       and (l.hasta is null or l.hasta >= v_mes) and (l.baja_el is null or l.baja_el >= v_mes)
  ), cobra as (
    -- La que cobra GoCardless, y la que está en pausa con su cuota en vigor (la cobra Sumied). Cada una, de un solo cliente:
    -- el de la cuota, como en su ficha, o el de GoCardless si no tiene cuota (el que paga puede ser otro).
    select coalesce(q.party_id, k.party_id) as party_id, s.company_id, s.al_mes, s.estado = 'paused' as sumied
      from public.conta_gc_suscripcion s
      join public.conta_gc_cliente k on k.company_id = s.company_id and k.gc_id = s.gc_cliente_id and k.account_id = p_cuenta
      left join cuota q on q.company_id = s.company_id and q.gc_id = s.gc_id
     where k.mandatos_vivos > 0 and (s.estado = 'active' or (s.estado = 'paused' and q.gc_id is not null))
  ), gc as (
    select c.party_id, string_agg(distinct coalesce(co.trade_name, co.legal_name, 'GoCardless'), ' y ') as empresas,
           coalesce(sum(c.al_mes), 0) as al_mes, bool_or(c.sumied) as sumied
      from cobra c left join public.company co on co.id = c.company_id
     where c.party_id is not null group by c.party_id
  ), calc as (
    select b.id as party_id, gc.party_id is not null as activo, gc.empresas, gc.al_mes, gc.sumied, g.situacion,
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
                then case when c.sumied then 'Cuota en marcha de ' else 'Cobro activo en GoCardless de ' end || c.empresas ||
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
                case when c.activo then case when c.sumied then ', aunque tiene una cuota en marcha' else ', aunque tiene cobro activo en GoCardless' end else '' end end,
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

  -- DIR1 · Quien no es cliente del despacho sale del Directorio y de la lista de empresas del despacho. Su ficha, sus facturas y sus asientos,
  -- en los libros de la empresa a la que compra, no se tocan. En una cuenta que no es un despacho, o con la lista vacía, no se quita a nadie.
  if cardinality(public._conta_despacho_empresas_que_facturan(p_cuenta)) > 0 and exists (select 1 from _dir1_b) then
    delete from public.conta_crm_cliente_estado s
     where s.account_id = p_cuenta and not exists (select 1 from _dir1_b b where b.id = s.party_id);
    get diagnostics v_terceros = row_count;
    delete from public.conta_despacho_empresa d
     where d.account_id = p_cuenta and d.party_id is not null and d.origen = 'sumied' and d.codigo is null and d.company_id is null and d.erp10 is null
       and d.responsable_id is null and not exists (select 1 from _dir1_b b where b.id = d.party_id)
       and not exists (select 1 from public.lab_cegid_empresa l where l.empresa_id = d.id);
  end if;

  -- CRM25 · Una ficha archivada (juntada con otra) ya no es un cliente con estado.
  delete from public.conta_crm_cliente_estado s using public.party p
   where s.account_id = p_cuenta and p.id = s.party_id and p.archived_at is not null;

  -- CRM25 · Las relaciones que dice Bitrix24 (administradores y socios), como propuestas.
  v_relaciones := public.conta_crm_relaciones_proponer(p_cuenta);

  -- 4e · Las cifras de la pasada.
  v_cifras := jsonb_build_object(
    'fuentes_nuevas', v_fuentes_nuevas, 'fuentes_cambiadas', v_fuentes_cambiadas,
    'duplicados_nuevos', v_dup_nuevos, 'duplicados_ya_no', v_dup_ya_no, 'estados_cambiados', v_estados, 'relaciones_propuestas', v_relaciones,
    'terceros_fuera', v_terceros);
  insert into public.conta_crm_identidad (account_id, calculado_at, ms, cifras, error)
  values (p_cuenta, now(), (extract(epoch from clock_timestamp() - v_t0) * 1000)::int, v_cifras, null)
  on conflict (account_id) do update set calculado_at = excluded.calculado_at, ms = excluded.ms, cifras = excluded.cifras, error = null;
  return v_cifras;
end $function$;

-- ── 4 · Los agentes y su buscador ────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.conta_crm_agente_clientes(p_cuenta uuid)
 RETURNS TABLE(id uuid, cliente text, responsable text, lo_llevan text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with g as (select distinct on (p.user_id) p.user_id, btrim(p.nombre) nombre from public.conta_crm_personas(p_cuenta) p
              where p.user_id is not null and nullif(btrim(p.nombre), '') is not null order by p.user_id),
  c as (select p.id, btrim(p.name) nombre from public.party p
         where p.account_id = p_cuenta and p.archived_at is null
           and (exists (select 1 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p.id)
                or (not exists (select 1 from public.conta_crm_cliente_estado z where z.account_id = p_cuenta) and exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer'))))
  select c.id, c.nombre, gg.nombre,
         (select string_agg(distinct n.nombre, ', ' order by n.nombre) from (
            select gg.nombre union
            select ga.nombre from public.conta_crm_cliente_responsable a join g ga on ga.user_id = a.user_id
             where a.account_id = p_cuenta and a.party_id = c.id and a.estado = 'vigente') n)
    from c
    left join lateral public.conta_crm_responsable_de(p_cuenta, c.id, 'general') d on true
    left join g gg on gg.user_id = d.user_id
$function$;

CREATE OR REPLACE FUNCTION public.conta_crm_agente_fiscal_base(p_cuenta uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET jit TO 'off'
AS $function$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (
    with clientes as materialized (
      select p.id, btrim(p.name) nombre, p.tax_id from public.party p
       where p.account_id = p_cuenta and p.archived_at is null
         and (exists (select 1 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p.id)
              or (not exists (select 1 from public.conta_crm_cliente_estado z where z.account_id = p_cuenta) and exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer')))
    ), suyos as materialized (
      select m.party_id, m.form_code, m.cadence, m.valid_from from public.conta_crm_cliente_modelo m join clientes c on c.id = m.party_id where m.account_id = p_cuenta and m.valid_to is null
    ), calendario as materialized (
      select f.form_code, f.cadence, e.ejercicio, per.periodo, x.presentacion, x.domiciliacion, x.estado plazo,
             (make_date(e.ejercicio, public.conta_impuesto_fin_periodo(f.cadence, per.periodo), 1) + interval '1 month - 1 day')::date acaba,
             f.form_code || ' ' || case when per.periodo = '0A' then 'año' when per.periodo ~ '^\d\d$' then 'mes ' || per.periodo else per.periodo end || ' ' || e.ejercicio clave
        from (select distinct form_code, cadence from suyos) f
        cross join generate_series(extract(year from v_hoy)::int - 1, extract(year from v_hoy + 30)::int) e(ejercicio)
        cross join lateral public._conta_crm_periodos(f.cadence) per(periodo)
        cross join lateral public.conta_crm_plazo(f.form_code, f.cadence, e.ejercicio, per.periodo) x
    ), tareas as materialized (
      select t.party_id, t.titulo, t.hecha_at, t.hecha_at is null and t.estado not in ('hecha', 'cancelada') abierta
        from public.conta_crm_tarea t where t.account_id = p_cuenta and t.archivado_at is null and t.titulo like 'Fiscal · %'
    ), pendientes as (
      select s.party_id, k.*, coalesce(o.estado, 'pendiente') estado,
             (select jsonb_build_object('abierta', bool_or(t.abierta), 'hecha_el', max((t.hecha_at at time zone 'Europe/Madrid')::date)) from tareas t
               -- La clave entera, no el principio de otra: «303 1T 2026» no está en «303 1T 20265».
               where t.party_id = s.party_id and t.titulo ~ ('(^|[ ,])' || k.clave || '($|,)') having count(*) > 0) tarea
        from suyos s join calendario k on k.form_code = s.form_code and k.cadence = s.cadence and k.acaba >= s.valid_from
        left join public.conta_crm_cliente_modelo_periodo o on o.account_id = p_cuenta and o.party_id = s.party_id and o.form_code = k.form_code and o.ejercicio = k.ejercicio and o.periodo = k.periodo
       where k.presentacion <= v_hoy + 30 and coalesce(o.estado, 'pendiente') in ('pendiente', 'preparada')
    ), subida as (
      select upper(regexp_replace(i.nif, '[^A-Za-z0-9]', '', 'g')) nif, bool_or(i.estado = 'importada') hecha, (array_agg(i.estado order by i.creado_en desc))[1] ultima
        from public.conta_erp10_empresa_importada i where i.account_id = p_cuenta and nullif(btrim(i.nif), '') is not null group by 1
    )
    select jsonb_build_object(
      'modelos', coalesce((
        select jsonb_agg(jsonb_build_object('party_id', c.id, 'cliente', c.nombre, 'para', q.user_id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, q.user_id), 'modelos', g.modelos) order by g.primero, c.nombre)
          from (select n.party_id, min(n.presentacion) primero,
                       jsonb_agg(jsonb_build_object('clave', n.clave, 'modelo', n.form_code, 'ejercicio', n.ejercicio, 'periodo', n.periodo, 'presentacion', n.presentacion, 'domiciliacion', n.domiciliacion,
                                                    'confirmado', n.plazo = 'confirmado', 'preparada', n.estado = 'preparada', 'tarea', n.tarea) order by n.presentacion, n.form_code) modelos
                  from pendientes n group by n.party_id) g
          join clientes c on c.id = g.party_id
          left join lateral public.conta_crm_responsable_de(p_cuenta, c.id, 'fiscal') q on true), '[]'),
      'notificaciones', coalesce((
        select jsonb_agg(jsonb_build_object('id', n.id, 'party_id', p.id, 'cliente', p.name, 'organismo', n.organismo, 'asunto', n.asunto, 'abierta', n.estado = 'abierta', 'hasta', n.hasta,
                                            'para', coalesce(n.responsable_id, q.user_id), 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, coalesce(n.responsable_id, q.user_id))) order by n.hasta)
          from (select x.*, case when x.estado = 'abierta' then x.plazo_hasta else (x.abrir_hasta at time zone 'Europe/Madrid')::date end hasta
                  from public.conta_cyn_notificacion x where x.account_id = p_cuenta and x.estado in ('sin_abrir', 'abierta')) n
          join public.party p on p.id = n.party_id and p.account_id = p_cuenta
          left join lateral public.conta_crm_responsable_de(p_cuenta, p.id, 'fiscal') q on true
         where n.hasta <= v_hoy + 10
           and not exists (select 1 from public.conta_crm_tarea t where t.id = n.tarea_id and t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null and t.estado not in ('hecha', 'cancelada'))
           and not exists (select 1 from tareas t where t.party_id = n.party_id and t.abierta and t.titulo = left('Fiscal · Notificación de ' || n.organismo || ': ' || n.asunto, 200))), '[]'),
      'clientes', (select count(*) from clientes),
      'sin_modelos', coalesce((select jsonb_agg(jsonb_build_object('party_id', c.id, 'cliente', c.nombre) order by c.nombre) from clientes c where not exists (select 1 from suyos s where s.party_id = c.id)), '[]'),
      'subiendo', coalesce((
        select jsonb_agg(c.id) from clientes c join subida s on s.nif = upper(regexp_replace(c.tax_id, '[^A-Za-z0-9]', '', 'g')) where s.ultima = 'importando' or not s.hecha), '[]')));
end $function$;

CREATE OR REPLACE FUNCTION public.conta_crm_conector_buscar(p_cuenta uuid, p_texto text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare v_palabras text[]; v jsonb; v_total integer;
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  v_palabras := array(select x from regexp_split_to_table(lower(public.unaccent(left(coalesce(p_texto, ''), 100))), '[^a-z0-9]+') x where x <> '');
  if cardinality(v_palabras) = 0 or length(array_to_string(v_palabras, '')) < 2 then raise exception 'Escribe al menos dos letras del nombre.' using errcode = '22023'; end if;
  with c as (
    select p.id, btrim(p.name) nombre, e.estado,
           (select nullif(btrim(f.fiscal_city), '') from public.customer_fiscal f where f.account_id = p_cuenta and f.party_id = p.id limit 1) ciudad
      from public.party p
      left join public.conta_crm_cliente_estado e on e.account_id = p_cuenta and e.party_id = p.id
     where p.account_id = p_cuenta and p.archived_at is null
       and (e.party_id is not null or (not exists (select 1 from public.conta_crm_cliente_estado z where z.account_id = p_cuenta) and exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer')))
       and not exists (select 1 from unnest(v_palabras) w where strpos(lower(public.unaccent(p.name)), w) = 0)
  ), t as (select c.*, count(*) over () total from c order by (c.estado = 'activo') desc nulls last, c.nombre, c.id limit 20)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'ciudad', t.ciudad, 'estado', t.estado)
                            order by (t.estado = 'activo') desc nulls last, t.nombre, t.id), '[]'), coalesce(max(t.total), 0) into v, v_total from t;
  return jsonb_build_object('clientes', v, 'total', v_total);
end $function$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
