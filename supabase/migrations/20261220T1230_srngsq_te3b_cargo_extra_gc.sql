-- supabase/migrations/20261220T1230_srngsq_te3b_cargo_extra_gc.sql
--
-- cambia: public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb) · prueba: supabase/staging/sql/20261220_srngsq_te3b_cargo_extra_gc_prueba.sql
--
-- TE3b · El aviso y el cargo de la nota extra en GoCardless (spec: TE3_especificacion.md). SIN tocar «comprobar/enviar» del mes ni conta_recibo.
--
--   · AÑADE cuatro funciones, todas solo del servidor (las llaman conta-cobro-aviso y conta-cobro):
--       conta_extra_nota_avisada(nota, total, cargo_el, para, gmail, por)  · apunta el aviso: emitida → avisada, con lo avisado (total y día) en el historial.
--       conta_extra_nota_candado(nota, total, cargo_el, pruebas)           · el candado del cargo: avisada, mismo total y día que el aviso, día ≥ hoy + 2 hábiles SEPA, mandato vivo.
--       conta_extra_nota_enviada(nota, cobro, estado, cargo_el, ...)       · apunta el cargo creado en GoCardless: avisada → enviada.
--       conta_extra_nota_fallo(nota, frase, por)                           · apunta en el historial que algo no salió, sin cambiar de estado.
--   · CAMBIA EN CALIENTE conta_cuotas_vigilar_guardar (CUO3): el cargo de una nota extra no es un «cargo creado fuera de Sumied».
--     Solo se añade una línea al «not exists»; con 0 notas extra con cobro, el resultado es idéntico. Respaldo antes, byte a byte en la vuelta atrás.
-- No cobra, no avisa a nadie y no cambia ninguna fila existente. Vuelta atrás: supabase/vuelta-atras/20261220T1230_srngsq_te3b_cargo_extra_gc.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)', '20261220T1230_srngsq_te3b_cargo_extra_gc');

-- ── 2 · El aviso, apuntado ──────────────────────────────────────────────────────────────────────────────────────
-- Lo avisado (total y día de cargo) queda en el historial: el candado lo compara con lo que saldría. Un segundo aviso (repetido) vale igual.
create or replace function public.conta_extra_nota_avisada(p_nota uuid, p_total_cent integer, p_cargo_el date, p_para text, p_gmail text, p_por_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if n.estado not in ('emitida', 'avisada') then raise exception 'La nota % no está por avisar (está «%»).', coalesce(n.numero, n.id::text), n.estado using errcode = '22023'; end if;
  if n.numero is null or n.cargo_el is null then raise exception 'La nota no está emitida: no se avisa.' using errcode = '22023'; end if;
  if p_total_cent is distinct from n.total_cent or p_cargo_el is distinct from n.cargo_el then
    raise exception 'Lo avisado (% el %) no es la nota (% el %): no se apunta.', p_total_cent, p_cargo_el, n.total_cent, n.cargo_el using errcode = '22023';
  end if;
  update public.conta_extra_nota set estado = 'avisada', aviso_at = now(), updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'avisada',
    format('Aviso de cargo %s enviado a %s (%s, cargo el %s).', n.numero, coalesce(p_para, '—'), public._conta_gestoria_euros(n.total_cent / 100.0), to_char(n.cargo_el, 'DD/MM')),
    jsonb_build_object('para', p_para, 'gmail', p_gmail, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el), coalesce(p_por_name, 'Sumied'));
  return jsonb_build_object('numero', n.numero, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el);
