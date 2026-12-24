-- supabase/migrations/20261224T0030_fpf90x_emb5_presupuesto.sql
--
-- cambia: public.conta_enlace_pago · prueba: supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql
-- cambia: public.conta_enlace_pago_ver(text) · prueba: supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql
-- cambia: public.conta_enlace_pago_datos(text) · prueba: supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql
-- cambia: public._s01_enlace_cobrar(uuid,numeric,text,text,text,date) · prueba: supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql
--
-- EMB5 · EL PRESUPUESTO DE UNA FICHA DEL CRM, CON SU ENLACE DE PAGO (Julio, 23/12: «si preparalo»). Sustituye la cadena de Bitrix24
-- «Envió presupuesto / enlace de pago». Lo manda siempre una persona, viendo antes el mensaje entero; ninguna automatización lo manda.
--
--   · AÑADE conta_crm_presupuesto: concepto, importe (IVA incluido), empresa que cobra, referencia (P-…), cómo se paga (enlace o
--     transferencia) y en qué está (borrador, enviado, pagado, anulado). Un borrador y uno enviado por ficha, como mucho.
--   · AÑADE conta_enlace_pago.presupuesto_id: el enlace de pago de siempre (tarjeta o Bizum) puede ser también de un presupuesto.
--   · AÑADE las funciones conta_crm_presupuesto_formas (con qué puede cobrar cada empresa), conta_crm_presupuestos (los mandados desde una ficha), _preparar (el borrador, con su referencia y su
--     enlace; no manda nada), _mandar (el mensaje tal y como se ha visto, por correo o WhatsApp, por conta_crm_mandar_mensaje),
--     _pagado (a mano: transferencia, efectivo) y _sin_efecto.
--   · AL PAGAR (por el enlace o a mano): el pago queda en el historial, la ficha abierta pasa a su paso ganado (y salen las automatizaciones
--     de ese paso), se avisa a quien la lleva y se le pone la tarea de hacer la factura. Aquí no hay factura ni asiento.
--   · CAMBIA EN CALIENTE (respaldo antes): conta_enlace_pago_ver, conta_enlace_pago_datos y _s01_enlace_cobrar aprenden el tipo
--     «presupuesto». Para factura, recibo y nota extra hacen lo mismo, línea por línea.
-- No manda nada al aplicarse ni cambia ninguna fila. Vuelta atrás: supabase/vuelta-atras/20261224T0030_fpf90x_emb5_presupuesto.down.sql

select public._respaldar_funcion('public.conta_enlace_pago_ver(text)', '20261224T0030_fpf90x_emb5_presupuesto');
select public._respaldar_funcion('public.conta_enlace_pago_datos(text)', '20261224T0030_fpf90x_emb5_presupuesto');
select public._respaldar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261224T0030_fpf90x_emb5_presupuesto');

-- ── 1 · La tabla y la columna ──
create table if not exists public.conta_crm_presupuesto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  referencia text not null check (referencia ~ '^P-[A-HJ-NP-Z2-9]{6}$'),
  concepto text not null check (length(btrim(concepto)) between 1 and 200),
  importe_cent integer not null check (importe_cent between 50 and 10000000),
  forma text not null check (forma in ('enlace', 'transferencia')),
  estado text not null default 'borrador' check (estado in ('borrador', 'enviado', 'pagado', 'anulado')),
  canales text[] not null default '{}',
  creado_por uuid,
  creado_at timestamptz not null default now(),
  enviado_at timestamptz,
  pagado_at timestamptz,
  pagado_cent integer,
  metodo text check (metodo is null or metodo in ('tarjeta', 'bizum', 'transferencia', 'efectivo')),
  constraint conta_crm_presupuesto_referencia_key unique (account_id, referencia)
);
comment on table public.conta_crm_presupuesto is 'EMB5 · El presupuesto que se manda a una ficha del CRM, con cómo pagarlo. Se escribe solo por sus funciones.';
create unique index if not exists conta_crm_presupuesto_vivo on public.conta_crm_presupuesto (registro_id, estado) where estado in ('borrador', 'enviado');
create index if not exists conta_crm_presupuesto_registro on public.conta_crm_presupuesto (registro_id, creado_at desc);
alter table public.conta_crm_presupuesto enable row level security;
-- Lo ve quien ve la ficha: la consulta de dentro pasa por la RLS de conta_crm_registro.
drop policy if exists conta_crm_presupuesto_ver on public.conta_crm_presupuesto;
create policy conta_crm_presupuesto_ver on public.conta_crm_presupuesto for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and exists (select 1 from public.conta_crm_registro g where g.id = registro_id));
revoke all on public.conta_crm_presupuesto from public, anon, authenticated;
grant select on public.conta_crm_presupuesto to authenticated;
grant all on public.conta_crm_presupuesto to service_role;

