-- supabase/migrations/20261130T0745_r23g_emitir_series.sql
--
-- R23g · Emitir noviembre de QBO con las series de Cegid, en segundo plano (Julio, 30/11). Sobre el R23e (0545, aplicada).
--   1. Las series de Cegid, obligatorias en 2026: Sumied numera en la serie que toca y sigue la numeración de Cegid (1 las
--      normales, 2 los abonos, 3 Contasimple, 4 Seguros El Corte Inglés, 5). Justo antes de numerar, la base vuelve a mirar
--      lo último de Cegid de esa serie y ejercicio (conta_cegid_factura y lo leído ahora de Cegid, conta_cegid_serie_leida) y
--      sigue desde el mayor. Si Cegid tiene uno mayor que el contador, para y lo dice. Si el contador va por delante de lo
--      emitido (un hueco), también. Sin huecos: el número lo da el contador de siempre, y cada serie se numera con un cerrojo
--      (dos personas a la vez se esperan; la segunda ve el trabajo de la primera).
--   2. Contasimple (serie 3): los cobros de GoCardless del mes cuyo concepto es Contasimple (el de la tabla aprobada del
--      25/11: el nombre de la suscripción con «CONTASIMPLE» o «CONTA SIMPLE», o el concepto 0016 elegido a mano), cobrados,
--      sin factura y sin línea mandada a Cegid, con su cliente (el atado de «Clientes y cuotas»). La base los arma: una
--      factura por cliente, una línea «Contasimple · <mes del servicio>» por cobro.
--   3. «Emitir» en segundo plano, como el X14m: la pantalla PIDE emitir (conta_qbo_emision_pedir, en milisegundos) y un
--      trabajo de la base (conta_qbo_emision_trabajar, cada 10 segundos con pg_cron) primero comprueba en seco el lote entero
--      y guarda lo comprobado, y después emite por tandas de 50 (cada tanda, todo o nada). Si se para, se retoma donde iba
--      («Seguir emitiendo»): lo emitido se queda y el resto sigue con los números siguientes. La pantalla lo sigue con
--      conta_qbo_emision_avance (barra de avance) y el error sale en palabras.
--   4. Que la relación de cobros y facturas del mes cuadra lo comprueba ya la base al apuntar cada factura emitida (el
--      disparador del R23f, #886, en conta_factura_sumied_emitida): aquí no se repite. Cada tanda es su transacción, así que
--      se mira en cada una; si no cuadra, la tanda se deshace entera y el trabajo para con su frase.
--   Nada se emite solo: solo cuando una persona pulsa «Emitir» y lo confirma (conta_qbo_emision_pedir); el cron solo trabaja
--   lo pedido. Emitir no manda nada al cliente (ni conta_qbo_emitir ni conta_venta_emitir mandan correos).
--   5. La factura emitida no cambia: lo que la pinta (sus filas, la forma de pago y el cobro) se guarda con ella
--      (conta_factura_sumied_emitida.pdf_datos) y su PDF se hace con lo guardado (conta_qbo_pdf_de_emitidas). Una corrección,
--      un suplido o una revisión de un cliente con la factura ya emitida no se guardan.
--   6. conta_qbo_emitir (CAMBIA en caliente, misma firma, con respaldo): solo emite dentro del trabajo (Julio, 30/11: ni «la de
--      prueba» ni una factura suelta; en seco, comprueba como siempre); la numeración del punto 1 y el año (respuesta 6,
--      punto 13); los cobros de Contasimple en la serie 3; en el trabajo, el lote contra el visto bueno guardado al pedir; y lo
--      que pinta el PDF, comprobado contra las líneas.
-- «Facturar con Sumied» NO se enciende al aplicar: lo enciende una persona en Ajustes › Ejercicio, con su confirmación.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
--
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql
-- cambia: public.conta_factura_correccion · prueba: supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql
-- cambia: public.conta_factura_suplido · prueba: supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql
-- cambia: public.conta_factura_revision · prueba: supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261130T0745_r23g_emitir_series.down.sql

-- 1 · Lo último de cada serie de Cegid, leído ahora -------------------------------------------------------------------------------
create table if not exists public.conta_cegid_serie_leida (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  ejercicio  int not null,
  serie      text not null,
  ultimo     int,
  leido_at   timestamptz not null default now(),
  primary key (company_id, ejercicio, serie)
);
comment on table public.conta_cegid_serie_leida is
  'R23g · La última factura de cada serie y ejercicio de Cegid, leída en el momento (conta-cegid-leer, accion «ultimas»), justo antes de emitir. ultimo null: Cegid no tiene ninguna. La escribe solo el servidor.';
alter table public.conta_cegid_serie_leida enable row level security;
drop policy if exists conta_cegid_serie_leida_leer on public.conta_cegid_serie_leida;
create policy conta_cegid_serie_leida_leer on public.conta_cegid_serie_leida for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cegid_serie_leida from anon;
grant select on public.conta_cegid_serie_leida to authenticated;
grant all on public.conta_cegid_serie_leida to service_role;

-- 2 · Lo que pinta el PDF de cada factura emitida ---------------------------------------------------------------------------------
alter table public.conta_factura_sumied_emitida add column if not exists pdf_datos jsonb;
comment on column public.conta_factura_sumied_emitida.pdf_datos is
  'R23g · Lo que pinta el PDF de la factura, guardado al emitirla y comprobado contra sus líneas: filas (como en la revisión de QBO), pago, pagado y periodo. El PDF se hace con esto y con lo guardado en la factura, nunca con la revisión del navegador.';

-- 3 · El mes en palabras («octubre 2026») ------------------------------------------------------------------------------------------
create or replace function public._conta_qbo_mes_palabras(p_mes date) returns text language sql immutable as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from p_mes)::int]
         || ' ' || extract(year from p_mes)::int $$;
revoke all on function public._conta_qbo_mes_palabras(date) from public, anon;

