-- supabase/migrations/20261218T1645_fd9_avisos_ficha.sql
--
-- FD9 · Los avisos de la ficha del cliente (definición §4.3; F6 del plan). SOLO AÑADE: una tabla nueva y funciones nuevas.
-- No cambia ninguna función existente ni toca el camino del pedido. Nada se envía a clientes.
--
--   1. conta_crm_ficha_aviso_descarte: quién descartó qué aviso de qué cliente, cuándo y por qué. Nunca se borra: deshacer
--      marca deshecho_at/deshecho_por. Es también la traza que sale en Actividad.
--   2. LA REGLA DE HUELLA. Un aviso se identifica por (aviso_id, clave del objeto que lo provoca, huella), donde la huella es
--      el md5 de los valores que lo disparan, normalizados en SQL (fechas en Europe/Madrid, importes en céntimos). Un
--      descarte vale mientras esa terna coincida: si cambia lo que lo provoca, cambia la huella y el aviso vuelve.
--   3. _conta_crm_ficha_avisos_calc(cuenta, party, hoy): los avisos de serie, calculados. Un bloque por aviso, con su
--      propia captura de errores: si una fuente falla, sale un aviso gris «No se ha podido comprobar…» y los demás siguen.
--      La fecha de hoy entra como parámetro para que el recuento de la tanda use un corte fijo.
--        certificado    conta_cyn_certificado (sin baja ni sustituto) caducado o a <30 días, sin otro vigente del mismo tipo.
--        tramite_parado conta_crm_registro (del cliente o de sus fichas en el CRM) en un paso abierto más días de dias_max.
--        cuota_distinta conta_gestoria_cliente.ficha «Cuota mensual» (Bitrix24) frente a lo cobrado en el último recibo
--                       cobrado (conta_recibo_control). Vale la cuota con o sin el 21 % de IVA, ±1 €. Solo lee.
--        duplicado      conta_crm_duplicado abierto (confirmar o revisar) con este cliente.
--        devuelto       _conta_portal_devueltos: recibos devueltos sin resolver. Solo lee.
--        retencion      el último cobro de GoCardless frente a la última factura de Cegid del mismo cliente y empresa: el
--                       cobro da justo la cuota «sin retención» y la factura lleva retención, o al revés. Respeta
--                       conta_cegid_retencion_aceptada. Solo lee.
--        sin_mandato    paga por domiciliación (conta_cobro_cliente.forma_cobro = 'gocardless'), está activo o moroso y no
--                       tiene mandato vivo ni en Sumied (conta_mandato firmado) ni en GoCardless (conta_gc_mandato). Solo lee.
--      «Hoja de encargo sin firmar» no está: no hay fuente en la base todavía (el aviso queda registrado y apagado en la
--      pantalla).
--   4. conta_crm_ficha_avisos(cuenta, party): lo que lee la ficha. Todos los avisos, con su descarte vivo si lo tiene, y la
--      lista de descartes (también los deshechos) para Actividad. Regla 7: la pantalla ordena, no esconde.
--   5. conta_crm_ficha_aviso_descartar / _deshacer: escriben con motivo (3–200), comprueban que el aviso sigue igual (la
--      huella de ahora) y devuelven la frase con contenido (regla 8).
--
-- Regla 9: todo con account_id; las funciones públicas comprueban que la persona es de p_cuenta y el cliente también
-- (_conta_crm_doc_cliente_ok, 42501). Solo lectura de cobros y facturación (cuenta A).
-- Vuelta atrás: supabase/vuelta-atras/20261218T1645_fd9_avisos_ficha.down.sql

-- ── 1 · Los descartes ────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_ficha_aviso_descarte (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  aviso_id text not null check (aviso_id ~ '^[a-z][a-z0-9_]{1,39}$'),
  clave text not null check (length(clave) between 1 and 200),
  huella text not null check (huella ~ '^[0-9a-f]{32}$'),
  motivo text not null check (length(btrim(motivo)) between 3 and 200),
  -- Lo que decía el aviso al descartarlo, para leerlo en Actividad aunque el dato cambie después.
  resumen jsonb not null default '{}'::jsonb check (jsonb_typeof(resumen) = 'object'),
  por uuid,
  por_nombre text,
  at timestamptz not null default now(),
  deshecho_at timestamptz,
  deshecho_por uuid,
  deshecho_por_nombre text,
  check ((deshecho_at is null) = (deshecho_por_nombre is null))
);

