-- supabase/migrations/20261224T0410_clyhw4_mig1_cliente_a_punto.sql
-- cambia: public._conta_estimacion_recibida_segura(uuid) · prueba: supabase/staging/sql/20261224_clyhw4_mig1_cliente_a_punto_prueba.sql
-- cambia: public._conta_drive_factura_desde_lectura(uuid,uuid,uuid) · prueba: supabase/staging/sql/20261224_clyhw4_mig1_cliente_a_punto_prueba.sql
-- cambia: public._conta_drive_despertar() · prueba: supabase/staging/sql/20261224_clyhw4_mig1_cliente_a_punto_prueba.sql
--
-- MIG1 (Julio, 23/12: «cada vez que se vaya metiendo en Sumied uno, hay que prepararlo para que […] lea los drives, contabilice, compare con
-- ERP10») · Cada empresa que entra desde ERP10 queda preparada sola. Cada diez minutos, a la que tiene su código de ERP10, está activa y ha acabado
-- su alta, y aún no se ha preparado:
--   · CONTABILIZAR: si es un autónomo y nadie ha decidido sobre «Apuntar solo lo que Sumied tiene seguro», se enciende. Si alguien lo decidió
--     (encendido o apagado), no se toca. En una sociedad no se enciende: allí hace asientos, y eso se decide empresa a empresa.
--   · DRIVE: la función conta-drive-gastos busca su carpeta en CLIENTES del despacho y la empieza a leer sola, con las facturas desde el primer día
--     del trimestre que aún no se ha presentado. Si ya tiene una puesta a mano, no se busca. Si no aparece, se vuelve a buscar cada día. Nunca crea
--     carpetas ni escribe en Drive.
--   · COMPARAR con ERP10 y traer lo que se mete allí ya lo hacen, sin encender nada, el cuadre de la noche (CN2) y la traída sola (TLA1).
-- Con la puesta a punto NO sale nada a ERP10: esos interruptores no se tocan.
--
-- Para que contabilizar solo no duplique ni confunda:
--   · una recibida que se parece a otra traída de ERP10 o ya guardada (proveedor, total y fecha a tres días o menos) ya no se guarda sola: la mira una persona;
--   · una factura de la carpeta que ha emitido el propio cliente no entra como compra suya.
--
-- AÑADE una tabla, una columna con valor por defecto, cuatro funciones y un cron. CAMBIA, con su respaldo, tres funciones (misma firma). Escribe solo
-- filas nuevas en company_purchase_setting (una por autónomo, si no la tiene). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0410_clyhw4_mig1_cliente_a_punto.down.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_cliente_a_punto (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- encendida: la encendió esta pasada · ya_decidida: alguien lo había decidido · no_toca: no es un autónomo.
  solas text not null check (solas in ('encendida', 'ya_decidida', 'no_toca')),
  -- por_buscar · encontrada · sin_carpeta: se vuelve a buscar cada día · dudosa: hay más de una, o es de otro · a_mano: ya tenía carpeta puesta.
  drive text not null default 'por_buscar' check (drive in ('por_buscar', 'encontrada', 'sin_carpeta', 'dudosa', 'a_mano')),
  drive_texto text,
  drive_mirado_en timestamptz,
  creada_en timestamptz not null default now()
);
create index if not exists conta_cliente_a_punto_drive on public.conta_cliente_a_punto (account_id, drive, drive_mirado_en);
comment on table public.conta_cliente_a_punto is
  'MIG1 · Una fila por empresa venida de ERP10 que ya se ha preparado: si contabiliza sola lo seguro y qué se encontró de su carpeta de Drive.';
alter table public.conta_cliente_a_punto enable row level security;
revoke all on table public.conta_cliente_a_punto from public, anon, authenticated;
grant all on table public.conta_cliente_a_punto to service_role;

alter table public.conta_drive_carpeta add column if not exists automatica boolean not null default false;
comment on column public.conta_drive_carpeta.automatica is
  'MIG1 · La encontró Sumied en CLIENTES: se lee con el permiso de Drive del despacho (conta_drive_conexion), no con el lector con el que se comparten las demás.';

-- ── 2 · Preparar a las que faltan ───────────────────────────────────────────────────────────────────────────────────────
-- El primer día del trimestre sin presentar: hasta el día 30 del mes siguiente aún se trabaja en el anterior.
create or replace function public._conta_a_punto_desde(p_hoy date default null) returns date
language sql stable set search_path = public as $$
  select date_trunc('quarter', coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date) - 30)::date