-- 4 · La numeración, justo antes de numerar ---------------------------------------------------------------------------------------
-- Lo último de Cegid: lo mayor de lo leído entero (conta_cegid_factura) y de lo leído ahora (conta_cegid_serie_leida).
create or replace function public._conta_qbo_ultimo_cegid(p_company uuid, p_ejercicio int, p_serie text)
returns int language sql stable security definer set search_path = public as $$
  select nullif(greatest(
    coalesce((select max(f.codigo) from public.conta_cegid_factura f where f.company_id = p_company and f.ejercicio = p_ejercicio and f.serie = p_serie), 0),
    coalesce((select l.ultimo from public.conta_cegid_serie_leida l where l.company_id = p_company and l.ejercicio = p_ejercicio and l.serie = p_serie), 0)), 0)
$$;
revoke all on function public._conta_qbo_ultimo_cegid(uuid, int, text) from public, anon, authenticated;

-- Se puede numerar en esta serie: con el cerrojo de la serie (hasta el final de la transacción), la serie con la numeración de
-- QBO, Cegid sin ir por delante y sin hueco. Devuelve el siguiente número.
create or replace function public._conta_qbo_numeracion_ok(p_company uuid, p_serie text, p_anio int)
returns int language plpgsql security definer set search_path = public as $$
declare v_cegid int; v_cont int; v_sumied int;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || p_company::text || ':' || p_serie || ':' || p_anio, 0));
  if not exists (select 1 from public.invoice_series where company_id = p_company and code = p_serie and is_active and formato = '{año}/{serie}/{número}') then
    raise exception 'La serie % no tiene la numeración de QBO: enciende «Facturar con Sumied» en Ajustes › Ejercicio.', p_serie using errcode = '23514';
  end if;
  v_cegid := public._conta_qbo_ultimo_cegid(p_company, p_anio, p_serie);
  select last_number into v_cont from public.customer_invoice_counter where company_id = p_company and series_code = p_serie and fiscal_year = p_anio;
  select max(number) into v_sumied from public.customer_invoice
   where company_id = p_company and series_code = p_serie and fiscal_year = p_anio and status <> 'borrador';
  if v_cont is null then
    raise exception 'La serie % no tiene contador del %: enciende «Facturar con Sumied» otra vez para traer el último número de Cegid.', p_serie, p_anio using errcode = '23514';
  end if;
  if coalesce(v_cegid, 0) > v_cont then
    raise exception 'En Cegid la serie % ya va por la %/%/% y Sumied iba a seguir en la %/%/%: alguien ha facturado en Cegid. No se emite nada hasta aclararlo.',
      p_serie, p_anio, p_serie, v_cegid, p_anio, p_serie, v_cont + 1 using errcode = '23514', hint = 'cegid_por_delante';
  end if;
  if v_cont <> greatest(coalesce(v_cegid, 0), coalesce(v_sumied, 0)) then
    raise exception 'El contador de la serie % va por el % y lo último es la %/%/%: quedaría un hueco en la numeración. No se emite nada hasta aclararlo.',
      p_serie, v_cont, p_anio, p_serie, greatest(coalesce(v_cegid, 0), coalesce(v_sumied, 0)) using errcode = '23514', hint = 'hueco';
  end if;
  return v_cont + 1;
end $$;
revoke all on function public._conta_qbo_numeracion_ok(uuid, text, int) from public, anon, authenticated;

-- 5 · Contasimple (serie 3) -------------------------------------------------------------------------------------------------------
-- Los cobros de Contasimple del mes, cada uno con su cliente o con por qué no se puede facturar. Contasimple = el concepto 0016
-- elegido a mano (conta_cegid_concepto_elegido, del cobro o de su suscripción) o, sin elegir, el nombre de la suscripción con
-- «CONTASIMPLE» / «CONTA SIMPLE» (la tabla aprobada del 25/11, _shared/cegidMandar.ts · FAMILIAS). Cobrado = confirmado o
-- pagado en GoCardless. Fuera, los que tienen una línea mandada a Cegid (van por su serie) y los que ya tienen factura.
create or replace function public._conta_qbo_contasimple_cobros(p_company uuid, p_mes text)
returns table (gc_id text, fecha date, cent bigint, cliente int, party_id uuid, nombre text, porque text, iban text)
language sql stable security definer set search_path = public as $$
  with c as (
    select g.gc_id, g.fecha, round(g.importe * 100)::bigint cent, coalesce(s.gc_cliente_id, m.gc_cliente_id) gc_cliente, s.nombre sus,
           -- La cuenta del mandato, oculta como en el PDF de QBO (_shared/facturaQboPdf.ts · ibanOculto).
           case when right(regexp_replace(coalesce(m.cuenta_final, ''), '\s', '', 'g'), 4) <> '' then
             'IBAN ' || coalesce(nullif(left(upper(btrim(coalesce(m.cuenta_pais, ''))), 2), ''), '••') || '•• •••• •••• •••• •••• '
             || repeat('•', 4 - length(right(regexp_replace(m.cuenta_final, '\s', '', 'g'), 4))) || right(regexp_replace(m.cuenta_final, '\s', '', 'g'), 4) end iban,
           coalesce((select e.concepto from public.conta_cegid_concepto_elegido e where e.company_id = g.company_id and e.que = 'cobro' and e.gc_id = g.gc_id limit 1),
                    (select e.concepto from public.conta_cegid_concepto_elegido e where e.company_id = g.company_id and e.que = 'suscripcion' and e.gc_id = g.suscripcion_gc_id limit 1)) elegido
      from public.conta_gc_cobro g
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
     where g.company_id = p_company and to_char(g.fecha, 'YYYY-MM') = p_mes and g.estado in ('confirmed', 'paid_out')
       and not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = g.company_id and i.gc_cobro_id = g.gc_id and i.estado = 'mandada')
       and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = g.company_id and f.gc_id = g.gc_id)
  ), cs as (
    select c.* from c where coalesce(c.elegido = '0016', upper(coalesce(c.sus, '')) ~ 'CONTA ?SIMPLE')
  ), cli as (
    select cs.gc_id, count(distinct k.party_id) n, min(k.party_id::text)::uuid party, min(k.codigo_cliente) codigo, count(distinct k.codigo_cliente) ncod
      from cs left join public.conta_cobro_cliente k on k.company_id = p_company and k.gc_cliente_id = cs.gc_cliente and k.party_id is not null
     group by cs.gc_id
  )
  select cs.gc_id, cs.fecha, cs.cent,
         case when cli.n = 1 and cli.ncod = 1 then cli.codigo end,
         case when cli.n = 1 then cli.party end,
         coalesce((select coalesce(nullif(btrim(f.legal_name), ''), p.name) from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = cli.party and cli.n = 1),
                  (select gcl.nombre from public.conta_gc_cliente gcl where gcl.company_id = p_company and gcl.gc_id = cs.gc_cliente), 'Un cobro de GoCardless'),
         case when cli.n = 0 then 'Falta saber de quién es: el cliente de GoCardless no está atado a una ficha (en «Clientes y cuotas»).'
              when cli.n > 1 then 'El cliente de GoCardless está atado a varias fichas: elige la suya en «Clientes y cuotas».'
              when cli.ncod <> 1 then 'Su ficha no tiene código de cliente de Cegid.'
              when cs.cent - round(cs.cent / 1.21) <> round(round(cs.cent / 1.21) * 0.21) then 'Ninguna base con el IVA del 21 % da el cobro al céntimo.' end,
         cs.iban
    from cs join cli on cli.gc_id = cs.gc_id