comment on table public.conta_crm_ficha_aviso_descarte is
  'FD9 · Avisos de la ficha descartados («Ya está»), con motivo. Vale mientras (aviso_id, clave, huella) coincida con el aviso calculado: si cambia el dato, la huella cambia y el aviso vuelve. Nunca se borra; deshacer marca deshecho_at.';

create unique index if not exists conta_crm_ficha_aviso_descarte_vivo
  on public.conta_crm_ficha_aviso_descarte (account_id, party_id, aviso_id, clave, huella) where deshecho_at is null;
create index if not exists conta_crm_ficha_aviso_descarte_party
  on public.conta_crm_ficha_aviso_descarte (account_id, party_id, at desc);

alter table public.conta_crm_ficha_aviso_descarte enable row level security;
drop policy if exists conta_crm_ficha_aviso_descarte_ver on public.conta_crm_ficha_aviso_descarte;
create policy conta_crm_ficha_aviso_descarte_ver on public.conta_crm_ficha_aviso_descarte for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_ficha_aviso_descarte from anon, authenticated;
grant select on public.conta_crm_ficha_aviso_descarte to authenticated;
grant all on public.conta_crm_ficha_aviso_descarte to service_role;

-- ── 2 y 3 · Los avisos calculados, con su huella ─────────────────────────────────────────────────────────────────────

