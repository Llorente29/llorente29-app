-- supabase/migrations/20261224T1100_fpf90x_emb9_presupuesto_por_servicios_y_plantillas.sql
--
-- EMB9 · EL PRESUPUESTO POR SERVICIOS, CON LOS PRECIOS DE LA TARIFA, Y DOCUMENTOS QUE SE RELLENAN DESDE LA FICHA (Julio, 23/12: «organiza tú»;
-- es lo que Bitrix24 hace con su catálogo, sus presupuestos y sus plantillas de documento).
--   · El catálogo NO se repite: es el de Ventas › Clientes y cuotas › Tarifas (G01 y G04). conta_crm_tarifa lo lee para quien puede mandar un
--     presupuesto: servicios, niveles y paquetes activos, con el precio general de este mes. Lo que se cobra por tramos sale sin precio, y se pone a mano.
--   · Un presupuesto guarda sus líneas (conta_crm_presupuesto.lineas): cada una con cantidad, precio, descuento, IVA y si es al mes, al año o una vez.
--     El total lo suma la base (_emb9_total), nunca la pantalla. Preparar sigue siendo la de EMB6: conta_crm_presupuesto_preparar_lineas suma y la llama.
--   · La página del cliente lee las líneas con el enlace (conta_crm_presupuesto_detalle), sin sesión y solo si suman lo que se cobra.
--   · conta_crm_documento_plantilla: textos del despacho con huecos («{nombre}», «{nif}»…). El PDF lo hace la pantalla y va a Documentos de la ficha.
--   · conta_crm_documento_firma: quién firma por cada empresa y su firma, para que la hoja de encargo salga con ella (Julio, 24/12: «es obligatorio
--     que salga en el formato, colores, logos y firmas de QBO»). La pone un administrador del CRM. El logo y los datos son los de Ajustes.
-- Solo AÑADE. No cambia ninguna función de hoy ni ninguna fila; un presupuesto de antes queda sin líneas. No manda nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1100_fpf90x_emb9_presupuesto_por_servicios_y_plantillas.down.sql

-- ── 1 · Las líneas del presupuesto ──
alter table public.conta_crm_presupuesto add column if not exists lineas jsonb not null default '[]';
comment on column public.conta_crm_presupuesto.lineas is
  'EMB9 · [{"nombre", "detalle", "cantidad", "precio_cent", "con_iva", "iva", "descuento", "periodo": "vez" | "mes" | "anio"}]. Vacío: un presupuesto de un solo concepto.';

-- Lo que cuesta una línea, IVA incluido, y la suma: cada línea se redondea al céntimo.
create or replace function public._emb9_total(p_lineas jsonb) returns bigint
language sql immutable set search_path = public as $$
  select coalesce(sum(round((x ->> 'cantidad')::numeric * (x ->> 'precio_cent')::numeric * (1 - (x ->> 'descuento')::numeric / 100)
           * case when (x ->> 'con_iva')::boolean then 1 else 1 + (x ->> 'iva')::numeric / 100 end)), 0)::bigint
    from jsonb_array_elements(p_lineas) x
$$;
revoke all on function public._emb9_total(jsonb) from public, anon, authenticated;

-- La tarifa de cada empresa de la cuenta, para presupuestar. Los precios son los generales, no los de ningún cliente.
create or replace function public.conta_crm_tarifa(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_mes date := date_trunc('month', (now() at time zone 'Europe/Madrid'))::date;
begin
  if not (public.belongs_to_account(p_cuenta) and public._conta_crm_puede(p_cuenta, auth.uid(), null, true)) then raise exception 'No puedes mandar presupuestos en esta cuenta.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('empresa_id', c.id, 'con_iva', coalesce(a.precios_con_iva, true), 'iva', coalesce(a.iva_pct, 21), 'servicios', coalesce(l.servicios, '[]'::jsonb)) order by c.legal_name)
      from public.company c
      left join public.conta_gestoria_ajustes a on a.company_id = c.id
      left join lateral (
        select jsonb_agg(jsonb_build_object('clave', q.clave, 'tipo', q.tipo, 'nombre', q.nombre, 'detalle', q.detalle, 'forma', p.forma,
                 'precio_cent', case when p.forma in ('fijo', 'por_trabajador') then round(p.importe * 100) end,
                 'periodo', case when p.forma = 'fijo' then p.periodo when p.forma is null then 'vez' else 'mes' end) order by q.tipo desc, q.nombre, q.orden) servicios
          from (
            select s.id::text clave, 'servicio' tipo, s.nombre, null::text detalle, 0 orden, s.id servicio, null::uuid nivel, null::uuid paquete
              from public.conta_servicio s where s.company_id = c.id and s.activo and not exists (select 1 from public.conta_servicio_nivel n where n.servicio_id = s.id and n.activo)
            union all
            select n.id::text, 'servicio', s.nombre || ' · ' || n.nombre, nullif(array_to_string(n.incluye, ', '), ''), n.orden, s.id, n.id, null
              from public.conta_servicio_nivel n join public.conta_servicio s on s.id = n.servicio_id where s.company_id = c.id and s.activo and n.activo
            union all
            select k.id::text, 'paquete', k.nombre, coalesce(nullif(btrim(k.descripcion), ''), (
                     select string_agg(s.nombre || coalesce(' · ' || n.nombre, ''), ', ' order by kl.orden) from public.conta_paquete_linea kl
                       join public.conta_servicio s on s.id = kl.servicio_id left join public.conta_servicio_nivel n on n.id = kl.nivel_id where kl.paquete_id = k.id)), 0, null, null, k.id
              from public.conta_paquete k where k.company_id = c.id and k.activo) q
          left join lateral (
            select x.forma, x.periodo, x.importe from public.conta_precio x
             where x.company_id = c.id and x.party_id is null and x.servicio_id is not distinct from q.servicio and x.nivel_id is not distinct from q.nivel and x.paquete_id is not distinct from q.paquete
               and x.desde <= v_mes and (x.hasta is null or x.hasta >= v_mes) order by x.desde desc limit 1) p on true) l on true
     where c.account_id = p_cuenta), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_tarifa(uuid) from public, anon;
