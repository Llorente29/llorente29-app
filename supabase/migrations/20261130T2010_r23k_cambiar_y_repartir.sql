-- supabase/migrations/20261130T2010_r23k_cambiar_y_repartir.sql
-- cambia: public.conta_qbo_relacion_del_mes · prueba: supabase/staging/sql/20261130_r23k_cambiar_y_repartir_prueba.sql
--
-- R23k (30/11) · Lo último para emitir noviembre de QBO, desde «Revisar las facturas» (lo pulsa una persona):
--   «Cambiar el cliente» de una factura y «Repartir un cobro entre dos clientes» (conta-cegid-mandar, cambiar.ts).
--
--   1 · conta_qbo_cambio_cliente (AÑADE): cada cambio hecho (cambiar o repartir), de qué cliente a cuál, sus líneas,
--       cuánto, quién y cuándo. Solo se añade.
--   2 · _conta_qbo_cambio_apuntar (AÑADE, solo service_role): al acabar un cambio, las correcciones y los suplidos de esas
--       líneas se van con ellas al cliente nuevo; la revisión de las dos facturas y el visto bueno de QBO de la serie
--       dejan de valer (quedan sustituidos, no se borran: hay que volver a mirarlas); y se apunta en (1).
--   3 · _conta_qbo_partir_linea (AÑADE, solo service_role): una línea mandada se queda con una parte de lo cobrado y la
--       otra va al otro cliente en una línea nueva, con la clave del cobro y «:reparto» detrás (un cobro, una sola
--       partición). Las dos partes suman lo cobrado y la base al céntimo; una línea con corrección o suplido no se reparte.
--       Si la línea ya está retirada de Cegid, la nueva también, y el mes cuenta una retirada más (para «Volver a mandar»).
--   4 · conta_qbo_relacion_del_mes (CAMBIA, misma firma, con respaldo): cada cobro cuenta también las líneas de sus partes
--       repartidas («<clave>:reparto»), así lo cobrado sigue cuadrando al céntimo con lo facturado. Nada más cambia: el
--       disparador del cuadre (#886) la usa igual.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2010_r23k_cambiar_y_repartir.down.sql

-- 1 · Lo cambiado
create table if not exists public.conta_qbo_cambio_cliente (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  mes         text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  serie       text not null,
  tipo        text not null check (tipo in ('cambiar', 'repartir')),
  de          int not null,
  a           int not null,
  claves      text[] not null,
  cent        bigint not null,
  quien       text,
  at          timestamptz not null default now()
);
create index if not exists conta_qbo_cambio_cliente_mes on public.conta_qbo_cambio_cliente (company_id, mes);
comment on table public.conta_qbo_cambio_cliente is
  'R23k · Cada «Cambiar el cliente» y «Repartir un cobro entre dos clientes» de las facturas de QBO: de qué cliente a cuál, sus líneas, cuánto, quién y cuándo.';
alter table public.conta_qbo_cambio_cliente enable row level security;
drop policy if exists conta_qbo_cambio_cliente_leer on public.conta_qbo_cambio_cliente;
create policy conta_qbo_cambio_cliente_leer on public.conta_qbo_cambio_cliente for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_qbo_cambio_cliente from anon;
grant select on public.conta_qbo_cambio_cliente to authenticated;
grant all on public.conta_qbo_cambio_cliente to service_role;

-- 2 · Al acabar un cambio
create or replace function public._conta_qbo_cambio_apuntar(p_company uuid, p_mes text, p_serie text, p_tipo text, p_de int, p_a int, p_claves text[], p_cent bigint, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $apuntar$
declare v_cuenta uuid; v_mes date; v_corr int := 0; v_sup int := 0; v_rev int; v_vb int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no existe.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if p_tipo not in ('cambiar', 'repartir') or p_de = p_a or coalesce(array_length(p_claves, 1), 0) = 0 then raise exception 'Falta qué se cambia.' using errcode = '22023'; end if;
  v_mes := (p_mes || '-01')::date;
  if p_tipo = 'cambiar' then
    -- Las correcciones y los suplidos de esas líneas, con ellas.
    update public.conta_factura_correccion set cliente = p_a where company_id = p_company and mes = v_mes and serie = p_serie and cliente = p_de and clave = any (p_claves);
    get diagnostics v_corr = row_count;
    update public.conta_factura_suplido set cliente = p_a where company_id = p_company and mes = v_mes and serie = p_serie and cliente = p_de and clave = any (p_claves);
    get diagnostics v_sup = row_count;
  end if;
  -- Lo revisado de las dos facturas y el visto bueno de QBO de la serie ya no valen: hay que volver a mirarlas.
  update public.conta_factura_revision set sustituido_at = now(), sustituido_por = coalesce(p_quien, 'Sumied')
   where company_id = p_company and mes = v_mes and serie = p_serie and cliente in (p_de, p_a) and sustituido_at is null;
  get diagnostics v_rev = row_count;
  update public.conta_factura_visto_bueno set sustituido_at = now(), sustituido_por = coalesce(p_quien, 'Sumied')
   where company_id = p_company and mes = v_mes and serie = p_serie and sustituido_at is null;
  get diagnostics v_vb = row_count;
  insert into public.conta_qbo_cambio_cliente (account_id, company_id, mes, serie, tipo, de, a, claves, cent, quien)
  values (v_cuenta, p_company, p_mes, p_serie, p_tipo, p_de, p_a, p_claves, p_cent, p_quien);
  return jsonb_build_object('correcciones', v_corr, 'suplidos', v_sup, 'revisiones', v_rev, 'visto_bueno', v_vb);
end $apuntar$;
comment on function public._conta_qbo_cambio_apuntar(uuid, text, text, text, int, int, text[], bigint, text) is
  'R23k · Interna (conta-cegid-mandar, cambiar.ts): al acabar «Cambiar el cliente» o «Repartir», mueve las correcciones y los suplidos de esas líneas al cliente nuevo, deja sin valor la revisión de las dos facturas y el visto bueno de QBO de la serie, y lo apunta.';
revoke all on function public._conta_qbo_cambio_apuntar(uuid, text, text, text, int, int, text[], bigint, text) from public, anon, authenticated;
grant execute on function public._conta_qbo_cambio_apuntar(uuid, text, text, text, int, int, text[], bigint, text) to service_role;

-- 3 · Partir una línea entre dos clientes
create or replace function public._conta_qbo_partir_linea(p_id uuid, p_cent_queda bigint, p_base_queda bigint, p_a int, p_cent_otra bigint, p_base_otra bigint, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $partir$
declare v_l public.conta_cegid_incidencia; v_id uuid; v_mes date;
begin
  select * into v_l from public.conta_cegid_incidencia where id = p_id for update;
  if v_l.id is null or v_l.estado <> 'mandada' then raise exception 'Esa línea no está mandada: no se reparte.' using errcode = 'P0002'; end if;
  if v_l.gc_cobro_id like '%:reparto' then raise exception 'Esa línea ya es la parte de otro cobro: no se reparte otra vez.' using errcode = '23514'; end if;
  if coalesce(p_a, 0) <= 0 or p_a = v_l.cliente then raise exception 'Falta el otro cliente.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_l.company_id and gc_cobro_id = v_l.gc_cobro_id || ':reparto' and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'Este cobro ya está repartido.' using errcode = '23505';
  end if;
  if p_cent_queda <= 0 or p_cent_otra <= 0 or p_base_queda <= 0 or p_base_otra <= 0
     or p_cent_queda + p_cent_otra <> round(v_l.total * 100) or p_base_queda + p_base_otra <> round(v_l.base * 100)
     or p_base_queda + round(p_base_queda * 0.21) <> p_cent_queda or p_base_otra + round(p_base_otra * 0.21) <> p_cent_otra then
    raise exception 'Las dos partes no suman lo cobrado y la base de la línea al céntimo con el IVA al 21 %%: no se reparte.' using errcode = '23514';
  end if;
  v_mes := (v_l.mes || '-01')::date;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_l.company_id and mes = v_mes and clave = v_l.gc_cobro_id and deshecho_at is null)
     or exists (select 1 from public.conta_factura_suplido where company_id = v_l.company_id and mes = v_mes and clave = v_l.gc_cobro_id and deshecho_at is null) then
    raise exception 'Esta línea tiene una corrección o un suplido: deshazlo antes de repartir.' using errcode = '23514';
  end if;
  update public.conta_cegid_incidencia set base = p_base_queda / 100.0, total = p_cent_queda / 100.0 where id = v_l.id;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, mandada_at,
                                             movement_id, origen_clave, parte, retirada_at, retirada_por)
  values (v_l.company_id, v_l.account_id, v_l.gc_cobro_id || ':reparto', v_l.mes, p_a, v_l.concepto, v_l.serie, v_l.texto, p_base_otra / 100.0, p_cent_otra / 100.0,
          case when v_l.retirada_at is null then 'mandando' else 'mandada' end, p_quien, now(), v_l.movement_id, v_l.origen_clave, v_l.parte, v_l.retirada_at, v_l.retirada_por)
  returning id into v_id;
  -- Ya retirada de Cegid: el mes cuenta una línea retirada más (los céntimos, los mismos), para que «Volver a mandar» cuadre.
  if v_l.retirada_at is not null then
    update public.conta_factura_sumied_mes set retiradas = retiradas + 1 where company_id = v_l.company_id and mes = v_l.mes;
  end if;
  return v_id;
end $partir$;
comment on function public._conta_qbo_partir_linea(uuid, bigint, bigint, int, bigint, bigint, text) is
  'R23k · Interna (conta-cegid-mandar, cambiar.ts): «Repartir un cobro entre dos clientes». La línea se queda con una parte y la otra va al otro cliente en una línea nueva («<clave>:reparto»), al céntimo y con su base al 21 %.';
revoke all on function public._conta_qbo_partir_linea(uuid, bigint, bigint, int, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public._conta_qbo_partir_linea(uuid, bigint, bigint, int, bigint, bigint, text) to service_role;

-- 4 · La relación del mes, con las partes repartidas
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2010_r23k_cambiar_y_repartir');
create or replace function public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_m text; v_fin date; v_r record; v_partes jsonb; v_cobros jsonb := '[]'::jsonb; v_fuera jsonb := '[]'::jsonb;
  v_imp bigint; v_nueva bigint; v_exist bigint; v_fue bigint; v_resto bigint; v_i record; v_num text; v_tpv jsonb := '{}'::jsonb;
  v_cobrado bigint := 0; v_t_nueva bigint := 0; v_t_exist bigint := 0; v_t_pend bigint := 0; v_t_dif bigint := 0;
  v_facturas jsonb; v_total_f bigint; v_motivo text; v_prop text; v_rec record; v_todos boolean; v_n_rec int; v_x jsonb;
  v_cli int; v_nombre text; v_mesant date;
  v_claves text[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  v_m := to_char(p_mes, 'YYYY-MM'); v_fin := (p_mes + interval '1 month')::date; v_mesant := (p_mes - interval '1 month')::date;

  -- Las facturas de Cegid con su número entero («2026/1/2745») y su día.
  -- Los pagos con tarjeta que el CRM da por facturados: su factura de Cegid. Primero, con su cliente: la del mismo cliente
  -- e importe más cercana en el tiempo (hasta 62 días antes o 20 después: la factura final se hace después del pago) (y que ese pago sea también el más cercano para ella). Después, sin cliente: la
  -- única de ese importe y ese mismo día, si ningún otro pago la pide. Si no, sin número, con las posibles.
  with tpv as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, (t.pagado_en at time zone 'Europe/Madrid')::date dia, round(t.importe * 100)::bigint cent,
           coalesce(d.cliente, cc.codigo_cliente, t.cegid_codigo) cliente
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
      left join public.conta_cobro_cliente cc on cc.company_id = t.company_id and cc.party_id = t.party_id
     where t.company_id = p_company and t.movement_id is not null and t.etapa = 'factura_final' and d.clave is null
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
  ), fac as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo num, f.serie || '/' || f.codigo corto, f.cliente, round(f.total * 100)::bigint cent, to_date(f.fecha_cegid::text, 'YYYYMMDD') dia
      from public.conta_cegid_factura f where f.company_id = p_company and f.fecha_cegid between 19000101 and 29991231 and f.total is not null
  ), usadas as (
    select d.factura corto from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
  ), a as (
    select t.clave, f.num, row_number() over (partition by t.clave order by abs(f.dia - t.dia), f.num) rc,
           row_number() over (partition by f.num order by abs(f.dia - t.dia), t.clave) rf
      from tpv t join fac f on f.cliente = t.cliente and f.cent = t.cent and f.dia between t.dia - 62 and t.dia + 20
     where t.cliente is not null and f.corto not in (select corto from usadas)
  ), pa as (select clave, num from a where rc = 1 and rf = 1),
  b as (
    select t.clave, f.num, count(*) over (partition by t.clave) nc, count(*) over (partition by f.num) nf
      from tpv t join fac f on f.cent = t.cent and f.dia = t.dia
     where t.clave not in (select clave from pa) and f.num not in (select num from pa) and f.corto not in (select corto from usadas)
  ), pb as (select clave, num from b where nc = 1 and nf = 1),
  posibles as (
    select t.clave, string_agg(distinct f.num, ', ') lista
      from tpv t join fac f on f.cent = t.cent and f.dia between t.dia - 31 and t.dia + 20 and (t.cliente is null or f.cliente = t.cliente)
     where t.clave not in (select clave from pa union select clave from pb) and f.corto not in (select corto from usadas)
       and f.num not in (select num from pa union select num from pb)
     group by t.clave
  )
  select coalesce(jsonb_object_agg(t.clave, jsonb_build_object('num', coalesce(pa.num, pb.num), 'por', case when pa.num is not null then 'cliente' when pb.num is not null then 'importe' end,
           'posibles', po.lista)), '{}'::jsonb) into v_tpv
    from tpv t left join pa on pa.clave = t.clave left join pb on pb.clave = t.clave left join posibles po on po.clave = t.clave;

  -- Los cobros del mes: GoCardless, banco (sin el abono del TPV ni la vía «otra») y tarjeta (cada pago con su abono);
  -- y los de meses de antes que se resolvieron para facturarse en este.
  for v_r in
    with gc as (
      select g.gc_id clave, 'GoCardless'::text via, 'gc'::text tipo, g.fecha, round(g.importe * 100)::bigint cent, array[g.gc_id] claves,
             (select c.codigo_cliente from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
                join public.conta_cobro_cliente c on c.company_id = mm.company_id and c.party_id = gcl.party_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id and c.codigo_cliente is not null limit 1) cliente_ficha,
             (select gcl.party_id from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id limit 1) party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, null::date mes_origen
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= p_mes and g.fecha < v_fin and g.estado in ('confirmed', 'paid_out')
    ), bc as (
      select 'mov:' || b.movement_id clave, 'Banco'::text via, 'banco'::text tipo, b.fecha, round(b.importe * 100)::bigint cent,
             array['mov:' || b.movement_id, 'mov:' || b.movement_id || ':recargo'] || coalesce((select array_agg(r.gc_id) from public.conta_banco_cobro_recibo r where r.company_id = b.company_id and r.movement_id = b.movement_id), '{}') claves,
             (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = b.company_id and c.party_id = b.party_id) cliente_ficha, b.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, null::text etapa, b.estado, b.via via_banco, null::date mes_origen
        from public.conta_banco_cobro b left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
       where b.company_id = p_company and b.mes = p_mes and b.estado <> 'tarjeta' and b.via <> 'otra'
    ), tj as (
      select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, 'Tarjeta'::text via, 'tarjeta'::text tipo, (t.pagado_en at time zone 'Europe/Madrid')::date fecha,
             round(t.importe * 100)::bigint cent, array[public._conta_qbo_clave_tpv(t.pagado_en, t.importe)] claves,
             coalesce((select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = t.company_id and c.party_id = t.party_id), t.cegid_codigo) cliente_ficha, t.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, t.etapa, t.estado, null::text via_banco, null::date mes_origen
        from public.conta_banco_cobro_tarjeta t left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
       where t.company_id = p_company and t.movement_id is not null
         and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
    ), antes as (
      select p.clave, case when p.clave like 'mov:%' then 'Banco' when p.clave like 'tpv:%' then 'Tarjeta' else 'GoCardless' end via, 'antes'::text tipo, p.mes fecha,
             round(p.importe * 100)::bigint cent, array[p.clave, regexp_replace(p.clave, '^gc:', ''), p.clave || ':recargo'] claves, null::int cliente_ficha, null::uuid party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, p.mes mes_origen
        from public.conta_factura_pendiente p
       where p.company_id = p_company and p.resuelto_mes = p_mes and p.mes < p_mes and p.resuelto_at is not null
    )
    select * from gc union all select * from bc union all select * from tj union all select * from antes order by fecha, clave
  loop
    v_imp := v_r.cent; v_partes := '[]'::jsonb; v_nueva := 0; v_exist := 0; v_fue := 0;
    -- R23k · Sus claves y las de sus partes repartidas a otro cliente («<clave>:reparto»): el mismo cobro.
    v_claves := v_r.claves || array(select x || ':reparto' from unnest(v_r.claves) x);
    v_cli := coalesce(v_r.dcliente,
      (select i.cliente from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves) order by i.gc_cobro_id limit 1),
      v_r.cliente_ficha);

    -- Lo que no es un cobro de un cliente: fuera entero, sin contar en lo cobrado.
    if v_r.decision = 'no_es_cobro' or v_r.estado = 'no_es_cobro' then
      v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_imp,
        'porque', case when v_r.decision = 'no_es_cobro' then 'QBO dijo que no es un cobro de un cliente.' else 'El banco lo da como que no es un cobro.' end));
      continue;
    end if;

    -- 1 · Lo que va en una factura nueva del mes: sus líneas mandadas (vivas), salvo las de «No se factura».
    for v_i in
      select i.gc_cobro_id, i.serie, i.cliente, round(i.total * 100)::bigint cent,
             case when i.numero_factura is not null then coalesce(i.ano_factura::text || '/', '') || coalesce(i.serie_factura, i.serie) || '/' || i.numero_factura end num_cegid,
             (select ci.number_text from public.conta_gc_cobro_factura gf join public.customer_invoice ci on ci.id = gf.invoice_id where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id limit 1) num_sumied,
             (select c.datos from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                 and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null limit 1) no_se_factura
        from public.conta_cegid_incidencia i
       where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves)
       order by i.gc_cobro_id
    loop
      if v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'ya_facturado' then
        v_exist := v_exist + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_i.cent, 'factura', nullif(v_i.no_se_factura->>'factura', ''),
          'porque', 'Ya estaba facturado («No se factura»).'));
      elsif v_i.no_se_factura is not null then
        v_fue := v_fue + v_i.cent;
        v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_i.gc_cobro_id, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_i.cent,
          'porque', coalesce('No es un cliente: ' || nullif(v_i.no_se_factura->>'frase', ''), 'No es un cliente («No se factura»).')));
      else
        v_nueva := v_nueva + v_i.cent;
        v_num := coalesce(v_i.num_sumied, v_i.num_cegid);
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_i.cent, 'factura', v_num, 'cliente', v_i.cliente, 'serie', v_i.serie,
          'porque', case when v_i.num_sumied is not null then 'En su factura de Sumied.' when v_i.num_cegid is not null then 'En su factura de Cegid.'
                         else 'En su factura del mes, por emitir.' end));
      end if;
    end loop;

    -- 2 · Lo que paga una factura que ya existía.
    if v_r.decision = 'paga_factura' then
      v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                 where f.company_id = p_company and f.serie || '/' || f.codigo = v_r.dfactura order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
      v_x := jsonb_build_object('que', 'existente', 'cent', greatest(v_imp - v_nueva - v_exist - v_fue, 0), 'factura', coalesce(v_num, v_r.dfactura),
        'porque', 'QBO dijo qué factura paga.');
      if (v_x->>'cent')::bigint > 0 then v_exist := v_exist + (v_x->>'cent')::bigint; v_partes := v_partes || jsonb_build_array(v_x); end if;
    elsif v_r.tipo = 'tarjeta' and v_r.etapa = 'factura_final' and v_r.decision is null then
      v_x := v_tpv->v_r.clave;
      v_resto := greatest(v_imp - v_nueva - v_exist - v_fue, 0);
      v_exist := v_exist + v_resto;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', v_x->>'num',
        'porque', case when v_x->>'por' = 'cliente' then 'El CRM la da por facturada: la de Cegid de su cliente y su importe.'
                       when v_x->>'por' = 'importe' then 'El CRM la da por facturada: la única de Cegid de ese importe y ese día.'
                       when v_x->>'posibles' is not null then 'El CRM la da por facturada; falta saber cuál es. Puede ser: ' || (v_x->>'posibles') || '.'
                       else 'El CRM la da por facturada; su número no está en lo leído de Cegid.' end));
    elsif v_r.tipo = 'banco' and v_r.decision is null and cardinality(v_r.claves) > 2 and v_cli is not null then
      -- Sus recibos de meses que ya tienen factura en Cegid (regla 1 de la respuesta 7): pagan esa factura.
      v_todos := true; v_n_rec := 0;
      -- Si nada suyo está mandado y su cliente tiene en Cegid una factura de lo que pagó entero, del mes de un recibo o
      -- del del cobro: paga esa (lo que pagó y la factura dicen lo mismo, recargo incluido).
      v_num := null;
      if v_nueva = 0 then
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_imp
           and date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date in (
             select date_trunc('month', coalesce(g.fecha, v_r.fecha))::date from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
              where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave
             union select date_trunc('month', v_r.fecha)::date)
         order by f.fecha_cegid desc limit 1;
      end if;
      if v_num is not null then
        v_exist := v_imp;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_imp, 'factura', v_num,
          'porque', 'Sus recibos ya están facturados en Cegid, en esta factura de lo mismo que pagó.'));
      end if;
      for v_rec in
        select r.gc_id, round(r.importe * 100)::bigint cent, date_trunc('month', coalesce(g.fecha, v_r.fecha))::date mes_r,
               exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = r.gc_id) mandado
          from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
         where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave order by g.fecha, r.gc_id
      loop
        exit when v_exist = v_imp;
        v_n_rec := v_n_rec + 1;
        if v_rec.mandado then v_todos := false; continue; end if;
        -- La de su cliente en el mes del recibo: la que da lo que pagó, si la hay; si no, la de ese mes.
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_rec.mes_r
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') < (v_rec.mes_r + interval '1 month')::date
         order by (round(f.total * 100) = v_imp) desc, (round(f.total * 100) = v_rec.cent) desc, f.fecha_cegid desc limit 1;
        if v_num is null then v_todos := false; continue; end if;
        v_exist := v_exist + v_rec.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_rec.cent, 'factura', v_num,
          'porque', format('Su recibo de %s ya está facturado en Cegid.', public._conta_gestoria_mes(v_rec.mes_r))));
      end loop;
      -- Sin nada mandado y con todos sus recibos facturados, el recargo va con ellos: paga la factura que ya existe.
      if v_todos and v_n_rec > 0 and v_nueva = 0 and v_imp - v_exist > 0 then
        v_partes := jsonb_set(v_partes, array[(jsonb_array_length(v_partes) - 1)::text, 'cent'], to_jsonb(((v_partes->-1->>'cent')::bigint + v_imp - v_exist)));
        v_exist := v_imp;
      end if;
    end if;

    -- 3 · Lo que queda: falta saber de quién es o qué paga. Con lo que dice Pendientes, si está.
    v_resto := v_imp - v_nueva - v_exist - v_fue;
    if v_resto > 0 then
      select p.motivo into v_motivo from public.conta_factura_pendiente p
       where p.company_id = p_company and p.deshecho_at is null and p.resuelto_at is null
         and (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave or (v_r.party is not null and p.clave like 'ficha:%' and p.clave like '%' || v_r.party::text))
       order by (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave) desc limit 1;
      -- Un pago del banco o con tarjeta: si su cliente tiene una sola factura de Cegid de ese importe, este mes o el de
      -- antes, que nadie paga ya por decisión de QBO, se propone (no se da por hecha: la confirma QBO). Un recibo de
      -- GoCardless es la cuota de este mes, no paga la de antes: no se propone.
      v_prop := null;
      if v_cli is not null and v_r.tipo <> 'gc' then
        select min(f.ejercicio || '/' || f.serie || '/' || f.codigo) into v_prop from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_resto
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_mesant and to_date(f.fecha_cegid::text, 'YYYYMMDD') < v_fin
           and f.serie || '/' || f.codigo not in (select d.factura from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null)
        having count(*) = 1;
      end if;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'pendiente', 'cent', v_resto, 'factura', null, 'propuesta', v_prop,
        'porque', coalesce(v_motivo, case when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
                                          when v_r.decision = 'facturar' then 'QBO dijo que se factura y aún no está en la factura del mes.'
                                          else 'Falta saber de quién es o qué paga.' end)));
    end if;

    v_cobrado := v_cobrado + v_imp - v_fue;
    v_t_nueva := v_t_nueva + v_nueva; v_t_exist := v_t_exist + v_exist; v_t_pend := v_t_pend + greatest(v_resto, 0);
    v_t_dif := v_t_dif + least(v_resto, 0);
    v_nombre := (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = v_cli limit 1);
    v_cobros := v_cobros || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'cliente', v_cli, 'nombre', v_nombre,
      'importe_cent', v_imp - v_fue, 'nueva_cent', v_nueva, 'existente_cent', v_exist, 'pendiente_cent', greatest(v_resto, 0), 'diferencia_cent', least(v_resto, 0),
      'donde', case when least(v_resto, 0) < 0 then 'no_cuadra'
                    when (v_nueva > 0)::int + (v_exist > 0)::int + (v_resto > 0)::int > 1 then 'varias'
                    when v_nueva > 0 then 'nueva' when v_exist > 0 then 'existente' when v_resto > 0 then 'pendiente' else 'fuera' end,
      'de_antes', v_r.mes_origen, 'partes', v_partes));
  end loop;

  -- Las facturas del mes: las de Sumied (emitidas o por emitir) y las de Cegid de ese mes.
  with emitidas as (
    select ci.number_text numero, ci.issue_date fecha, e.cliente, round(ci.total * 100)::bigint total_cent, 'sumied'::text origen,
           case when e.prueba then 'prueba' else 'emitida' end estado, e.serie
      from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
     where e.company_id = p_company and e.mes = v_m
  ), por_emitir as (
    select null::text numero, null::date fecha, i.cliente, sum(round(i.total * 100))::bigint total_cent, 'sumied'::text origen, 'por_emitir'::text estado, i.serie
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada') and i.numero_factura is null
       and not exists (select 1 from public.conta_gc_cobro_factura gf where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id)
       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)
       and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                         and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
     group by i.serie, i.cliente
  ), cegid as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.cliente, round(coalesce(f.total, 0) * 100)::bigint total_cent,
           'cegid'::text origen, 'emitida'::text estado, f.serie
      from public.conta_cegid_factura f
     where f.company_id = p_company and f.fecha_cegid >= to_char(p_mes, 'YYYYMMDD')::bigint and f.fecha_cegid < to_char(v_fin, 'YYYYMMDD')::bigint
  ), todas as (select * from emitidas union all select * from por_emitir union all select * from cegid)
  select coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'fecha', t.fecha, 'cliente', t.cliente,
           'nombre', (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = t.cliente limit 1),
           'total_cent', t.total_cent, 'origen', t.origen, 'estado', t.estado, 'serie', t.serie)
           order by t.origen desc, t.estado <> 'por_emitir', t.fecha nulls last, t.numero, t.cliente), '[]'::jsonb), coalesce(sum(t.total_cent), 0)
    into v_facturas, v_total_f from todas t;

  return jsonb_build_object(
    'mes', v_m,
    'facturas', v_facturas, 'total_facturas', v_total_f, 'total_cobros', v_cobrado,
    'cobrado_cent', v_cobrado, 'con_factura_nueva_cent', v_t_nueva, 'con_factura_existente_cent', v_t_exist, 'pendiente_cent', v_t_pend,
    'diferencia_cent', v_cobrado - v_t_nueva - v_t_exist - v_t_pend, 'cuadra', v_cobrado = v_t_nueva + v_t_exist + v_t_pend,
    'cobros', v_cobros, 'fuera', v_fuera,
    'leido_at', now(),
    'frase', format('Cobrado %s € · con factura %s € · pendiente de aplicar %s € · diferencia %s €', public._conta_qbo_eur(v_cobrado),
      public._conta_qbo_eur(v_t_nueva + v_t_exist), public._conta_qbo_eur(v_t_pend), public._conta_qbo_eur(v_cobrado - v_t_nueva - v_t_exist - v_t_pend)));
end $$;

comment on function public.conta_qbo_relacion_del_mes(uuid, date) is
  'R23f · La relación de cobros y facturas de un mes (acuerdo con el X36): cada cobro, en su factura nueva, en la factura que ya existía que paga o pendiente de aplicar; lo que no es un cobro, fuera. Las facturas del mes (Sumied y Cegid) con número, fecha, cliente y total. R23k: cada cobro cuenta también sus partes repartidas a otro cliente («<clave>:reparto»). Solo lee.';
