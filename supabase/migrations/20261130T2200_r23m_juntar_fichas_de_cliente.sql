-- supabase/migrations/20261130T2200_r23m_juntar_fichas_de_cliente.sql
-- prueba: supabase/staging/sql/20261130_r23m_juntar_fichas_prueba.sql
--
-- R23m · «Juntar con…»: dos fichas del mismo cliente, en una (Julio, 30/11). Al aplicar «Datos de los clientes» en QBO
-- Integrity, 7 NIF no se pudieron escribir («el NIF ya lo tiene otra ficha de Sumied: hay que juntarlas antes»): cada cliente
-- tenía DOS fichas, la que trajo la migración de ERP10 (con su contabilidad: facturas, apuntes y su 430) y la de la gestoría
-- (con el código de Cegid, las cuotas, GoCardless, Bitrix24 y el recibo del mes). Ni _conta_gestoria_juntar (G01b: no junta
-- si la que se va tiene contabilidad) ni «Fusionar con…» (_party_merge: no mueve facturas ni apuntes validados, y no sabe
-- nada de la gestoría) sirven. Esta junta lo de la gestoría y el cobro en la ficha que tiene la contabilidad.
--
--   1. conta_cliente_union (nueva): cada junta, con TODO lo que tocó tal como estaba (fila a fila), para deshacerla exacta.
--   2. _conta_cliente_juntar(empresa, a, b, motivo, quien, en_seco): la pieza. Decide cuál queda:
--        · la que tiene contabilidad (facturas, apuntes, libro de IVA, banco, liquidaciones, su 430…): ERP10 es la verdad;
--          si las dos tienen, NO se junta (se dice: eso es de contabilidad, no de la gestoría);
--        · si ninguna: la que tiene el código de cliente de Cegid; si las dos tienen códigos distintos, NO se junta (son dos
--          clientes de Cegid);
--        · si ninguna: la que se está mirando (a).
--      Mueve a la que queda TODO lo de la gestoría y el cobro (la lista, abajo, en c_mover), y:
--        · código de cliente y forma de cobro (conta_cobro_cliente), empresa a empresa: si solo la tiene la que se va, pasa; si
--          las dos, se juntan dato a dato (lo de la que queda manda; lo que tenga vacío, lo pone la que se va);
--        · datos fiscales (customer_fiscal): igual, dato a dato;
--        · enlace con Bitrix24 (conta_gestoria_cliente y sus fichas): si la que queda no tiene, pasa; si tiene, el de la que
--          se va se conserva en ella (archivada) y sale como AVISO: Bitrix24 tiene dos fichas de este cliente;
--        · el NIF: si la que queda no tiene y la que se va sí, pasa (apuntado en conta_cliente_dato_cambio); si la que queda
--          tiene un NIE y la que se va un DNI, queda el DNI (un NIE pasa a DNI con la nacionalidad, nunca al revés: el
--          criterio del R23h), apuntado y con aviso; si tienen otros dos distintos, se queda el suyo y sale como aviso;
--        · en las propuestas de GoCardless, la que se va se cambia por la que queda (como G06).
--      No se junta si: es la misma; no son de la misma cuenta; alguna está archivada; las dos tienen el recibo (o su control)
--      del mismo mes de la misma empresa; o la que se va es también proveedor, plataforma o socio (eso es «Fusionar con…»).
--      La que se va queda ARCHIVADA, con su nota. No se borra ninguna ficha. NO toca contabilidad, ni lo mandado a Cegid ni las
--      facturas de noviembre de QBO (conta_cegid_incidencia, conta_factura_*, conta_qbo_*: van por código de cliente, que
--      ahora tiene la que queda).
--      en_seco: hace lo mismo y lo deshace al acabar (lo que verá la persona antes de confirmar, por el MISMO camino).
--   3. _conta_cliente_juntar_deshacer(junta, quien): todo EXACTAMENTE como estaba (de conta_cliente_union.antes), si nada de
--      lo movido ha cambiado después y no hay otra junta posterior de esas fichas sin deshacer.
--   4. Para la pantalla (administrador o encargado): conta_cliente_juntar_buscar (las candidatas: el mismo NIF, el NIF que
--      Cegid da a su código, el que dice Bitrix24 o un nombre parecido; o lo que se escriba), conta_cliente_juntar_ver (en
--      seco), conta_cliente_juntar y conta_cliente_juntar_deshacer.
-- No cambia ninguna fila al aplicarse. No habla con Cegid, Bitrix24 ni GoCardless. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2200_r23m_juntar_fichas_de_cliente.down.sql

-- 1 · El rastro ------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_cliente_union (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references public.accounts(id),
  company_id          uuid not null references public.company(id),
  kept_party_id       uuid not null references public.party(id),
  gone_party_id       uuid not null references public.party(id),
  motivo              text not null,
  porque_queda        text not null,
  antes               jsonb not null,
  movidos             jsonb not null default '[]'::jsonb,
  avisos              jsonb not null default '[]'::jsonb,
  resumen             text not null,
  hecho_por           uuid,
  hecho_por_nombre    text not null,
  hecho_at            timestamptz not null default now(),
  deshecho_at         timestamptz,
  deshecho_por_nombre text,
  check (kept_party_id <> gone_party_id)
);
comment on table public.conta_cliente_union is
  'R23m · Cada «Juntar con…» de dos fichas de cliente: cuál queda (y por qué), cuál se va (archivada), lo que se movió (movidos), los avisos y, en antes, cada fila que tocó tal como estaba (por tabla), para deshacerla exacta.';