grant execute on function public.conta_crm_tarifa(uuid) to authenticated;

-- Preparar con líneas: las comprueba, las suma y hace el borrador con la de EMB6. No manda nada.
create or replace function public.conta_crm_presupuesto_preparar_lineas(p_registro uuid, p_empresa uuid, p_concepto text, p_lineas jsonb, p_forma text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; r jsonb; v_l jsonb := '[]'; v_total bigint; v_n text;
begin
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 30 then raise exception 'Un presupuesto lleva de 1 a 30 líneas.' using errcode = '22023'; end if;
  for x in select y from jsonb_array_elements(p_lineas) y loop
    v_n := btrim(coalesce(x ->> 'nombre', ''));
    if length(v_n) not between 1 and 200 then raise exception 'A una línea le falta qué es.' using errcode = '22023'; end if;
    if length(coalesce(x ->> 'detalle', '')) > 500 then raise exception 'La explicación de «%» es demasiado larga.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'cantidad', '') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' or (x ->> 'cantidad')::numeric = 0 then raise exception 'Revisa la cantidad de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'precio_cent', '') !~ '^[0-9]{1,8}$' then raise exception 'Pon el precio de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'descuento', '0') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' or coalesce(x ->> 'descuento', '0')::numeric > 100 then raise exception 'El descuento de «%» va de 0 a 100.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'iva', '21') not in ('0', '4', '10', '21') then raise exception 'Revisa el IVA de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'periodo', 'vez') not in ('vez', 'mes', 'anio') then raise exception 'Di si «%» es al mes, al año o una vez.', v_n using errcode = '22023'; end if;
    v_l := v_l || jsonb_build_array(jsonb_build_object('nombre', v_n, 'detalle', nullif(btrim(coalesce(x ->> 'detalle', '')), ''), 'cantidad', (x ->> 'cantidad')::numeric, 'precio_cent', (x ->> 'precio_cent')::int,
             'con_iva', coalesce((x ->> 'con_iva')::boolean, false), 'iva', coalesce(x ->> 'iva', '21')::int, 'descuento', coalesce(x ->> 'descuento', '0')::numeric, 'periodo', coalesce(x ->> 'periodo', 'vez')));
  end loop;
  v_total := public._emb9_total(v_l);
  if v_total not between 50 and 10000000 then raise exception 'El total va de 0,50 € a 100.000 €.' using errcode = '22023'; end if;
  -- Quién puede, de qué ficha y con qué empresa lo mira ella.
  r := public.conta_crm_presupuesto_preparar(p_registro, p_empresa, p_concepto, v_total::int, p_forma);
  update public.conta_crm_presupuesto set lineas = v_l where id = (r ->> 'id')::uuid;
  return r || jsonb_build_object('importe_cent', v_total);
end $$;
revoke all on function public.conta_crm_presupuesto_preparar_lineas(uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.conta_crm_presupuesto_preparar_lineas(uuid, uuid, text, jsonb, text) to authenticated;

-- Las líneas, para quien tiene el enlace (64 cifras al azar). Si no suman lo que se cobra, no se enseñan: el borrador se rehizo sin ellas.
create or replace function public.conta_crm_presupuesto_detalle(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select b.lineas from public.conta_enlace_pago e join public.conta_crm_presupuesto b on b.id = e.presupuesto_id
                    where e.token = p_token and p_token ~ '^[0-9a-f]{64}$' and public._emb9_total(b.lineas) = b.importe_cent and b.importe_cent = e.importe_cent), '[]'::jsonb)
$$;
revoke all on function public.conta_crm_presupuesto_detalle(text) from public;
grant execute on function public.conta_crm_presupuesto_detalle(text) to anon, authenticated, service_role;

