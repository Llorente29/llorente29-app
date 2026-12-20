-- Vuelta atrás de TE1: quita lo nuevo y deja el disparador y la función de C7b3 como estaban (se vuelven a cargar de su migración).
drop trigger if exists conta_recibo_trabajo_extra_pausa on public.conta_recibo;
drop function if exists public._conta_trabajo_extra_pausar_tras_devolucion();
drop function if exists public.conta_trabajo_extra_umbral_guardar(uuid, integer);
drop function if exists public.conta_trabajo_extra_medio_preferido(uuid, uuid, text);
drop function if exists public.conta_trabajo_extra_medios(uuid, uuid);
drop function if exists public.conta_trabajo_extra_reanudar(uuid);
drop function if exists public.conta_trabajo_extra_anular(uuid, text);
drop function if exists public.conta_trabajo_extra_aprobar(uuid, boolean, text);
-- Con plazos pendientes de visto bueno o en pausa, la vuelta atrás los metería en la nota sin aprobar: se niega hasta que se decidan o se quiten.
do $$ begin
  if exists (select 1 from public.conta_cargo_extra where anulado_at is null and (estado_aprobacion = 'pendiente' or pausado_at is not null or medio <> 'domiciliacion')) then
    raise exception 'TE1 vuelta atrás: quedan trabajos extra pendientes, en pausa o por enlace. Apruébalos, recházalos o quítalos antes.';
  end if;
end $$;
-- La anadir de C7b3 llama a la nueva: se repone la original antes de quitar la nueva.
-- (contenido de 20261217T1500_t5sz4q_c7b3_cargo_extra.sql, sin órdenes de psql)
-- supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
--
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261217_t5sz4q_c7b3_cargo_extra_prueba.sql
--
-- C7b · PR 3 · «Añadir cargo» desde la ficha del cliente (plan «Enero de Anny desde Sumied», C7b, aprobado por Julio el 17/12).
--
-- SOLO AÑADE: una tabla, tres funciones de uso y dos disparadores nuevos sobre conta_recibo que NO tocan nada si el cliente no tiene
-- cargos extra (salen al primer renglón sin cambiar la fila). No cambia ninguna función existente ni ninguna fila.
--
--   · conta_cargo_extra: un cargo extra de un cliente para un mes (concepto, base, IVA, retención de su ficha).
--   · conta_cargo_extra_anadir: lo apunta y lo mete en la nota de ese mes. El mes por defecto es el primero que aún no tiene nota
--     emitida (con número): una nota emitida no cambia de líneas ni de importe (C1). Exige que el cliente tenga ya un mandato de
--     GoCardless vivo: el cargo va CONTRA ESE MANDATO, no se crea ningún mandato.
--   · conta_cargo_extra_anular: lo quita mientras su nota no esté emitida.
--   · El disparador de conta_recibo (antes de insertar o cambiar líneas) mantiene las líneas de los cargos extra dentro de la nota
--     sin emitir: sobreviven a «Preparar el cobro». El recibo sigue el camino de siempre: se aprueba, se emite con número y se manda
--     a GoCardless con los cerrojos de cobro real que ya existen (conta-cobro: entorno real por empresa, mandato vivo, confirmación de
--     persona). Esta tanda no cobra nada ni salta ningún cerrojo.
--
-- Solo empresas con tarifas en base sin IVA (precios_con_iva = false, como Anny): la factura de la nota sale con el desglose por línea.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1500_t5sz4q_c7b3_cargo_extra.down.sql

