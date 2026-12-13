-- supabase/migrations/20261213T0805_fp1_formas_de_pago.sql
--
-- FP1 (13/12) · AJUSTES › PAGOS Y TPV: EL CATÁLOGO DE FORMAS DE PAGO DE CADA EMPRESA. Decisión de Julio (13/12): cada
-- cuenta, y dentro de ella cada empresa (QBO, Anny…), tiene sus formas de pago, su pasarela, sus impagados y sus avisos.
-- Sumied es multi-cliente: nada a medida de QBO. Documento: https://claude.ai/artifact/AwiBHWAHUMGhf8ouBXe1pR (apartado 7).
--
--   1 · conta_forma_pago (NUEVA, vacía): lo que cada empresa decide de cada forma: si la usa (encendida), si sale en el
--       aviso de recobro (en_aviso) y en qué orden. Sin fila, lo de serie (lo que ya funciona, encendido; en el aviso,
--       transferencia, tarjeta y Bizum). La forma de pago y el proveedor van separados: un proveedor nuevo no toca esto.
--   2 · conta_cobro_redsys.pedido_prefijo (columna NUEVA, admite nulos): de 1 a 4 cifras delante del número de pedido de
--       Sumied, para compartir el terminal con otro programa (Bitrix24) sin repetir números. Lo usa la 0806.
--   3 · conta_formas_pago(empresa) (NUEVA, solo lee): el catálogo con el estado de cada forma, sacado de lo que ya hay
--       (GoCardless, el banco con IBAN, el TPV del banco, Stripe) y lo decidido en (1). Nunca enseña claves.
--   4 · conta_forma_pago_guardar y conta_cobro_redsys_prefijo_guardar (NUEVAS): solo un administrador o un encargado
--       de la cuenta. Devuelven la frase de lo que ha pasado (regla 8).
--
-- Solo añade: no cambia ni rellena nada de lo que existe. No manda nada a ningún cliente, no cambia cómo cobra ningún
-- TPV (el modo y «cobra» los sigue decidiendo conta-redsys) y no toca el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0805_fp1_formas_de_pago.down.sql