$$;
revoke all on function public._conta_qbo_contasimple_cobros(uuid, text) from public, anon, authenticated;

-- Para la pantalla y para el trabajo: las facturas de la serie 3 del mes (una por cliente, una línea por cobro) y lo que no se
-- puede facturar, con su porqué. Solo lee.
create or replace function public.conta_qbo_contasimple_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_serv text; v_fact jsonb; v_fuera jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_serv := public._conta_qbo_mes_palabras(((p_mes || '-01')::date - interval '1 month')::date);
  select coalesce(jsonb_agg(x order by x->>'orden'), '[]'::jsonb) into v_fact from (
    select jsonb_build_object('orden', lpad(k.cliente::text, 9, '0'), 'cliente', k.cliente, 'nombre', min(k.nombre),
      'cobros', jsonb_agg(k.gc_id order by k.fecha, k.gc_id),
      'lineas', jsonb_agg(jsonb_build_object('concepto', 'Contasimple · ' || v_serv, 'base_cent', round(k.cent / 1.21)::bigint,
                                             'iva_cent', k.cent - round(k.cent / 1.21)::bigint) order by k.fecha, k.gc_id),
      'suplidos', '[]'::jsonb,
      'total_cent', sum(k.cent),
      -- Lo que pinta su PDF: una fila por cobro, la domiciliación con su cuenta oculta y pagada el día del último cobro.
      'pdf', jsonb_build_object(
        'filas', jsonb_agg(jsonb_build_object('tipo', 'linea', 'nombre', 'Contasimple', 'mes', v_serv, 'explicacion', null, 'cantidad', 1,
                                              'precioCent', round(k.cent / 1.21)::bigint, 'importeCent', round(k.cent / 1.21)::bigint) order by k.fecha, k.gc_id),
        'pago', jsonb_build_object('forma', 'Domiciliación bancaria SEPA', 'detalle', case when count(distinct k.iban) = 1 then min(k.iban) end),
        'pagado', jsonb_build_object('fecha', max(k.fecha), 'cent', sum(k.cent)))) x
      from public._conta_qbo_contasimple_cobros(p_company, p_mes) k where k.porque is null group by k.cliente) t;
  select coalesce(jsonb_agg(jsonb_build_object('gc_id', k.gc_id, 'nombre', k.nombre, 'total_cent', k.cent, 'porque', k.porque) order by k.nombre), '[]'::jsonb)
    into v_fuera from public._conta_qbo_contasimple_cobros(p_company, p_mes) k where k.porque is not null;
  return jsonb_build_object('facturas', (select coalesce(jsonb_agg(f - 'orden'), '[]'::jsonb) from jsonb_array_elements(v_fact) f), 'fuera', v_fuera,
    'n', jsonb_array_length(v_fact), 'cent', (select coalesce(sum((f->>'total_cent')::bigint), 0) from jsonb_array_elements(v_fact) f), 'mes_servicio', v_serv);
end $$;
revoke all on function public.conta_qbo_contasimple_del_mes(uuid, text) from public, anon;
grant execute on function public.conta_qbo_contasimple_del_mes(uuid, text) to authenticated, service_role;

-- Lo cobrado de una factura: sus líneas mandadas (y retiradas, salvo en seco) de Cegid de ese cliente y serie o, en la serie 3, sus
-- cobros de Contasimple de ese cliente. n: cuántos de sus cobros son de uno u otro; cent: cuánto suman.
create or replace function public._conta_qbo_cobrado_de(p_company uuid, p_mes text, p_serie text, p_cliente int, p_cobros text[], p_seco boolean)
returns table (n int, cent bigint) language sql stable security definer set search_path = public as $$
  select (coalesce(a.n, 0) + coalesce(b.n, 0))::int, coalesce(a.cent, 0) + coalesce(b.cent, 0)
    from (select count(*) n, sum(round(i.total * 100))::bigint cent from public.conta_cegid_incidencia i
           where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada' and (i.retirada_at is not null or p_seco)
             and i.cliente = p_cliente and i.serie = p_serie and i.gc_cobro_id = any (p_cobros)) a,
         (select count(*) n, sum(k.cent)::bigint cent from public._conta_qbo_contasimple_cobros(p_company, p_mes) k
           where p_serie = '3' and k.porque is null and k.cliente = p_cliente and k.gc_id = any (p_cobros)) b
$$;
revoke all on function public._conta_qbo_cobrado_de(uuid, text, text, int, text[], boolean) from public, anon, authenticated;