-- ── 1 · La tabla ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_cargo_extra (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  company_id       uuid not null references public.company(id) on delete cascade,
  party_id         uuid not null references public.party(id),
  mes              text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  concepto         text not null check (btrim(concepto) <> '' and length(concepto) <= 200),
  base_cent        integer not null check (base_cent > 0),
  iva_pct          numeric(5,2) not null check (iva_pct >= 0 and iva_pct <= 100),
  iva_cent         integer not null check (iva_cent >= 0),
  retencion_pct    numeric(5,2) not null default 0 check (retencion_pct >= 0 and retencion_pct <= 100),
  retencion_cent   integer not null default 0 check (retencion_cent >= 0),
  total_cent       integer not null check (total_cent > 0),
  creado_at        timestamptz not null default now(),
  creado_por_name  text,
  anulado_at       timestamptz,
  anulado_motivo   text
);
create index if not exists conta_cargo_extra_cliente on public.conta_cargo_extra (company_id, party_id, mes) where anulado_at is null;
create index if not exists conta_cargo_extra_party on public.conta_cargo_extra (account_id, party_id);
comment on table public.conta_cargo_extra is 'C7b3 · Cargo extra de un cliente para un mes: va como línea en la nota de cargo sin emitir de ese mes (la mantiene el disparador conta_recibo_cargo_extra).';
alter table public.conta_cargo_extra enable row level security;
drop policy if exists conta_cargo_extra_leer on public.conta_cargo_extra;
create policy conta_cargo_extra_leer on public.conta_cargo_extra for select using (public.belongs_to_account(account_id));
revoke insert, update, delete on public.conta_cargo_extra from anon, authenticated;
grant select on public.conta_cargo_extra to authenticated;

-- ── 2 · El disparador: las líneas de los cargos extra dentro de la nota sin emitir ────────────────────────────────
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

drop trigger if exists conta_recibo_cargo_extra on public.conta_recibo;
create trigger conta_recibo_cargo_extra before insert or update of lineas, total_cent, cobrar_cent on public.conta_recibo
  for each row execute function public._conta_cargo_extra_fusionar();

-- «Preparar el cobro» borra las notas sin emitir que ya no calcula: si el cliente tiene cargos extra ese mes, la nota se vuelve a poner.
create or replace function public._conta_cargo_extra_tras_borrar()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.numero is null and old.estado = 'preparado'
     and exists (select 1 from public.party p where p.id = old.party_id)
     and exists (select 1 from public.conta_cargo_extra e where e.company_id = old.company_id and e.party_id = old.party_id and e.mes = old.mes and e.anulado_at is null) then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent)
    values (old.account_id, old.company_id, old.party_id, old.mes, old.clave, '[]'::jsonb, 0)
    on conflict (clave) do nothing;
  end if;
  return null;
end $$;
revoke all on function public._conta_cargo_extra_tras_borrar() from public, anon, authenticated;
drop trigger if exists conta_recibo_cargo_extra_borrado on public.conta_recibo;
create trigger conta_recibo_cargo_extra_borrado after delete on public.conta_recibo
  for each row execute function public._conta_cargo_extra_tras_borrar();