-- 1 · Lo que decide cada empresa --------------------------------------------------------------------------------------------
create table if not exists public.conta_forma_pago (
  company_id    uuid not null references public.company(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  forma         text not null check (forma in ('domiciliacion', 'transferencia', 'tarjeta', 'bizum', 'apple_google', 'bizum_numero',
                                                'efectivo', 'paypal', 'plazos')),
  encendida     boolean not null,
  en_aviso      boolean not null default false,
  orden         integer not null default 0 check (orden between 0 and 99),
  cambiado_at   timestamptz not null default now(),
  cambiado_por  text,
  primary key (company_id, forma)
);
comment on table public.conta_forma_pago is
  'FP1 · Las formas de pago de cada empresa: si la usa, si sale en el aviso de recobro y en qué orden. Sin fila, lo de serie (conta_formas_pago). Solo la escribe conta_forma_pago_guardar.';
alter table public.conta_forma_pago enable row level security;
drop policy if exists conta_forma_pago_leer on public.conta_forma_pago;
create policy conta_forma_pago_leer on public.conta_forma_pago for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_forma_pago from anon, authenticated;
grant select on public.conta_forma_pago to authenticated;
grant all on public.conta_forma_pago to service_role;

-- 2 · El prefijo del número de pedido del TPV ----------------------------------------------------------------------------------
alter table public.conta_cobro_redsys add column if not exists pedido_prefijo text
  constraint conta_cobro_redsys_pedido_prefijo_ck check (pedido_prefijo is null or pedido_prefijo ~ '^[0-9]{1,4}$');
comment on column public.conta_cobro_redsys.pedido_prefijo is
  'FP1 · De 1 a 4 cifras delante del número de pedido de Sumied, para compartir el terminal con otro programa sin repetir números. Null: sin prefijo.';

-- 3 · El catálogo, con su estado -----------------------------------------------------------------------------------------------
-- Estados: «lista» (funciona de verdad), «pruebas» (guardada, sin mover dinero), «falta» (le falta algo: lo dice el
-- detalle), «a_mano» (se apunta a mano, como el efectivo) y «sin_hacer» (Sumied aún no la tiene: no se puede encender).
create or replace function public.conta_formas_pago(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_bancos int; v_iban text; g public.conta_cobro_gocardless; r public.conta_cobro_redsys; s public.conta_cobro_stripe;
  v_prov text; v_metodos jsonb; v_out jsonb := '[]'::jsonb; f record; p public.conta_forma_pago; v_estado text; v_lista boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  -- El banco para la transferencia: el mismo criterio que el recobro (R24r): uno solo claro, o el predeterminado.
  select count(*) into v_bancos from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  select * into g from public.conta_cobro_gocardless where company_id = p_company;
  select * into r from public.conta_cobro_redsys where company_id = p_company;
  select * into s from public.conta_cobro_stripe where company_id = p_company;
  v_prov := public._s01_proveedor_enlace(p_company);
  v_metodos := public._s01_metodos_enlace(p_company);

  for f in
    select x.* from (values
      (1, 'domiciliacion', 'Domiciliación SEPA', 'El recibo mensual con mandato.',
          case when g.company_id is not null and g.token_ref is not null then 'GoCardless' when v_iban is not null then 'Remesa de tu banco' end,
          case when g.company_id is not null and g.token_ref is not null then case when g.entorno = 'real' then 'lista' else 'pruebas' end
               when v_iban is not null then 'lista' else 'falta' end,
          case when g.company_id is not null and g.token_ref is not null then case when g.entorno = 'real' then 'Con GoCardless.' else 'GoCardless en pruebas.' end
               when v_iban is not null then 'Con remesas de recibos de tu banco.' else 'Conecta GoCardless o pon el IBAN de tu banco en Bancos.' end),
      (2, 'transferencia', 'Transferencia', 'Con el IBAN de la empresa y la referencia del recibo.',
          case when v_iban is not null then 'Tu banco' end,
          case when v_iban is not null then 'lista' else 'falta' end,
          case when v_iban is not null then 'Al IBAN acabado en ' || right(regexp_replace(v_iban, '\s', '', 'g'), 4) || '. Sumied la casa con el banco por la referencia.'
               when v_bancos > 1 then 'Tienes varios bancos: marca uno como predeterminado en Bancos.' else 'Pon el IBAN de tu banco en Bancos.' end),
      (3, 'tarjeta', 'Tarjeta por enlace', 'El cliente paga en la página segura de la pasarela.',
          case v_prov when 'redsys' then 'TPV del banco (Redsys)' when 'stripe' then 'Stripe' else case when r.company_id is not null then 'TPV del banco (Redsys)' end end,
          case when v_prov = 'redsys' then case when r.modo = 'real' then 'lista' else 'pruebas' end
               when v_prov = 'stripe' then case when s.modo = 'real' then 'lista' else 'pruebas' end
               when r.company_id is not null and r.comercio is not null and r.clave_ref is not null then 'pruebas' else 'falta' end,
          case when v_prov is not null then 'Sumied apunta el cobro solo con el aviso de la pasarela.'
               when r.company_id is not null and r.comercio is not null and r.clave_ref is not null then 'Guardado, en pruebas: aún no cobra ni sale en ningún aviso.'
               when r.company_id is not null and r.comercio is not null then 'Falta la clave del comercio del TPV.'
               else 'Pon los datos de tu TPV o da de alta Stripe.' end),
      (4, 'bizum', 'Bizum por enlace', 'Dentro de la misma página de pago que la tarjeta.',
          case when v_metodos ? 'bizum' then case v_prov when 'redsys' then 'TPV del banco (Redsys)' else 'Stripe' end
               when r.company_id is not null and r.bizum then 'TPV del banco (Redsys)' end,
          case when v_metodos ? 'bizum' then case when (v_prov = 'redsys' and r.modo = 'real') or (v_prov = 'stripe' and s.modo = 'real') then 'lista' else 'pruebas' end
               when r.company_id is not null and r.bizum and r.comercio is not null and r.clave_ref is not null then 'pruebas' else 'falta' end,
          case when v_metodos ? 'bizum' then 'Sumied apunta el cobro solo con el aviso de la pasarela.'
               when r.company_id is not null and r.bizum then 'Guardado, en pruebas: aún no cobra ni sale en ningún aviso.'
               else 'Pide a tu banco Bizum en el TPV y márcalo en sus datos.' end),
      (5, 'apple_google', 'Apple Pay y Google Pay', 'Van dentro de la tarjeta.', null::text, 'sin_hacer',
          'Llegará con la pasarela: Stripe los enseña solos; en el TPV, depende del banco.'),
      (6, 'bizum_numero', 'Bizum a un número', 'El cliente manda un Bizum al móvil de la empresa con la referencia.', null::text, 'sin_hacer',
          'Aún no está: casa peor que el Bizum por enlace, porque mucha gente no pone bien la referencia.'),
      (7, 'efectivo', 'Efectivo o pago en la oficina', 'Se apunta a mano.', 'A mano', 'a_mano',
          'Con «Pagado por otra vía» en el recibo: quién y cuándo.'),
      (8, 'paypal', 'PayPal', 'Poco habitual entre empresas.', null::text, 'sin_hacer', 'Aún no está: llegará cuando un cliente lo pida.'),
      (9, 'plazos', 'Pago a plazos', 'Partir una deuda o un trámite grande en varios pagos.', null::text, 'sin_hacer',
          'Aún no está: irá en «Lo decide» del recobro, partiendo la deuda en plazos.')
    ) x(n, forma, nombre, que, proveedor, estado, detalle)
    order by x.n
  loop
    select * into p from public.conta_forma_pago where company_id = p_company and forma = f.forma;
    v_estado := f.estado;
    v_lista := v_estado in ('lista', 'a_mano');
    v_out := v_out || jsonb_build_object(
      'forma', f.forma, 'nombre', f.nombre, 'que', f.que, 'proveedor', f.proveedor, 'estado', v_estado, 'detalle', f.detalle,
      -- Sin fila, lo de serie: encendido lo que funciona; en el aviso, transferencia, tarjeta y Bizum si funcionan.
      'encendida', coalesce(p.encendida, v_lista and v_estado <> 'sin_hacer'),
      'en_aviso', coalesce(p.en_aviso, v_estado = 'lista' and f.forma in ('transferencia', 'tarjeta', 'bizum')),
      'orden', coalesce(p.orden, f.n),
      'decidido', case when p.company_id is not null then jsonb_build_object('at', p.cambiado_at, 'por', p.cambiado_por) end,
      'prefijo', case when f.forma = 'tarjeta' and r.company_id is not null then to_jsonb(r.pedido_prefijo) end,
      'con_tpv', case when f.forma = 'tarjeta' then r.company_id is not null end);
  end loop;
  return jsonb_build_object('empresa', p_company, 'formas', v_out);
end $$;
revoke all on function public.conta_formas_pago(uuid) from public, anon;
grant execute on function public.conta_formas_pago(uuid) to authenticated, service_role;
comment on function public.conta_formas_pago(uuid) is
  'FP1 · El catálogo de formas de pago de una empresa, con su estado (lista, pruebas, falta, a_mano, sin_hacer), su proveedor y lo decidido. Nunca enseña claves.';

-- 4 · Guardar lo que decide la empresa -----------------------------------------------------------------------------------------
create or replace function public.conta_forma_pago_guardar(p_company uuid, p_forma text, p_encendida boolean, p_en_aviso boolean,
                                                          p_orden integer, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_f jsonb; v_nombre text; v_en_aviso boolean := coalesce(p_en_aviso, false) and coalesce(p_encendida, false);
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not coalesce(public.current_user_is_admin_or_manager_of(v_cuenta), false) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia las formas de pago.' using errcode = '42501';
  end if;
  select x into v_f from jsonb_array_elements(public.conta_formas_pago(p_company) -> 'formas') x where x ->> 'forma' = p_forma;
  if v_f is null then raise exception 'Esa forma de pago no existe.' using errcode = '22023'; end if;
  v_nombre := v_f ->> 'nombre';
  if coalesce(p_encendida, false) and v_f ->> 'estado' = 'sin_hacer' then
    raise exception '% aún no está en Sumied: no se puede encender.', v_nombre using errcode = '22023';
  end if;
  if v_en_aviso and v_f ->> 'estado' not in ('lista') then
    raise exception '% no sale en el aviso hasta que funcione de verdad: %', v_nombre, v_f ->> 'detalle' using errcode = '22023';
  end if;
  if p_orden is not null and p_orden not between 0 and 99 then raise exception 'El orden va de 0 a 99.' using errcode = '22023'; end if;
  insert into public.conta_forma_pago (company_id, account_id, forma, encendida, en_aviso, orden, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_forma, coalesce(p_encendida, false), v_en_aviso, coalesce(p_orden, (v_f ->> 'orden')::int), now(), p_quien)
  on conflict (company_id, forma) do update set encendida = excluded.encendida, en_aviso = excluded.en_aviso, orden = excluded.orden,
    cambiado_at = now(), cambiado_por = excluded.cambiado_por;
  return jsonb_build_object('ok', true, 'texto', 'Guardado. ' || v_nombre || ': '
    || case when not coalesce(p_encendida, false) then 'apagada.'
            when v_en_aviso then 'encendida y sale en el aviso de recobro.' else 'encendida, sin salir en el aviso de recobro.' end);
end $$;
revoke all on function public.conta_forma_pago_guardar(uuid, text, boolean, boolean, integer, text) from public, anon;
grant execute on function public.conta_forma_pago_guardar(uuid, text, boolean, boolean, integer, text) to authenticated;

create or replace function public.conta_cobro_redsys_prefijo_guardar(p_company uuid, p_prefijo text, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_p text := nullif(regexp_replace(coalesce(p_prefijo, ''), '\s', '', 'g'), '');
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not coalesce(public.current_user_is_admin_or_manager_of(v_cuenta), false) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia el TPV.' using errcode = '42501';
  end if;
  if v_p is not null and v_p !~ '^[0-9]{1,4}$' then raise exception 'El prefijo son de 1 a 4 cifras.' using errcode = '22023'; end if;
  update public.conta_cobro_redsys set pedido_prefijo = v_p, updated_at = now(), updated_by_name = p_quien where company_id = p_company;
  if not found then raise exception 'Primero pon los datos de tu TPV.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true, 'texto', case when v_p is null then 'Guardado. Los pedidos de Sumied van sin prefijo.'
    else 'Guardado. Los pedidos de Sumied empiezan por ' || v_p || '.' end);
end $$;
revoke all on function public.conta_cobro_redsys_prefijo_guardar(uuid, text, text) from public, anon;
grant execute on function public.conta_cobro_redsys_prefijo_guardar(uuid, text, text) to authenticated;