-- 6 · El trabajo de emitir --------------------------------------------------------------------------------------------------------
create table if not exists public.conta_qbo_emision (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id),
  company_id    uuid not null references public.company(id),
  mes           text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pedido_por    uuid not null,
  quien_nombre  text,
  pedido_en     timestamptz not null default now(),
  estado        text not null default 'pedido' check (estado in ('pedido', 'hecho', 'fallo')),
  plan          jsonb not null,
  n             int not null,
  cent          bigint not null,
  comprobado    jsonb,
  comprobado_at timestamptz,
  hechas        int not null default 0,
  tandas        int not null default 0,
  ultima_tanda_at timestamptz,
  empezado_en   timestamptz,
  terminado_en  timestamptz,
  segundos      numeric,
  mensaje       text,
  motivo        text,
  tecnico       text
);
comment on table public.conta_qbo_emision is
  'R23g · «Emitir» de QBO en segundo plano: el lote de cada mes (plan: por serie, las facturas comprobadas y lo que queda fuera, con el visto bueno de cada serie), quién y cuándo lo pidió, lo comprobado en seco al empezar, cuántas van emitidas y cómo acabó. Lo escriben solo las funciones conta_qbo_emision_*.';
alter table public.conta_qbo_emision enable row level security;
revoke all on public.conta_qbo_emision from public, anon, authenticated;
create unique index if not exists conta_qbo_emision_viva on public.conta_qbo_emision (company_id, mes) where estado = 'pedido';
create index if not exists conta_qbo_emision_mes on public.conta_qbo_emision (company_id, mes, pedido_en desc);

-- Las facturas del plan que aún no están emitidas, de una serie.
create or replace function public._conta_qbo_emision_quedan(p_e public.conta_qbo_emision, p_serie text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(f order by o), '[]'::jsonb)
    from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') with ordinality x(f, o)
   where s->>'serie' = p_serie
     and not exists (select 1 from public.conta_factura_sumied_emitida m where m.company_id = p_e.company_id and m.mes = p_e.mes and m.serie = p_serie
                       and m.cliente = (f->>'cliente')::int)
$$;
revoke all on function public._conta_qbo_emision_quedan(public.conta_qbo_emision, text) from public, anon, authenticated;

-- Cuántas facturas del plan van emitidas (sin mirar quién pregunta: para el trabajo, que corre sin usuario).
create or replace function public._conta_qbo_emision_hechas(p_e public.conta_qbo_emision)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') f
   where exists (select 1 from public.conta_factura_sumied_emitida m where m.company_id = p_e.company_id and m.mes = p_e.mes and m.serie = s->>'serie'
                   and m.cliente = (f->>'cliente')::int and not m.prueba)
$$;
revoke all on function public._conta_qbo_emision_hechas(public.conta_qbo_emision) from public, anon, authenticated;

