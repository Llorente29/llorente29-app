-- supabase/migrations/20261220T0230_bp84de_cuo3_vigilar_cuotas.sql
--
-- CUO3 · LA VIGILANCIA DE CADA NOCHE: aprobado = avisado = GoCardless (cobro/seleccion/CUO3_especificacion.md). Amplía la de CB5
-- (conta_cobro_vigilancia_config); no crea otra configuración. SOLO AÑADE: dos tablas (una con la fila del 11/01 de Anny), tres funciones y un cron.
-- Nada de lo que existe cambia; nada en el camino del pedido; no escribe en ninguna tabla de cobro ni de facturas; no manda nada a clientes
-- (solo un correo interno a Julio por la cola de avisos, kind 'cobro_vigilar').
--
--   conta_cuota_vigilancia_hasta               · último día de la vigilancia de cuotas (Anny: 11/01/2027, el último cargo). La ventana de CB5 (hasta) no cambia.
--   conta_cuota_vigilancia_foto                · la foto de cada noche, una fila por cliente: lo que cobra Sumied, lo que cobra GoCardless y sus conceptos.
--   conta_pantalla_clientes_servicio(empresa)  · lo mismo que lee la pantalla, para la vuelta de la noche (solo servicio; firma como un administrador de la cuenta).
--   conta_cuotas_vigilar_guardar(...)          · recibe lo que calcula conta-cobro (la MISMA función que la nota y la aprobación), guarda la foto,
--                                                compara con la noche anterior, con lo aprobado (CUO2), con el aviso (C2) y con los cargos de GoCardless,
--                                                y manda cada noche UN correo interno: «Todo igual que ayer: N cuotas, X €» o la lista de lo que falla o cambia.
--   conta_cuotas_vigilar_despertar(noche)      · cron 04:00 UTC (tras la lectura nocturna de GoCardless): llama a conta-cobro (x-cron-secret) por empresa vigilada.
-- Las comprobaciones, por orden de lo que pasa en el mes:
--   1 · Antes de la pausa: cada cliente de Sumied = lo que cobra GoCardless (al céntimo). 2 · Tras aprobar: lo calculado = lo aprobado, y lo cambiado tras aprobar
--   (aunque lo cambie quien aprueba). 3 · Tras el aviso: nota = importe avisado; cargo en GoCardless = importe avisado; suscripción reanudada o cargo creado fuera de Sumied.
-- Regla 9: todo por la cuenta de la empresa. Solo el servicio. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261220T0230_bp84de_cuo3_vigilar_cuotas.down.sql

create table if not exists public.conta_cuota_vigilancia_hasta (
  company_id uuid primary key references public.company(id) on delete cascade,
  hasta      date not null
);
comment on table public.conta_cuota_vigilancia_hasta is
  'CUO3 · Último día de la vigilancia de las cuotas de una empresa (Anny: 11/01/2027, el último cargo); sin fila, vale «hasta» de CB5. Solo el servicio.';
alter table public.conta_cuota_vigilancia_hasta enable row level security;
revoke all on table public.conta_cuota_vigilancia_hasta from public, anon, authenticated;
grant all on table public.conta_cuota_vigilancia_hasta to service_role;
insert into public.conta_cuota_vigilancia_hasta (company_id, hasta)
select c.id, date '2027-01-11' from public.company c
 where c.id::text like 'dc43e21d-%' and c.account_id <> '00000000-0000-0000-0000-000000000001'
on conflict (company_id) do nothing;