-- ── 2 · Las plantillas de documento ──
create table if not exists public.conta_crm_documento_plantilla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  cuerpo text not null check (length(btrim(cuerpo)) between 1 and 60000),
  creado_por uuid,
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  archivado_at timestamptz
);
comment on table public.conta_crm_documento_plantilla is 'EMB9 · Textos del despacho con huecos («{nombre}», «{nif}»…) para hacer un PDF desde una ficha. Se escribe solo por su función.';
create index if not exists conta_crm_documento_plantilla_cuenta on public.conta_crm_documento_plantilla (account_id) where archivado_at is null;
alter table public.conta_crm_documento_plantilla enable row level security;
drop policy if exists conta_crm_documento_plantilla_ver on public.conta_crm_documento_plantilla;
create policy conta_crm_documento_plantilla_ver on public.conta_crm_documento_plantilla for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_documento_plantilla from public, anon, authenticated;
grant select on public.conta_crm_documento_plantilla to authenticated;
grant all on public.conta_crm_documento_plantilla to service_role;

-- Crear, cambiar o quitar ({"id", "quitar": true}). Solo un administrador del CRM, como los embudos y los formularios.
create or replace function public.conta_crm_documento_plantilla_guardar(p_cuenta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_nombre text := btrim(coalesce(p ->> 'nombre', ''));
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM cambia las plantillas.' using errcode = '42501'; end if;
  if coalesce((p ->> 'quitar')::boolean, false) then
    update public.conta_crm_documento_plantilla set archivado_at = now() where id = v_id and account_id = p_cuenta and archivado_at is null;
    if not found then raise exception 'Esa plantilla ya no está.' using errcode = 'P0002'; end if;
    return v_id;
  end if;
  if length(v_nombre) not between 1 and 120 then raise exception 'Ponle un nombre a la plantilla, de hasta 120 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'cuerpo', ''))) not between 1 and 60000 then raise exception 'Escribe el texto del documento.' using errcode = '22023'; end if;
  if v_id is null then
    insert into public.conta_crm_documento_plantilla (account_id, nombre, cuerpo, creado_por) values (p_cuenta, v_nombre, p ->> 'cuerpo', auth.uid()) returning id into v_id;
  else
    update public.conta_crm_documento_plantilla set nombre = v_nombre, cuerpo = p ->> 'cuerpo', cambiado_at = now() where id = v_id and account_id = p_cuenta and archivado_at is null;
    if not found then raise exception 'Esa plantilla ya no está.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_documento_plantilla_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_documento_plantilla_guardar(uuid, jsonb) to authenticated;

-- ── 3 · Quién firma por la empresa ──
create table if not exists public.conta_crm_documento_firma (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  documento text check (length(documento) <= 30),
  cargo text check (length(cargo) <= 80),
  imagen text check (length(imagen) <= 400000 and imagen ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'),
  cambiado_por uuid,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_documento_firma is 'EMB9 · Quién firma los documentos del CRM por cada empresa, y su firma en una imagen. Se escribe solo por su función.';
create index if not exists conta_crm_documento_firma_cuenta on public.conta_crm_documento_firma (account_id);
alter table public.conta_crm_documento_firma enable row level security;
drop policy if exists conta_crm_documento_firma_ver on public.conta_crm_documento_firma;
create policy conta_crm_documento_firma_ver on public.conta_crm_documento_firma for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_documento_firma from public, anon, authenticated;
grant select on public.conta_crm_documento_firma to authenticated;
grant all on public.conta_crm_documento_firma to service_role;

create or replace function public.conta_crm_documento_firma_guardar(p_empresa uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_nombre text := btrim(coalesce(p ->> 'nombre', '')); v_img text := nullif(p ->> 'imagen', '');
begin
  select account_id into v_cuenta from public.company where id = p_empresa;
  if v_cuenta is null or not public._conta_crm_es_admin(v_cuenta) then raise exception 'Solo un administrador del CRM cambia la firma de la empresa.' using errcode = '42501'; end if;
  if coalesce((p ->> 'quitar')::boolean, false) then delete from public.conta_crm_documento_firma where company_id = p_empresa; return; end if;
  if length(v_nombre) not between 1 and 120 then raise exception 'Escribe quién firma por la empresa.' using errcode = '22023'; end if;
  if length(coalesce(p ->> 'documento', '')) > 30 or length(coalesce(p ->> 'cargo', '')) > 80 then raise exception 'El DNI o el cargo son demasiado largos.' using errcode = '22023'; end if;
  if v_img is not null and (length(v_img) > 400000 or v_img !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$') then raise exception 'La firma tiene que ser una imagen PNG o JPG más pequeña.' using errcode = '22023'; end if;
  insert into public.conta_crm_documento_firma (company_id, account_id, nombre, documento, cargo, imagen, cambiado_por)
    values (p_empresa, v_cuenta, v_nombre, nullif(btrim(coalesce(p ->> 'documento', '')), ''), nullif(btrim(coalesce(p ->> 'cargo', '')), ''), v_img, auth.uid())
    on conflict (company_id) do update set nombre = excluded.nombre, documento = excluded.documento, cargo = excluded.cargo, imagen = excluded.imagen, cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.conta_crm_documento_firma_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_documento_firma_guardar(uuid, jsonb) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