create or replace function public._conta_crm_ficha_avisos_calc(p_cuenta uuid, p_party uuid, p_hoy date)
returns table (aviso_id text, clave text, huella text, tono text, fecha date, datos jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  -- certificado
  begin
    return query
    select 'certificado'::text, c.id::text,
           md5(concat_ws('|', c.caduca_el, case when c.caduca_el < p_hoy then 'caducado' else 'caduca' end)),
           case when c.caduca_el < p_hoy then 'rojo' else 'ambar' end, c.caduca_el,
           jsonb_build_object('tipo', c.tipo, 'titular', c.titular_nombre, 'caduca_el', c.caduca_el, 'dias', c.caduca_el - p_hoy)
      from public.conta_cyn_certificado c
     where c.account_id = p_cuenta and c.party_id = p_party and c.baja is null and c.sustituido_por is null
       and c.caduca_el < p_hoy + 30
       and not exists (select 1 from public.conta_cyn_certificado o
                        where o.account_id = p_cuenta and o.party_id = p_party and o.tipo = c.tipo and o.id <> c.id
                          and o.baja is null and o.caduca_el >= p_hoy + 30);
  exception when others then
    return query select 'certificado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los certificados');
  end;

  -- tramite_parado
  begin
    return query
    select 'tramite_parado'::text, r.id::text, md5(concat_ws('|', r.paso_id, r.paso_desde)), 'ambar'::text,
           (r.paso_desde at time zone 'Europe/Madrid')::date,
           jsonb_build_object('titulo', r.titulo, 'paso', p.nombre, 'dias', p_hoy - (r.paso_desde at time zone 'Europe/Madrid')::date,
                              'dias_max', p.dias_max, 'url', r.externo_url)
      from public.conta_crm_registro r
      join public.conta_crm_paso p on p.id = r.paso_id and p.account_id = p_cuenta
     where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null
       and (r.party_id = p_party
            or r.externo_id in (select f.tipo || ':' || f.externo_id from public.conta_crm_fuente f
                                 where f.account_id = p_cuenta and f.party_id = p_party))
       and p.cierre is null and p.archivado_at is null and p.dias_max is not null
       and p_hoy - (r.paso_desde at time zone 'Europe/Madrid')::date > p.dias_max;
  exception when others then
    return query select 'tramite_parado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los trámites');
  end;

  -- cuota_distinta
  begin
    return query
    with g as (
      select (select (q->>'importeCent')::int from jsonb_array_elements(coalesce(gc.ficha->'cuotasReferencia', '[]'::jsonb)) q
               where q->>'etiqueta' = 'Cuota mensual' and q->>'importeCent' ~ '^[0-9]{1,9}$' limit 1) as cuota
        from public.conta_gestoria_cliente gc
       where gc.account_id = p_cuenta and gc.party_id = p_party and gc.situacion in ('activo', 'moroso')
    ), r as (
      select rc.mes, rc.cobrado_cent from public.conta_recibo_control rc
       where rc.account_id = p_cuenta and rc.party_id = p_party and rc.estado = 'cobrado' and rc.cobrado_cent > 0
       order by rc.mes desc limit 1
    )
    select 'cuota_distinta'::text, 'cuota'::text, md5(concat_ws('|', g.cuota, r.cobrado_cent)), 'ambar'::text,
           to_date(r.mes || '-01', 'YYYY-MM-DD'),
           jsonb_build_object('cuota_cent', g.cuota, 'cobrado_cent', r.cobrado_cent, 'mes', r.mes)
      from g, r
     where g.cuota > 0
       and abs(r.cobrado_cent - g.cuota) > 100 and abs(r.cobrado_cent - round(g.cuota * 1.21)) > 100;
  exception when others then
    return query select 'cuota_distinta'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'la cuota de Bitrix24');
  end;

  -- duplicado
  begin
    return query
    select 'duplicado'::text, d.id::text, md5(concat_ws('|', d.clase, d.motivo)), 'azul'::text,
           (d.detectado_at at time zone 'Europe/Madrid')::date,
           jsonb_build_object('motivo', d.motivo, 'clase', d.clase,
                              'otro', (select pa.name from public.party pa
                                        where pa.account_id = p_cuenta and pa.id = case when d.a_party = p_party then d.b_party else d.a_party end))
      from public.conta_crm_duplicado d
     where d.account_id = p_cuenta and d.estado = 'abierta' and d.ya_no_at is null and d.clase in ('confirmar', 'revisar')
       and p_party in (d.a_party, d.b_party);
  exception when others then
    return query select 'duplicado'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los duplicados');
  end;

  -- devuelto
  begin
    return query
    with x as (select public._conta_portal_devueltos(p_cuenta, p_party) as j)
    select 'devuelto'::text, 'devueltos'::text,
           md5((select string_agg(e->>'recibo_id' || ':' || (e->>'importe_cent'), ',' order by e->>'recibo_id') from jsonb_array_elements(x.j) e)),
           'rojo'::text,
           (select max((e->>'devuelto_el')::timestamptz at time zone 'Europe/Madrid')::date from jsonb_array_elements(x.j) e),
           jsonb_build_object('recibos', jsonb_array_length(x.j),
                              'total_cent', (select coalesce(sum((e->>'importe_cent')::bigint), 0) from jsonb_array_elements(x.j) e),
                              'meses', (select jsonb_agg(e->>'mes' order by e->>'mes') from jsonb_array_elements(x.j) e))
      from x where jsonb_array_length(x.j) > 0;
  exception when others then
    return query select 'devuelto'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los recibos devueltos');
  end;

  -- retencion
  begin
    return query
    with a as (
      select distinct at2.company_id, at2.codigo from public.conta_cegid_atado at2
       where at2.account_id = p_cuenta and at2.party_id = p_party
    ), par as (
      select a.company_id, f.ejercicio, f.serie, f.codigo as factura, round(f.base * 100)::bigint as base_cent,
             coalesce(f.retencion, 0) > 0 as cegid_con, c.gc_id, round(c.importe * 100)::bigint as cobro_cent, c.fecha
        from a
        cross join lateral (
          select * from public.conta_cegid_factura f
           where f.company_id = a.company_id and f.account_id = p_cuenta and f.cliente = a.codigo and f.base > 0
           order by f.ejercicio desc, f.fecha_cegid desc nulls last, f.codigo desc limit 1) f
        cross join lateral (
          select g.gc_id, g.importe, g.fecha from public.conta_gc_cobro g
            join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
            join public.conta_cobro_cliente cc on cc.company_id = m.company_id and cc.gc_cliente_id = m.gc_cliente_id
           where g.company_id = a.company_id and g.account_id = p_cuenta and cc.party_id = p_party
             and g.estado in ('confirmed', 'paid_out')
           order by g.fecha desc nulls last, g.gc_id desc limit 1) c
    )
    select 'retencion'::text, par.company_id::text,
           md5(concat_ws('|', par.ejercicio, par.serie, par.factura, par.gc_id, par.cegid_con)), 'ambar'::text, par.fecha,
           jsonb_build_object('cegid_con', par.cegid_con, 'factura', par.serie || '/' || par.factura, 'base_cent', par.base_cent,
                              'cobro_cent', par.cobro_cent, 'cobro_el', par.fecha)
      from par
     where not exists (select 1 from public.conta_cegid_retencion_aceptada ra
                        where ra.company_id = par.company_id and ra.gc_id = par.gc_id)
       and ((par.cegid_con and abs(par.cobro_cent - round(par.base_cent * 1.21)) <= 2)
         or (not par.cegid_con and abs(par.cobro_cent - round(par.base_cent * 1.06)) <= 2));
  exception when others then
    return query select 'retencion'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'la retención de Cegid');
  end;

  -- sin_mandato
  begin
    return query
    select 'sin_mandato'::text, cc.company_id::text, md5(concat_ws('|', cc.company_id, coalesce(cc.gc_cliente_id, '-'), 'sin')),
           'ambar'::text, p_hoy,
           jsonb_build_object('empresa', (select coalesce(co.trade_name, co.legal_name) from public.company co where co.id = cc.company_id and co.account_id = p_cuenta))
      from public.conta_cobro_cliente cc
     where cc.account_id = p_cuenta and cc.party_id = p_party and cc.forma_cobro = 'gocardless'
       and exists (select 1 from public.conta_gestoria_cliente g
                    where g.account_id = p_cuenta and g.party_id = p_party and g.situacion in ('activo', 'moroso'))
       and not exists (select 1 from public.conta_mandato m
                        where m.account_id = p_cuenta and m.company_id = cc.company_id and m.party_id = p_party
                          and m.status = 'firmado' and m.cancelled_at is null)
       and not exists (select 1 from public.conta_gc_mandato gm
                        where gm.company_id = cc.company_id and gm.account_id = p_cuenta and cc.gc_cliente_id is not null
                          and gm.gc_cliente_id = cc.gc_cliente_id
                          and gm.estado in ('active', 'pending_submission', 'submitted', 'pending_customer_approval'));
  exception when others then
    return query select 'sin_mandato'::text, 'error'::text, md5('error'), 'gris'::text, p_hoy, jsonb_build_object('fuente', 'los mandatos SEPA');
  end;