create index if not exists conta_cliente_union_cuenta on public.conta_cliente_union (account_id, hecho_at desc);
create index if not exists conta_cliente_union_kept on public.conta_cliente_union (kept_party_id);
create index if not exists conta_cliente_union_gone on public.conta_cliente_union (gone_party_id);
alter table public.conta_cliente_union enable row level security;
revoke all on table public.conta_cliente_union from public, anon, authenticated;
grant select on table public.conta_cliente_union to authenticated;
drop policy if exists conta_cliente_union_leer on public.conta_cliente_union;
create policy conta_cliente_union_leer on public.conta_cliente_union for select to authenticated using (public.belongs_to_account(account_id));
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then grant select on table public.conta_cliente_union to conta_lectura; end if;
end $$;

-- 2 · Las piezas -----------------------------------------------------------------------------------------------------------
-- Lo de contabilidad de una ficha (si tiene, es la que queda; si las dos, no se junta).
create or replace function public._conta_cliente_contabilidad(p_party uuid) returns integer
language sql stable security definer set search_path = public as $f$
  select ((select count(*) from public.customer_invoice where party_id = p_party) + (select count(*) from public.journal_entry where party_id = p_party)
        + (select count(*) from public.journal_line where party_id = p_party) + (select count(*) from public.vat_book_entry where party_id = p_party)
        + (select count(*) from public.bank_match_item where party_id = p_party) + (select count(*) from public.channel_settlement where party_id = p_party)
        + (select count(*) from public.licensed_settlement where party_id = p_party) + (select count(*) from public.brand_licensing_agreement where party_id = p_party)
        + (select count(*) from public.brand_partner_contribution where party_id = p_party) + (select count(*) from public.conta_liquidacion_resolucion where party_id = p_party)
        + (select count(*) from public.platform_store where party_id = p_party)
        + (select count(*) from public.company_account_link where entity = 'customer' and entity_id = p_party::text))::int
$f$;
revoke all on function public._conta_cliente_contabilidad(uuid) from public, anon, authenticated;

