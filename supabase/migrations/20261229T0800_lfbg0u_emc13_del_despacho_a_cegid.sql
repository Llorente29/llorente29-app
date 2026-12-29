-- supabase/migrations/20261229T0800_lfbg0u_emc13_del_despacho_a_cegid.sql
-- cambia: public.conta_erp10_por_salir(uuid,date) · prueba: supabase/staging/sql/20261229_lfbg0u_emc13_del_despacho_a_cegid_prueba.sql
--
-- EMC13 · Las facturas del despacho que Sumied apuntó en los libros de sus clientes sociedad (EMC10) suben a su Cegid. SOLO ESAS: ningún cobro ni nada más.
-- Julio, 29/12 7:31, a «¿Subo al Cegid de las sociedades las facturas de QBO y Anny que les faltan?»: «Sí, primero en una y luego en todas».
--
-- La salida a Cegid de esas sociedades sigue APAGADA (encendida = false): encenderla mandaría todo. Aquí, por su lado:
--   1 · conta_del_despacho_cegid: las sociedades abiertas a esta subida y hasta qué factura (la hora en que se apuntó). Al aplicarse queda VACÍA: no sube nada.
--       Se abre con conta_del_despacho_cegid_abrir (primero una; comprobada en Cegid, el resto) y se para con conta_del_despacho_cegid_parar.
--   2 · conta_erp10_por_salir: con la salida apagada, contesta si la sociedad está abierta aquí, y solo con esas facturas. Con la salida encendida, lo de siempre.
--   3 · conta_del_despacho_cegid_cola: las que tocan ahora. Regla de oro: Cegid leído bien después de apuntarla y nada que se le parezca, ni allí ni en Sumied.
--       Y al ir a escribirla, la función de siempre la vuelve a buscar en Cegid por su número y su proveedor. Sale una por
--       sociedad y pasada: si su asiento no queda bien en Cegid, no sale otra suya. Lo que falta y por qué, en conta_del_despacho_cegid_pendientes.
--   4 · Un cron propio, cada dos minutos, que solo llama a la función si hay algo. La salida de QBO, Anny y Frango va por la suya y no cambia.
--
-- Nada en el camino del pedido. Vuelta atrás: el .down (lo que ya haya entrado en Cegid se queda allí).

select public._respaldar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261229T0800_lfbg0u_emc13_del_despacho_a_cegid');