end $$;

comment on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) is
  'FD9 · Los avisos de serie de la ficha de un cliente, con su huella (md5 de lo que los dispara). Sin comprobar quién llama: solo la usan las funciones públicas de FD9 y el recuento de la tanda.';

-- ── 4 · Lo que lee la ficha ──────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_ficha_avisos(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  return jsonb_build_object(
    'hoy', public._conta_crm_hoy(),
    'avisos', coalesce((
      select jsonb_agg(jsonb_build_object('aviso_id', a.aviso_id, 'clave', a.clave, 'huella', a.huella, 'tono', a.tono,
               'fecha', a.fecha, 'datos', a.datos,
               'descarte', (select jsonb_build_object('id', d.id, 'por_nombre', d.por_nombre, 'at', d.at, 'motivo', d.motivo)
                              from public.conta_crm_ficha_aviso_descarte d
                             where d.account_id = p_cuenta and d.party_id = p_party and d.aviso_id = a.aviso_id
                               and d.clave = a.clave and d.huella = a.huella and d.deshecho_at is null))
             order by a.aviso_id, a.clave)
        from public._conta_crm_ficha_avisos_calc(p_cuenta, p_party, public._conta_crm_hoy()) a), '[]'::jsonb),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'aviso_id', d.aviso_id, 'motivo', d.motivo, 'resumen', d.resumen,
               'por_nombre', d.por_nombre, 'at', d.at, 'deshecho_at', d.deshecho_at, 'deshecho_por_nombre', d.deshecho_por_nombre)
             order by d.at desc)
        from (select * from public.conta_crm_ficha_aviso_descarte x
               where x.account_id = p_cuenta and x.party_id = p_party order by x.at desc limit 200) d), '[]'::jsonb));
