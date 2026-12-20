-- supabase/migrations/20261220T0900_w3k7pe_te1_trabajo_extra.sql
--
-- cambia: public._conta_cargo_extra_fusionar() · prueba: supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
-- cambia: public._conta_cargo_extra_tras_borrar() · prueba: supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
-- cambia: public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text) · prueba: supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
-- cambia: public.conta_cargo_extra · prueba: supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261220_w3k7pe_te1_trabajo_extra_prueba.sql
--
-- TE1 · Base de los «trabajos extra» (cobros sueltos fuera de la cuota). Diseño aprobado por Julio el 20/12 (spec: TE_especificacion.md).
-- Una pieza: crece conta_cargo_extra (C7b3). Un trabajo extra = 1 a 6 cargos (plazos), uno por mes consecutivo, todos con el mismo trabajo_id.
--
--   · AÑADE columnas a conta_cargo_extra (servicio, trabajo, plazo/plazos, forma, medio, quién lo pidió, visto bueno, aviso, pausa).
--     Las filas que ya hubiera (0 en producción) toman 'cuota', 1 plazo, 'domiciliacion' y 'no_hace_falta': se comportan igual.
--   · AÑADE conta_gestoria_ajustes.umbral_visto_bueno_cent (por empresa, 30000 = 300 € por defecto) y conta_cobro_cliente.medio_extra
--     (el medio preferido del cliente para extras; null = domiciliación si tiene mandato, si no, enlace).
--   · AÑADE conta_trabajo_extra_anadir / _aprobar / _anular / _reanudar, conta_trabajo_extra_medios y los dos ajustes.
--   · CAMBIA en caliente el disparador de la nota (_conta_cargo_extra_fusionar y su gemelo del borrado): solo mete en la nota los
--     cargos NO pendientes de visto bueno, NO pausados y por domiciliación. Con las columnas nuevas por defecto el resultado es idéntico.
--   · CAMBIA conta_cargo_extra_anadir (misma firma, regla 2): llama a la nueva con forma 'cuota' y devuelve la misma forma de respuesta.
--
-- El visto bueno solo RIGE en empresas con alguna persona en conta_cobro_aprobador (permiso de CUO2): sin aprobadores todo entra directo
-- como hasta ahora. «Otro trabajo» (sin servicio) o un TOTAL con IVA por encima del umbral piden visto bueno.
-- El medio «enlace» y la forma «aparte» se guardan en el modelo pero se NIEGAN al apuntar hasta TE3 (que construye la nota propia y el cobro).
-- No cobra nada, no avisa a nadie y no cambia ninguna fila existente. Vuelta atrás: supabase/vuelta-atras/20261220T0900_w3k7pe_te1_trabajo_extra.down.sql

-- ── 1 · Columnas ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_cargo_extra
  add column if not exists servicio_id        uuid references public.conta_servicio(id),
  add column if not exists trabajo_id         uuid,
  add column if not exists plazo              smallint not null default 1,
  add column if not exists plazos             smallint not null default 1,
  add column if not exists forma              text not null default 'cuota',
  add column if not exists medio              text not null default 'domiciliacion',
  add column if not exists pedido_por         text,
  add column if not exists estado_aprobacion  text not null default 'no_hace_falta',
  add column if not exists aprobado_por       uuid,
  add column if not exists aprobado_por_name  text,
  add column if not exists aprobado_at        timestamptz,
  add column if not exists aviso_enviado_at   timestamptz,
  add column if not exists pausado_at         timestamptz,
  add column if not exists pausado_motivo     text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'conta_cargo_extra_te1_ck') then
    alter table public.conta_cargo_extra add constraint conta_cargo_extra_te1_ck check (
      forma in ('cuota', 'plazos', 'aparte') and medio in ('domiciliacion', 'enlace')
      and estado_aprobacion in ('no_hace_falta', 'pendiente', 'aprobado', 'rechazado')
      and plazos between 1 and 6 and plazo between 1 and plazos);
  end if;
end $$;
create index if not exists conta_cargo_extra_trabajo on public.conta_cargo_extra (trabajo_id) where trabajo_id is not null;
comment on column public.conta_cargo_extra.trabajo_id is 'TE1 · Agrupa los plazos de un mismo trabajo extra (null en los cargos de antes: un cargo suelto).';
comment on column public.conta_cargo_extra.estado_aprobacion is 'TE1 · pendiente = espera el visto bueno de un aprobador de conta_cobro_aprobador; mientras tanto el disparador de la nota lo ignora.';
comment on column public.conta_cargo_extra.pausado_at is 'TE1 · Un plazo anterior del mismo trabajo se devolvió: este no entra en la nota hasta que una persona reanude el trabajo.';