alter table public.conta_enlace_pago add column if not exists presupuesto_id uuid references public.conta_crm_presupuesto(id) on delete cascade;
comment on column public.conta_enlace_pago.presupuesto_id is 'EMB5 · El presupuesto de una ficha del CRM (conta_crm_presupuesto) que paga este enlace; importe_cent es el suyo.';
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago add constraint conta_enlace_pago_de_que check (
  (presupuesto_id is null and recibo_id is not null and invoice_id is null and extra_nota_id is null and importe_cent is not null)
  or (presupuesto_id is null and recibo_id is null and extra_nota_id is null and invoice_id is not null and importe_cent is null)
  or (presupuesto_id is null and recibo_id is null and extra_nota_id is not null and importe_cent is not null)
  or (presupuesto_id is not null and recibo_id is null and invoice_id is null and extra_nota_id is null and importe_cent is not null)) not valid;
alter table public.conta_enlace_pago validate constraint conta_enlace_pago_de_que;
create unique index if not exists conta_enlace_pago_presupuesto_abierto on public.conta_enlace_pago (presupuesto_id) where status = 'abierto' and presupuesto_id is not null;

-- ── 2 · Con qué puede cobrar cada empresa de la cuenta ──
-- El banco, con el criterio de conta_formas_pago: el único, o el predeterminado.
create or replace function public._emb5_iban(p_company uuid) returns text
language sql stable security definer set search_path = public as $$
  select t.iban from public.treasury_account t
   where t.company_id = p_company and t.kind = 'bank' and t.is_active and t.iban is not null
     and (t.is_default or (select count(*) from public.treasury_account x where x.company_id = p_company and x.kind = 'bank' and x.is_active and x.iban is not null) = 1)
   order by t.is_default desc limit 1
$$;
revoke all on function public._emb5_iban(uuid) from public, anon, authenticated;

create or replace function public.conta_crm_presupuesto_formas(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.belongs_to_account(p_cuenta) or coalesce(auth.role(), '') = 'service_role') then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(trim(c.trade_name), ''), c.legal_name), 'titular', c.legal_name,
           'enlace', public._s01_proveedor_enlace(c.id) is not null, 'metodos', case when public._s01_proveedor_enlace(c.id) is null then '[]'::jsonb else to_jsonb(public._s01_metodos_enlace(c.id)) end,
           'iban', public._emb5_iban(c.id)) order by public._s01_proveedor_enlace(c.id) is null, public._emb5_iban(c.id) is null, c.legal_name)
      from public.company c where c.account_id = p_cuenta), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_presupuesto_formas(uuid) from public, anon;
grant execute on function public.conta_crm_presupuesto_formas(uuid) to authenticated, service_role;