-- ── 3 · Añadir un cargo ───────────────────────────────────────────────────────────────────────────────────────────
-- p_base_cent: la base en céntimos. p_iva_pct: null = el de la empresa. p_con_retencion: la retención de la ficha del cliente (si la tiene).
-- p_mes: null = el primer mes (desde el actual) cuya nota aún no está emitida.
create or replace function public.conta_cargo_extra_anadir(p_company uuid, p_party uuid, p_concepto text, p_base_cent integer,
  p_iva_pct numeric default null, p_con_retencion boolean default true, p_mes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes text; v_i int := 0; v_r public.conta_recibo;
  v_iva_pct numeric; v_iva int; v_ret_pct numeric := 0; v_ret int := 0; v_total int; v_id uuid; v_con_iva boolean; v_gc text; v_ent text; v_nota uuid; v_dec text;
  v_concepto text := btrim(coalesce(p_concepto, ''));
begin
  select account_id, entity_kind into v_cuenta, v_ent from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado añade un cargo a un cliente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = v_cuenta) then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if v_concepto = '' then raise exception 'Falta el concepto del cargo.' using errcode = '22023'; end if;
  if length(v_concepto) > 200 then raise exception 'El concepto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if p_base_cent is null or p_base_cent <= 0 or p_base_cent > 100000000 then raise exception 'La base del cargo tiene que ser mayor que cero.' using errcode = '22023'; end if;

  select coalesce(precios_con_iva, true), coalesce(iva_pct, 21) into v_con_iva, v_iva_pct from public.conta_gestoria_ajustes where company_id = p_company;
  if not found then v_con_iva := true; v_iva_pct := 21; end if;
  if v_con_iva then
    raise exception 'Esta empresa cobra con el IVA incluido en la tarifa: el cargo extra solo se admite, de momento, en empresas con tarifas en base (sin IVA).' using errcode = '22023';
  end if;
  -- El IVA es el de la empresa: la factura de la nota se hace con él (C5). Otro distinto no se admite.
  if p_iva_pct is not null and p_iva_pct <> v_iva_pct then
    raise exception 'El cargo extra lleva el IVA de la empresa (% %%): la factura de la nota sale con él.', v_iva_pct using errcode = '22023';
  end if;

  -- «Contra el mandato que ya tiene»: sin mandato de GoCardless vivo no hay a qué cargar (no se crea ninguno).
  select m.gc_id into v_gc from public.conta_cobro_cliente cc
    join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
   order by m.creado desc nulls last limit 1;
  if v_gc is null then raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. Se le da de alta el mandato antes.' using errcode = '22023'; end if;

  -- La retención de su ficha (la que usa RET1): solo si la empresa retiene por cliente y el cliente tiene la suya.
  if p_con_retencion and v_ent = 'self_employed' then
    select coalesce(max(w.rate), 0) into v_ret_pct from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.account_id = v_cuenta and f.party_id = p_party and w.code in ('profesional', 'profesional_inicio');
  end if;

  -- El mes: el pedido (sin nota emitida) o el primero libre desde el actual.
  if p_mes is not null then
    if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
    if p_mes < to_char(v_hoy, 'YYYY-MM') then raise exception 'No se añaden cargos a un mes que ya pasó.' using errcode = '22023'; end if;
    select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes;
    if v_r.id is not null and (v_r.numero is not null or v_r.estado <> 'preparado') then
      raise exception 'La nota de % ya está emitida o enviada: no cambia. Elige otro mes.', p_mes using errcode = '22023';
    end if;
    v_mes := p_mes;
  else
    v_mes := to_char(v_hoy, 'YYYY-MM');
    while v_i < 24 loop
      select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes;
      exit when v_r.id is null or (v_r.numero is null and v_r.estado = 'preparado');
      v_mes := to_char((to_date(v_mes, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); v_i := v_i + 1;
    end loop;
    if v_i >= 24 then raise exception 'No se ha encontrado un mes sin nota emitida.' using errcode = '22023'; end if;
  end if;

  v_iva := round(p_base_cent * v_iva_pct / 100.0)::int;
  v_ret := round(p_base_cent * v_ret_pct / 100.0)::int;
  v_total := p_base_cent + v_iva - v_ret;
  if v_total <= 0 then raise exception 'El cargo no puede quedar en cero o menos.' using errcode = '22023'; end if;
  v_quien := public.conta_nombre_actor();

  insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, creado_por_name)
  values (v_cuenta, p_company, p_party, v_mes, v_concepto, p_base_cent, v_iva_pct, v_iva, v_ret_pct, v_ret, v_total, v_quien) returning id into v_id;

  -- A la nota de ese mes: si ya existe sin emitir, se le tocan las líneas (el disparador mete el cargo); si no, nace una vacía.
  select id, decision into v_nota, v_dec from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes
     and numero is null and estado = 'preparado' for update;
  if v_nota is null and exists (select 1 from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes) then
    raise exception 'La nota de % se emitió ahora mismo: no cambia. Vuelve a intentarlo.', v_mes using errcode = '40001';
  end if;
  if v_dec = 'este_mes_no' then
    raise exception 'La nota de % está marcada «este mes no»: reactívala en Revisar el cobro antes de añadirle un cargo.', v_mes using errcode = '22023';
  end if;
  if v_nota is null then
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent)
    values (v_cuenta, p_company, p_party, v_mes, 'recibo:' || p_company || ':' || p_party || ':' || v_mes, '[]'::jsonb, 0) returning id into v_nota;
  else
    update public.conta_recibo set lineas = lineas, decision = 'pendiente', updated_at = now() where id = v_nota and numero is null and estado = 'preparado';
  end if;
  perform public._conta_cobro_evento(v_nota, 'cargo_extra',
    format('Cargo extra «%s» añadido a la nota de %s (base %s, total %s).', v_concepto, v_mes, public._conta_gestoria_euros(p_base_cent / 100.0), public._conta_gestoria_euros(v_total / 100.0)),
    jsonb_build_object('extra', v_id, 'mes', v_mes, 'base_cent', p_base_cent, 'total_cent', v_total, 'mandato', v_gc), v_quien);
  return jsonb_build_object('id', v_id, 'mes', v_mes, 'nota', v_nota, 'total_cent', v_total, 'base_cent', p_base_cent, 'iva_cent', v_iva, 'retencion_cent', v_ret,
    'frase', format('Cargo añadido a la nota de %s: %s. Hay que aprobarla en «Revisar el cobro» para que salga.', v_mes, public._conta_gestoria_euros(v_total / 100.0)));