alter table public.conta_gestoria_ajustes add column if not exists umbral_visto_bueno_cent integer not null default 30000 check (umbral_visto_bueno_cent > 0);
comment on column public.conta_gestoria_ajustes.umbral_visto_bueno_cent is 'TE1 · Un trabajo extra cuyo total con IVA supera esto pide visto bueno de un aprobador (solo si la empresa tiene aprobadores). 30000 = 300 €.';
alter table public.conta_cobro_cliente add column if not exists medio_extra text check (medio_extra is null or medio_extra in ('domiciliacion', 'enlace'));
comment on column public.conta_cobro_cliente.medio_extra is 'TE1 · Medio preferido del cliente para sus trabajos extra. Null: domiciliación si tiene mandato vivo; si no, enlace de pago.';

-- Respaldo de lo que se cambia en caliente (la vuelta atrás lo deja byte a byte como estaba).
select public._respaldar_funcion('public._conta_cargo_extra_fusionar()', '20261220T0900_w3k7pe_te1_trabajo_extra');
select public._respaldar_funcion('public._conta_cargo_extra_tras_borrar()', '20261220T0900_w3k7pe_te1_trabajo_extra');
select public._respaldar_funcion('public.conta_cargo_extra_anadir(uuid,uuid,text,integer,numeric,boolean,text)', '20261220T0900_w3k7pe_te1_trabajo_extra');

-- ── 2 · El disparador de la nota: solo entran los cargos listos ───────────────────────────────────────────────
create or replace function public._conta_cargo_extra_fusionar()
returns trigger language plpgsql set search_path = public as $$
declare
  v_reg jsonb; v_quitado int; v_n_reg int; v_x record; v_suma int := 0; v_nuevas jsonb := '[]'::jsonb; v_flin jsonb; v_hay boolean := false;
  v_base int := 0; v_iva int := 0; v_ret int := 0; v_total int; v_cobrar int;
begin
  -- Una nota emitida (o ya enviada) no se toca: sus líneas son las que son.
  if new.numero is not null or new.estado <> 'preparado' then return new; end if;
  select coalesce(jsonb_agg(l order by o) filter (where not (l ? 'extraId')), '[]'::jsonb),
         coalesce(sum((l->>'importeCent')::int) filter (where l ? 'extraId'), 0),
         count(*) filter (where not (l ? 'extraId'))
    into v_reg, v_quitado, v_n_reg
    from jsonb_array_elements(coalesce(new.lineas, '[]'::jsonb)) with ordinality t(l, o);
  for v_x in select * from public.conta_cargo_extra e
              where e.company_id = new.company_id and e.party_id = new.party_id and e.mes = new.mes and e.anulado_at is null
                and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null and e.medio = 'domiciliacion'
              order by e.creado_at, e.id
  loop
    v_hay := true;
    v_suma := v_suma + v_x.total_cent;
    v_nuevas := v_nuevas || jsonb_build_array(jsonb_build_object(
      'texto', v_x.concepto,
      'cuenta', format('Cargo extra · base %s € + %s %% de IVA%s', to_char(v_x.base_cent / 100.0, 'FM999999990.00'), trim(trailing '.' from trim(trailing '0' from v_x.iva_pct::text)),
                       case when v_x.retencion_cent > 0 then format(' − %s %% de retención', trim(trailing '.' from trim(trailing '0' from v_x.retencion_pct::text))) else '' end),
      'fiscal', jsonb_build_object('ivaPct', v_x.iva_pct, 'ivaCent', v_x.iva_cent, 'baseCent', v_x.base_cent, 'retencionPct', v_x.retencion_pct, 'retencionCent', v_x.retencion_cent),
      'servicioId', null, 'importeCent', v_x.total_cent, 'trabajadores', null, 'extraId', v_x.id));
  end loop;
  -- Nada que quitar ni que poner: la fila sigue como venía (el camino de siempre no cambia).
  if not v_hay and v_quitado = 0 then return new; end if;

  new.lineas := v_reg || v_nuevas;
  if v_hay then
    -- «Aprobar los iguales» solo aprueba notas sin nada que mirar: un cargo extra se mira y se aprueba a ojo.
    new.pide_clic := coalesce(new.pide_clic, 'Lleva un cargo extra: míralo antes de aprobar.');
    -- Si alguna línea normal no trae su desglose, la nota no se mezcla con el cargo: queda parada hasta preparar de nuevo.
    if exists (select 1 from jsonb_array_elements(v_reg) l where not (l ? 'fiscal')) and not ('Cargo extra con líneas sin desglose' = any (new.parado)) then
      new.parado := array_append(new.parado, 'Cargo extra con líneas sin desglose');
    end if;
  elsif new.pide_clic = 'Lleva un cargo extra: míralo antes de aprobar.' then
    new.pide_clic := null;
  end if;
  new.total_cent := greatest(new.total_cent - v_quitado + v_suma, 0);
  if new.cobrar_cent is not null then v_cobrar := new.cobrar_cent - v_quitado + v_suma;
  elsif v_n_reg = 0 and v_suma > 0 then v_cobrar := v_suma; end if;
  new.cobrar_cent := case when v_cobrar > 0 then v_cobrar end;

  -- La factura que saldrá al cobrar: las líneas de la nota con su desglose (la lee conta-cobro con facturaDelRecibo).
  if new.factura is null and v_n_reg > 0 then
    null; -- una nota parada sin factura calculada: se calcula al prepararla; los extras entran con las líneas.
  else
    select coalesce(jsonb_agg(l order by o) filter (where not (l ? 'extraId')), '[]'::jsonb)
      into v_flin from jsonb_array_elements(coalesce(new.factura->'lineas', '[]'::jsonb)) with ordinality t(l, o);
    v_flin := v_flin || coalesce((select jsonb_agg(jsonb_build_object(
        'ivaPct', (x->'fiscal'->>'ivaPct')::numeric, 'ivaCent', (x->'fiscal'->>'ivaCent')::int, 'baseCent', (x->'fiscal'->>'baseCent')::int,
        'cantidad', 1, 'concepto', x->>'texto', 'precioCent', (x->'fiscal'->>'baseCent')::int,
        'retencionPct', (x->'fiscal'->>'retencionPct')::numeric, 'retencionCent', (x->'fiscal'->>'retencionCent')::int,
        'trabajadores', null, 'trabajadoresEn', null, 'extraId', x->>'extraId') order by o)
      from jsonb_array_elements(v_nuevas) with ordinality t2(x, o)), '[]'::jsonb);
    select coalesce(sum((l->>'baseCent')::int), 0), coalesce(sum((l->>'ivaCent')::int), 0), coalesce(sum(coalesce((l->>'retencionCent')::int, 0)), 0)
      into v_base, v_iva, v_ret from jsonb_array_elements(v_flin) l;
    v_total := v_base + v_iva - v_ret;
    if jsonb_array_length(v_flin) = 0 then new.factura := null;
    else
      new.factura := coalesce(new.factura, jsonb_build_object('hoja', '[]'::jsonb, 'cuotaAjustada', null))
        || jsonb_build_object('lineas', v_flin, 'baseCent', v_base, 'ivaCent', v_iva, 'retencionCent', v_ret, 'totalCent', v_total);
    end if;
  end if;
  return new;