-- Las columnas de una tabla (sin las generadas) y las de su clave, para guardar y devolver filas enteras.
create or replace function public._conta_tabla_columnas(p_tabla text, p_prefijo text default '') returns text
language sql stable set search_path = public as $f$
  select string_agg(p_prefijo || quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
   where a.attrelid = ('public.' || quote_ident(p_tabla))::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
$f$;
create or replace function public._conta_tabla_clave(p_tabla text, p_prefijo text default '') returns text
language sql stable set search_path = public as $f$
  select string_agg(p_prefijo || quote_ident(a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
   where i.indrelid = ('public.' || quote_ident(p_tabla))::regclass and i.indisprimary
$f$;
revoke all on function public._conta_tabla_columnas(text, text) from public, anon, authenticated;
revoke all on function public._conta_tabla_clave(text, text) from public, anon, authenticated;

-- Cómo se dice cada cosa que se mueve.
create or replace function public._conta_cliente_union_que(p_tabla text) returns text language sql immutable as $f$
  select case p_tabla
    when 'conta_cobro_cliente' then 'el código de cliente y la forma de cobro' when 'customer_fiscal' then 'los datos fiscales'
    when 'conta_linea' then 'líneas de cuota' when 'conta_linea_deshecha' then 'líneas deshechas' when 'conta_tarifa' then 'tarifas'
    when 'conta_solicitud' then 'solicitudes' when 'conta_mandato' then 'mandatos' when 'conta_gc_cliente' then 'clientes de GoCardless'
    when 'conta_gc_importacion' then 'suscripciones de GoCardless' when 'conta_gc_enlace' then 'enlaces con GoCardless'
    when 'conta_gc_igualado' then 'cobros igualados de GoCardless' when 'conta_gestoria_decision' then 'decisiones'
    when 'conta_gestoria_diferencia' then 'diferencias con Bitrix24' when 'conta_gestoria_cliente' then 'el enlace con Bitrix24'
    when 'conta_gestoria_ficha' then 'fichas de Bitrix24' when 'conta_recordatorio' then 'recordatorios' when 'conta_cobro_remesa_linea' then 'líneas de remesa'
    when 'payment_method' then 'formas de pago' when 'recurring_contract' then 'contratos' when 'conta_cliente_dato_cambio' then 'cambios apuntados en la ficha'
    when 'conta_cegid_atado' then 'códigos de Cegid atados' when 'conta_banco_cobro' then 'cobros del banco' when 'conta_banco_cobro_tarjeta' then 'cobros con tarjeta'
    when 'conta_bitrix_pestana_aviso' then 'avisos de Bitrix24' when 'conta_bitrix_pestana_cambio' then 'cambios desde Bitrix24'
    when 'conta_cambio_precios_linea' then 'cambios de precio' when 'conta_cliente_paquete' then 'paquetes' when 'conta_precio' then 'precios'
    when 'conta_portal_acceso' then 'accesos al portal' when 'conta_portal_aviso' then 'avisos del portal' when 'conta_portal_firma' then 'firmas'
    when 'conta_portal_incidencia' then 'incidencias del portal' when 'conta_portal_mensaje' then 'mensajes del portal'
    when 'conta_portal_operacion' then 'operaciones del portal' when 'conta_portal_peticion' then 'peticiones del portal' when 'conta_portal_subida' then 'documentos subidos'
    when 'conta_recibo' then 'recibos' when 'conta_recibo_control' then 'controles de recibo' when 'conta_cliente_cp_buscado' then 'la búsqueda del código postal'
    when 'party_role' then 'su papel de cliente' else p_tabla end
$f$;

-- Lo que se mueve tal cual (tabla y columna): todo lo de la gestoría y el cobro que cuelga de una ficha de cliente. Lo que NO
-- está, y por qué: lo contable (si la que se va lo tiene, no se junta); los rastros de otras juntas y fusiones
-- (conta_gestoria_union, party_merge, conta_proveedor_unido: cuentan lo que pasó); los clientes del TPV (sale, customer_*,
-- coupon_redemption: son otra cosa, no fichas de tercero); y lo que va por código de cliente (lo mandado a Cegid y las
-- facturas de QBO), que sigue al código. Los de clave con la ficha (conta_cobro_cliente, customer_fiscal,
-- conta_gestoria_cliente, conta_cliente_cp_buscado) se tratan aparte, abajo.
create or replace function public._conta_cliente_union_mover() returns text[] language sql immutable as $f$
  select array['conta_linea.party_id', 'conta_linea_deshecha.party_id', 'conta_tarifa.party_id', 'conta_solicitud.party_id', 'conta_mandato.party_id',
               'conta_gc_cliente.party_id', 'conta_gc_importacion.party_id', 'conta_gc_enlace.party_id', 'conta_gc_igualado.party_id',
               'conta_gestoria_decision.party_id', 'conta_gestoria_diferencia.party_id', 'conta_recordatorio.party_id', 'conta_cobro_remesa_linea.party_id',
               'payment_method.party_id', 'recurring_contract.party_id', 'conta_cliente_dato_cambio.party_id', 'conta_cegid_atado.party_id',
               'conta_banco_cobro.party_id', 'conta_banco_cobro.decidido_party', 'conta_banco_cobro_tarjeta.party_id', 'conta_bitrix_pestana_aviso.party_id',
               'conta_bitrix_pestana_cambio.party_id', 'conta_cambio_precios_linea.party_id', 'conta_cliente_paquete.party_id', 'conta_precio.party_id',
               'conta_portal_acceso.party_id', 'conta_portal_aviso.party_id', 'conta_portal_firma.party_id', 'conta_portal_incidencia.party_id',
               'conta_portal_mensaje.party_id', 'conta_portal_operacion.party_id', 'conta_portal_peticion.party_id', 'conta_portal_subida.party_id',
               'conta_recibo.party_id', 'conta_recibo_control.party_id']
$f$;
-- Las de clave con la ficha: se guardan enteras (las dos fichas) y se devuelven borrando y volviendo a poner.
create or replace function public._conta_cliente_union_con_clave() returns text[] language sql immutable as $f$
  select array['conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_cliente_cp_buscado']
$f$;

-- La huella de lo que tienen las dos fichas en las tablas con clave de ficha: lo que dejó la junta, para no deshacer encima de
-- un cambio posterior.
create or replace function public._conta_cliente_union_huella(p_a uuid, p_b uuid) returns text
language plpgsql stable security definer set search_path = public as $f$
declare v_t text; v_h text := ''; v_x text;
begin
  foreach v_t in array public._conta_cliente_union_con_clave() loop
    execute format('select coalesce(md5(string_agg(to_jsonb(x)::text, ''|'' order by to_jsonb(x)::text)), ''-'') from public.%I x where x.party_id in ($1, $2)', v_t) into v_x using p_a, p_b;
    v_h := v_h || v_t || ':' || v_x || ' ';
  end loop;
  return v_h;
end $f$;
revoke all on function public._conta_cliente_union_huella(uuid, uuid) from public, anon, authenticated;

-- Cuál queda: (queda, se_va, porqué) o un error en palabras.
create or replace function public._conta_cliente_juntar_cual(p_company uuid, p_a uuid, p_b uuid, out queda uuid, out se_va uuid, out porque text)
language plpgsql stable security definer set search_path = public as $f$
declare ca int := public._conta_cliente_contabilidad(p_a); cb int := public._conta_cliente_contabilidad(p_b);
        ka int; kb int;
begin
  if ca > 0 and cb > 0 then
    raise exception 'Las dos fichas tienen contabilidad (facturas o apuntes): eso no se junta desde aquí. Díselo a quien lleva la contabilidad.' using errcode = 'P0001';
  end if;
  if ca > 0 or cb > 0 then
    queda := case when ca > 0 then p_a else p_b end; se_va := case when ca > 0 then p_b else p_a end;
    porque := 'tiene la contabilidad: sus facturas, sus apuntes y su cuenta de cliente';
    return;
  end if;
  select codigo_cliente into ka from public.conta_cobro_cliente where company_id = p_company and party_id = p_a;
  select codigo_cliente into kb from public.conta_cobro_cliente where company_id = p_company and party_id = p_b;
  if ka is not null and kb is not null and ka <> kb then
    raise exception 'Las dos fichas tienen código de cliente de Cegid (% y %): son dos clientes de Cegid y no se juntan.', ka, kb using errcode = 'P0001';
  end if;
  if ka is not null or kb is not null then
    queda := case when ka is not null then p_a else p_b end; se_va := case when ka is not null then p_b else p_a end;
    porque := 'tiene el código de cliente de Cegid';
    return;
  end if;
  queda := p_a; se_va := p_b; porque := 'es la que estás mirando';
end $f$;
revoke all on function public._conta_cliente_juntar_cual(uuid, uuid, uuid) from public, anon, authenticated;

-- Junta dos fichas. Devuelve {union, queda, seVa, porqueQueda, movidos:[{que,n}], avisos:[…], frase}.
create or replace function public._conta_cliente_juntar(p_company uuid, p_a uuid, p_b uuid, p_motivo text, p_quien text, p_en_seco boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare
  v_cuenta uuid; v_q uuid; v_s uuid; v_porque text; v_pq public.party; v_ps public.party; v_id uuid := gen_random_uuid();
  v_antes jsonb := '{}'::jsonb; v_mov jsonb := '{}'::jsonb; v_avisos jsonb := '[]'::jsonb; v_filas jsonb; v_n int; v_par text; v_t text; v_c text;
  v_cols text; v_fila jsonb; v_q_fila jsonb; v_s_fila jsonb; v_merge jsonb; v_res jsonb; v_movidos jsonb; v_frase text; v_mes text; r record;
begin
  if p_a = p_b then raise exception 'Es la misma ficha.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.party where id = p_a and account_id = v_cuenta) or not exists (select 1 from public.party where id = p_b and account_id = v_cuenta) then
    raise exception 'Las dos fichas tienen que ser de esta cuenta.' using errcode = 'P0001';
  end if;
  select queda, se_va, porque into v_q, v_s, v_porque from public._conta_cliente_juntar_cual(p_company, p_a, p_b);
  select * into v_pq from public.party where id = v_q for update;
  select * into v_ps from public.party where id = v_s for update;
  if v_pq.archived_at is not null or v_ps.archived_at is not null then
    raise exception '% está archivada: no se junta.', case when v_pq.archived_at is not null then v_pq.name else v_ps.name end using errcode = 'P0001';
  end if;
  if exists (select 1 from public.party_role where party_id = v_s and role <> 'customer') then
    raise exception '% es también proveedor, plataforma o socio: eso se junta en Clientes y proveedores › «Fusionar con…».', v_ps.name using errcode = 'P0001';
  end if;
  select string_agg(distinct x.mes::text, ', ') into v_mes from (
    select a.company_id, a.mes from public.conta_recibo a join public.conta_recibo b on b.company_id = a.company_id and b.mes = a.mes and b.party_id = v_q where a.party_id = v_s
    union all
    select a.company_id, a.mes from public.conta_recibo_control a join public.conta_recibo_control b on b.company_id = a.company_id and b.mes = a.mes and b.party_id = v_q where a.party_id = v_s) x;
  if v_mes is not null then
    raise exception 'Las dos fichas tienen recibo de %: hay que quitar uno antes de juntarlas.', v_mes using errcode = 'P0001';
  end if;

  -- Lo de antes, entero: las dos fichas y las tablas con clave de ficha (todas sus filas, de las dos).
  v_antes := jsonb_build_object('party', jsonb_build_array(to_jsonb(v_pq), to_jsonb(v_ps)));
  foreach v_t in array public._conta_cliente_union_con_clave() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.party_id in ($1, $2)', v_t) into v_filas using v_q, v_s;
    v_antes := v_antes || jsonb_build_object(v_t, v_filas);
  end loop;

  select string_agg(distinct mes, ', ') into v_mes from public.conta_recibo where party_id = v_s and (estado <> 'preparado' or gc_cobro_id is not null);
  if v_mes is not null then
    raise exception 'La ficha que se va (%) tiene el recibo de % ya mandado a cobrar: no se junta, para no perder su cobro.', v_ps.name, v_mes using errcode = 'P0001';
  end if;
  if exists (select 1 from public.conta_portal_acceso a join public.conta_portal_acceso b on b.party_id = v_q and lower(b.correo) = lower(a.correo) where a.party_id = v_s) then
    raise exception 'Las dos fichas tienen acceso al portal con el mismo correo: quita uno antes de juntarlas.' using errcode = 'P0001';
  end if;

  -- 1 · Lo que se mueve tal cual. Primero se guardan las filas de cada tabla, como estaban (por todas sus columnas: una fila
  -- que sale por dos se guarda una vez y antes de tocar nada); después se mueven.
  for v_t in select distinct split_part(x, '.', 1) from unnest(public._conta_cliente_union_mover()) x loop
    continue when to_regclass('public.' || v_t) is null;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where %s', v_t,
                   (select string_agg(format('x.%I = $1', split_part(y, '.', 2)), ' or ') from unnest(public._conta_cliente_union_mover()) y where split_part(y, '.', 1) = v_t))
      into v_filas using v_s;
    if jsonb_array_length(v_filas) > 0 then
      v_antes := v_antes || jsonb_build_object(v_t, v_filas);
      v_mov := v_mov || jsonb_build_object(v_t, jsonb_array_length(v_filas));
    end if;
  end loop;
  -- Las propuestas de GoCardless que la nombran, también antes de tocar nada.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_filas from public.conta_gc_enlace x where x.account_id = v_cuenta and v_s = any (x.candidatas);
  if jsonb_array_length(v_filas) > 0 then
    v_antes := jsonb_set(v_antes, array['conta_gc_enlace'], coalesce(v_antes->'conta_gc_enlace', '[]'::jsonb) || (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(v_filas) f
                 where not coalesce(v_antes->'conta_gc_enlace', '[]'::jsonb) @> jsonb_build_array(f)));
  end if;
  foreach v_par in array public._conta_cliente_union_mover() loop
    v_t := split_part(v_par, '.', 1); v_c := split_part(v_par, '.', 2);
    continue when v_antes->v_t is null;
    if v_t = 'conta_recibo' then
      -- Su clave lleva la ficha (la misma que iría a GoCardless): se rehace con ella. Solo hay recibos preparados (arriba).
      update public.conta_recibo set party_id = v_q, clave = 'recibo:' || company_id::text || ':' || v_q::text || ':' || mes where party_id = v_s;
    else
      execute format('update public.%I set %I = $1 where %I = $2', v_t, v_c, v_c) using v_q, v_s;
    end if;
  end loop;
  -- En las propuestas de GoCardless, la que se va por la que queda (sin repetirla).
  if jsonb_array_length(v_filas) > 0 then
    update public.conta_gc_enlace x set candidatas = array(select distinct c from unnest(array_replace(x.candidatas, v_s, v_q)) c order by c)
     where x.account_id = v_cuenta and v_s = any (x.candidatas);
  end if;

  -- Su papel de cliente, si la que queda no lo tiene.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_filas from public.party_role x
   where x.party_id = v_s and not exists (select 1 from public.party_role y where y.party_id = v_q and y.role = x.role);
  if jsonb_array_length(v_filas) > 0 then
    v_antes := v_antes || jsonb_build_object('party_role', v_filas);
    update public.party_role x set party_id = v_q where x.party_id = v_s and not exists (select 1 from public.party_role y where y.party_id = v_q and y.role = x.role);
    v_mov := v_mov || jsonb_build_object('party_role', jsonb_array_length(v_filas));
  end if;
  -- 2 · Código de cliente y forma de cobro, empresa a empresa: lo de la que queda manda; lo vacío, de la que se va.
  for r in select * from public.conta_cobro_cliente where party_id = v_s loop
    v_s_fila := to_jsonb(r);
    select to_jsonb(c) into v_q_fila from public.conta_cobro_cliente c where c.company_id = r.company_id and c.party_id = v_q;
    if v_q_fila is null then
      update public.conta_cobro_cliente set party_id = v_q where company_id = r.company_id and party_id = v_s;
    else
      if (v_q_fila->>'codigo_cliente') is not null and (v_s_fila->>'codigo_cliente') is not null and (v_q_fila->>'codigo_cliente') <> (v_s_fila->>'codigo_cliente') then
        raise exception 'Las dos fichas tienen código de cliente de Cegid (% y %): son dos clientes de Cegid y no se juntan.', v_q_fila->>'codigo_cliente', v_s_fila->>'codigo_cliente' using errcode = 'P0001';
      end if;
      v_merge := v_s_fila || jsonb_strip_nulls(v_q_fila) || jsonb_build_object('party_id', v_q, 'updated_at', now(), 'updated_by_name', p_quien);
      delete from public.conta_cobro_cliente where company_id = r.company_id and party_id in (v_q, v_s);
      v_cols := public._conta_tabla_columnas('conta_cobro_cliente');
      execute format('insert into public.conta_cobro_cliente (%s) select %s from jsonb_populate_record(null::public.conta_cobro_cliente, $1)', v_cols, v_cols) using v_merge;
      if (v_q_fila->>'gc_cliente_id') is not null and (v_s_fila->>'gc_cliente_id') is not null and (v_q_fila->>'gc_cliente_id') <> (v_s_fila->>'gc_cliente_id') then
        v_avisos := v_avisos || jsonb_build_object('que', 'gocardless', 'texto',
          'Las dos tenían un cliente de GoCardless distinto: los dos quedan en esta ficha y el que cobra sigue siendo el de la ficha que queda.');
      end if;
    end if;
    v_mov := v_mov || jsonb_build_object('conta_cobro_cliente', coalesce((v_mov->>'conta_cobro_cliente')::int, 0) + 1);
  end loop;

  -- 3 · Datos fiscales, dato a dato: lo de la que queda manda; lo vacío, de la que se va.
  select to_jsonb(f) into v_s_fila from public.customer_fiscal f where f.party_id = v_s;
  if v_s_fila is not null then
    select to_jsonb(f) into v_q_fila from public.customer_fiscal f where f.party_id = v_q;
    v_merge := v_s_fila || coalesce((select jsonb_object_agg(k, v) from jsonb_each(v_q_fila) e(k, v) where v <> 'null'::jsonb and v <> '""'::jsonb), '{}'::jsonb)
               || jsonb_build_object('party_id', v_q, 'account_id', v_cuenta, 'updated_at', now());
    delete from public.customer_fiscal where party_id in (v_q, v_s);
    v_cols := public._conta_tabla_columnas('customer_fiscal');
    execute format('insert into public.customer_fiscal (%s) select %s from jsonb_populate_record(null::public.customer_fiscal, $1)', v_cols, v_cols) using v_merge;
    v_mov := v_mov || jsonb_build_object('customer_fiscal', 1);
  end if;

  -- 4 · El enlace con Bitrix24: si la que queda no tiene, pasa con sus fichas; si tiene, el de la que se va se conserva en
  -- ella y sale como aviso (Bitrix24 tiene dos fichas de este cliente: así la lectura de cada noche no las cruza).
  if exists (select 1 from public.conta_gestoria_cliente where party_id = v_s) then
    if not exists (select 1 from public.conta_gestoria_cliente where party_id = v_q) then
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_filas from public.conta_gestoria_ficha x where x.party_id = v_s;
      v_antes := v_antes || jsonb_build_object('conta_gestoria_ficha', v_filas);
      update public.conta_gestoria_cliente set party_id = v_q where party_id = v_s;
      update public.conta_gestoria_ficha set party_id = v_q where party_id = v_s;
      v_mov := v_mov || jsonb_build_object('conta_gestoria_cliente', 1);
      if jsonb_array_length(v_filas) > 0 then v_mov := v_mov || jsonb_build_object('conta_gestoria_ficha', jsonb_array_length(v_filas)); end if;
    else
      v_avisos := v_avisos || jsonb_build_object('que', 'bitrix', 'texto', format(
        'En Bitrix24 este cliente tiene dos fichas (%s y %s): la de la ficha que se va se queda en ella, archivada. Conviene juntarlas también en Bitrix24.',
        (select coalesce(id_externo, bitrix_id) from public.conta_gestoria_cliente where party_id = v_q), (select coalesce(id_externo, bitrix_id) from public.conta_gestoria_cliente where party_id = v_s)));
    end if;
  elsif exists (select 1 from public.conta_gestoria_ficha where party_id = v_s) then
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_filas from public.conta_gestoria_ficha x where x.party_id = v_s;
    v_antes := v_antes || jsonb_build_object('conta_gestoria_ficha', v_filas);
    update public.conta_gestoria_ficha set party_id = v_q where party_id = v_s;
    v_mov := v_mov || jsonb_build_object('conta_gestoria_ficha', jsonb_array_length(v_filas));
  end if;
  -- La búsqueda del código postal, si la que queda no tiene.
  if exists (select 1 from public.conta_cliente_cp_buscado where party_id = v_s) and not exists (select 1 from public.conta_cliente_cp_buscado where party_id = v_q) then
    update public.conta_cliente_cp_buscado set party_id = v_q where party_id = v_s;
    v_mov := v_mov || jsonb_build_object('conta_cliente_cp_buscado', 1);
  end if;

  -- 5 · El NIF.
  if v_pq.tax_id is null and v_ps.tax_id is not null then
    update public.party set tax_id = null where id = v_s;
    update public.party set tax_id = v_ps.tax_id, updated_at = now() where id = v_q;
    insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
    values (v_cuenta, p_company, v_q, 'nif', null, v_ps.tax_id, 'Juntar fichas', format('Era el NIF de la otra ficha de este cliente (%s), que se ha juntado con esta.', v_ps.name),
            'elegido', v_id, auth.uid(), p_quien);
  elsif public._conta_nif_clase(v_pq.tax_id) = 'nie' and public._conta_nif_clase(v_ps.tax_id) = 'dni' then
    -- Un NIE pasa a DNI al obtener la nacionalidad, nunca al revés (el criterio del R23h): queda el DNI.
    update public.party set tax_id = null where id = v_s;
    update public.party set tax_id = v_ps.tax_id, updated_at = now() where id = v_q;
    insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
    values (v_cuenta, p_company, v_q, 'nif', v_pq.tax_id, v_ps.tax_id, 'Juntar fichas',
            format('La otra ficha de este cliente (%s) tenía su DNI, y esta el NIE: un NIE pasa a DNI al obtener la nacionalidad, nunca al revés.', v_ps.name),
            'elegido', v_id, auth.uid(), p_quien);
    v_avisos := v_avisos || jsonb_build_object('que', 'nif', 'texto', format('Queda el DNI %s en lugar del NIE %s: un NIE pasa a DNI al obtener la nacionalidad.', v_ps.tax_id, v_pq.tax_id));
  elsif v_ps.tax_id is not null and v_pq.tax_id is distinct from v_ps.tax_id then
    v_avisos := v_avisos || jsonb_build_object('que', 'nif', 'texto', format(
      'Las dos tenían NIF distinto: se queda %s; %s sigue en la ficha que se va. Si el bueno es otro, cámbialo en «Datos de los clientes».', v_pq.tax_id, v_ps.tax_id));
  end if;

  -- 6 · La que se va, archivada con su nota.
  update public.party set archived_at = now(), archived_note = format('Juntada con %s: %s.', v_pq.name, p_motivo), updated_at = now() where id = v_s;

  v_antes := v_antes || jsonb_build_object('_huella_despues', public._conta_cliente_union_huella(v_q, v_s));
  -- Lo movido, en el orden en que importa: primero lo que hace falta para facturar.
  select coalesce(jsonb_agg(jsonb_build_object('que', public._conta_cliente_union_que(k), 'tabla', k, 'n', (v)::int)
           order by array_position(array['conta_cobro_cliente', 'customer_fiscal', 'conta_gc_cliente', 'conta_mandato', 'conta_linea', 'conta_tarifa', 'conta_recibo',
                                         'conta_gestoria_cliente', 'conta_gestoria_ficha'], k) nulls last, k), '[]'::jsonb)
    into v_movidos from jsonb_each_text(v_mov) e(k, v);
  v_frase := format('Juntadas: queda %s, porque %s; %s se archiva.', v_pq.name, v_porque, v_ps.name)
    || case when jsonb_array_length(v_movidos) > 0 then ' Pasa a la que queda: ' || (select string_agg(case when m->>'tabla' in ('conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_cliente_cp_buscado')
                then m->>'que' else (m->>'que') || ' (' || (m->>'n') || ')' end, ', ') from jsonb_array_elements(v_movidos) m) || '.' else ' No tenía nada que mover.' end;
  insert into public.conta_cliente_union (id, account_id, company_id, kept_party_id, gone_party_id, motivo, porque_queda, antes, movidos, avisos, resumen, hecho_por, hecho_por_nombre)
  values (v_id, v_cuenta, p_company, v_q, v_s, p_motivo, v_porque, v_antes, v_movidos, v_avisos, v_frase, auth.uid(), p_quien);
  v_res := jsonb_build_object('union', v_id, 'queda', jsonb_build_object('id', v_q, 'nombre', v_pq.name, 'nif', coalesce(v_pq.tax_id, v_ps.tax_id)),
    'seVa', jsonb_build_object('id', v_s, 'nombre', v_ps.name, 'nif', v_ps.tax_id), 'porqueQueda', v_porque, 'movidos', v_movidos, 'avisos', v_avisos, 'frase', v_frase);
  if p_en_seco then
    -- Lo mismo, sin que quede nada: se deshace todo lo de este bloque.
    raise exception using errcode = 'R23M0', message = v_res::text;
  end if;
  return v_res;
end $f$;
revoke all on function public._conta_cliente_juntar(uuid, uuid, uuid, text, text, boolean) from public, anon, authenticated;

-- Deshacer una junta: todo exactamente como estaba.
create or replace function public._conta_cliente_juntar_deshacer(p_union uuid, p_quien text) returns jsonb
language plpgsql security definer set search_path = public as $f$
declare u public.conta_cliente_union; v_t text; v_fila jsonb; v_cols text; v_clave text; v_n int; v_mal text; v_pq jsonb; v_ps jsonb; v_quitar text[];
begin
  select * into u from public.conta_cliente_union where id = p_union for update;
  if u.id is null then raise exception 'Esa junta no está.' using errcode = 'P0002'; end if;
  if u.deshecho_at is not null then raise exception 'Esa junta ya está deshecha.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_cliente_union o where o.id <> u.id and o.deshecho_at is null and o.hecho_at > u.hecho_at
              and (o.kept_party_id in (u.kept_party_id, u.gone_party_id) or o.gone_party_id in (u.kept_party_id, u.gone_party_id))) then
    raise exception 'Después se ha juntado otra vez una de estas fichas: deshaz antes esa.' using errcode = 'P0001';
  end if;
  -- Nada de lo movido ha cambiado después: cada fila sigue como la dejó la junta (lo de antes, con la ficha que queda).
  for v_t in select distinct split_part(x, '.', 1) from unnest(public._conta_cliente_union_mover()) x loop
    continue when to_regclass('public.' || v_t) is null or u.antes->v_t is null;
    v_quitar := array(select split_part(y, '.', 2) from unnest(public._conta_cliente_union_mover()) y where split_part(y, '.', 1) = v_t)
                || case when v_t = 'conta_recibo' then array['clave'] else '{}'::text[] end
                || case when v_t = 'conta_gc_enlace' then array['candidatas'] else '{}'::text[] end;
    execute format('select count(*) from jsonb_array_elements($1) f, jsonb_populate_record(null::public.%1$I, f) r
                     where not exists (select 1 from public.%1$I x where (%2$s) = (%3$s) and (to_jsonb(x) - $2) = (f - $2))',
                   v_t, public._conta_tabla_clave(v_t, 'x.'), public._conta_tabla_clave(v_t, 'r.'))
      into v_n using u.antes->v_t, v_quitar;
    if v_n > 0 then v_mal := coalesce(v_mal || ', ', '') || public._conta_cliente_union_que(v_t); end if;
  end loop;
  if public._conta_cliente_union_huella(u.kept_party_id, u.gone_party_id) is distinct from u.antes->>'_huella_despues' then
    v_mal := coalesce(v_mal || ', ', '') || 'el código de cliente, la forma de cobro, los datos fiscales o el enlace con Bitrix24';
  end if;
  if exists (select 1 from public.party where id = u.gone_party_id and archived_at is null) then v_mal := coalesce(v_mal || ', ', '') || 'la ficha que se fue (ya no está archivada)'; end if;
  if v_mal is not null then
    raise exception 'Desde que se juntaron ha cambiado: %. No se deshace para no pisarlo.', v_mal using errcode = 'P0001';
  end if;

  -- Las tablas con clave de ficha: fuera lo de las dos y vuelve lo de antes.
  foreach v_t in array public._conta_cliente_union_con_clave() loop
    execute format('delete from public.%I where party_id in ($1, $2)', v_t) using u.kept_party_id, u.gone_party_id;
    v_cols := public._conta_tabla_columnas(v_t);
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1)', v_t, v_cols) using coalesce(u.antes->v_t, '[]'::jsonb);
  end loop;
  -- Lo movido (y las propuestas de GoCardless, el papel y las fichas de Bitrix24): cada fila, entera, como estaba.
  for v_t in select distinct t from (select split_part(x, '.', 1) t from unnest(public._conta_cliente_union_mover()) x
                                      union all values ('party_role'), ('conta_gc_enlace'), ('conta_gestoria_ficha')) y loop
    continue when u.antes->v_t is null or to_regclass('public.' || v_t) is null;
    v_cols := public._conta_tabla_columnas(v_t);
    v_clave := public._conta_tabla_clave(v_t);
    for v_fila in select * from jsonb_array_elements(u.antes->v_t) loop
      execute format('update public.%1$I x set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where (%3$s) = (select %4$s from jsonb_populate_record(null::public.%1$I, $1))',
                     v_t, v_cols, public._conta_tabla_clave(v_t, 'x.'), v_clave) using v_fila;
    end loop;
  end loop;
  -- Su apunte del NIF.
  delete from public.conta_cliente_dato_cambio where lote = u.id and fuente = 'Juntar fichas';
  -- Las dos fichas, como estaban (la que queda primero: el NIF es único en la cuenta). Con el ajuste de restaurar, para que
  -- su fecha de cambio vuelva también (es lo que hace al restaurar una demo: los disparadores no tocan la fila).
  v_pq := u.antes->'party'->0; v_ps := u.antes->'party'->1;
  update public.party set tax_id = null where id = u.gone_party_id;
  perform set_config('folvy.restaurando_demo', 'on', true);
  v_cols := public._conta_tabla_columnas('party');
  execute format('update public.party x set (%1$s) = (select %1$s from jsonb_populate_record(null::public.party, $1)) where x.id = ($1->>''id'')::uuid', v_cols) using v_pq;
  execute format('update public.party x set (%1$s) = (select %1$s from jsonb_populate_record(null::public.party, $1)) where x.id = ($1->>''id'')::uuid', v_cols) using v_ps;
  perform set_config('folvy.restaurando_demo', '', true);

  update public.conta_cliente_union set deshecho_at = now(), deshecho_por_nombre = p_quien where id = u.id;
  return jsonb_build_object('union', u.id, 'frase', format('Deshecho: %s y %s vuelven a ser dos fichas, como estaban.', v_pq->>'name', v_ps->>'name'));
end $f$;
revoke all on function public._conta_cliente_juntar_deshacer(uuid, text) from public, anon, authenticated;

-- 3 · Para la pantalla (administrador o encargado de la cuenta) --------------------------------------------------------------
create or replace function public._conta_cliente_juntar_puede(p_company uuid) returns uuid
language plpgsql stable security definer set search_path = public as $f$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta junta fichas de clientes.' using errcode = '42501';
  end if;
  return v_cuenta;
end $f$;
revoke all on function public._conta_cliente_juntar_puede(uuid) from public, anon, authenticated;

-- Las candidatas: fichas de la cuenta, sin archivar, con el mismo NIF que esta, que el que Cegid da a su código o que el que
-- dice Bitrix24, o con un nombre parecido. Con texto (3 letras o más), las que lo tienen en el nombre o en el NIF.
create or replace function public.conta_cliente_juntar_buscar(p_company uuid, p_party uuid, p_texto text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare v_cuenta uuid := public._conta_cliente_juntar_puede(p_company); v_nifs text[]; v_pal text[]; v_txt text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  if not exists (select 1 from public.party where id = p_party and account_id = v_cuenta) then raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  select array_remove(array[public.party_nif(p.tax_id),
           (select public.party_nif(g.nif) from public.conta_cegid_cliente g join public.conta_cobro_cliente c on c.company_id = g.company_id and c.codigo_cliente = g.codigo
             where c.company_id = p_company and c.party_id = p.id),
           (select public.party_nif(gc.ficha->>'nif') from public.conta_gestoria_cliente gc where gc.party_id = p.id)], null),
         public._conta_nombre_palabras(coalesce((select legal_name from public.customer_fiscal where party_id = p.id), p.name))
    into v_nifs, v_pal from public.party p where p.id = p_party;
  return coalesce((select jsonb_agg(x order by x->>'orden', x->>'nombre') from (
    select jsonb_build_object('id', o.id, 'nombre', o.name, 'nif', o.tax_id,
             'codigo', (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = p_company and c.party_id = o.id),
             'contabilidad', public._conta_cliente_contabilidad(o.id) > 0,
             'facturas', (select count(*) from public.customer_invoice where party_id = o.id),
             'porque', case when public.party_nif(o.tax_id) = any (v_nifs) then 'Tiene el mismo NIF'
                            when v_txt is not null then 'Coincide con lo que has escrito' else 'Se llama parecido' end,
             'orden', case when public.party_nif(o.tax_id) = any (v_nifs) then '1' else '2' end) x
      from public.party o
     where o.account_id = v_cuenta and o.id <> p_party and o.archived_at is null
       and (exists (select 1 from public.party_role r where r.party_id = o.id and r.role = 'customer') or exists (select 1 from public.conta_cobro_cliente c where c.party_id = o.id)
            or exists (select 1 from public.customer_fiscal f where f.party_id = o.id))
       and case when v_txt is not null and length(v_txt) >= 3
                then o.name ilike '%' || v_txt || '%' or coalesce(o.tax_id, '') ilike '%' || v_txt || '%'
                else public.party_nif(o.tax_id) = any (v_nifs)
                     or (cardinality(v_pal) >= 2 and cardinality(public._conta_nombre_palabras(o.name)) >= 2
                         and (public._conta_nombre_palabras(o.name) <@ v_pal or v_pal <@ public._conta_nombre_palabras(o.name))) end
     order by (public.party_nif(o.tax_id) = any (v_nifs)) desc nulls last, o.name
     limit 20) y), '[]'::jsonb);
end $f$;
comment on function public.conta_cliente_juntar_buscar(uuid, uuid, text) is 'R23m · «Juntar con…»: las fichas que pueden ser el mismo cliente (el mismo NIF, el de Cegid o Bitrix24, o un nombre parecido; o lo escrito). Administrador o encargado.';
revoke all on function public.conta_cliente_juntar_buscar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_cliente_juntar_buscar(uuid, uuid, text) to authenticated;

-- Lo que pasaría, sin que pase (en seco, por el mismo camino). Si no se puede, {puede:false, porque}.
create or replace function public.conta_cliente_juntar_ver(p_company uuid, p_party uuid, p_otra uuid)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_res jsonb;
begin
  perform public._conta_cliente_juntar_puede(p_company);
  begin
    perform public._conta_cliente_juntar(p_company, p_party, p_otra, 'en seco', coalesce(public.conta_nombre_actor(), 'Sumied'), true);
  exception
    when sqlstate 'R23M0' then v_res := sqlerrm::jsonb;
    when sqlstate 'P0001' or sqlstate '22023' or sqlstate 'P0002' or sqlstate '23505' then return jsonb_build_object('puede', false, 'porque', sqlerrm);
  end;
  return v_res - 'union' || jsonb_build_object('puede', true);
end $f$;
comment on function public.conta_cliente_juntar_ver(uuid, uuid, uuid) is 'R23m · «Juntar con…»: lo que pasaría (cuál queda y por qué, lo que pasa a ella y los avisos), sin que pase. Administrador o encargado.';
revoke all on function public.conta_cliente_juntar_ver(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_cliente_juntar_ver(uuid, uuid, uuid) to authenticated;

create or replace function public.conta_cliente_juntar(p_company uuid, p_party uuid, p_otra uuid)
returns jsonb language plpgsql security definer set search_path = public as $f$
begin
  perform public._conta_cliente_juntar_puede(p_company);
  return public._conta_cliente_juntar(p_company, p_party, p_otra, 'son el mismo cliente (lo confirmó ' || coalesce(public.conta_nombre_actor(), 'una persona') || ')',
                                      coalesce(public.conta_nombre_actor(), 'Sumied'), false);
end $f$;
comment on function public.conta_cliente_juntar(uuid, uuid, uuid) is 'R23m · «Juntar con…»: junta dos fichas del mismo cliente (queda la de la contabilidad; si no, la del código de Cegid). Administrador o encargado.';
revoke all on function public.conta_cliente_juntar(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_cliente_juntar(uuid, uuid, uuid) to authenticated;

create or replace function public.conta_cliente_juntar_deshacer(p_union uuid)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_company uuid;
begin
  select company_id into v_company from public.conta_cliente_union where id = p_union;
  if v_company is null then raise exception 'Esa junta no está.' using errcode = 'P0002'; end if;
  perform public._conta_cliente_juntar_puede(v_company);
  return public._conta_cliente_juntar_deshacer(p_union, coalesce(public.conta_nombre_actor(), 'Sumied'));
end $f$;
comment on function public.conta_cliente_juntar_deshacer(uuid) is 'R23m · Deshace una junta: las dos fichas, exactamente como estaban. Administrador o encargado.';
revoke all on function public.conta_cliente_juntar_deshacer(uuid) from public, anon;
grant execute on function public.conta_cliente_juntar_deshacer(uuid) to authenticated;