$$;
revoke all on function public._conta_a_punto_desde(date) from public, anon, authenticated;
grant execute on function public._conta_a_punto_desde(date) to service_role;

create or replace function public.conta_clientes_a_punto(p_limite integer default 50) returns integer
language plpgsql security definer set search_path = public as $$
declare v record; v_solas text; v_n integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('conta_clientes_a_punto')) then return 0; end if;
  for v in
    select z.company_id, z.account_id, p.tax_regime
      from public.conta_erp10_salida_empresa z
      join public.company c on c.id = z.company_id and c.is_active
      left join public.company_tax_profile p on p.company_id = z.company_id
     where nullif(btrim(z.codigo_erp10), '') is not null and not coalesce(z.es_pruebas, false) and public.cuenta_puede_salir(z.account_id)
       and not exists (select 1 from public.conta_cliente_a_punto a where a.company_id = z.company_id)
       -- Su última alta en bloque, si la tuvo, ya ha acabado (la misma regla que la traída sola, TLA1).
       and coalesce((select x.estado from public.conta_alta_bloque_item x where x.company_id = z.company_id or x.id = z.en_prueba_item
                      order by x.creado_en desc, x.id = z.en_prueba_item desc limit 1), '') not in ('pendiente', 'en_curso', 'fallo')
     order by z.company_id
     limit greatest(1, least(coalesce(p_limite, 50), 500))
  loop
    v_solas := 'no_toca';
    if v.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva') then
      insert into public.company_purchase_setting (company_id, account_id, receives_goods, receives_goods_reason, post_safe_invoices, updated_by_name)
      values (v.company_id, v.account_id, false, 'Cliente del despacho venido de ERP10.', true, 'Sumied (cliente a punto)')
      on conflict (company_id) do nothing;
      v_solas := case when found then 'encendida' else 'ya_decidida' end;
    end if;
    insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive, drive_mirado_en)
    select v.company_id, v.account_id, v_solas, case when t.tiene then 'a_mano' else 'por_buscar' end, case when t.tiene then now() end
      from (select exists (select 1 from public.conta_drive_carpeta k where k.company_id = v.company_id) as tiene) t;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.conta_clientes_a_punto(integer) from public, anon, authenticated;
grant execute on function public.conta_clientes_a_punto(integer) to service_role;
comment on function public.conta_clientes_a_punto(integer) is
  'MIG1 · Prepara las empresas venidas de ERP10 que faltan: enciende contabilizar solo lo seguro en los autónomos sin decidir y las deja a la espera de su carpeta de Drive. Devuelve cuántas.';

-- ── 3 · Su carpeta de Drive ─────────────────────────────────────────────────────────────────────────────────────────────
-- Las palabras de un nombre, en orden alfabético: «PÉREZ GIL, ANA» y «Ana Pérez Gil» son lo mismo.
create or replace function public._conta_a_punto_palabras(p text) returns text
language sql stable set search_path = public as $$
  select coalesce(string_agg(w, ' ' order by w collate "C"), '') from regexp_split_to_table(upper(public.unaccent(coalesce(p, ''))), '[^A-Z0-9]+') w where w <> ''
$$;
revoke all on function public._conta_a_punto_palabras(text) from public, anon, authenticated;
grant execute on function public._conta_a_punto_palabras(text) to service_role;

-- Las que toca buscar, de los despachos con Drive conectado y su carpeta CLIENTES. «homonimo»: otro cliente se llama igual; entonces, solo por NIF.
create or replace function public.conta_drive_por_buscar(p_limite integer default 100)
returns table (company_id uuid, account_id uuid, madre text, party_id uuid, nombre text, nif text, apuntada text, homonimo boolean)
language sql stable security definer set search_path = public as $$
  with toca as (
    select a.company_id, a.account_id, x.carpeta_madre_id, c.legal_name, c.tax_id,
           (select d.party_id from public.conta_despacho_empresa d where d.account_id = a.account_id and d.company_id = a.company_id and d.party_id is not null limit 1) party
      from public.conta_cliente_a_punto a
      join public.company c on c.id = a.company_id and c.is_active
      join public.conta_drive_conexion x on x.account_id = a.account_id and x.estado = 'conectada' and x.carpeta_madre_id is not null
     where a.drive in ('por_buscar', 'sin_carpeta', 'dudosa') and (a.drive_mirado_en is null or a.drive_mirado_en < now() - interval '20 hours')
       and public.cuenta_puede_salir(a.account_id)
     order by a.drive_mirado_en nulls first, a.company_id limit greatest(1, least(coalesce(p_limite, 100), 500))),
  nombres as materialized (
    select p.account_id, public._conta_a_punto_palabras(p.name) k, count(*) n from public.party p
     where p.archived_at is null and p.account_id in (select account_id from toca) group by 1, 2)
  select t.company_id, t.account_id, t.carpeta_madre_id, t.party, coalesce(p.name, t.legal_name), coalesce(p.tax_id, public.party_nif(t.tax_id)),
         (select k.folder_id from public.conta_drive_cliente k where k.account_id = t.account_id and k.party_id = t.party and k.activa),
         coalesce((select n.n > 1 from nombres n where n.account_id = t.account_id and n.k = public._conta_a_punto_palabras(coalesce(p.name, t.legal_name))), false)
    from toca t left join public.party p on p.id = t.party and p.account_id = t.account_id