create table if not exists public.conta_del_despacho_cegid (
  company_id  uuid primary key references public.company(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  abierta     boolean not null default true,
  hasta       timestamptz not null default now(),
  ok_texto    text not null check (length(btrim(ok_texto)) > 0),
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_del_despacho_cegid_account_idx on public.conta_del_despacho_cegid (account_id);
-- _conta_del_despacho_sube se pregunta asiento a asiento.
create index if not exists supplier_invoice_auto_del_despacho_idx on public.supplier_invoice_auto (entry_id) where regla = 'del_despacho';
comment on table public.conta_del_despacho_cegid is
  'EMC13 · Las sociedades a cuyo Cegid suben las facturas que les emitió el despacho y Sumied apuntó (EMC10), con la salida a ERP10 apagada. Suben las apuntadas hasta «hasta». Solo el servidor.';
alter table public.conta_del_despacho_cegid enable row level security;
revoke all on public.conta_del_despacho_cegid from public, anon, authenticated;
grant select on public.conta_del_despacho_cegid to service_role;

-- ¿Es de las que suben? La factura del despacho que apuntó EMC10, sigue en pie y su sociedad está abierta.
create or replace function public._conta_del_despacho_sube(p_company uuid, p_entry uuid)
returns boolean language sql stable security definer cost 1000 set search_path = public as $$
  select exists (select 1 from public.conta_del_despacho_cegid d
                   join public.supplier_invoice_auto a on a.company_id = d.company_id and a.regla = 'del_despacho' and a.estado = 'apuntada' and a.at <= d.hasta
                   join public.supplier_invoice v on v.id = a.invoice_id and v.journal_entry_id = a.entry_id and v.discarded_at is null and v.status in ('aprobada', 'pagada')
                  where d.company_id = p_company and d.abierta and a.entry_id = p_entry
                    -- Lo que una persona dijo que metió a mano en Cegid.
                    and not exists (select 1 from public.conta_erp10_a_mano m where m.entry_id = p_entry and m.company_id = p_company))
$$;

-- ¿Puede estar ya? Lo mismo que mira EMC10 antes de apuntarla, ahora sin contar su propio asiento. Nulo si no.
create or replace function public._conta_del_despacho_ya_en_cegid(p_invoice uuid)
returns text language plpgsql stable security definer cost 10000 set search_path = public as $$
declare v public.supplier_invoice; i public.customer_invoice; v_at timestamptz; v_nif text; v_emisor text; v_bruto numeric; v_n int; v_j record;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  select a.at into v_at from public.supplier_invoice_auto a where a.invoice_id = v.id and a.regla = 'del_despacho' and a.estado = 'apuntada' and a.entry_id = v.journal_entry_id;
  select count(*) into v_n from public.conta_emitida_a_cliente e where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba');
  if v_at is null or v_n <> 1 then return 'No es una factura del despacho apuntada por Sumied.'; end if;
  select f.* into i from public.conta_emitida_a_cliente e join public.customer_invoice f on f.id = e.emitida_id
   where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba');
  if i.status <> 'emitida' or v.grand_total is distinct from i.total or v.invoice_date is distinct from i.issue_date
     or public.conta_clave_numero(v.invoice_number) is distinct from public.conta_clave_numero(i.number_text) then return 'Ya no es igual que la que emitió el despacho.'; end if;
  select public._conta_nif_clave(em.tax_id), upper(split_part(regexp_replace(em.legal_name, '[^[:alnum:]]+', ' ', 'g'), ' ', 1)) into v_nif, v_emisor from public.company em where em.id = i.company_id;
  v_bruto := i.base + i.tax;
  -- Cegid, leído bien después de apuntarla y hace menos de una hora; y el mes de la factura, hace menos de día y medio.
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = v.company_id and t.encendida and t.error is null and t.ultima_bien_en > greatest(v_at, now() - interval '1 hour'))
     or exists (select 1 from public.conta_erp10_traida_sola_mes m where m.company_id = v.company_id and m.mes = date_trunc('month', i.issue_date)::date and m.leido_en < now() - interval '36 hours') then
    return 'Espera a que se lea el Cegid del cliente.';
  end if;
  -- En Cegid y sin entrar en Sumied.
  if public._conta_emitida_espera_a_cegid(i.id, v.company_id) or exists (
       select 1 from public.conta_erp10_traida_sola_doc d
        cross join lateral (select least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(v_bruto))) <= 0.02 as igual, abs(coalesce(d.fecha, i.issue_date) - i.issue_date) as dias,
                                   nullif(btrim(d.tercero), '') is null or upper(d.tercero) like '%' || v_emisor || '%' as suyo) x
        where d.company_id = v.company_id and d.estado in ('espera', 'retenido', 'descartado', 'a_mano') and coalesce(d.que, '') <> 'emitida' and x.dias <= 90
          and ((x.suyo or x.igual) and public._conta_dice_numero(d.factura, i.number_text, i.number)
               or x.igual and (x.suyo or x.dias <= 7) and not public._conta_numero_de_otra_emitida(i.id, d.factura, d.fecha, d.importe))) then
    return 'Puede estar ya en el Cegid del cliente, sin entrar en Sumied.';
  end if;
  -- Otra recibida de Sumied con su número, o con su importe a 20 días o menos sin ser otra de las que le emitió.
  if exists (select 1 from public.supplier_invoice o left join public.supplier os on os.id = o.supplier_id and os.account_id = o.account_id
              where o.company_id = v.company_id and o.id <> v.id and o.status not in ('anulada', 'descartada') and o.discarded_at is null
                and (o.supplier_id = v.supplier_id or v_nif in (public._conta_nif_clave(os.tax_id), public._conta_nif_clave(o.issuer_tax_id)))
                and (public.conta_clave_numero(o.invoice_number) = public.conta_clave_numero(v.invoice_number)
                     or (public._conta_dice_numero(o.invoice_number, i.number_text, i.number) and abs(o.invoice_date - i.issue_date) <= 90)
                     or (least(abs(o.grand_total - i.total), abs(o.grand_total - v_bruto)) <= 0.02 and abs(o.invoice_date - i.issue_date) <= 20
                         and not public._conta_numero_de_otra_emitida(i.id, o.invoice_number, o.invoice_date, o.grand_total)))) then
    return 'Se parece a otra recibida que ya está.';
  end if;
  -- Otro asiento de sus libros: la vara de EMC10 (c), sin el suyo.
  for v_j in
    select e.id, x.numero
      from public.journal_entry e
      cross join lateral (select public._conta_dice_numero(e.concept, i.number_text, i.number) or public.conta_clave_numero(e.document_ref) = public.conta_clave_numero(i.number_text) as dice,
                                 abs(e.entry_date - i.issue_date) as dias) k
      cross join lateral (
        select bool_or(n.prov and n.suyo and n.lado > 0) as suyo, bool_or(n.prov and n.igual) as igual, bool_or(n.prov and n.suyo and n.igual) as suyo_igual,
               not bool_or(n.prov) and bool_or(n.banco and n.igual) and bool_or(n.gasto) as directo
          from (select a.code ~ '^4[01]' as prov, a.code ~ '^57' as banco, a.code ~ '^62' as gasto,
                       coalesce(public._conta_nif_clave(p.tax_id) = v_nif, a.id in (select s.company_account_id from public.journal_line s where s.entry_id = v.journal_entry_id)) as suyo, y.lado,
                       least(abs(y.lado - abs(i.total)), abs(y.lado - abs(v_bruto))) <= 0.02 as igual
                  from public.journal_line l join public.company_account a on a.id = l.company_account_id left join public.party p on p.id = l.party_id
                  cross join lateral (select case when i.total > 0 then greatest(l.credit, -l.debit) else greatest(l.debit, -l.credit) end as lado) y
                 where l.entry_id = e.id) n) z
      cross join lateral (select coalesce(k.dice, false) and (z.suyo or z.igual or z.directo) as numero,
                                 z.suyo_igual or z.igual and k.dias <= 7 or z.directo and k.dias <= 20 as importe) x
     where e.company_id = v.company_id and e.id <> v.journal_entry_id and e.status in ('validado', 'borrador', 'propuesto') and e.voided_at is null and e.reverses_entry_id is null
       and e.source_type not in ('opening', 'closing', 'reversal') and e.entry_date between i.issue_date - 60 and i.issue_date + 90
       and (x.numero or x.importe and not (k.dias > 20 and e.concept ~ '[0-9]{4}/[0-9]+/[0-9]+'))
     order by k.dias
  loop
    if v_j.numero or not public._conta_asiento_de_otra_emitida(v_j.id, i.id) then return 'Puede estar ya en sus libros, en otro asiento.'; end if;
  end loop;
  return null;