end $$;
revoke all on function public._conta_cargo_extra_fusionar() from public, anon, authenticated;

create or replace function public._conta_cargo_extra_tras_borrar()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.numero is null and old.estado = 'preparado'
     and exists (select 1 from public.party p where p.id = old.party_id)
     and exists (select 1 from public.conta_cargo_extra e where e.company_id = old.company_id and e.party_id = old.party_id and e.mes = old.mes and e.anulado_at is null
                   and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null and e.medio = 'domiciliacion') then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent)
    values (old.account_id, old.company_id, old.party_id, old.mes, old.clave, '[]'::jsonb, 0)
    on conflict (clave) do nothing;
  end if;
  return null;
end $$;
revoke all on function public._conta_cargo_extra_tras_borrar() from public, anon, authenticated;

-- ── 3 · Poner el cargo en la nota de su mes (ayuda interna) ──────────────────────────────────────────────────────
-- Crea la nota vacía del mes si no existe, o le toca las líneas para que el disparador meta el cargo. Una nota emitida no cambia.
create or replace function public._conta_cargo_extra_tocar_nota(p_company uuid, p_party uuid, p_mes text, p_extra uuid, p_concepto text, p_base_cent integer, p_total_cent integer, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nota uuid; v_dec text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  select id, decision into v_nota, v_dec from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes
     and numero is null and estado = 'preparado' for update;
  if v_nota is null and exists (select 1 from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes) then
    raise exception 'La nota de % ya está emitida o enviada: no cambia. Elige otro mes.', p_mes using errcode = '22023';
  end if;
  if v_dec = 'este_mes_no' then
    raise exception 'La nota de % está marcada «este mes no»: reactívala en Revisar el cobro antes de añadirle un cargo.', p_mes using errcode = '22023';
  end if;
  if v_nota is null then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent)
    values (v_cuenta, p_company, p_party, p_mes, 'recibo:' || p_company || ':' || p_party || ':' || p_mes, '[]'::jsonb, 0) returning id into v_nota;
  else
    update public.conta_recibo set lineas = lineas, decision = 'pendiente', updated_at = now() where id = v_nota and numero is null and estado = 'preparado';
  end if;
  perform public._conta_cobro_evento(v_nota, 'cargo_extra',
    format('Cargo extra «%s» añadido a la nota de %s (base %s, total %s).', p_concepto, p_mes, public._conta_gestoria_euros(p_base_cent / 100.0), public._conta_gestoria_euros(p_total_cent / 100.0)),
    jsonb_build_object('extra', p_extra, 'mes', p_mes, 'base_cent', p_base_cent, 'total_cent', p_total_cent), p_quien);
  return v_nota;