-- Los mandados desde una ficha, con lo que se sabe de su enlace. Lo ve quien ve la ficha, aunque no entre en Ventas.
create or replace function public.conta_crm_presupuestos(p_registro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g public.conta_crm_registro;
begin
  select * into g from public.conta_crm_registro where id = p_registro;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, false) then raise exception 'Esa ficha no está, o no puedes verla.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'referencia', b.referencia, 'concepto', b.concepto, 'importe_cent', b.importe_cent, 'forma', b.forma, 'estado', b.estado,
           'canales', to_jsonb(b.canales), 'enviado_at', b.enviado_at, 'pagado_at', b.pagado_at, 'pagado_cent', b.pagado_cent, 'metodo', b.metodo,
           'token', e.token, 'aperturas', coalesce(e.aperturas, 0), 'abierto_at', e.abierto_at) order by b.enviado_at desc)
      from public.conta_crm_presupuesto b
      left join lateral (select * from public.conta_enlace_pago x where x.presupuesto_id = b.id order by (x.status = 'abierto') desc, x.created_at desc limit 1) e on true
     where b.registro_id = g.id and b.enviado_at is not null), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_presupuestos(uuid) from public, anon;
grant execute on function public.conta_crm_presupuestos(uuid) to authenticated, service_role;

-- ── 3 · Preparar: el borrador, con su referencia y su enlace. No manda nada ──
create or replace function public.conta_crm_presupuesto_preparar(p_registro uuid, p_empresa uuid, p_concepto text, p_importe_cent integer, p_forma text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g public.conta_crm_registro; b public.conta_crm_presupuesto; v_ref text; v_token text; v_abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into g from public.conta_crm_registro where id = p_registro and archivado_at is null for update;
  if g.id is null then raise exception 'Esa ficha no está.' using errcode = 'P0002'; end if;
  if not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'No puedes mandar un presupuesto desde esta ficha.' using errcode = '42501'; end if;
  if g.externo_crm = 'bitrix24' then raise exception 'Esta ficha es la copia de Bitrix24: aquí solo se lee.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company c where c.id = p_empresa and c.account_id = g.account_id) then raise exception 'Elige qué empresa lo cobra.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_concepto, '')), '') is null then raise exception 'Escribe qué se presupuesta.' using errcode = '22023'; end if;
  if p_importe_cent is null or p_importe_cent < 50 or p_importe_cent > 10000000 then raise exception 'El importe va de 0,50 € a 100.000 €.' using errcode = '22023'; end if;
  if p_forma = 'enlace' and public._s01_proveedor_enlace(p_empresa) is null then raise exception 'Esa empresa aún no cobra con enlace de pago.' using errcode = '22023'; end if;
  if p_forma = 'transferencia' and public._emb5_iban(p_empresa) is null then raise exception 'Esa empresa no tiene un banco con IBAN en Sumied.' using errcode = '22023'; end if;

  select * into b from public.conta_crm_presupuesto where registro_id = g.id and estado = 'borrador' for update;
  if b.id is not null then
    update public.conta_crm_presupuesto set company_id = p_empresa, concepto = btrim(p_concepto), importe_cent = p_importe_cent, forma = p_forma, creado_por = auth.uid(), creado_at = now()
     where id = b.id returning * into b;
  else
    loop
      select 'P-' || string_agg(substr(v_abc, 1 + (get_byte(x.b, i) % 32), 1), '') into v_ref from (select uuid_send(gen_random_uuid()) as b) x, generate_series(0, 5) i;
      exit when not exists (select 1 from public.conta_crm_presupuesto where account_id = g.account_id and referencia = v_ref);
    end loop;
    insert into public.conta_crm_presupuesto (account_id, company_id, registro_id, referencia, concepto, importe_cent, forma, creado_por)
    values (g.account_id, p_empresa, g.id, v_ref, btrim(p_concepto), p_importe_cent, p_forma, auth.uid()) returning * into b;
  end if;
  update public.conta_enlace_pago set status = 'anulado' where presupuesto_id = b.id and status = 'abierto'
     and (p_forma <> 'enlace' or company_id <> p_empresa or importe_cent <> p_importe_cent);
  if p_forma = 'enlace' then
    select token into v_token from public.conta_enlace_pago where presupuesto_id = b.id and status = 'abierto';
    if v_token is null then
      v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      insert into public.conta_enlace_pago (account_id, company_id, presupuesto_id, importe_cent, token) values (b.account_id, b.company_id, b.id, b.importe_cent, v_token);
    end if;
  end if;
  return jsonb_build_object('id', b.id, 'referencia', b.referencia, 'token', v_token, 'iban', case when p_forma = 'transferencia' then public._emb5_iban(p_empresa) end,
                            'titular', (select legal_name from public.company where id = p_empresa));