create table if not exists public.conta_cuota_vigilancia_foto (
  company_id  uuid not null references public.company(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  noche       date not null,
  mes         text not null,
  party_id    uuid not null,
  cliente     text,
  cobrar_cent bigint not null,
  gc_cent     bigint,
  conceptos   text,
  lineas      text[] not null default '{}',
  foto_at     timestamptz not null default now(),
  primary key (company_id, noche, party_id)
);
comment on table public.conta_cuota_vigilancia_foto is
  'CUO3 · La foto de cada noche de las cuotas de un mes: por cliente, lo que cobra Sumied, lo que cobra GoCardless y sus conceptos. Solo el servicio.';
alter table public.conta_cuota_vigilancia_foto enable row level security;
revoke all on table public.conta_cuota_vigilancia_foto from public, anon, authenticated;
grant all on table public.conta_cuota_vigilancia_foto to service_role;

-- ── Lo que lee la pantalla, para la vuelta de la noche ───────────────────────
create or replace function public.conta_pantalla_clientes_servicio(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_user uuid; v_claims text; v_activa text; v_r jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo la vuelta del servidor entra por aquí.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select up.user_id into v_user from public.user_profiles up
   where up.account_id = v_cuenta and up.active and up.role = any (array['admin', 'manager']) order by up.user_id limit 1;
  if v_user is null then raise exception 'La cuenta no tiene administrador ni encargado activo.' using errcode = '55000'; end if;
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_user::text || ':' || v_cuenta::text, true);
  v_r := public.conta_pantalla_clientes(v_cuenta);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  return v_r;
end $$;
comment on function public.conta_pantalla_clientes_servicio(uuid) is 'CUO3 · conta_pantalla_clientes para la vuelta de la noche: solo servicio, solo lectura.';
revoke all on function public.conta_pantalla_clientes_servicio(uuid) from public, anon, authenticated;
grant execute on function public.conta_pantalla_clientes_servicio(uuid) to service_role;

-- ── La comparación y el correo ──────────────────────────────────────────────
create or replace function public.conta_cuotas_vigilar_guardar(p_company uuid, p_mes text, p_noche date, p_clientes jsonb, p_problemas jsonb, p_pausada boolean, p_fuera jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.conta_cobro_vigilancia_config; v_empresa text; v_prev date; v_prev_at timestamptz;
  v_n int; v_total bigint; v_a public.conta_cuota_aprobacion; v_r record; v_txt text;
  v_t1 text := ''; v_t2 text := ''; v_t3 text := ''; v_tc text := ''; v_k1 int := 0; v_k2 int := 0; v_k3 int := 0; v_kc int := 0;
  v_avisado bigint; v_hay_aviso boolean := false; v_cent bigint; v_gc bigint; v_msg text; v_asunto text; v_id bigint; v_alertas int;
  v_mes_txt text; v_tf text := ''; v_kf int := 0; v_tn text := ''; v_kn int := 0; v_gcsub bigint; v_nsub int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'La vigilancia de cuotas la pasa solo el servidor.' using errcode = '42501'; end if;
  if jsonb_typeof(p_clientes) <> 'array' or jsonb_typeof(coalesce(p_problemas, '[]'::jsonb)) <> 'array' then raise exception 'Faltan los clientes del mes.' using errcode = '22023'; end if;
  select c.* into k from public.conta_cobro_vigilancia_config c
   where c.company_id = p_company and c.activa and c.mes = p_mes and p_noche between c.desde and coalesce((select h.hasta from public.conta_cuota_vigilancia_hasta h where h.company_id = c.company_id), c.hasta);
  if k.company_id is null then return jsonb_build_object('hace', false, 'motivo', 'fuera de la ventana'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cuotas_vigilar:' || p_company::text || ':' || p_noche::text, 0));
  select coalesce(co.trade_name, co.legal_name) into v_empresa from public.company co where co.id = p_company and co.account_id = k.account_id;
  v_mes_txt := public._conta_cobro_mes_texto(p_mes);

  -- La foto de esta noche (se rehace si se pasa dos veces).
  delete from public.conta_cuota_vigilancia_foto where company_id = p_company and noche = p_noche;
  insert into public.conta_cuota_vigilancia_foto (company_id, account_id, noche, mes, party_id, cliente, cobrar_cent, gc_cent, conceptos, lineas)
  select p_company, k.account_id, p_noche, p_mes, (c ->> 'party_id')::uuid, c ->> 'cliente', (c ->> 'cobrar_cent')::bigint, nullif(c ->> 'gc_cent', '')::bigint,
         (select string_agg(x, ' + ' order by x) from unnest(public._conta_cuota_conceptos(c -> 'lineas')) x),
         coalesce((select array_agg(l ->> 'asignacionId' order by l ->> 'asignacionId') from jsonb_array_elements(coalesce(c -> 'lineas', '[]'::jsonb)) l where nullif(l ->> 'asignacionId', '') is not null), '{}')
    from jsonb_array_elements(p_clientes) c where nullif(c ->> 'party_id', '') is not null and nullif(c ->> 'cobrar_cent', '') is not null
  on conflict do nothing;
  delete from public.conta_cuota_vigilancia_foto where company_id = p_company and noche < p_noche - 40;
  select count(*), coalesce(sum(cobrar_cent), 0) into v_n, v_total from public.conta_cuota_vigilancia_foto where company_id = p_company and noche = p_noche;
  select max(f.noche) into v_prev from public.conta_cuota_vigilancia_foto f where f.company_id = p_company and f.mes = p_mes and f.noche < p_noche;
  if v_prev is not null then select max(foto_at) into v_prev_at from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = v_prev; end if;

  -- 1 · Antes de la pausa: cada cliente = GoCardless, al céntimo (lo calcula conta-cobro con la vara de la aprobación).
  if not coalesce(p_pausada, false) then
    select count(*), coalesce(string_agg(format('• %s: %s', coalesce(x ->> 'cliente', '—'), x ->> 'motivo'), E'\n'), '') into v_k1, v_t1
      from (select x from jsonb_array_elements(coalesce(p_problemas, '[]'::jsonb)) x limit 40) s;
    v_k1 := jsonb_array_length(coalesce(p_problemas, '[]'::jsonb));
  end if;

  -- 2 · Tras aprobar: lo calculado hoy = lo aprobado; y todo cambio tras aprobar (aunque sea de quien aprueba).
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  if v_a.id is not null then
    for v_r in
      select coalesce(n ->> 'cliente', o ->> 'cliente', '—') cliente, o is null as nuevo, n is null as sin_hoy,
             (o ->> 'cobrar_cent')::bigint antes, (n ->> 'cobrar_cent')::bigint despues,
             public._conta_cuota_conceptos(o -> 'lineas') ca, public._conta_cuota_conceptos(n -> 'lineas') cd
        from (select c as n, (c ->> 'party_id') as pid from jsonb_array_elements(p_clientes) c) nn
        full join (select c as o, (c ->> 'party_id') as pid from jsonb_array_elements(v_a.clientes) c) oo on oo.pid = nn.pid
       where o is null or n is null or (o ->> 'cobrar_cent')::bigint is distinct from (n ->> 'cobrar_cent')::bigint
          or public._conta_cuota_conceptos(o -> 'lineas') is distinct from public._conta_cuota_conceptos(n -> 'lineas')
       order by 1
    loop
      v_k2 := v_k2 + 1;
      if v_k2 <= 40 then
        v_t2 := v_t2 || format(E'• %s: %s\n', v_r.cliente,
          case when v_r.nuevo then 'no estaba en lo aprobado (ahora ' || public._conta_cuota_euros(v_r.despues) || ')'
               when v_r.sin_hoy then 'estaba aprobado (' || public._conta_cuota_euros(v_r.antes) || ') y ya no tiene cuota'
               when v_r.antes is distinct from v_r.despues then 'aprobado ' || public._conta_cuota_euros(v_r.antes) || ', ahora ' || public._conta_cuota_euros(v_r.despues)
               else 'cambian sus conceptos: aprobado «' || array_to_string(v_r.ca, ' + ') || '», ahora «' || array_to_string(v_r.cd, ' + ') || '»' end);
      end if;
    end loop;
    for v_r in
      select c.tabla, c.origen, coalesce(c.quien_name, 'sin nombre') quien, c.cuando, left(coalesce(c.antes::text, '—'), 110) antes, left(coalesce(c.despues::text, '—'), 110) despues,
             coalesce((select f.name from public.party f where f.id = c.party_id), 'precio general') cliente
        from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.resuelta_at is null order by c.cuando
    loop
      v_kc := v_kc + 1;
      if v_kc <= 40 then
        v_tc := v_tc || format(E'• Cambiada tras aprobar · %s · %s (%s, %s): antes %s → después %s\n', v_r.cliente, v_r.tabla, v_r.origen, v_r.quien, v_r.antes, v_r.despues);
      end if;
    end loop;
  end if;

  -- 2b · Aprobado = nota: la nota guardada de cada cliente frente a lo aprobado (la misma comparación que frena la nota, el aviso y el cargo).
  for v_r in select p.name cliente, f.o_motivo motivo from public._conta_cuota_frenan(p_company, p_mes) f join public.party p on p.id = f.o_party and p.account_id = k.account_id order by p.name loop
    v_kn := v_kn + 1;
    if v_kn <= 40 then v_tn := v_tn || format(E'• %s: %s\n', v_r.cliente, v_r.motivo); end if;
  end loop;
  -- 2c · Notas paradas con cobro en GoCardless (conta-cobro las deja fuera de la comparación): antes de la pausa, es un aviso.
  if not coalesce(p_pausada, false) then
    for v_r in select x ->> 'cliente' cliente, x ->> 'motivo' motivo from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x order by 1 loop
      v_kf := v_kf + 1;
      if v_kf <= 40 then v_tf := v_tf || format(E'• %s: %s\n', coalesce(v_r.cliente, '—'), v_r.motivo); end if;
    end loop;
  end if;

  -- 3 · Tras el aviso (C2): nota = avisado; cargo en GoCardless = avisado; nada reanudado ni cargado fuera de Sumied.
  for v_r in
    select r.id, r.numero, r.party_id, coalesce(r.cobrar_cent, r.total_cent)::bigint cent, r.gc_cobro_id, r.estado, p.name cliente
      from public.conta_recibo r join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is not null and r.anulada_motivo is null
     order by p.name
  loop
    select nullif(e.detalle ->> 'total_cent', '')::bigint into v_avisado
      from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
    if exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo') then v_hay_aviso := true; end if;
    if v_avisado is not null and v_avisado <> v_r.cent then
      v_k3 := v_k3 + 1;
      if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y la nota dice %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_r.cent)); end if;
    end if;
    if v_r.gc_cobro_id is null and v_avisado is not null and not coalesce(p_pausada, false) then
      -- Cobra la suscripción de GoCardless: lo que cobrará (proximo_cobro_importe, como el candado del cargo) = lo avisado.
      select count(*), coalesce(sum(round(s.proximo_cobro_importe * 100)), 0)::bigint into v_nsub, v_gcsub
        from public.conta_cobro_cliente cc join public.conta_gc_suscripcion s on s.company_id = cc.company_id and s.gc_cliente_id = cc.gc_cliente_id
       where cc.company_id = p_company and cc.party_id = v_r.party_id and cc.gc_cliente_id is not null
         and s.estado = 'active' and s.proximo_cobro_fecha is not null and to_char(s.proximo_cobro_fecha, 'YYYY-MM') = p_mes;
      if v_nsub > 0 and v_gcsub <> v_avisado then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y la suscripción de GoCardless cobrará %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_gcsub)); end if;
      end if;
    end if;
    if v_r.gc_cobro_id is not null then
      select round(b.importe * 100)::bigint into v_gc from public.conta_gc_cobro b where b.company_id = p_company and b.gc_id = v_r.gc_cobro_id;
      if v_avisado is null then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): tiene cargo en GoCardless y no consta su aviso con importe\n', v_r.cliente, v_r.numero); end if;
      elsif v_gc is not null and v_gc <> v_avisado then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y el cargo en GoCardless es de %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_gc)); end if;
      end if;
    end if;
  end loop;
  -- Suscripción reanudada fuera de Sumied: lo último que hizo Sumied fue pausarla y hoy está activa.
  for v_r in
    select s.gc_id, coalesce(s.nombre, s.gc_id) nombre, coalesce(u.cliente, s.gc_cliente_id) cliente
      from public.conta_gc_suscripcion s
      join (select distinct on (gc_suscripcion_id) gc_suscripcion_id, accion, estado, cliente from public.conta_cobro_pausa
             where company_id = p_company and estado <> 'saltada' order by gc_suscripcion_id, creado_at desc) u on u.gc_suscripcion_id = s.gc_id
     where s.company_id = p_company and s.estado = 'active' and u.accion = 'pausar' and u.estado = 'hecha'
     order by 3
  loop
    v_k3 := v_k3 + 1;
    if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s: la suscripción «%s» la pausó Sumied y hoy está activa en GoCardless (reanudada fuera de Sumied)\n', coalesce(v_r.cliente, '—'), v_r.nombre); end if;
  end loop;
  -- Cargo creado fuera de Sumied: un cobro del mes que no viene de una suscripción ni de un recibo de Sumied (solo cuando Sumied ya avisó o ya cobra él).
  if v_hay_aviso or coalesce(p_pausada, false) then
    for v_r in
      select b.gc_id, round(b.importe * 100)::bigint cent, b.fecha, coalesce(cl.nombre, b.mandato_gc_id) cliente
        from public.conta_gc_cobro b
        left join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
        left join public.conta_gc_cliente cl on cl.company_id = b.company_id and cl.gc_id = m.gc_cliente_id
       where b.company_id = p_company and to_char(b.fecha, 'YYYY-MM') = p_mes and b.suscripcion_gc_id is null
         and coalesce(b.estado, '') not in ('cancelled', 'failed', 'customer_approval_denied')
         and not exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.gc_cobro_id = b.gc_id)
       order by 4
    loop
      v_k3 := v_k3 + 1;
      if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s: cargo de %s el %s en GoCardless que no es de ninguna nota de Sumied (creado fuera de Sumied)\n', coalesce(v_r.cliente, '—'), public._conta_cuota_euros(v_r.cent), to_char(v_r.fecha, 'DD/MM')); end if;
    end loop;
  end if;

  -- Lo que ha cambiado desde ayer, con quién (el registro de cambios de conta_gestoria_cambio).
  declare v_cambian int := 0; v_tx text := ''; v_q text;
  begin
    if v_prev is not null then
      for v_r in
        select coalesce(n.cliente, o.cliente, '—') cliente, o.party_id is null as nuevo, n.party_id is null as sin_hoy,
               o.cobrar_cent antes, n.cobrar_cent despues, o.conceptos ca, n.conceptos cd, o.gc_cent gca, n.gc_cent gcd,
               coalesce(o.lineas, '{}') || coalesce(n.lineas, '{}') lns
          from (select * from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = p_noche) n
          full join (select * from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = v_prev) o on o.party_id = n.party_id
         where o.party_id is null or n.party_id is null or o.cobrar_cent <> n.cobrar_cent or o.conceptos is distinct from n.conceptos or o.gc_cent is distinct from n.gc_cent
         order by 1
      loop
        v_cambian := v_cambian + 1;
        if v_cambian <= 40 then
          select string_agg(distinct coalesce(g.quien_name, 'sin nombre'), ', ') into v_q from public.conta_gestoria_cambio g
           where g.account_id = k.account_id and g.cuando > v_prev_at and g.registro_id::text = any (v_r.lns);
          v_tx := v_tx || format(E'• %s · %s: antes %s, ahora %s · quién: %s\n', v_r.cliente,
            coalesce(nullif(case when v_r.nuevo then v_r.cd when v_r.sin_hoy then v_r.ca else coalesce(v_r.cd, v_r.ca) end, ''), 'sin concepto'),
            case when v_r.nuevo then 'no estaba' else public._conta_cuota_euros(v_r.antes) || case when v_r.gca is not null then ' (GoCardless ' || public._conta_cuota_euros(v_r.gca) || ')' else '' end end,
            case when v_r.sin_hoy then 'ya no está' else public._conta_cuota_euros(v_r.despues) || case when v_r.gcd is not null then ' (GoCardless ' || public._conta_cuota_euros(v_r.gcd) || ')' else '' end end,
            coalesce(v_q, 'no consta en el registro de cambios (cambio de GoCardless, de la tarifa o de otra vía)'));
        end if;
      end loop;
    end if;

    v_alertas := v_k1 + v_k2 + v_k3 + v_kc + v_kn + v_kf;
    v_asunto := case when v_alertas > 0 then format('Cuotas de %s (%s): %s avisos de vigilancia', v_empresa, p_mes, v_alertas)
                     when v_prev is null then format('Cuotas de %s (%s): primera noche de vigilancia, sin avisos', v_empresa, p_mes)
                     when v_cambian > 0 then format('Cuotas de %s (%s): %s cambios desde ayer', v_empresa, p_mes, v_cambian)
                     else format('Cuotas de %s (%s): todo igual que ayer', v_empresa, p_mes) end;
    v_msg := case when v_alertas = 0 and v_cambian = 0 and v_prev is not null then format(E'Todo igual que ayer: %s cuotas, %s.\n', v_n, public._conta_cuota_euros(v_total))
                  else format(E'Vigilancia nocturna de las cuotas de %s para %s (noche del %s): %s clientes, %s.\n', v_empresa, v_mes_txt, to_char(p_noche, 'DD/MM/YYYY'), v_n, public._conta_cuota_euros(v_total)) end
          || case when v_prev is null then E'(Primera noche: no hay noche anterior con la que comparar.)\n' else '' end
          || case when v_k1 > 0 then format(E'\nNO CUADRAN CON GOCARDLESS (%s):\n', v_k1) || v_t1 else '' end
          || case when coalesce(p_pausada, false) then E'\nSumied ya pausó las suscripciones: desde ahí manda lo aprobado y no se compara con GoCardless.\n' else '' end
          || case when v_k2 > 0 then format(E'\nCAMBIADO RESPECTO A LO APROBADO (%s):\n', v_k2) || v_t2 else '' end
          || case when v_kc > 0 then format(E'\nCAMBIADAS TRAS APROBAR (%s):\n', v_kc) || v_tc else '' end
          || case when v_kn > 0 then format(E'\nLA NOTA NO ES LO APROBADO (%s):\n', v_kn) || v_tn else '' end
          || case when v_kf > 0 then format(E'\nNOTAS PARADAS CON COBRO EN GOCARDLESS (%s):\n', v_kf) || v_tf else '' end
          || case when v_k3 > 0 then format(E'\nDESPUÉS DEL AVISO (%s):\n', v_k3) || v_t3 else '' end
          || case when v_cambian > 0 then format(E'\nCAMBIOS DESDE LA NOCHE DEL %s (%s):\n', to_char(v_prev, 'DD/MM/YYYY'), v_cambian) || v_tx else '' end
          || case when v_a.id is null then E'\nEl cobro de este mes aún no está aprobado.\n' else '' end
          || E'\nEste correo es interno: no ha salido nada a clientes.';
    v_id := public.encolar_alerta('cobro_vigilar', v_asunto, v_msg, 'cuotas_vigilar-' || p_company::text || '-' || to_char(p_noche, 'YYYY-MM-DD'),
                                  interval '20 hours', null, null, null, 'critico');
    return jsonb_build_object('hace', true, 'noche', p_noche, 'clientes', v_n, 'total_cent', v_total, 'avisos', v_alertas, 'cambios', v_cambian, 'correo', v_id is not null);
  end;