$$;
revoke all on function public.conta_drive_por_buscar(integer) from public, anon, authenticated;
grant execute on function public.conta_drive_por_buscar(integer) to service_role;

-- Lo que se encontró. Una carpeta que ya es de otra empresa, o de otro cliente, no se le da: queda dudosa.
create or replace function public.conta_drive_buscada(p_company uuid, p_carpetas jsonb, p_dudosa text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_a public.conta_cliente_a_punto; v_party uuid; x jsonb; v_estado text; v_texto text; v_n integer := 0;
begin
  select * into v_a from public.conta_cliente_a_punto where company_id = p_company for update;
  if v_a.company_id is null then raise exception 'Esa empresa no se está preparando.' using errcode = 'P0002'; end if;
  if v_a.drive in ('encontrada', 'a_mano') then return v_a.drive; end if;
  select d.party_id into v_party from public.conta_despacho_empresa d where d.account_id = v_a.account_id and d.company_id = p_company and d.party_id is not null limit 1;
  if exists (select 1 from public.conta_drive_carpeta k where k.company_id = p_company) then
    v_estado := 'a_mano';
  elsif p_dudosa is not null then
    v_estado := 'dudosa'; v_texto := left(p_dudosa, 300);
  elsif jsonb_array_length(coalesce(p_carpetas, '[]'::jsonb)) = 0 then
    v_estado := 'sin_carpeta'; v_texto := 'No hay ninguna carpeta con su NIF ni con su nombre en CLIENTES.';
  elsif exists (select 1 from jsonb_array_elements(p_carpetas) e
                 where exists (select 1 from public.conta_drive_carpeta k where k.folder_id = e->>'id' and k.company_id <> p_company)
                    or exists (select 1 from public.conta_drive_cliente k where k.account_id = v_a.account_id and k.folder_id = e->>'id' and k.party_id is distinct from v_party)) then
    v_estado := 'dudosa'; v_texto := 'La carpeta que se le parece ya es de otro cliente.';
  else
    for x in select * from jsonb_array_elements(p_carpetas) loop
      insert into public.conta_drive_carpeta (account_id, company_id, folder_id, nombre, desde, activa, automatica, creada_por, cambiada_por)
      values (v_a.account_id, p_company, x->>'id', left(x->>'nombre', 300), public._conta_a_punto_desde(), true, true, 'Sumied (cliente a punto)', 'Sumied (cliente a punto)')
      on conflict (company_id, folder_id) do nothing;
      v_n := v_n + 1;
    end loop;
    v_estado := 'encontrada'; v_texto := v_n || case when v_n = 1 then ' carpeta' else ' carpetas' end;
  end if;
  update public.conta_cliente_a_punto set drive = v_estado, drive_texto = v_texto, drive_mirado_en = now() where company_id = p_company;
  return v_estado;
end $$;
revoke all on function public.conta_drive_buscada(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_drive_buscada(uuid, jsonb, text) to service_role;

-- ── 4 · Lo que cambia ───────────────────────────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T0410_clyhw4_mig1_cliente_a_punto');
select public._respaldar_funcion('public._conta_drive_factura_desde_lectura(uuid,uuid,uuid)', '20261224T0410_clyhw4_mig1_cliente_a_punto');
select public._respaldar_funcion('public._conta_drive_despertar()', '20261224T0410_clyhw4_mig1_cliente_a_punto');

CREATE OR REPLACE FUNCTION public._conta_estimacion_recibida_segura(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.supplier_invoice;
  v_clave text;
  h record;                       -- la guardada más reciente de ese proveedor
  v_n int;                        -- cuántas guardadas tiene el proveedor
  v_grupo text; v_act uuid; v_acts int; v_nombre text; v_cuadra boolean;
  v_total numeric;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('segura', false, 'motivo', 'No está.'); end if;
  if v.company_id is null or not public._conta_303_estimacion(v.company_id) then
    return jsonb_build_object('segura', false, 'motivo', 'No es de una empresa en estimación.');
  end if;
  -- a · Candidata
  if coalesce(v.source, '') = 'traida' then return jsonb_build_object('segura', false, 'motivo', 'Viene de ERP10: no se guarda sola.'); end if;
  if v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Ya no está por revisar.');
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya está guardada en los libros.');
  end if;
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'deshecha') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la devolvió a revisar: no se guarda sola otra vez.');
  end if;
  -- b · Lectura segura
  if coalesce(v.reading_confidence, '') <> 'seguro' or coalesce(v.needs_review, false) then
    return jsonb_build_object('segura', false, 'motivo', 'La lectura dudó: la mira una persona.');
  end if;
  -- c · Con lo imprescindible; un abono no es seguro
  if v.supplier_id is null or nullif(btrim(coalesce(v.invoice_number, '')), '') is null or v.invoice_date is null
     or coalesce(v.grand_total, 0) = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Le falta el proveedor, el número, la fecha o el total.');
  end if;
  if v.doc_kind = 'credit_note' or v.grand_total < 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.');
  end if;
  -- d · Proveedor conocido: alguna recibida suya guardada en los libros de esta empresa (mismo proveedor o mismo NIF)
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  select count(*) into v_n
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave));
  if v_n = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor: la mira una persona.');
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id into h
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;
  v_grupo := h.grupo;
  -- e · Actividad: la de esa guardada; si no, la única de la empresa
  v_act := h.actividad_id;
  if v_act is null then
    select count(*) into v_acts from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    if v_acts = 1 then select a.id into v_act from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    elsif v_acts > 1 then return jsonb_build_object('segura', false, 'motivo', 'No sé de qué actividad es.');
    end if;
  end if;
  -- f · No repetida
  if public.conta_clave_numero(v.invoice_number) is not null and exists (
       select 1 from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
        where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
          and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
          and public.conta_clave_numero(hh.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya hay una guardada de este proveedor con el mismo número.');
  end if;
  -- f2 · MIG1 · Ni parecida a una traída de ERP10 o ya guardada: mismo proveedor, mismo total y a tres días o menos (allí el número se escribe de otra manera)
  if exists (select 1 from public.supplier_invoice hh
              where hh.company_id = v.company_id and hh.id <> v.id and hh.discarded_at is null and hh.status not in ('anulada', 'descartada')
                and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
                and hh.invoice_date between v.invoice_date - 3 and v.invoice_date + 3 and round(hh.grand_total, 2) = round(v.grand_total, 2)
                and (hh.source = 'traida' or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = hh.id))
                and v.not_duplicate_confirmed_at is null) then
    return jsonb_build_object('segura', false, 'motivo', 'Se parece a otra de este proveedor: la misma fecha, o casi, y el mismo total.');
  end if;
  -- g · Su mes abierto y su 303 sin presentar (la misma vara que el aviso de «mes bloqueado» de Drive)
  if public.conta_mes_cerrado(v.company_id, v.invoice_date)
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id
                 and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
     or public.conta_iva_presentado(v.company_id, v.invoice_date) is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- h · Cuadra: base + IVA + recargo − retención = total, o autoliquidada (IVA ≠ 0 y total = base − retención)
  v_total := v.grand_total;
  v_cuadra := abs(coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0) - v_total) <= 0.02
           or (coalesce(v.tax_total, 0) <> 0 and abs(v_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.02);
  if not v_cuadra then return jsonb_build_object('segura', false, 'motivo', 'Su base, su IVA y su total no cuadran.'); end if;

  select coalesce(nullif(s.name, ''), 'El proveedor') into v_nombre from public.supplier s where s.id = v.supplier_id;
  return jsonb_build_object('segura', true, 'motivo', null, 'grupo', v_grupo, 'actividad', v_act,
    'porque', format('%s ya tiene %s en los libros (grupo %s); lectura segura, cuadra al céntimo y su mes está abierto',
      coalesce(v_nombre, 'El proveedor'), case when v_n = 1 then '1 factura' else v_n || ' facturas' end, v_grupo));
end $function$;

CREATE OR REPLACE FUNCTION public._conta_drive_factura_desde_lectura(p_carpeta uuid, p_inbox uuid, p_session uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_c public.conta_drive_carpeta; v_in public.document_inbox; v_fecha date; v_r jsonb; v_raw text;
begin
  select * into v_c from public.conta_drive_carpeta where id = p_carpeta;
  select * into v_in from public.document_inbox where id = p_inbox;
  if v_c.id is null or v_in.id is null or v_in.company_id is distinct from v_c.company_id then
    raise exception 'Esa llegada no es de esa carpeta.' using errcode = 'P0002';
  end if;
  select s.validation->'factura'->'factura'->>'fecha' into v_raw
    from public.goods_receipt_ai_session s where s.id = p_session and s.account_id = v_in.account_id;
  v_fecha := case when v_raw ~ '^\d{4}-\d{2}-\d{2}$' then v_raw::date end;
  if v_fecha is not null and v_fecha < v_c.desde then
    update public.document_inbox set status = 'descartado', ai_session_id = p_session, updated_at = now(),
           reason = 'Factura del ' || to_char(v_fecha, 'DD/MM/YYYY') || ': anterior al ' || to_char(v_c.desde, 'DD/MM/YYYY') ||
                    ', la fecha desde la que se cargan las facturas de esta carpeta. No se apunta.'
     where id = p_inbox;
    insert into public.document_activity (account_id, company_id, inbox_id, actor, action, text, detail)
    values (v_in.account_id, v_in.company_id, p_inbox, 'folvy', 'descartada',
            'No se apunta: es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ' y esta carpeta carga desde el ' || to_char(v_c.desde, 'DD/MM/YYYY') || '.',
            jsonb_build_object('fecha', v_fecha, 'desde', v_c.desde));
    return jsonb_build_object('estado', 'fuera', 'texto', 'Es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ', anterior al ' || to_char(v_c.desde, 'DD/MM/YYYY') || ': no se apunta.');
  end if;
  -- MIG1 · Una factura que ha hecho el propio cliente (en su carpeta también están las que él emite) no es una compra suya.
  if exists (select 1 from public.company c, public.goods_receipt_ai_session s
              where c.id = v_c.company_id and s.id = p_session and s.account_id = v_in.account_id
                and public._conta_nif_clave(c.tax_id) = public._conta_nif_clave(s.validation->'factura'->'factura'->'proveedor'->>'nif')) then
    update public.document_inbox set status = 'no_es_factura', ai_session_id = p_session, updated_at = now(),
           reason = 'La ha emitido el propio cliente: no es una factura recibida.' where id = p_inbox;
    return jsonb_build_object('estado', 'no_es_factura', 'texto', 'La ha emitido el propio cliente: no es una factura recibida.');
  end if;
  v_r := public.conta_factura_desde_lectura(p_inbox, p_session);
  if v_fecha is not null and v_r->>'estado' = 'factura' and exists (
       select 1 from public.fiscal_period_lock l
        where l.company_id = v_c.company_id and l.month = date_trunc('month', v_fecha)::date and l.reopened_at is null) then
    insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, action, text, detail)
    values (v_in.account_id, v_in.company_id, p_inbox, (v_r->>'factura_id')::uuid, 'folvy', 'leida',
            'Ojo: es del ' || to_char(v_fecha, 'DD/MM/YYYY') || ', un mes ya bloqueado (trimestre presentado o cerrado). Queda en revisión: mírala antes de validarla.',
            jsonb_build_object('fecha', v_fecha, 'factura_id', v_r->>'factura_id'));
    v_r := v_r || jsonb_build_object('mes_bloqueado', true,
             'texto', coalesce(v_r->>'texto', '') || ' Es de un mes ya bloqueado: mírala antes de validarla.');
  end if;
  return v_r;
end $function$;

CREATE OR REPLACE FUNCTION public._conta_drive_despertar()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_drive_carpeta where activa)
     and not exists (select 1 from public.conta_cliente_a_punto where drive_mirado_en is null) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise warning 'DRV1 · sin cron_secret o sin pg_net: no se despierta conta-drive-gastos';
    return;
  end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-drive-gastos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'reloj'), timeout_milliseconds := 300000);
end $function$;

-- ── 5 · El reloj ────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-clientes-a-punto') then perform cron.unschedule('conta-clientes-a-punto'); end if;
    perform cron.schedule('conta-clientes-a-punto', '6-56/10 * * * *', $cron$select public.conta_clientes_a_punto()$cron$);
  end if;
end $$;