end $$;
revoke all on function public.conta_crm_presupuesto_preparar(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.conta_crm_presupuesto_preparar(uuid, uuid, text, integer, text) to authenticated, service_role;

-- ── 4 · Mandar: justo el mensaje que ha visto la persona. O sale entero o no sale nada ──
create or replace function public.conta_crm_presupuesto_mandar(p_presupuesto uuid, p_canales text[], p_asunto text, p_texto text, p_paso uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_presupuesto; g public.conta_crm_registro; v_token text; v_plano text := regexp_replace(coalesce(p_texto, ''), '\s', '', 'g'); c text; v_no_pasa text;
begin
  if auth.uid() is null then raise exception 'Un presupuesto lo manda siempre una persona.' using errcode = '42501'; end if;
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto for update;
  select * into g from public.conta_crm_registro where id = b.registro_id;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese presupuesto no está, o no puedes mandarlo.' using errcode = '42501'; end if;
  if b.estado <> 'borrador' then raise exception 'Ese presupuesto ya no es un borrador (está %).', b.estado using errcode = '22023'; end if;
  if coalesce(cardinality(p_canales), 0) = 0 or not p_canales <@ array['correo', 'whatsapp'] then raise exception 'Elige por dónde se manda: correo o WhatsApp.' using errcode = '22023'; end if;
  if b.forma = 'enlace' then
    select token into v_token from public.conta_enlace_pago where presupuesto_id = b.id and status = 'abierto';
    if v_token is null or position('/pagar.html?t=' || v_token in v_plano) = 0 then raise exception 'Al mensaje le falta el enlace de pago.' using errcode = '22023'; end if;
  elsif position(regexp_replace(public._emb5_iban(b.company_id), '\s', '', 'g') in v_plano) = 0 or position(b.referencia in v_plano) = 0 then
    raise exception 'Al mensaje le falta el IBAN o la referencia %.', b.referencia using errcode = '22023';
  end if;
  -- El de antes deja de valer: solo se puede pagar uno.
  update public.conta_enlace_pago e set status = 'anulado' from public.conta_crm_presupuesto v
   where e.presupuesto_id = v.id and v.registro_id = b.registro_id and v.estado = 'enviado' and e.status = 'abierto';
  update public.conta_crm_presupuesto set estado = 'anulado' where registro_id = b.registro_id and estado = 'enviado';
  foreach c in array (select array_agg(distinct x) from unnest(p_canales) x) loop
    perform public.conta_crm_mandar_mensaje(b.registro_id, c, case when c = 'correo' then jsonb_build_object('asunto', nullif(btrim(coalesce(p_asunto, '')), '')) end, p_texto);
  end loop;
  update public.conta_crm_presupuesto set estado = 'enviado', enviado_at = now(), canales = p_canales where id = b.id;
  update public.conta_crm_registro set importe = b.importe_cent / 100.0 where id = g.id and importe is distinct from b.importe_cent / 100.0;
  if p_paso is not null and p_paso is distinct from g.paso_id then
    -- Si al paso le falta un dato obligatorio, el presupuesto sale igual y se dice por qué no ha pasado.
    begin perform public.conta_crm_mover(g.id, p_paso); exception when others then v_no_pasa := sqlerrm; end;
  end if;
  return jsonb_build_object('referencia', b.referencia, 'no_pasa', v_no_pasa);
end $$;
revoke all on function public.conta_crm_presupuesto_mandar(uuid, text[], text, text, uuid) from public, anon;
grant execute on function public.conta_crm_presupuesto_mandar(uuid, text[], text, text, uuid) to authenticated;

-- ── 5 · Pagado ──
create or replace function public._emb5_cobrado(p_presupuesto uuid, p_importe_cent integer, p_metodo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  b public.conta_crm_presupuesto; g public.conta_crm_registro; v_paso uuid; v_quien uuid; v_con text; v_antes text := current_setting('conta_crm.origen', true); v_quitado boolean;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto for update;
  if b.estado = 'pagado' then return; end if;
  v_quitado := b.estado = 'anulado';
  select * into g from public.conta_crm_registro where id = b.registro_id for update;
  v_con := case p_metodo when 'bizum' then 'Bizum' when 'efectivo' then 'efectivo' when 'transferencia' then 'transferencia' else 'tarjeta' end;
  v_quien := coalesce(g.responsable_id, b.creado_por);
  update public.conta_crm_presupuesto set estado = 'pagado', pagado_at = now(), pagado_cent = p_importe_cent, metodo = p_metodo where id = b.id;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id)
  values (b.account_id, b.registro_id, 'pago', jsonb_build_object('texto', format('%s con %s: %s (%s)%s', public.conta_euros_exactos(p_importe_cent / 100.0), v_con, b.concepto, b.referencia,
            case when v_quitado then '. Era un presupuesto ya sustituido: revisa si hay que devolverlo' else '' end),
          'importe', p_importe_cent / 100.0, 'metodo', p_metodo, 'presupuesto', b.id), 'presupuesto', auth.uid());
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id)
  values (b.account_id, b.registro_id, left(case when v_quitado then 'Revisar el pago de ' else 'Hacer la factura de ' end || g.titulo || ': ' || b.concepto || ', ' || public.conta_euros_exactos(p_importe_cent / 100.0), 200),
          (((now() at time zone 'Europe/Madrid')::date + 1) + time '23:59') at time zone 'Europe/Madrid', v_quien);
  if v_quien is not null and v_quien is distinct from auth.uid() then
    perform public._conta_crm_avisar(b.account_id, v_quien, format('%s ha pagado %s con %s: %s.', g.titulo, public.conta_euros_exactos(p_importe_cent / 100.0), v_con, b.concepto), 'registro', g.id, g.id);
  end if;
  -- La ficha abierta pasa a su paso ganado. El pago ya está hecho: un dato que falte en la ficha no lo para.
  select s.id into v_paso from public.conta_crm_paso s
   where s.embudo_id = g.embudo_id and s.cierre = 'ganado' and s.archivado_at is null
     and exists (select 1 from public.conta_crm_paso a where a.id = g.paso_id and a.cierre is null) order by s.orden limit 1;
  if v_paso is not null and not v_quitado and g.archivado_at is null then
    begin perform public.conta_crm_mover(g.id, v_paso);
    exception when others then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (b.account_id, b.registro_id, 'sistema', jsonb_build_object('texto', 'Ha pagado, pero no se ha podido pasar de paso: ' || sqlerrm), 'presupuesto');
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
end $$;
revoke all on function public._emb5_cobrado(uuid, integer, text) from public, anon, authenticated;

create or replace function public._emb5_enlace_presupuesto_cobrado(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v_metodo text := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end; v_ya boolean;
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  select estado = 'pagado' into v_ya from public.conta_crm_presupuesto where id = e.presupuesto_id for update;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), proveedor = p_proveedor where id = e.id;
  if v_ya then
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
    select b.account_id, b.registro_id, 'sistema', jsonb_build_object('texto', format('Ha llegado otro pago de %s por %s, que ya estaba pagado: hay que devolverlo.', public.conta_euros_exactos(p_importe), b.referencia)), 'presupuesto'
      from public.conta_crm_presupuesto b where b.id = e.presupuesto_id;
    return jsonb_build_object('hecho', true, 'apuntado', 0, 'sobra', coalesce(p_importe, 0), 'asiento', null);
  end if;
  perform public._emb5_cobrado(e.presupuesto_id, round(coalesce(p_importe, 0) * 100)::integer, v_metodo);
  return jsonb_build_object('hecho', true, 'presupuesto', e.presupuesto_id, 'apuntado', p_importe, 'sobra', greatest(coalesce(p_importe, 0) - e.importe_cent / 100.0, 0), 'asiento', null);
end $$;
revoke all on function public._emb5_enlace_presupuesto_cobrado(uuid, numeric, text, text, text) from public, anon, authenticated;

create or replace function public.conta_crm_presupuesto_pagado(p_presupuesto uuid, p_metodo text) returns void
language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_presupuesto; g public.conta_crm_registro;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto for update;
  select * into g from public.conta_crm_registro where id = b.registro_id;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese presupuesto no está, o no puedes cambiarlo.' using errcode = '42501'; end if;
  if b.estado <> 'enviado' then raise exception 'Solo se marca como pagado un presupuesto enviado (este está %).', b.estado using errcode = '22023'; end if;
  if p_metodo is null or p_metodo not in ('transferencia', 'efectivo', 'tarjeta', 'bizum') then raise exception 'Di cómo ha pagado.' using errcode = '22023'; end if;
  update public.conta_enlace_pago set status = 'anulado' where presupuesto_id = b.id and status = 'abierto';
  perform public._emb5_cobrado(b.id, b.importe_cent, p_metodo);
end $$;
revoke all on function public.conta_crm_presupuesto_pagado(uuid, text) from public, anon;
grant execute on function public.conta_crm_presupuesto_pagado(uuid, text) to authenticated, service_role;

create or replace function public.conta_crm_presupuesto_sin_efecto(p_presupuesto uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.conta_crm_presupuesto; g public.conta_crm_registro;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto for update;
  select * into g from public.conta_crm_registro where id = b.registro_id;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese presupuesto no está, o no puedes cambiarlo.' using errcode = '42501'; end if;
  if b.estado not in ('borrador', 'enviado') then raise exception 'Ese presupuesto ya está %.', b.estado using errcode = '22023'; end if;
  update public.conta_enlace_pago set status = 'anulado' where presupuesto_id = b.id and status = 'abierto';
  update public.conta_crm_presupuesto set estado = 'anulado' where id = b.id;
  if b.estado = 'enviado' then
    perform public.conta_crm_registrar_actividad(b.account_id, b.registro_id, 'nota', jsonb_build_object('texto', format('El presupuesto %s (%s, %s) ya no vale.', b.referencia, b.concepto, public.conta_euros_exactos(b.importe_cent / 100.0))), 'pantalla');
  end if;
end $$;
revoke all on function public.conta_crm_presupuesto_sin_efecto(uuid) from public, anon;
grant execute on function public.conta_crm_presupuesto_sin_efecto(uuid) to authenticated, service_role;

-- ── 6 · Lo que cambia en caliente ──
CREATE OR REPLACE FUNCTION public.conta_enlace_pago_ver(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e public.conta_enlace_pago; v public.customer_invoice; c record; co public.company; v_prov text; r public.conta_recibo_control; xn public.conta_extra_nota; pr public.conta_crm_presupuesto;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into e from public.conta_enlace_pago where token = p_token;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = e.company_id;
  v_prov := public._s01_proveedor_enlace(e.company_id);
  if e.status = 'abierto' then
    update public.conta_enlace_pago set aperturas = aperturas + 1, abierto_at = now() where id = e.id;
  end if;
  -- EMB5 · El enlace del PRESUPUESTO de una ficha del CRM: se paga su importe; el «número» es su referencia (P-…).
  if e.presupuesto_id is not null then
    select * into pr from public.conta_crm_presupuesto where id = e.presupuesto_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' or pr.estado = 'anulado' then 'anulado'
                     when pr.estado = 'pagado' then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'presupuesto', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', pr.referencia, 'concepto', pr.concepto, 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  -- TE3d · El enlace de la NOTA de un trabajo extra: se paga el total de la nota; el «número» es el de la nota (NC-…).
  if e.extra_nota_id is not null then
    select * into xn from public.conta_extra_nota where id = e.extra_nota_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when xn.id is null or xn.estado in ('cobrada', 'facturada', 'cancelada', 'anulada') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'extra', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', xn.numero, 'concepto', (select x.concepto from public.conta_cargo_extra x where x.id = xn.cargo_extra_id), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  -- FP2a · El enlace de un RECIBO impagado: lo que se paga es el importe del enlace; no hay factura ni fechas.
  if e.recibo_id is not null then
    select * into r from public.conta_recibo_control where id = e.recibo_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when r.id is null or r.estado in ('pagado', 'incobrable', 'anulado') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'recibo', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', 'Recibo ' || right(r.mes, 2) || '/' || left(r.mes, 4), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  select * into v from public.customer_invoice where id = e.invoice_id;
  select * into c from public.conta_factura_cobro where invoice_id = e.invoice_id;
  return jsonb_build_object(
    'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                   when c.pendiente < 0.005 then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
    'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
    'factura', v.number_text, 'fecha', v.issue_date, 'vence', v.due_date, 'total', c.total, 'pendiente', c.pendiente,
    'proveedor', coalesce(e.proveedor, v_prov),
    'metodos', public._s01_metodos_enlace(e.company_id),
    'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_enlace_pago_datos(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('enlace', e.id, 'estado', e.status, 'empresa_id', e.company_id, 'factura_id', e.invoice_id, 'recibo_id', e.recibo_id, 'extra_nota_id', e.extra_nota_id, 'presupuesto_id', e.presupuesto_id,
                            'tipo', case when e.presupuesto_id is not null then 'presupuesto' when e.extra_nota_id is not null then 'extra' when e.recibo_id is not null then 'recibo' else 'factura' end,
                            'factura', case when e.presupuesto_id is not null then pr.referencia when e.extra_nota_id is not null then xn.numero when e.recibo_id is not null then 'Recibo ' || right(rc.mes, 2) || '/' || left(rc.mes, 4) else v.number_text end,
                            'pendiente', case when e.presupuesto_id is not null or e.extra_nota_id is not null or e.recibo_id is not null then e.importe_cent / 100.0 else c.pendiente end,
                            'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'correo', nullif(lower(trim(v.email_to)), ''),
                            'stripe', s.stripe_account_id, 'modo', s.modo, 'tarjeta', s.tarjeta, 'bizum', s.bizum,
                            'proveedor', public._s01_proveedor_enlace(e.company_id),
                            'redsys', case when r.company_id is not null then jsonb_build_object('comercio', r.comercio, 'terminal', r.terminal, 'bizum', r.bizum,
                                                                                                  'modo', r.modo, 'cobra', r.cobra) end)
    from public.conta_enlace_pago e
    left join public.customer_invoice v on v.id = e.invoice_id
    left join public.conta_factura_cobro c on c.invoice_id = e.invoice_id
    left join public.conta_recibo_control rc on rc.id = e.recibo_id
    left join public.conta_extra_nota xn on xn.id = e.extra_nota_id
    left join public.conta_crm_presupuesto pr on pr.id = e.presupuesto_id
    join public.company co on co.id = e.company_id
    left join public.conta_cobro_stripe s on s.company_id = e.company_id
    left join public.conta_cobro_redsys r on r.company_id = e.company_id
   where e.token = p_token
$function$;

CREATE OR REPLACE FUNCTION public._s01_enlace_cobrar(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text, p_fecha date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e public.conta_enlace_pago; v public.customer_invoice; v_queda numeric; v_apunta numeric; v_pago uuid; v_metodo text;
        v_as jsonb; v_texto_asiento text := '';
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  if e.id is null then return jsonb_build_object('hecho', false, 'motivo', 'no_existe'); end if;
  if e.status = 'pagado' then return jsonb_build_object('hecho', false, 'motivo', 'ya_cobrado'); end if;
  -- EMB5 · El enlace del presupuesto de una ficha: apunta el pago en la ficha y la pasa a su paso ganado; la factura la hace una persona.
  if e.presupuesto_id is not null then return public._emb5_enlace_presupuesto_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor); end if;
  -- FP2a · El enlace de un recibo impagado no tiene factura: no apunta cobro ni asiento (el dinero se casa en Bancos, K14).
  if e.recibo_id is not null then return public._fp2a_enlace_recibo_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor); end if;
  -- TE3d · El enlace de la nota de un trabajo extra: cobra la nota y la factura al momento (no hay devolución tardía con tarjeta o Bizum).
  if e.extra_nota_id is not null then return public._te3d_enlace_extra_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor, p_fecha); end if;
  select * into v from public.customer_invoice where id = e.invoice_id for update;
  v_metodo := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end;
  v_queda := v.total - coalesce((select sum(amount) from public.customer_invoice_payment where invoice_id = v.id), 0);
  v_apunta := least(coalesce(p_importe, 0), greatest(v_queda, 0));
  if v_apunta > 0 then
    insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by_name)
    values (v.account_id, v.company_id, v.id, coalesce(p_fecha, public.conta_hoy()), v_apunta, v_metodo,
            'Enlace de pago (' || case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end || ')', 'Sumied')
    returning id into v_pago;
    -- El asiento del cobro (la pasarela contra la 430). Lo que falle aquí no deshace el cobro: se dice.
    begin
      v_as := public._s01_asiento_cobro(v_pago, p_proveedor);
    exception when others then
      v_as := jsonb_build_object('asiento', null, 'motivo', sqlerrm);
    end;
    v_texto_asiento := case when v_as->>'asiento' is not null
      then format(' Asiento: %s, contra la 430 del cliente.', case p_proveedor when 'redsys' then 'TPV del banco · por abonar' else 'Stripe · por abonar' end)
      else format(' Sin asiento: %s.', v_as->>'motivo') end;
  end if;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), payment_id = v_pago,
         proveedor = p_proveedor
   where id = e.id;
  perform public._conta_venta_evento(v.id, 'cobro',
    format('Cobro de %s con %s por el enlace de pago%s', public.conta_euros_exactos(p_importe), case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end,
      case when coalesce(p_importe, 0) > v_apunta then format(': se apuntan %s, lo que quedaba; el resto, %s, lo tiene %s y hay que devolverlo.',
                                                       public.conta_euros_exactos(v_apunta), public.conta_euros_exactos(p_importe - v_apunta),
                                                       case when p_proveedor = 'redsys' then 'el banco' else 'Stripe' end)
           when v_queda - v_apunta < 0.005 then ': cobrada entera.' else format('; quedan %s.', public.conta_euros_exactos(v_queda - v_apunta)) end)
      || v_texto_asiento,
    jsonb_build_object('importe', p_importe, 'apuntado', v_apunta, 'metodo', v_metodo, 'enlace', e.id, 'proveedor', p_proveedor, 'asiento', v_as->>'asiento'), 'Sumied');
  return jsonb_build_object('hecho', true, 'factura', v.id, 'apuntado', v_apunta, 'sobra', greatest(coalesce(p_importe, 0) - v_apunta, 0),
                            'asiento', v_as->>'asiento');
end $function$;

-- ── 7 · Encaje con los permisos (si están), solo la tabla de este fichero ──
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_crm_presupuesto') then
    perform public._acc_politica_poner('conta_crm_presupuesto');
  end if;
end $$;