end $$;
revoke all on function public.conta_cargo_extra_anadir(uuid, uuid, text, integer, numeric, boolean, text) from public, anon;
grant execute on function public.conta_cargo_extra_anadir(uuid, uuid, text, integer, numeric, boolean, text) to authenticated;

-- ── 4 · Quitar un cargo ───────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_cargo_extra_anular(p_id uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.conta_cargo_extra; v_nota public.conta_recibo; v_quien text := public.conta_nombre_actor();
begin
  select * into v_e from public.conta_cargo_extra where id = p_id for update;
  if v_e.id is null or not public.belongs_to_account(v_e.account_id) then raise exception 'Ese cargo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_e.account_id) then raise exception 'Solo un administrador o un encargado quita un cargo.' using errcode = '42501'; end if;
  if v_e.anulado_at is not null then return jsonb_build_object('id', v_e.id, 'frase', 'Ese cargo ya estaba quitado.'); end if;
  select * into v_nota from public.conta_recibo where company_id = v_e.company_id and party_id = v_e.party_id and mes = v_e.mes for update;
  if v_nota.id is not null and (v_nota.numero is not null or v_nota.estado <> 'preparado') then
    raise exception 'La nota % ya está emitida: no cambia. Si no se ha cargado, se anula la nota entera.', coalesce(v_nota.numero, v_e.mes) using errcode = '22023';
  end if;
  update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = p_id;
  if v_nota.id is not null then
    update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
     where id = v_nota.id and numero is null and estado = 'preparado';
    perform public._conta_cobro_evento(v_nota.id, 'cargo_extra_quitado', format('Cargo extra «%s» quitado de la nota de %s.', v_e.concepto, v_e.mes),
      jsonb_build_object('extra', v_e.id, 'motivo', p_motivo), v_quien);
  end if;
  return jsonb_build_object('id', v_e.id, 'frase', format('Cargo quitado de la nota de %s.', v_e.mes));
end $$;
revoke all on function public.conta_cargo_extra_anular(uuid, text) from public, anon;
grant execute on function public.conta_cargo_extra_anular(uuid, text) to authenticated;

drop function if exists public.conta_trabajo_extra_anadir(uuid, uuid, uuid, text, integer, text, integer, text, text, text, numeric, boolean);
drop function if exists public._conta_cargo_extra_tocar_nota(uuid, uuid, text, uuid, text, integer, integer, text);
alter table public.conta_cobro_cliente drop column if exists medio_extra;
alter table public.conta_gestoria_ajustes drop column if exists umbral_visto_bueno_cent;
alter table public.conta_cargo_extra drop constraint if exists conta_cargo_extra_te1_ck;
alter table public.conta_cargo_extra drop column if exists servicio_id, drop column if exists trabajo_id, drop column if exists plazo, drop column if exists plazos,
  drop column if exists forma, drop column if exists medio, drop column if exists pedido_por, drop column if exists estado_aprobacion, drop column if exists aprobado_por,
  drop column if exists aprobado_por_name, drop column if exists aprobado_at, drop column if exists aviso_enviado_at, drop column if exists pausado_at, drop column if exists pausado_motivo;