end $$;

-- ── 5 · Descartar y deshacer ─────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_ficha_aviso_descartar(p_cuenta uuid, p_party uuid, p_aviso text, p_clave text,
  p_huella text, p_motivo text, p_resumen jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe un motivo corto (de 3 a 200 letras).' using errcode = '22023';
  end if;
  if not exists (select 1 from public._conta_crm_ficha_avisos_calc(p_cuenta, p_party, public._conta_crm_hoy()) a
                  where a.aviso_id = p_aviso and a.clave = p_clave and a.huella = p_huella and a.tono <> 'gris') then
    raise exception 'Ese aviso ya ha cambiado: vuelve a abrir la ficha.' using errcode = 'P0002';
  end if;
  insert into public.conta_crm_ficha_aviso_descarte (account_id, party_id, aviso_id, clave, huella, motivo, resumen, por, por_nombre)
  values (p_cuenta, p_party, p_aviso, p_clave, p_huella, v_motivo,
          case when jsonb_typeof(p_resumen) = 'object' then p_resumen else '{}'::jsonb end, auth.uid(), public.conta_nombre_actor())
  on conflict (account_id, party_id, aviso_id, clave, huella) where deshecho_at is null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conta_crm_ficha_aviso_descarte
     where account_id = p_cuenta and party_id = p_party and aviso_id = p_aviso and clave = p_clave and huella = p_huella and deshecho_at is null;
    return jsonb_build_object('id', v_id, 'frase', 'Ya estaba descartado.');
  end if;
  return jsonb_build_object('id', v_id, 'frase', format('Descartado para todos: «%s». Queda en Actividad.', v_motivo));
end $$;

create or replace function public.conta_crm_ficha_aviso_deshacer(p_cuenta uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.conta_crm_ficha_aviso_descarte;
begin
  select * into d from public.conta_crm_ficha_aviso_descarte where id = p_id and account_id = p_cuenta;
  if d.id is null then raise exception 'Ese descarte no es de esta cuenta.' using errcode = '42501'; end if;
  perform public._conta_crm_doc_cliente_ok(p_cuenta, d.party_id);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  if auth.uid() is not null and d.por is distinct from auth.uid() and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien lo descartó o un administrador del CRM lo vuelve a mostrar.' using errcode = '42501';
  end if;
  if d.deshecho_at is not null then return jsonb_build_object('id', d.id, 'frase', 'Ya se había vuelto a mostrar.'); end if;
  update public.conta_crm_ficha_aviso_descarte set deshecho_at = now(), deshecho_por = auth.uid(), deshecho_por_nombre = coalesce(public.conta_nombre_actor(), 'Sistema')
   where id = d.id;
  return jsonb_build_object('id', d.id, 'frase', 'El aviso vuelve a salir para todos.');
end $$;

revoke all on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public._conta_crm_ficha_avisos_calc(uuid, uuid, date) to service_role;
revoke all on function public.conta_crm_ficha_avisos(uuid, uuid) from public, anon;
revoke all on function public.conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb) from public, anon;
revoke all on function public.conta_crm_ficha_aviso_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_ficha_avisos(uuid, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb) to authenticated, service_role;
grant execute on function public.conta_crm_ficha_aviso_deshacer(uuid, uuid) to authenticated, service_role;