-- Cómo va (para la pantalla, los de la cuenta): nada, comprobando, emitiendo (con cuántas), hecho o fallo, y por serie cuántas
-- van, la primera y la última numeración.
create or replace function public.conta_qbo_emision_avance(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; e public.conta_qbo_emision; v_series jsonb := '[]'::jsonb; s jsonb; v_r record; v_hechas int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into e from public.conta_qbo_emision where company_id = p_company and mes = p_mes order by pedido_en desc limit 1;
  if e.id is null then return jsonb_build_object('estado', 'nada'); end if;
  for s in select * from jsonb_array_elements(e.plan->'series') loop
    select count(*) n, min(i.number) primera, max(i.number) ultima, min(i.fiscal_year) anio, coalesce(sum(round(i.total * 100)), 0) cent into v_r
      from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
     where m.company_id = p_company and m.mes = p_mes and m.serie = s->>'serie' and not m.prueba
       and (m.cliente::text) in (select x->>'cliente' from jsonb_array_elements(s->'facturas') x);
    v_hechas := v_hechas + v_r.n;
    v_series := v_series || jsonb_build_object('serie', s->>'serie', 'n', jsonb_array_length(s->'facturas'), 'hechas', v_r.n, 'cent', v_r.cent,
      'primera', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.primera end,
      'ultima', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.ultima end);
  end loop;
  return jsonb_build_object('id', e.id,
    'estado', case when e.estado = 'pedido' and e.comprobado is null then 'comprobando' when e.estado = 'pedido' then 'emitiendo' else e.estado end,
    'n', e.n, 'cent', e.cent, 'hechas', v_hechas, 'series', v_series, 'texto', e.mensaje, 'motivo', e.motivo,
    'pedido_en', e.pedido_en, 'terminado_en', e.terminado_en, 'segundos', e.segundos, 'por', e.quien_nombre);
end $$;
revoke all on function public.conta_qbo_emision_avance(uuid, text) from public, anon;
grant execute on function public.conta_qbo_emision_avance(uuid, text) to authenticated, service_role;

-- Pedirlo (un administrador o un encargado de la cuenta). p_serie1: el lote de la serie 1 que ve QBO en pantalla
-- ({facturas, fuera}: lo mismo que conta_qbo_comprobar); p_contasimple: si va también la serie 3, que arma la base. Con la serie 3,
-- pedirlo es el visto bueno de QBO a lo que enseña la pantalla de Contasimple (se apunta como el de la serie 1). Antes de pedir:
-- Cegid leído en los últimos 30 minutos en cada serie y el mes retirado de Cegid. Pedirlo dos veces no hace nada dos veces.
create or replace function public.conta_qbo_emision_pedir(p_company uuid, p_mes text, p_serie1 jsonb, p_contasimple boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_series jsonb := '[]'::jsonb; v_vb public.conta_factura_visto_bueno; v_cs jsonb; v_n int := 0; v_cent bigint := 0; s jsonb; v_anio int;
  v_lei timestamptz; v_id uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_emision:' || p_company::text || ':' || p_mes, 0));
  if exists (select 1 from public.conta_qbo_emision where company_id = p_company and mes = p_mes and estado = 'pedido') then
    return public.conta_qbo_emision_avance(p_company, p_mes);
  end if;
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
  if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
  end if;
  -- La serie 1, la de la pantalla, con su visto bueno.
  if jsonb_typeof(p_serie1->'facturas') = 'array' and jsonb_array_length(p_serie1->'facturas') > 0 then
    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;
    v_series := v_series || jsonb_build_object('serie', '1', 'facturas', p_serie1->'facturas', 'fuera', coalesce(p_serie1->'fuera', '[]'::jsonb), 'vb_id', v_vb.id);
  end if;
  -- La serie 3, la de Contasimple, la arma la base.
  if p_contasimple then
    v_cs := public.conta_qbo_contasimple_del_mes(p_company, p_mes);
    if (v_cs->>'n')::int > 0 then
      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
        perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      end if;
      v_series := v_series || jsonb_build_object('serie', '3', 'facturas', v_cs->'facturas', 'fuera', '[]'::jsonb, 'vb_id', v_vb.id, 'sin_factura', v_cs->'fuera');
    end if;
  end if;
  if jsonb_array_length(v_series) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  -- Cegid, leído ahora (en los últimos 30 minutos) en cada serie.
  v_anio := extract(year from (now() at time zone 'Europe/Madrid'))::int;
  for s in select * from jsonb_array_elements(v_series) loop
    select leido_at into v_lei from public.conta_cegid_serie_leida where company_id = p_company and ejercicio = v_anio and serie = s->>'serie';
    if v_lei is null or v_lei < now() - interval '30 minutes' then
      raise exception 'Antes de emitir, Sumied vuelve a leer de Cegid la última factura de la serie %: pulsa «Emitir» otra vez.', s->>'serie' using errcode = '23514', hint = 'leer_cegid';
    end if;
    v_n := v_n + jsonb_array_length(s->'facturas');
    v_cent := v_cent + (select coalesce(sum(coalesce((f->>'total_cent')::bigint, 0)), 0) from jsonb_array_elements(s->'facturas') f);
  end loop;
  insert into public.conta_qbo_emision (account_id, company_id, mes, pedido_por, quien_nombre, plan, n, cent)
  values (v_cuenta, p_company, p_mes, auth.uid(), v_quien, jsonb_build_object('series', v_series), v_n, v_cent) returning id into v_id;
  return public.conta_qbo_emision_avance(p_company, p_mes);
end $$;
revoke all on function public.conta_qbo_emision_pedir(uuid, text, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_qbo_emision_pedir(uuid, text, jsonb, boolean, text) to authenticated;

-- Seguir emitiendo un trabajo que se paró (fallo): vuelve a pedirlo con el mismo plan. Vuelve a comprobar en seco lo que queda.
create or replace function public.conta_qbo_emision_seguir(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; e public.conta_qbo_emision;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_emision:' || p_company::text || ':' || p_mes, 0));
  select * into e from public.conta_qbo_emision where company_id = p_company and mes = p_mes order by pedido_en desc limit 1 for update;
  if e.id is null then raise exception 'No hay nada pedido de % que seguir.', p_mes using errcode = 'P0002'; end if;
  if e.estado = 'fallo' then
    update public.conta_qbo_emision set estado = 'pedido', pedido_por = auth.uid(), quien_nombre = coalesce(public.conta_nombre_actor(), quien_nombre),
      comprobado = null, comprobado_at = null, terminado_en = null, mensaje = null, motivo = null, tecnico = null where id = e.id;
  end if;
  return public.conta_qbo_emision_avance(p_company, p_mes);
end $$;
revoke all on function public.conta_qbo_emision_seguir(uuid, text) from public, anon;
grant execute on function public.conta_qbo_emision_seguir(uuid, text) to authenticated;

-- 7 · Emitir las facturas de QBO (cambia en caliente, misma firma) ---------------------------------------------------------------
select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T0745_r23g_emitir_series');
create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_k jsonb;
  v_sup bigint; v_s jsonb; v_cta521 uuid; v_pos int; v_pdf jsonb; v_pdf_base bigint; v_pdf_sup bigint;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
  v_trabajo uuid := nullif(current_setting('conta.qbo_trabajo', true), '')::uuid; v_job public.conta_qbo_emision; v_plan jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if p_prueba and jsonb_array_length(p_facturas) <> 1 then raise exception 'La prueba es con una sola factura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  -- R23g · El año de la numeración (respuesta 6, punto 13): el de hoy, que tiene que ser el del mes que se factura. Si no, no se
  -- sabe con qué numeración va (QBO lo dice) y no se emite.
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- R23g (Julio, 30/11) · No se emite una factura suelta: fuera de la comprobación en seco, solo emite el trabajo de emitir el mes
  -- entero (conta_qbo_emision_pedir, con su confirmación en pantalla). Ni «la de prueba» ni una llamada directa.
  if not v_seco and v_trabajo is null then
    raise exception 'No se emite una factura suelta: el mes se emite de una vez, con «Emitir» y su confirmación.' using errcode = '23514', hint = 'suelta';
  end if;
  -- R23g · La numeración, justo antes de numerar: con el cerrojo de la serie, Cegid releído (lo mayor de lo leído) y sin huecos.
  perform public._conta_qbo_numeracion_ok(p_company, p_serie, v_anio);
  -- R23g · En el trabajo de emitir, el lote es el que se pidió y comprobó entero al empezar, con el mismo visto bueno.
  if v_trabajo is not null then
    select * into v_job from public.conta_qbo_emision where id = v_trabajo and company_id = p_company and mes = p_mes;
    select s into v_plan from jsonb_array_elements(v_job.plan->'series') s where s->>'serie' = p_serie;
    if v_job.id is null or v_job.estado <> 'pedido' or v_job.comprobado is null or v_plan is null then
      raise exception 'Este lote no es el que se pidió y se comprobó: no se emite.' using errcode = '23514';
    end if;
    if (v_plan->>'vb_id')::uuid <> v_vb.id then
      raise exception 'El visto bueno de QBO de la serie % ha cambiado desde que se pidió emitir: vuelve a darlo y pide emitir otra vez.', p_serie using errcode = '23514', hint = 'visto_bueno';
    end if;
    if exists (select 1 from jsonb_array_elements(p_facturas) x
                where not exists (select 1 from jsonb_array_elements(v_plan->'facturas') y where y = x)) then
      raise exception 'Una factura de esta tanda no está en el lote que se pidió: no se emite.' using errcode = '23514';
    end if;
  end if;

  -- Cada factura, comprobada antes de escribir nada.
  v_n := 0; v_cent := 0;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;
    select array_agg(value) into v_cobros from jsonb_array_elements_text(v_x->'cobros');
    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie o, en la serie 3, cobros de Contasimple de ese cliente; y
    -- aún sin factura.
    select c.n, c.cent into v_n_ya, v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, v_cobros, v_seco) c;
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es %: no se emite.', v_cli,
        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)
        || case when p_serie = '3' then ', ni un cobro de Contasimple de ese cliente' else '' end using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 %, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      if abs((v_l->>'iva_cent')::bigint - round((v_l->>'base_cent')::numeric * 0.21)) > 1 then
        raise exception 'Una línea de la factura del cliente % no lleva el IVA al 21 %%: no se emite.', v_cli using errcode = '23514';
      end if;
      v_base := v_base + (v_l->>'base_cent')::bigint; v_iva := v_iva + (v_l->>'iva_cent')::bigint;
    end loop;
    -- R23d · Sus suplidos: sin IVA y fuera de la base; cada uno con qué es y más de 0 €.
    v_sup := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      if nullif(btrim(v_s->>'frase'), '') is null then raise exception 'Un suplido de la factura del cliente % no dice qué es.', v_cli using errcode = '22023'; end if;
      if coalesce((v_s->>'cent')::bigint, 0) <= 0 then raise exception 'Un suplido de la factura del cliente % es de 0 €.', v_cli using errcode = '22023'; end if;
      v_sup := v_sup + (v_s->>'cent')::bigint;
    end loop;
    if v_base + v_iva + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- R23g · Lo que pinta su PDF: las mismas cifras que sus líneas (las filas suman la base; los suplidos, los suyos).
    v_pdf := v_x->'pdf';
    if v_pdf is null or jsonb_typeof(v_pdf->'filas') <> 'array' or jsonb_array_length(v_pdf->'filas') = 0 then
      raise exception 'Falta cómo sale el PDF de la factura del cliente %: no se emite.', v_cli using errcode = '22023';
    end if;
    select coalesce(sum(case when f->>'tipo' = 'grupo' then (select coalesce(sum((t->>'importeCent')::bigint), 0) from jsonb_array_elements(f->'trabajadores') t)
                             else (f->>'importeCent')::bigint end), 0) into v_pdf_base from jsonb_array_elements(v_pdf->'filas') f;
    select coalesce(sum((s->>'cent')::bigint), 0) into v_pdf_sup from jsonb_array_elements(coalesce(v_pdf->'suplidos', '[]'::jsonb)) s;
    if v_pdf_base <> v_base or v_pdf_sup <> v_sup then
      raise exception 'El PDF de la factura del cliente % no dice lo mismo que sus líneas (% € de base en el PDF y % € en las líneas): no se emite.', v_cli,
        public._conta_qbo_eur(v_pdf_base), public._conta_qbo_eur(v_base) using errcode = '23514';
    end if;
    -- Su ficha: con NIF y dirección (los datos obligatorios del Reglamento de facturación).
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    if v_party is null then raise exception 'El cliente % no tiene ficha en Sumied con ese código: no se emite.', v_cli using errcode = '23514'; end if;
    select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v_fis from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
    if coalesce(btrim(v_fis.tax_id), '') = '' or coalesce(btrim(v_fis.fiscal_street), '') = '' or coalesce(btrim(v_fis.fiscal_postal_code), '') = '' or coalesce(btrim(v_fis.fiscal_city), '') = '' then
      raise exception 'Al cliente % le falta % en su ficha: no se emite.', v_cli,
        case when coalesce(btrim(v_fis.tax_id), '') = '' then 'el NIF' else 'la dirección' end using errcode = '23514';
    end if;
    -- R23d · La 521 de cada suplido: la elegida, o la del cliente que se sabe sin preguntar (o se abrirá una nueva).
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      perform public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, false, v_quien);
    end loop;
    v_n := v_n + 1; v_cent := v_cent + v_suma;
  end loop;

  -- El lote contra el visto bueno de QBO (salvo la prueba y salvo en el trabajo, que lo comprobó entero al empezar): lo emitido,
  -- este lote y lo que queda fuera dan lo mismo.
  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya
      from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
     where e.company_id = p_company and e.mes = p_mes and e.serie = p_serie;
    select count(*), coalesce(sum((x->>'total_cent')::bigint), 0) into v_n_fuera, v_cent_fuera from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x where nullif(btrim(x->>'porque'), '') is null) then
      raise exception 'Cada factura que queda fuera lleva su porqué.' using errcode = '22023';
    end if;
    if v_n_ya + v_n + v_n_fuera <> v_vb.facturas or v_cent_ya + v_cent + v_cent_fuera <> round(v_vb.total * 100) then
      raise exception 'Lo emitido (% facturas, % €), este lote (%, % €) y lo que queda fuera (%, % €) no dan el visto bueno de QBO de la serie % (% facturas, % €): no se emite.',
        v_n_ya, public._conta_qbo_eur(v_cent_ya), v_n, public._conta_qbo_eur(v_cent), v_n_fuera, public._conta_qbo_eur(v_cent_fuera), p_serie, v_vb.facturas,
        public._conta_qbo_eur(round(v_vb.total * 100)::bigint) using errcode = '23514';
    end if;
  end if;

  -- En seco, aquí se vuelve: todo comprobado y nada escrito.
  if v_seco then return jsonb_build_object('ok', true, 'n', v_n, 'cent', v_cent); end if;

  -- La nota de la factura: el mes del servicio en palabras (QBO cobra a mes vencido: el de antes del de la factura).
  v_mes_serv := ((p_mes || '-01')::date - interval '1 month')::date;
  v_nota := 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.';

  -- Emitir, una a una, con las piezas del cobro del G05.
  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    perform public._conta_cobro_cuenta_cliente(p_company, v_party, v_quien);
    v_lin := '[]'::jsonb; v_fact := jsonb_build_object('lineas', '[]'::jsonb);
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('concepto', btrim(v_l->>'concepto'), 'cantidad', 1, 'precio', (v_l->>'base_cent')::numeric / 100,
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705));
      v_fact := jsonb_set(v_fact, '{lineas}', (v_fact->'lineas') || jsonb_build_array(jsonb_build_object('ivaCent', (v_l->>'iva_cent')::bigint)));
    end loop;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', p_serie,
      'notas', v_nota), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- R23d · Los suplidos, cada uno con su 521 (la del cliente o una nueva de la 5210 «Suplidos <cliente>»).
    v_pos := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      v_cta521 := public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, true, v_quien);
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_s->>'frase'), (v_s->>'cent')::numeric / 100, v_cta521);
      v_total := v_total + (v_s->>'cent')::numeric / 100;
    end loop;
    -- Respuesta 6, punto 1: lo cobrado de esa factura, contado como en la primera comprobación (sin las deshechas).
    select c.cent into v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, array(select jsonb_array_elements_text(v_x->'cobros')), false) c;
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if (v_e->>'total')::numeric <> v_total then
      raise exception 'La factura del cliente % ha salido por % € y tenía que salir por % €: no se emite nada.', v_cli, v_e->>'total', v_total using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien,
            jsonb_build_object('filas', v_x->'pdf'->'filas', 'pago', v_x->'pdf'->'pago', 'pagado', v_x->'pdf'->'pagado', 'codigo', v_cli,
                               'suplidos', coalesce(v_x->'suplidos', '[]'::jsonb), 'mes_servicio', public._conta_qbo_mes_palabras(v_mes_serv)));
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
    select p_company, v_cuenta, c, v_id from jsonb_array_elements_text(v_x->'cobros') c;
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('cliente', v_cli, 'factura', v_id, 'numero', v_numero, 'fecha', v_hoy, 'total_cent', round(v_total * 100)));
  end loop;
  update public.conta_factura_sumied_mes set emitida_at = coalesce(emitida_at, now()), emitida_por = coalesce(emitida_por, v_quien) where company_id = p_company and mes = p_mes;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de la serie %s de %s: de la %s a la %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura' else 'facturas' end, p_serie, p_mes,
      v_hechas->0->>'numero', v_hechas->-1->>'numero', public._conta_qbo_eur(v_cent)));