end $$;

-- Las que faltan por subir de las sociedades abiertas, sin mirar aún si pueden estar ya: lo mismo que conta_erp10_cola, solo con sus facturas del despacho.
create or replace function public._conta_del_despacho_cegid_faltan()
returns table (entry_id uuid, account_id uuid, company_id uuid, entry_date date, validado_en timestamptz, invoice_id uuid, cortada boolean)
language sql stable security definer set search_path = public as $$
  select e.id, e.account_id, e.company_id, e.entry_date, e.validated_at, a.invoice_id,
         -- La que entró y se cortó antes de apuntarse, o se cortó al pedirla. No se compara con ella misma: solo se busca y se termina; la función no la pide otra vez.
         exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id and (v.estado = 'en_erp10' or v.alta_pedida_en is not null))
    from public.conta_del_despacho_cegid d
    join public.company co on co.id = d.company_id and co.is_active
    join public.conta_erp10_salida_empresa z on z.company_id = d.company_id and z.account_id = d.account_id and not z.encendida and not coalesce(z.es_pruebas, false)
    join public.supplier_invoice_auto a on a.company_id = d.company_id and a.regla = 'del_despacho' and a.estado = 'apuntada'
    join public.journal_entry e on e.id = a.entry_id and e.company_id = d.company_id and e.account_id = d.account_id
   where d.abierta and public._conta_del_despacho_sube(d.company_id, e.id)
     and e.status = 'validado' and e.voided_at is null and e.entry_date >= greatest(z.desde, date '2026-10-01')
     and e.external_program is null and e.import_run_id is null
     and not public._conta_erp10_factura_frenada(e.company_id, e.id)
     and not exists (select 1 from public.vat_book_entry b where b.entry_id = e.id and b.account_id = e.account_id and b.import_run_id is not null)
     and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id and p.estado = 'salida')
$$;