end $$;
revoke all on function public._conta_cargo_extra_tocar_nota(uuid, uuid, text, uuid, text, integer, integer, text) from public, anon, authenticated;

-- ── 4 · Apuntar un trabajo extra ──────────────────────────────────────────────────────────────────────────────────
-- p_forma: 'cuota' (1 plazo, con la cuota del mes) o 'plazos' (2 a 6, uno por mes). 'aparte' llega con TE3.
-- p_primer_mes: null = el primer mes (desde el actual) cuya nota aún no está emitida. Los plazos siguientes, un mes cada uno.
-- Reparto al céntimo: base/N sin decimales y el último plazo se lleva el resto (583,00/3 = 194,33 + 194,33 + 194,34). IVA y retención, por plazo.
create or replace function public.conta_trabajo_extra_anadir(p_company uuid, p_party uuid, p_servicio uuid, p_concepto text, p_base_cent integer,
  p_forma text default 'cuota', p_plazos integer default 1, p_primer_mes text default null, p_pedido_por text default null,
  p_medio text default 'domiciliacion', p_iva_pct numeric default null, p_con_retencion boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes0 text; v_mes text; v_i int := 0; v_r public.conta_recibo;
  v_iva_pct numeric; v_ret_pct numeric := 0; v_con_iva boolean; v_ent text; v_gc text; v_umbral int; v_trabajo uuid := gen_random_uuid(); v_estado text := 'no_hace_falta';
  v_concepto text := btrim(coalesce(p_concepto, '')); v_n int; v_base int; v_resto int; v_b int; v_iva int; v_ret int; v_tot int; v_id uuid; v_nota uuid;
  v_total_iva int; v_plazos jsonb := '[]'::jsonb; v_meses text[] := '{}'; v_frase text; v_pedido text := nullif(btrim(coalesce(p_pedido_por, '')), '');
begin
  select account_id, entity_kind into v_cuenta, v_ent from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado apunta un trabajo extra a un cliente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = v_cuenta) then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if v_concepto = '' then raise exception 'Falta el concepto del trabajo.' using errcode = '22023'; end if;
  if length(v_concepto) > 200 then raise exception 'El concepto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if p_base_cent is null or p_base_cent <= 0 or p_base_cent > 100000000 then raise exception 'La base del trabajo tiene que ser mayor que cero.' using errcode = '22023'; end if;
  if p_servicio is not null and not exists (select 1 from public.conta_servicio where id = p_servicio and company_id = p_company and activo) then
    raise exception 'Ese servicio no está en el catálogo de la empresa.' using errcode = 'P0002';
  end if;
  if coalesce(p_forma, '') = 'aparte' then raise exception 'El cobro «ahora, aparte» llega en una próxima versión (TE3).' using errcode = '22023'; end if;
  if p_forma is null or p_forma not in ('cuota', 'plazos') then raise exception 'La forma de cobro tiene que ser «con la cuota» o «en plazos».' using errcode = '22023'; end if;
  v_n := case when p_forma = 'cuota' then 1 else coalesce(p_plazos, 0) end;
  if p_forma = 'cuota' and coalesce(p_plazos, 1) <> 1 then raise exception '«Con la cuota» es un solo plazo.' using errcode = '22023'; end if;
  if p_forma = 'plazos' and (v_n < 2 or v_n > 6) then raise exception 'En plazos: de 2 a 6.' using errcode = '22023'; end if;
  if p_medio is distinct from 'domiciliacion' then
    if p_medio = 'enlace' then raise exception 'El cobro por enlace de pago (tarjeta o Bizum) llega en una próxima versión (TE3).' using errcode = '22023'; end if;
    raise exception 'El medio de pago tiene que ser domiciliación o enlace.' using errcode = '22023';
  end if;

  select coalesce(precios_con_iva, true), coalesce(iva_pct, 21), coalesce(umbral_visto_bueno_cent, 30000) into v_con_iva, v_iva_pct, v_umbral
    from public.conta_gestoria_ajustes where company_id = p_company;
  if not found then v_con_iva := true; v_iva_pct := 21; v_umbral := 30000; end if;
  if v_con_iva then
    raise exception 'Esta empresa cobra con el IVA incluido en la tarifa: el cargo extra solo se admite, de momento, en empresas con tarifas en base (sin IVA).' using errcode = '22023';
  end if;
  if p_iva_pct is not null and p_iva_pct <> v_iva_pct then
    raise exception 'El cargo extra lleva el IVA de la empresa (% %%): la factura de la nota sale con él.', v_iva_pct using errcode = '22023';
  end if;

  -- Contra el mandato que ya tiene (domiciliación): sin mandato vivo no hay a qué cargar y no se crea ninguno.
  select m.gc_id into v_gc from public.conta_cobro_cliente cc
    join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
   order by m.creado desc nulls last limit 1;
  if v_gc is null then raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. Se le da de alta el mandato antes.' using errcode = '22023'; end if;

  if p_con_retencion and v_ent = 'self_employed' then
    select coalesce(max(w.rate), 0) into v_ret_pct from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.account_id = v_cuenta and f.party_id = p_party and w.code in ('profesional', 'profesional_inicio');
  end if;

  -- Los meses: el pedido o el primero libre desde el actual, y uno más por plazo. Ninguno con nota emitida.
  if p_primer_mes is not null then
    if p_primer_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
    if p_primer_mes < to_char(v_hoy, 'YYYY-MM') then raise exception 'No se añaden cargos a un mes que ya pasó.' using errcode = '22023'; end if;
    v_mes0 := p_primer_mes;
  else
    v_mes0 := to_char(v_hoy, 'YYYY-MM');
    while v_i < 24 loop
      select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes0;
      exit when v_r.id is null or (v_r.numero is null and v_r.estado = 'preparado');
      v_mes0 := to_char((to_date(v_mes0, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); v_i := v_i + 1;
    end loop;
    if v_i >= 24 then raise exception 'No se ha encontrado un mes sin nota emitida.' using errcode = '22023'; end if;
  end if;
  for v_i in 0 .. v_n - 1 loop
    v_mes := to_char((to_date(v_mes0, 'YYYY-MM') + make_interval(months => v_i))::date, 'YYYY-MM');
    select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes;
    if v_r.id is not null and (v_r.numero is not null or v_r.estado <> 'preparado') then
      raise exception 'La nota de % ya está emitida o enviada: no cambia. Elige otro mes de partida.', v_mes using errcode = '22023';
    end if;
    v_meses := v_meses || v_mes;
  end loop;

  -- ¿Pide visto bueno? Solo donde hay aprobadores: «otro trabajo» (sin servicio) o un total con IVA por encima del umbral.
  v_total_iva := p_base_cent + round(p_base_cent * v_iva_pct / 100.0)::int;
  if exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company) and (p_servicio is null or v_total_iva > v_umbral) then
    v_estado := 'pendiente';
  end if;

  v_base := p_base_cent / v_n; v_resto := p_base_cent - v_base * v_n;
  for v_i in 1 .. v_n loop
    v_b := v_base + case when v_i = v_n then v_resto else 0 end;
    v_iva := round(v_b * v_iva_pct / 100.0)::int; v_ret := round(v_b * v_ret_pct / 100.0)::int; v_tot := v_b + v_iva - v_ret;
    if v_tot <= 0 then raise exception 'El plazo % no puede quedar en cero o menos.', v_i using errcode = '22023'; end if;
    insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, creado_por_name,
                                          servicio_id, trabajo_id, plazo, plazos, forma, medio, pedido_por, estado_aprobacion)
    values (v_cuenta, p_company, p_party, v_meses[v_i], case when v_n > 1 then left(v_concepto, 186) || format(' (plazo %s/%s)', v_i, v_n) else v_concepto end,
            v_b, v_iva_pct, v_iva, v_ret_pct, v_ret, v_tot, v_quien, p_servicio, v_trabajo, v_i, v_n, p_forma, 'domiciliacion', v_pedido, v_estado)
    returning id into v_id;
    v_nota := null;
    if v_estado = 'no_hace_falta' then
      v_nota := public._conta_cargo_extra_tocar_nota(p_company, p_party, v_meses[v_i], v_id, v_concepto, v_b, v_tot, v_quien);
    end if;
    v_plazos := v_plazos || jsonb_build_array(jsonb_build_object('id', v_id, 'plazo', v_i, 'mes', v_meses[v_i], 'nota', v_nota,
      'base_cent', v_b, 'iva_cent', v_iva, 'retencion_cent', v_ret, 'total_cent', v_tot));
  end loop;
  select sum((x->>'total_cent')::int) into v_tot from jsonb_array_elements(v_plazos) x;
  v_frase := case when v_estado = 'pendiente'
      then format('Espera el visto bueno de un autorizado (%s): %s en %s.', case when p_servicio is null then 'es otro trabajo' else 'más de ' || public._conta_gestoria_euros(v_umbral / 100.0) end,
                  public._conta_gestoria_euros(v_total_iva / 100.0) || ' con IVA', case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
      else format('Apuntado: %s en %s (%s).', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, array_to_string(v_meses, ', ')) end;
  return jsonb_build_object('trabajo_id', v_trabajo, 'estado_aprobacion', v_estado, 'total_trabajo_cent', v_tot, 'plazos', v_plazos, 'frase', v_frase);
end $$;
revoke all on function public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean) from public, anon;
grant execute on function public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean) to authenticated;