end $$;

-- 8 · El trabajo ----------------------------------------------------------------------------------------------------------------
-- Uno cada vez en toda la base. Cada vuelta (cada 10 segundos) hace UNA cosa, en su transacción: o la comprobación en seco del
-- lote entero (la primera vez, y la guarda), o una tanda de 50 facturas de una serie (la 1 antes que la 3), todo o nada. Como la
-- persona que lo pidió, si sigue pudiendo emitir. Si algo falla, lo emitido se queda (tiene número y asiento) y el trabajo para
-- con su frase: «Seguir emitiendo» lo retoma donde iba.
create or replace function public.conta_qbo_emision_trabajar(p_id uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  e public.conta_qbo_emision; s jsonb; v_quedan jsonb; v_tanda jsonb; v_res jsonb; v_c jsonb; v_comp jsonb := '[]'::jsonb;
  v_msg text; v_hint text; v_estado text; v_t0 timestamptz := clock_timestamp(); v_claims text; v_activa text; v_corte text; v_mensaje text; v_hecho text;
  v_hechas int; v_fallos text;
  c_tanda constant int := 50;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('conta_qbo_emision:trabajo', 0)) then return 'Ya hay otro trabajando.'; end if;
  select * into e from public.conta_qbo_emision where estado = 'pedido' and (p_id is null or id = p_id) order by pedido_en limit 1 for update skip locked;
  if e.id is null then return 'Nada pedido.'; end if;

  -- Dos cortes seguidos en el servidor desde la última tanda: no se insiste a ciegas.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*)::text from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                where j.jobname = 'conta-qbo-emitir' and d.status = 'failed' and d.start_time >= $1$q$ into v_corte using coalesce(e.ultima_tanda_at, e.pedido_en);
  end if;
  if coalesce(v_corte, '0')::int >= 2 then
    update public.conta_qbo_emision set estado = 'fallo', terminado_en = now(), motivo = 'cortado',
      mensaje = format('Se ha parado: el servidor ha cortado la tanda dos veces. Lo emitido hasta aquí se queda (%s de %s). Pulsa «Seguir emitiendo».', e.hechas, e.n)
     where id = e.id;
    return 'Cortado.';
  end if;

  update public.conta_qbo_emision set empezado_en = coalesce(empezado_en, now()) where id = e.id;
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e.pedido_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', e.pedido_por::text || ':' || e.account_id::text, true);
  begin
    if e.comprobado is null then
      -- La primera vuelta: el lote que queda, entero y en seco (lo mismo que se emitirá), serie a serie. Que la relación del mes
      -- cuadra lo mira la base al apuntar cada factura (el disparador conta_factura_sumied_emitida_si_cuadra del R23f, #886): si
      -- no cuadra, la tanda entera se deshace y el trabajo para con su frase.
      for s in select * from jsonb_array_elements(e.plan->'series') loop
        v_quedan := public._conta_qbo_emision_quedan(e, s->>'serie');
        continue when jsonb_array_length(v_quedan) = 0;
        v_c := public.conta_qbo_comprobar(e.company_id, e.mes, s->>'serie', v_quedan, s->'fuera', e.quien_nombre);
        if not (v_c->>'ok')::boolean then
          select string_agg(format('cliente %s: %s', f->>'cliente', f->>'porque'), ' · ') into v_fallos from jsonb_array_elements(v_c->'fallos') f;
          raise exception 'No se ha emitido nada más. Serie %: %', s->>'serie', coalesce(v_fallos, v_c->>'lote', v_c->>'frase') using errcode = '23514', hint = 'en_seco';
        end if;
        v_comp := v_comp || jsonb_build_object('serie', s->>'serie', 'n', jsonb_array_length(v_quedan), 'frase', v_c->>'frase');
      end loop;
      update public.conta_qbo_emision set comprobado = jsonb_build_object('series', v_comp), comprobado_at = now() where id = e.id;
      v_hecho := 'Comprobado.';
    else
      -- Una tanda: la primera serie con facturas por emitir.
      for s in select * from jsonb_array_elements(e.plan->'series') loop
        v_quedan := public._conta_qbo_emision_quedan(e, s->>'serie');
        continue when jsonb_array_length(v_quedan) = 0;
        select jsonb_agg(f order by o) into v_tanda from jsonb_array_elements(v_quedan) with ordinality x(f, o) where o <= c_tanda;
        perform set_config('conta.qbo_trabajo', e.id::text, true);
        v_res := public.conta_qbo_emitir(e.company_id, e.mes, s->>'serie', v_tanda, s->'fuera', false, e.quien_nombre);
        perform set_config('conta.qbo_trabajo', '', true);
        exit;
      end loop;
      v_hechas := public._conta_qbo_emision_hechas(e);
      if v_res is null then
        update public.conta_qbo_emision set estado = 'hecho', terminado_en = now(), hechas = v_hechas,
          segundos = round(extract(epoch from now() - coalesce(empezado_en, now()))::numeric, 1),
          mensaje = format('Emitidas las %s facturas de %s (%s €).', v_hechas, e.mes, public._conta_qbo_eur(e.cent)) where id = e.id;
        v_hecho := 'Hecho.';
      else
        update public.conta_qbo_emision set hechas = v_hechas, tandas = tandas + 1, ultima_tanda_at = now() where id = e.id;
        v_hecho := v_res->>'frase';
      end if;
    end if;
  exception
    when query_canceled then
      get stacked diagnostics v_msg = message_text, v_estado = returned_sqlstate;
      v_mensaje := 'Se ha parado: la tanda ha tardado demasiado y no se ha emitido nada de ella. Pulsa «Seguir emitiendo».';
    when others then
      get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint, v_estado = returned_sqlstate;
      v_mensaje := case when v_estado in ('23514', '42501', 'P0002', '23505', '22023') then v_msg
                        else 'Se ha parado: ha fallado en el servidor y no se ha emitido nada de esta tanda.' end;
  end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  if v_mensaje is not null then
    v_hechas := public._conta_qbo_emision_hechas(e);
    update public.conta_qbo_emision set estado = 'fallo', terminado_en = now(), hechas = v_hechas,
      mensaje = v_mensaje || case when v_hechas > 0 then format(' Lo emitido hasta aquí se queda: %s de %s facturas.', v_hechas, e.n) else '' end,
      motivo = coalesce(v_hint, v_estado), tecnico = left(v_estado || ' ' || coalesce(v_msg, ''), 2000),
      segundos = round(extract(epoch from clock_timestamp() - v_t0)::numeric, 1) where id = e.id;
    return v_mensaje;
  end if;
  return v_hecho;
end $$;
comment on function public.conta_qbo_emision_trabajar(uuid) is
  'R23g · El trabajo de «Emitir» de QBO en segundo plano: la comprobación en seco del lote entero (la primera vuelta, guardada) y, después, una tanda de 50 facturas por vuelta, como quien lo pidió. Solo el cron conta-qbo-emitir (y las pruebas, con su id).';
revoke all on function public.conta_qbo_emision_trabajar(uuid) from public, anon, authenticated;

-- 9 · El PDF, con lo guardado -----------------------------------------------------------------------------------------------------
-- Las facturas emitidas de un mes con todo lo que las pinta, de lo guardado: su número, su fecha, su cliente (el de la factura,
-- que es el de la ficha de Sumied), sus cifras, sus suplidos y lo guardado al emitir (filas, pago, cobro, mes del servicio).
create or replace function public.conta_qbo_pdf_de_emitidas(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('invoice_id', i.id, 'serie', m.serie, 'cliente', m.cliente, 'numero', i.number_text, 'fecha', i.issue_date,
      'customer', i.customer, 'base_cent', round(i.base * 100), 'iva_cent', round(i.tax * 100), 'total_cent', round(i.total * 100),
      'retencion_cent', round(coalesce(i.withholding_amount, 0) * 100), 'con_pdf', i.pdf_path is not null, 'datos', m.pdf_datos,
      'suplidos', coalesce((select jsonb_agg(jsonb_build_object('frase', x.concept, 'cent', round(x.amount * 100)) order by x.position) from public.customer_invoice_suplido x where x.invoice_id = i.id), '[]'::jsonb))
    order by m.serie, i.number)
    from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
   where m.company_id = p_company and m.mes = p_mes and i.status = 'emitida'), '[]'::jsonb);