-- Lo que frena a las demás de una sociedad: lo que quedó por mirar, está entrando, se cortó al pedirlo o entró y no consta apuntado.
create or replace function public._conta_del_despacho_cegid_frenan(p_company uuid)
returns setof public.conta_erp10_envio language sql stable security definer set search_path = public as $$
  select v.* from public.conta_erp10_envio v
   where v.company_id = p_company
     and (v.por_mirar is not null or v.estado = 'enviando' or (v.estado = 'no_pudo' and v.alta_pedida_en is not null)
          or (v.estado = 'en_erp10' and v.lote_id is null and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = v.entry_id and p.estado = 'salida')))
$$;

-- Las que suben ahora: UNA por sociedad y pasada. La siguiente sale en otra pasada, cuando la anterior está apuntada y su asiento de Cegid visto.
create or replace function public.conta_del_despacho_cegid_cola(p_limite integer default 10)
returns table (entry_id uuid, account_id uuid, company_id uuid, entry_date date, validado_en timestamptz)
language sql volatile security definer set search_path = public as $$
  with c as materialized (
    select distinct on (f.company_id) f.*
      from public._conta_del_despacho_cegid_faltan() f
      join public.supplier_invoice_auto a on a.invoice_id = f.invoice_id
     where exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                    where k.code = 'erp10' and ac.account_id = f.account_id and ac.scope = 'company' and ac.company_id = f.company_id
                      and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
       -- Con su PDF, que llega unos minutos después de apuntarla (y a las dos horas, sin él: se repone después).
       and (exists (select 1 from public.journal_entry_document y where y.entry_id = f.entry_id and y.account_id = f.account_id) or a.at < now() - interval '2 hours')
       -- Otra de la sociedad por mirar, entrando, cortada o sin apuntar: no sale nada más suyo.
       and not exists (select 1 from public._conta_del_despacho_cegid_frenan(f.company_id) v where v.entry_id <> f.entry_id or v.por_mirar is not null)
       -- Nada dos veces, y lo parado se queda parado (como en conta_erp10_cola).
       and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = f.entry_id and (
              (v.estado = 'en_erp10' and (v.lote_id is not null or v.cambiado_en > now() - interval '2 minutes' or (v.como = 'excel' and v.intentos >= 3)))
           or (v.estado = 'enviando' and v.cambiado_en > now() - interval '10 minutes')
           or (v.estado = 'no_pudo' and (v.intentos >= 3 or v.como = 'excel' or v.cambiado_en > now() - interval '5 minutes'))
           or v.estado = 'duda'))
     -- Al azar entre las suyas: una que espera no tapa a las demás.
     order by f.company_id, f.cortada desc, random()
  ), u as materialized (
    select * from c order by c.cortada desc, random() limit greatest(1, least(coalesce(p_limite, 10), 20))
  )
  select u.entry_id, u.account_id, u.company_id, u.entry_date, u.validado_en from u where u.cortada or public._conta_del_despacho_ya_en_cegid(u.invoice_id) is null
$$;

-- Lo que falta por subir, con su porqué: aquí no hay pantalla que lo diga (la de «Salida a ERP10» está apagada en estas sociedades).
create or replace function public.conta_del_despacho_cegid_pendientes()
returns table (codigo text, factura text, estado text, porque text)
language sql stable security definer set search_path = public as $$
  select z.codigo_erp10, si.invoice_number, coalesce(v.estado, 'sin mandar'),
         case when v.estado in ('no_pudo', 'duda') then v.motivo when f.cortada then 'Se cortó a medias: la termina la pasada siguiente.'
              else coalesce(public._conta_del_despacho_ya_en_cegid(f.invoice_id),
                            (select format('Espera a otra de la sociedad (%s desde el %s)%s', o.estado, to_char(o.cambiado_en at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), coalesce(': ' || coalesce(o.por_mirar, o.motivo), '.'))
                               from public._conta_del_despacho_cegid_frenan(f.company_id) o where o.entry_id <> f.entry_id order by o.cambiado_en limit 1), 'Le toca en una pasada.') end
    from public._conta_del_despacho_cegid_faltan() f
    join public.supplier_invoice si on si.id = f.invoice_id
    join public.conta_erp10_salida_empresa z on z.company_id = f.company_id
    left join public.conta_erp10_envio v on v.entry_id = f.entry_id
   where v.por_mirar is null
   union all
  select z.codigo_erp10, si.invoice_number, 'por mirar', v.por_mirar
    from public.conta_erp10_envio v
    join public.supplier_invoice_auto a on a.entry_id = v.entry_id and a.regla = 'del_despacho'
    join public.supplier_invoice si on si.id = a.invoice_id
    join public.conta_erp10_salida_empresa z on z.company_id = v.company_id
   where v.por_mirar is not null
   order by 1, 2