end $$;
revoke all on function public.conta_extra_nota_avisada(uuid, integer, date, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_avisada(uuid, integer, date, text, text, text) to service_role;

-- ── 3 · El candado del cargo ─────────────────────────────────────────────────────────────────────────────────────
-- Solo lee. Devuelve { ok, motivo } y, si vale, lo que hace falta para crear el cargo. p_pruebas: en el sandbox el cargo va «lo antes posible» y no se mira el día.
create or replace function public.conta_extra_nota_candado(p_nota uuid, p_total_cent integer, p_cargo_el date, p_pruebas boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_mandato text; v_gc text; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_d date; v_n int := 0; v_av record;
begin
  select * into n from public.conta_extra_nota where id = p_nota;
  if n.id is null then return jsonb_build_object('ok', false, 'motivo', 'Esa nota no está.'); end if;
  if n.estado = 'enviada' or n.gc_cobro_id is not null then return jsonb_build_object('ok', false, 'ya_enviada', true, 'motivo', format('La nota %s ya tiene su cargo en GoCardless.', n.numero)); end if;
  if n.estado <> 'avisada' or n.aviso_at is null then return jsonb_build_object('ok', false, 'motivo', format('La nota %s no tiene su aviso de cargo (está «%s»): primero se avisa al cliente.', coalesce(n.numero, 'sin número'), n.estado)); end if;
  if n.medio <> 'domiciliacion' then return jsonb_build_object('ok', false, 'motivo', 'Esta nota se cobra por enlace de pago, no por domiciliación.'); end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id;
  if e.id is null or e.anulado_at is not null then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra está quitado.'); end if;
  if e.pausado_at is not null then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra está en pausa.'); end if;
  if e.estado_aprobacion not in ('no_hace_falta', 'aprobado') then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra espera el visto bueno de un autorizado.'); end if;
  if p_total_cent is distinct from n.total_cent or p_cargo_el is distinct from n.cargo_el then
    return jsonb_build_object('ok', false, 'motivo', format('Lo confirmado (%s el %s) no es lo que saldría ahora (%s el %s). Vuelve a comprobarlo.',
      public._conta_gestoria_euros(p_total_cent / 100.0), coalesce(to_char(p_cargo_el, 'DD/MM'), '—'), public._conta_gestoria_euros(n.total_cent / 100.0), to_char(n.cargo_el, 'DD/MM')));
  end if;
  select * into v_av from public.conta_extra_nota_evento where nota_id = n.id and tipo = 'avisada' order by at desc limit 1;
  if v_av.id is null or (v_av.datos->>'total_cent')::int is distinct from n.total_cent or (v_av.datos->>'cargo_el')::date is distinct from n.cargo_el then
    return jsonb_build_object('ok', false, 'motivo', 'El aviso que recibió el cliente no es de este importe y este día: se vuelve a avisar antes de cargar.');
  end if;
  if not p_pruebas then
    v_d := v_hoy;
    while v_n < 2 loop v_d := v_d + 1; if public._conta_dia_sepa(v_d) then v_n := v_n + 1; end if; end loop;
    if n.cargo_el < v_d then return jsonb_build_object('ok', false, 'motivo', format('El día de cargo (%s) ya no deja los dos días hábiles de SEPA de margen: se emite otra vez la nota con otro día.', to_char(n.cargo_el, 'DD/MM'))); end if;
  end if;
  v_mandato := public._conta_extra_mandato_vivo(n.company_id, n.party_id);
  if v_mandato is null then return jsonb_build_object('ok', false, 'motivo', 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar.'); end if;
  select cc.gc_cliente_id into v_gc from public.conta_cobro_cliente cc where cc.company_id = n.company_id and cc.party_id = n.party_id;
  return jsonb_build_object('ok', true, 'numero', n.numero, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el, 'mandato', v_mandato, 'gc_cliente', v_gc,
    'concepto', e.concepto, 'clave', 'extra:' || n.id::text);
end $$;
revoke all on function public.conta_extra_nota_candado(uuid, integer, date, boolean) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_candado(uuid, integer, date, boolean) to service_role;

-- ── 4 · El cargo creado, apuntado ───────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_extra_nota_enviada(p_nota uuid, p_gc_cobro text, p_gc_estado text, p_cargo_el date, p_mandato text, p_entorno text, p_por uuid, p_por_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if p_gc_cobro is null or p_gc_cobro !~ '^PM[0-9A-Z]{6,30}$' then raise exception 'Falta el cobro de GoCardless.' using errcode = '22023'; end if;
  -- Idempotente: el mismo cobro apuntado dos veces no hace nada más.
  if n.gc_cobro_id = p_gc_cobro then return jsonb_build_object('numero', n.numero, 'ya', true); end if;
  if n.estado <> 'avisada' or n.gc_cobro_id is not null then raise exception 'La nota % no está por cargar (está «%»).', coalesce(n.numero, n.id::text), n.estado using errcode = '22023'; end if;
  update public.conta_extra_nota set estado = 'enviada', gc_cobro_id = p_gc_cobro, gc_estado = p_gc_estado, cargo_el = coalesce(p_cargo_el, cargo_el), mandato_gc_id = p_mandato,
         entorno = p_entorno, enviado_por = p_por, enviado_por_name = p_por_name, updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'enviada', format('Cargo de %s creado en GoCardless (%s) para el %s.', public._conta_gestoria_euros(n.total_cent / 100.0), p_gc_cobro, to_char(coalesce(p_cargo_el, n.cargo_el), 'DD/MM')),
    jsonb_build_object('gc_cobro', p_gc_cobro, 'gc_estado', p_gc_estado, 'cargo_el', coalesce(p_cargo_el, n.cargo_el), 'entorno', p_entorno), coalesce(p_por_name, 'Sumied'));
  return jsonb_build_object('numero', n.numero, 'total_cent', n.total_cent, 'cargo_el', coalesce(p_cargo_el, n.cargo_el));
end $$;
revoke all on function public.conta_extra_nota_enviada(uuid, text, text, date, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_enviada(uuid, text, text, date, text, text, uuid, text) to service_role;

-- ── 5 · Lo que no salió, dicho en el historial ──────────────────────────────────────────────────────────────────
create or replace function public.conta_extra_nota_fallo(p_nota uuid, p_frase text, p_por_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_extra_nota_evento(p_nota, 'fallo', left(coalesce(nullif(trim(p_frase), ''), 'No ha salido.'), 500), '{}'::jsonb, coalesce(p_por_name, 'Sumied'));
end $$;
revoke all on function public.conta_extra_nota_fallo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_fallo(uuid, text, text) to service_role;

-- ── 6 · CUO3: el cargo de una nota extra no es «un cargo creado fuera de Sumied» ────────────────────────────────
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
         and not exists (select 1 from public.conta_extra_nota x where x.company_id = p_company and x.gc_cobro_id = b.gc_id)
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
  'CUO3 · Guarda la foto de las cuotas de la noche y manda UN correo interno: todo igual que ayer, o lo que no cuadra con GoCardless, lo cambiado tras aprobar y lo que no es lo avisado. Solo servicio. TE3b: el cargo de una nota extra no cuenta como creado fuera de Sumied.';
revoke all on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) to service_role;