end $$;
revoke all on function public.conta_qbo_pdf_de_emitidas(uuid, text) from public, anon;
grant execute on function public.conta_qbo_pdf_de_emitidas(uuid, text) to authenticated;

-- 10 · Una factura emitida ya no cambia: ni su revisión, ni sus correcciones, ni sus suplidos -------------------------------------
create or replace function public._conta_qbo_ya_emitida() returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text;
begin
  select i.number_text into v_num from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
   where m.company_id = new.company_id and m.mes = to_char(new.mes, 'YYYY-MM') and m.serie = new.serie and m.cliente = new.cliente limit 1;
  if v_num is not null then
    raise exception 'La factura de este cliente ya está emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public._conta_qbo_ya_emitida() from public, anon, authenticated;
drop trigger if exists conta_factura_correccion_ya_emitida on public.conta_factura_correccion;
create trigger conta_factura_correccion_ya_emitida before insert or update on public.conta_factura_correccion for each row execute function public._conta_qbo_ya_emitida();
drop trigger if exists conta_factura_suplido_ya_emitida on public.conta_factura_suplido;
create trigger conta_factura_suplido_ya_emitida before insert or update on public.conta_factura_suplido for each row execute function public._conta_qbo_ya_emitida();
drop trigger if exists conta_factura_revision_ya_emitida on public.conta_factura_revision;
create trigger conta_factura_revision_ya_emitida before insert or update on public.conta_factura_revision for each row execute function public._conta_qbo_ya_emitida();

-- 11 · El cron, donde está pg_cron (staging y producción; una base local no lo tiene) ---------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir') then perform cron.unschedule('conta-qbo-emitir'); end if;
    perform cron.schedule('conta-qbo-emitir', '10 seconds',
      $cron$set statement_timeout = '5min'; set lock_timeout = '1min'; select public.conta_qbo_emision_trabajar()$cron$);
  end if;
end $$;