$$;

-- Volver a intentar lo que se paró, cuando ya está arreglado. `p_mirado`: además, una persona ha mirado en Cegid lo que quedó por mirar (y está bien) y lo que se
-- cortó al pedirlo o entrando (y no está allí): se suelta, y se vuelve a comprobar entero antes de mandarlo.
create or replace function public.conta_del_despacho_cegid_reintentar(p_codigo text, p_mirado boolean default false)
returns integer language sql security definer set search_path = public as $$
  with x as (
    update public.conta_erp10_envio v
       set estado = case when v.estado = 'en_erp10' then v.estado else 'no_pudo' end, intentos = case when v.estado = 'en_erp10' then v.intentos else 1 end, como = case when v.estado = 'en_erp10' then v.como else 'sola' end,
           por_mirar = case when p_mirado then null else v.por_mirar end, alta_pedida_en = case when p_mirado and v.estado <> 'en_erp10' then null else v.alta_pedida_en end,
           cambiado_en = case when v.estado = 'en_erp10' then v.cambiado_en else now() - interval '6 minutes' end
      from public.conta_erp10_salida_empresa z, public.supplier_invoice_auto a
     where z.company_id = v.company_id and z.codigo_erp10 = p_codigo and not z.encendida and a.entry_id = v.entry_id and a.regla = 'del_despacho'
       and (v.estado = 'no_pudo' or (p_mirado and (v.por_mirar is not null or (v.estado = 'enviando' and v.cambiado_en < now() - interval '10 minutes')))) returning 1)
  select count(*)::int from x
$$;

-- Las que están en Cegid sin su PDF (la misma forma que conta_erp10_pdf_pendientes, que solo mira emitidas).
create or replace function public.conta_del_despacho_cegid_pdf(p_limite integer default 5)
returns table (envio_id uuid, account_id uuid, company_id uuid, entry_date date, ejercicio text, serie text, documento integer, numero text, ruta text)
language sql stable security definer set search_path = public as $$
  select v.id, v.account_id, v.company_id, e.entry_date, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, si.invoice_number, x.storage_path
    from public.conta_del_despacho_cegid d
    join public.conta_erp10_envio v on v.company_id = d.company_id and v.account_id = d.account_id
    join public.journal_entry e on e.id = v.entry_id
    join public.supplier_invoice_auto a on a.entry_id = v.entry_id and a.regla = 'del_despacho' and a.estado = 'apuntada'
    join public.supplier_invoice si on si.id = a.invoice_id
    cross join lateral (select y.storage_path from public.journal_entry_document y where y.entry_id = v.entry_id and y.account_id = v.account_id
                         order by (y.kind = 'factura_recibida') desc, y.created_at desc limit 1) x
   where d.abierta and v.clase = 'recibida' and v.estado = 'en_erp10' and v.lote_id is not null and not v.enlazada
     and v.erp10_ejercicio is not null and v.erp10_serie is not null and v.erp10_documento is not null
     and v.pdf is distinct from 'subido' and v.como is distinct from 'excel'
     and v.cambiado_en < now() - interval '30 minutes' and v.creado_en > now() - interval '31 days'
   order by v.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$$;