end $$;
comment on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) is
  'CUO3 · Guarda la foto de las cuotas de la noche y manda UN correo interno: todo igual que ayer, o lo que no cuadra con GoCardless, lo cambiado tras aprobar y lo que no es lo avisado. Solo servicio.';
revoke all on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) to service_role;


-- ── Si la vuelta falla, se dice (el silencio no es «bien») ──────────────────
create or replace function public.conta_cuotas_vigilar_fallo(p_company uuid, p_mes text, p_noche date, p_codigo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_empresa text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor avisa de un fallo de la vigilancia.' using errcode = '42501'; end if;
  select coalesce(co.trade_name, co.legal_name) into v_empresa from public.company co where co.id = p_company;
  return public.encolar_alerta('cobro_vigilar', format('No se pudo vigilar las cuotas de %s (%s)', coalesce(v_empresa, 'una empresa'), p_mes),
    format(E'La vigilancia nocturna de las cuotas de %s para %s no ha podido pasar la noche del %s (%s). Revisa «Cuotas del mes» a mano. Este correo es interno.', coalesce(v_empresa, 'la empresa'), p_mes, to_char(p_noche, 'DD/MM/YYYY'), left(coalesce(p_codigo, 'error'), 40)),
    'cuotas_vigilar-fallo-' || p_company::text || '-' || to_char(p_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
end $$;
revoke all on function public.conta_cuotas_vigilar_fallo(uuid, text, date, text) from public, anon, authenticated;
grant execute on function public.conta_cuotas_vigilar_fallo(uuid, text, date, text) to service_role;

-- ── El despertar de cada noche ──────────────────────────────────────────────
create or replace function public.conta_cuotas_vigilar_despertar(p_noche date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date); k record; v_secreto text; v_n int := 0;
begin
  for k in select c.company_id, c.mes from public.conta_cobro_vigilancia_config c where c.activa and v_noche between c.desde and coalesce((select h.hasta from public.conta_cuota_vigilancia_hasta h where h.company_id = c.company_id), c.hasta) loop
    -- Si anoche (dentro de la ventana) no quedó foto, se dice: el silencio no es «bien».
    if v_noche - 1 >= (select c2.desde from public.conta_cobro_vigilancia_config c2 where c2.company_id = k.company_id)
       and not exists (select 1 from public.conta_cuota_vigilancia_foto f where f.company_id = k.company_id and f.mes = k.mes and f.noche = v_noche - 1) then
      perform public.conta_cuotas_vigilar_fallo(k.company_id, k.mes, v_noche - 1, 'sin foto de esa noche');
    end if;
    if v_secreto is null then
      select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
      if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-cobro.' using errcode = '55000'; end if;
    end if;
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-cobro',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('accion', 'vigilar_cuotas', 'empresa', k.company_id, 'mes', k.mes, 'noche', v_noche), timeout_milliseconds := 150000);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('noche', v_noche, 'empresas', v_n);
end $$;
comment on function public.conta_cuotas_vigilar_despertar(date) is 'CUO3 · Cron diario: despierta a conta-cobro («vigilar_cuotas») por cada empresa vigilada esa noche.';
revoke all on function public.conta_cuotas_vigilar_despertar(date) from public, anon, authenticated;
grant execute on function public.conta_cuotas_vigilar_despertar(date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cuotas-vigilar') then perform cron.unschedule('conta-cuotas-vigilar'); end if;
    perform cron.schedule('conta-cuotas-vigilar', '0 4 * * *', $cron$select public.conta_cuotas_vigilar_despertar()$cron$);
  end if;
end $$;