-- La función de C7b3 se queda con su firma (regla 2) y su forma de respuesta: ahora es un trabajo de un solo plazo con la cuota.
create or replace function public.conta_cargo_extra_anadir(p_company uuid, p_party uuid, p_concepto text, p_base_cent integer,
  p_iva_pct numeric default null, p_con_retencion boolean default true, p_mes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; p jsonb;
begin
  r := public.conta_trabajo_extra_anadir(p_company, p_party, null, p_concepto, p_base_cent, 'cuota', 1, p_mes, null, 'domiciliacion', p_iva_pct, p_con_retencion);
  p := r->'plazos'->0;
  return jsonb_build_object('id', p->'id', 'mes', p->'mes', 'nota', p->'nota', 'total_cent', p->'total_cent', 'base_cent', p->'base_cent', 'iva_cent', p->'iva_cent',
    'retencion_cent', p->'retencion_cent', 'trabajo_id', r->'trabajo_id', 'estado_aprobacion', r->'estado_aprobacion',
    'frase', case when r->>'estado_aprobacion' = 'pendiente' then r->>'frase'
                  else format('Cargo añadido a la nota de %s: %s. Hay que aprobarla en «Revisar el cobro» para que salga.', p->>'mes', public._conta_gestoria_euros((p->>'total_cent')::int / 100.0)) end);
end $$;

-- ── 5 · Visto bueno, anular, reanudar ────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_trabajo_extra_aprobar(p_trabajo uuid, p_si boolean, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_company uuid; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0; v_tot int := 0; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select company_id, account_id into v_company, v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_company is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador(v_company) then
    raise exception 'Solo una persona con el permiso «Aprobar cuotas» da el visto bueno a un trabajo extra.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null) then
    raise exception 'Ese trabajo no espera visto bueno (ya está decidido o quitado).' using errcode = '22023';
  end if;
  if p_si is null then raise exception 'Falta decir si se aprueba o se rechaza.' using errcode = '22023'; end if;
  if not p_si and v_motivo is null then raise exception 'Para rechazar, di el motivo.' using errcode = '22023'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null order by plazo for update loop
    v_n := v_n + 1; v_tot := v_tot + v_x.total_cent;
    if p_si and v_x.pausado_at is null and v_x.mes < to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') then
      raise exception 'El mes % ya pasó: no se puede aprobar este trabajo. Recházalo y vuelve a apuntarlo con otro mes de partida.', v_x.mes using errcode = '22023';
    end if;
    if p_si then
      update public.conta_cargo_extra set estado_aprobacion = 'aprobado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now() where id = v_x.id;
      if v_x.pausado_at is null then
        perform public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_x.mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
      end if;
    else
      update public.conta_cargo_extra set estado_aprobacion = 'rechazado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now(),
             anulado_at = now(), anulado_motivo = 'Rechazado: ' || v_motivo where id = v_x.id;
    end if;
  end loop;
  if v_n = 0 then raise exception 'Ese trabajo ya lo ha decidido otra persona.' using errcode = '22023'; end if;
  return jsonb_build_object('trabajo_id', p_trabajo, 'aprobado', p_si, 'plazos', v_n, 'total_cent', v_tot,
    'frase', case when p_si then format('Aprobado: %s en %s. Entra en las notas de sus meses.', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
                  else format('Rechazado: %s no se cobrará.', public._conta_gestoria_euros(v_tot / 100.0)) end);
end $$;
revoke all on function public.conta_trabajo_extra_aprobar(uuid, boolean, text) from public, anon;
grant execute on function public.conta_trabajo_extra_aprobar(uuid, boolean, text) to authenticated;

-- Quita los plazos de un trabajo cuya nota aún no está emitida; los que ya están en una nota emitida se quedan y se cuentan.
create or replace function public.conta_trabajo_extra_anular(p_trabajo uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_cuenta uuid; v_q int := 0; v_k int := 0;
begin
  select account_id into v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado quita un trabajo extra.' using errcode = '42501'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and anulado_at is null order by plazo loop
    if v_x.estado_aprobacion = 'pendiente' or v_x.pausado_at is not null then
      -- No están en ninguna nota: se anulan sin tocar la nota de su mes.
      update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = v_x.id; v_q := v_q + 1;
    elsif exists (select 1 from public.conta_recibo r where r.company_id = v_x.company_id and r.party_id = v_x.party_id and r.mes = v_x.mes and (r.numero is not null or r.estado <> 'preparado')) then
      v_k := v_k + 1;
    else
      perform public.conta_cargo_extra_anular(v_x.id, p_motivo); v_q := v_q + 1;
    end if;
  end loop;
  return jsonb_build_object('trabajo_id', p_trabajo, 'quitados', v_q, 'se_quedan', v_k,
    'frase', case when v_k = 0 then format('Trabajo quitado: %s plazo(s).', v_q) else format('Quitados %s plazo(s); %s ya están en una nota emitida y se quedan.', v_q, v_k) end);
end $$;
revoke all on function public.conta_trabajo_extra_anular(uuid, text) from public, anon;
grant execute on function public.conta_trabajo_extra_anular(uuid, text) to authenticated;

-- Un plazo devuelto por el banco (la nota que lo lleva pasa a failed o charged_back) pausa los plazos SIGUIENTES de ese trabajo.
create or replace function public._conta_trabajo_extra_pausar_tras_devolucion()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_x record; v_y record; v_n int := 0; v_emit int := 0;
begin
  if new.gc_estado is not distinct from old.gc_estado or new.gc_estado not in ('failed', 'charged_back') then return new; end if;
  for v_x in select e.trabajo_id, e.plazo, e.company_id, e.party_id from public.conta_cargo_extra e
              where e.company_id = new.company_id and e.party_id = new.party_id and e.mes = new.mes and e.anulado_at is null and e.trabajo_id is not null
                and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null loop
    for v_y in select * from public.conta_cargo_extra e where e.trabajo_id = v_x.trabajo_id and e.plazo > v_x.plazo and e.anulado_at is null and e.pausado_at is null loop
      -- Un plazo cuya nota ya está emitida no se puede frenar aquí: se avisa en el evento y lo decide una persona.
      if exists (select 1 from public.conta_recibo r where r.company_id = v_y.company_id and r.party_id = v_y.party_id and r.mes = v_y.mes and (r.numero is not null or r.estado <> 'preparado')) then
        v_emit := v_emit + 1; continue;
      end if;
      update public.conta_cargo_extra set pausado_at = now(), pausado_motivo = format('El plazo %s del mismo trabajo se devolvió (nota de %s).', v_x.plazo, new.mes) where id = v_y.id;
      -- Su nota, si no está emitida, suelta la línea: se la toca para que el disparador la recalcule.
      update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
       where company_id = v_y.company_id and party_id = v_y.party_id and mes = v_y.mes and numero is null and estado = 'preparado';
      v_n := v_n + 1;
    end loop;
  end loop;
  if v_n > 0 or v_emit > 0 then
    perform public._conta_cobro_evento(new.id, 'trabajo_extra_pausado', format('Se devolvió esta nota: %s plazo(s) siguientes de su trabajo extra quedan en pausa hasta que una persona los reanude.%s', v_n,
        case when v_emit > 0 then format(' Ojo: %s plazo(s) siguientes ya están en una nota emitida y no se pueden pausar; revísalos.', v_emit) else '' end),
      jsonb_build_object('plazos_pausados', v_n, 'plazos_ya_emitidos', v_emit), 'Sumied');
  end if;
  return new;
end $$;
revoke all on function public._conta_trabajo_extra_pausar_tras_devolucion() from public, anon, authenticated;
drop trigger if exists conta_recibo_trabajo_extra_pausa on public.conta_recibo;
create trigger conta_recibo_trabajo_extra_pausa after update of gc_estado on public.conta_recibo
  for each row execute function public._conta_trabajo_extra_pausar_tras_devolucion();

create or replace function public.conta_trabajo_extra_reanudar(p_trabajo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0;
begin
  select account_id into v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado reanuda un trabajo extra.' using errcode = '42501'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and anulado_at is null and pausado_at is not null order by plazo for update loop
    update public.conta_cargo_extra set pausado_at = null, pausado_motivo = null where id = v_x.id;
    if v_x.estado_aprobacion in ('no_hace_falta', 'aprobado') then
      perform public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_x.mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then return jsonb_build_object('trabajo_id', p_trabajo, 'reanudados', 0, 'frase', 'Ese trabajo no tenía plazos en pausa.'); end if;
  return jsonb_build_object('trabajo_id', p_trabajo, 'reanudados', v_n, 'frase', format('Reanudado: %s plazo(s) vuelven a sus notas.', v_n));
end $$;
revoke all on function public.conta_trabajo_extra_reanudar(uuid) from public, anon;
grant execute on function public.conta_trabajo_extra_reanudar(uuid) to authenticated;

-- ── 6 · Qué medios hay para este cliente, el umbral y la preferencia ─────────────────────────────────────────────
-- Domiciliación solo con mandato vivo; enlace solo si la empresa tiene tarjeta o Bizum «lista» en Ajustes › Pagos y TPV (conta_formas_pago).
-- 'ofrecidos' es lo que el formulario puede elegir HOY: hasta TE3 solo la domiciliación (el enlace sale en 'disponibles' con 'llega_en').
create or replace function public.conta_trabajo_extra_medios(p_company uuid, p_party uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_gc text; v_enlace boolean; v_pref text; v_disp jsonb := '[]'::jsonb; v_def text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select m.gc_id into v_gc from public.conta_cobro_cliente cc join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active') limit 1;
  select exists (select 1 from jsonb_array_elements(public.conta_formas_pago(p_company)->'formas') f where f->>'forma' in ('tarjeta', 'bizum') and f->>'estado' = 'lista' and (f->>'encendida')::boolean)
    into v_enlace;
  select medio_extra into v_pref from public.conta_cobro_cliente where company_id = p_company and party_id = p_party;
  if v_gc is not null then v_disp := v_disp || jsonb_build_array(jsonb_build_object('medio', 'domiciliacion', 'ofrecido', true)); end if;
  if v_enlace then v_disp := v_disp || jsonb_build_array(jsonb_build_object('medio', 'enlace', 'ofrecido', false, 'llega_en', 'TE3')); end if;
  v_def := case when v_pref = 'domiciliacion' and v_gc is not null then 'domiciliacion' when v_pref = 'enlace' and v_enlace then 'enlace'
                when v_gc is not null then 'domiciliacion' when v_enlace then 'enlace' end;
  return jsonb_build_object('disponibles', v_disp, 'preferido', v_pref, 'por_defecto', v_def,
    'umbral_visto_bueno_cent', coalesce((select umbral_visto_bueno_cent from public.conta_gestoria_ajustes where company_id = p_company), 30000),
    'hay_aprobadores', exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company));
end $$;
revoke all on function public.conta_trabajo_extra_medios(uuid, uuid) from public, anon;
grant execute on function public.conta_trabajo_extra_medios(uuid, uuid) to authenticated;

create or replace function public.conta_trabajo_extra_medio_preferido(p_company uuid, p_party uuid, p_medio text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado cambia el medio preferido.' using errcode = '42501'; end if;
  if p_medio is not null and p_medio not in ('domiciliacion', 'enlace') then raise exception 'El medio tiene que ser domiciliación o enlace.' using errcode = '22023'; end if;
  update public.conta_cobro_cliente set medio_extra = p_medio where company_id = p_company and party_id = p_party;
  if not found then raise exception 'Este cliente aún no tiene ficha de cobro.' using errcode = 'P0002'; end if;
  return jsonb_build_object('medio_extra', p_medio, 'frase', case when p_medio is null then 'Medio preferido quitado: se usa el que tenga.' else 'Medio preferido para sus trabajos extra: ' || p_medio || '.' end);
end $$;
revoke all on function public.conta_trabajo_extra_medio_preferido(uuid, uuid, text) from public, anon;
grant execute on function public.conta_trabajo_extra_medio_preferido(uuid, uuid, text) to authenticated;

create or replace function public.conta_trabajo_extra_umbral_guardar(p_company uuid, p_cent integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  -- El umbral decide qué pide visto bueno: solo lo cambia quien aprueba; sin aprobadores en la empresa, un administrador.
  if not (public._conta_cuota_es_aprobador(p_company)
          or (public.current_user_is_admin_or_manager_of(v_cuenta) and not exists (select 1 from public.conta_cobro_aprobador where company_id = p_company))) then
    raise exception 'Solo una persona con el permiso «Aprobar cuotas» cambia el umbral del visto bueno.' using errcode = '42501';
  end if;
  if p_cent is null or p_cent <= 0 or p_cent > 100000000 then raise exception 'El umbral tiene que ser mayor que cero.' using errcode = '22023'; end if;
  insert into public.conta_gestoria_ajustes (company_id, account_id, umbral_visto_bueno_cent) values (p_company, v_cuenta, p_cent)
  on conflict (company_id) do update set umbral_visto_bueno_cent = p_cent;
  return jsonb_build_object('umbral_visto_bueno_cent', p_cent, 'frase', format('Visto bueno desde %s con IVA.', public._conta_gestoria_euros(p_cent / 100.0)));
end $$;
revoke all on function public.conta_trabajo_extra_umbral_guardar(uuid, integer) from public, anon;
grant execute on function public.conta_trabajo_extra_umbral_guardar(uuid, integer) to authenticated;