-- Lo que contesta la salida de un mes: con la salida apagada, solo si la sociedad está abierta aquí, y solo sus facturas del despacho.
-- Desde lo que hay desplegado: si las frases no están una sola vez, no es la medida y no se toca.
do $$
declare
  v_def text := pg_get_functiondef('public.conta_erp10_por_salir(uuid,date)'::regprocedure);
  v_de  constant text[] := array['if v_z.company_id is null or not v_z.encendida then', 'and e.entry_date >= v_z.desde and e.entry_date < v_fin'];
  v_a   constant text[] := array[
    'if v_z.company_id is null or (not v_z.encendida and not exists (select 1 from public.conta_del_despacho_cegid d where d.company_id = v_c.id and d.abierta)) then',
    'and e.entry_date >= v_z.desde and e.entry_date < v_fin
       -- EMC13 · Con la salida apagada, solo las facturas del despacho de una sociedad abierta a esa subida.
       and (v_z.encendida or public._conta_del_despacho_sube(e.company_id, e.id))'];
  k int; v_n int;
begin
  if position('EMC13' in v_def) > 0 then return; end if;
  for k in 1..2 loop
    v_n := (length(v_def) - length(replace(v_def, v_de[k], ''))) / length(v_de[k]);
    if v_n <> 1 then raise exception 'EMC13: conta_erp10_por_salir no es la medida (la frase % está % veces, y era 1). No se toca.', k, v_n; end if;
    v_def := replace(v_def, v_de[k], v_a[k]);
  end loop;
  execute v_def;
end $$;

-- Abrir (por código; sin códigos, todas las que tienen alguna) y parar. Lo llama solo el servidor, con el sí de Julio.
create or replace function public.conta_del_despacho_cegid_abrir(p_ok text, p_codigos text[] default null, p_hasta timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_n int; v_faltan text[];
begin
  if p_hasta is null or p_hasta > now() then raise exception 'EMC13: hasta cuándo, sin pasar de ahora.' using errcode = '22023'; end if;
  with q as (
    select distinct z.company_id, z.account_id, z.codigo_erp10 from public.supplier_invoice_auto a
      join public.conta_erp10_salida_empresa z on z.company_id = a.company_id and z.account_id = a.account_id and not z.encendida and not coalesce(z.es_pruebas, false)
     where a.regla = 'del_despacho' and a.estado = 'apuntada' and a.at <= p_hasta and (p_codigos is null or z.codigo_erp10 = any (p_codigos))
  ), puestas as (
    insert into public.conta_del_despacho_cegid as d (company_id, account_id, abierta, hasta, ok_texto) select q.company_id, q.account_id, true, p_hasta, p_ok from q
    on conflict (company_id) do update set abierta = true, hasta = greatest(d.hasta, excluded.hasta), ok_texto = excluded.ok_texto, cambiado_en = now()
    returning d.company_id
  )
  select (select count(*) from puestas), (select array_agg(x) from unnest(p_codigos) x where x not in (select q.codigo_erp10 from q)) into v_n, v_faltan;
  if v_faltan is not null then raise exception 'EMC13: sin facturas del despacho por subir: %', array_to_string(v_faltan, ', ') using errcode = 'P0002'; end if;
  return jsonb_build_object('abiertas', v_n);
end $$;
create or replace function public.conta_del_despacho_cegid_parar(p_codigos text[] default null)
returns integer language sql security definer set search_path = public as $$
  with x as (update public.conta_del_despacho_cegid d set abierta = false, cambiado_en = now() from public.conta_erp10_salida_empresa z
              where z.company_id = d.company_id and d.abierta and (p_codigos is null or z.codigo_erp10 = any (p_codigos)) returning 1)
  select count(*)::int from x
$$;

-- El cron: llama a la función de siempre, en su modo, solo si hay algo.
create or replace function public.conta_del_despacho_cegid_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_del_despacho_cegid d where d.abierta) then return; end if;
  if not exists (select 1 from public.conta_del_despacho_cegid_cola(20)) and not exists (select 1 from public.conta_del_despacho_cegid_pdf(1)) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cola.' using errcode = '55000'; end if;
  perform net.http_post(
    url := public._project_url() || '/functions/v1/conta-erp10-cola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := '{"del_despacho": true}'::jsonb, timeout_milliseconds := 150000);
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_del_despacho_sube(uuid,uuid)', '_conta_del_despacho_ya_en_cegid(uuid)', '_conta_del_despacho_cegid_faltan()', '_conta_del_despacho_cegid_frenan(uuid)', 'conta_del_despacho_cegid_cola(integer)', 'conta_del_despacho_cegid_pdf(integer)', 'conta_del_despacho_cegid_pendientes()',
                           'conta_del_despacho_cegid_reintentar(text,boolean)',
                           'conta_del_despacho_cegid_abrir(text,text[],timestamptz)', 'conta_del_despacho_cegid_parar(text[])', 'conta_del_despacho_cegid_despertar()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-cegid') then perform cron.unschedule('conta-del-despacho-cegid'); end if;
    perform cron.schedule('conta-del-despacho-cegid', '*/2 * * * *', $cron$select public.conta_del_despacho_cegid_despertar()$cron$);
  end if;
end $$;
