-- supabase/migrations/20261130T2340_r23r_revisada_al_decidir.sql
--
-- R23r · «Si he hecho cambios es para que estén bien, ¿y aun así otra vez a revisar?» (Julio, 30/11). Una factura de
-- «Revisar las facturas» cuyo cambio viene de una DECISIÓN de una persona cuenta como revisada por esa persona, con la
-- fecha de la decisión y la frase «Revisada al decidir: <qué>». Solo pide revisión la que cambió sin que nadie lo
-- decidiera (un cobro que entra solo) o la que nadie ha mirado nunca.
--
-- Son decisiones, línea a línea (conta_cegid_incidencia, viva):
--   · la línea sale de una decisión del banco o de la tarjeta (parte = 'decision', su conta_banco_decision);
--   · la línea llegó con «Cambiar el cliente» o «Repartir un cobro» (conta_qbo_cambio_cliente: su clave, a o desde aquí);
--   · la línea tiene una corrección o un suplido vivos (conta_factura_correccion, conta_factura_suplido);
--   · y, para cualquier línea, una decisión sobre la FICHA del cliente en el mes que se factura (y después de revisarla):
--     «Juntar fichas» (conta_cliente_union), atar la ficha al código de Cegid (conta_cegid_atado) o unir su GoCardless a la
--     ficha (conta_cobro_cliente.gc_casado_por = 'persona'), en pantalla o en una tanda (decisión de Julio, 30/11);
-- y de la factura entera, después de su última revisión: una corrección o un suplido hechos o deshechos, y una línea que
-- se fue con «Cambiar el cliente» o «Repartir» (de = este cliente).
--
-- La regla, por factura (_conta_factura_decidida, pura: solo lee):
--   · con una revisión «Hay un error» viva, nada (sale en Pendientes);
--   · sin revisión: TODAS sus líneas vienen de una decisión;
--   · con «Está bien» (o una revisión al decidir): lo que había al revisarla suma su total (o lo que falta se fue por una
--     decisión), y cada línea nueva o cambiada después viene de una decisión;
--   · y algo cambió desde la revisión (si no, nada que hacer).
-- Si se cumple, _conta_factura_revisar_por_decision escribe su revisión «bien» como «Está bien»: sustituye a la de antes
-- y lleva por_decision («Revisada al decidir: …»), decision_at (la fecha de la última decisión) y quien (la persona: el
-- nombre con que revisa en Sumied; si la decisión vino de una tanda, el de quien la lanzó, «(decisión del DD/MM)»).
-- La revisión vale para el total de AHORA: si después entra algo sin decidir, vuelve a «Ha cambiado» como siempre.
--
-- Cuándo: disparadores AFTER en las cuatro tablas de lo que cambia una factura (las líneas mandadas, las correcciones,
-- los suplidos y los cambios de cliente), fila a fila, para la factura que tocan. No tocan lo que escriben esas tablas;
-- solo escriben en conta_factura_revision, que no tiene disparadores. «Todo correcto» (la 1925) no cambia: cuenta las
-- revisiones «bien» vivas, y éstas lo son.
--
-- Las dos columnas de conta_factura_revision (por_decision y decision_at) las AÑADE la 2338. Ésta AÑADE cuatro funciones
-- y CAMBIA en caliente: siete disparadores nuevos en tablas que existen (conta_cegid_incidencia, conta_factura_correccion,
-- conta_factura_suplido, conta_qbo_cambio_cliente, conta_cegid_atado, conta_cliente_union y conta_cobro_cliente). No escribe ninguna fila al aplicarse (lo de noviembre va en la 2345).
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2340_r23r_revisada_al_decidir.down.sql
-- cambia: public.conta_cegid_incidencia · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_factura_correccion · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_factura_suplido · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_qbo_cambio_cliente · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_cegid_atado · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_cliente_union · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql
-- cambia: public.conta_cobro_cliente · prueba: supabase/staging/sql/20261130_r23r_revisada_al_decidir_prueba.sql


-- El nombre con que se dice quién decidió: el de la persona (el que usa al revisar en Sumied, o su ficha); si la decisión
-- la escribió una tanda (un texto que no es de nadie), el de quien lanzó lo mandado, con «(decisión del DD/MM)».
create or replace function public._conta_quien_decidio(p_quien text, p_at timestamptz, p_lanzo text)
returns text language plpgsql stable security definer set search_path = public as $quien$
declare
  v_q text := nullif(btrim(coalesce(p_quien, '')), '');
  v_l text := nullif(btrim(coalesce(p_lanzo, '')), '');
  v_nombre text;
  v_uid uuid;
begin
  -- Un correo: la persona de ese correo.
  if v_q ~ '@' then
    select id into v_uid from auth.users where lower(email) = lower(v_q) limit 1;
  elsif v_q is not null and (exists (select 1 from public.user_profiles where display_name = v_q)
                              or exists (select 1 from public.conta_factura_revision where quien = v_q and quien_id is not null)) then
    return v_q;
  elsif v_l ~ '@' then
    -- Lo escribió una tanda: quien la lanzó (el que mandó la línea).
    select id into v_uid from auth.users where lower(email) = lower(v_l) limit 1;
  end if;
  if v_uid is not null then
    select quien into v_nombre from public.conta_factura_revision where quien_id = v_uid and quien is not null and quien !~ '@' order by at desc limit 1;
    if v_nombre is null then
      select display_name into v_nombre from public.user_profiles where user_id = v_uid and active and nullif(btrim(display_name), '') is not null order by created_at desc limit 1;
    end if;
  end if;
  if v_q ~ '@' then return coalesce(v_nombre, v_q); end if;
  if v_nombre is null then return v_q; end if;
  return format('%s (decisión del %s)', v_nombre, to_char(p_at at time zone 'Europe/Madrid', 'DD/MM'));
end $quien$;

-- La regla, para una factura (empresa, mes AAAA-MM, serie, cliente de Cegid). Solo lee.
-- Devuelve { decidida, porque, total, que[], quien, decision_at }.
create or replace function public._conta_factura_decidida(p_company uuid, p_mes text, p_serie text, p_cliente int)
returns jsonb language plpgsql stable security definer set search_path = public as $decidida$
declare
  v_mes date := (p_mes || '-01')::date;
  r public.conta_factura_revision;
  l record;
  v_total numeric := 0; v_cubierto numeric := 0; v_lineas int := 0;
  v_nueva boolean; v_hay_nueva boolean := false; v_quitada boolean := false; v_cambio_factura boolean := false;
  d record;
  v_que text[] := '{}'; v_ultima timestamptz; v_quien text; v_lanzo text;
  v_q text; v_at timestamptz; v_dq text;
  f record; v_desde timestamptz;
begin
  select * into r from public.conta_factura_revision
   where company_id = p_company and mes = v_mes and serie = p_serie and cliente = p_cliente and sustituido_at is null;
  if r.id is not null and r.estado = 'error' then return jsonb_build_object('decidida', false, 'porque', 'Tiene «Hay un error»: sale en Pendientes.'); end if;

  -- 4 · De la FICHA del cliente (vale para cada línea que no tenga una decisión propia): «Juntar fichas», atar la ficha al
  -- código de Cegid o unir su GoCardless a la ficha, hechos por una persona (en pantalla o en una tanda) en el mes que se
  -- factura y, si la factura ya estaba revisada, después de revisarla. La más reciente.
  v_desde := coalesce(r.at, v_mes::timestamptz);
  select * into f from (
    select u.hecho_por_nombre quien, u.hecho_at at, 'juntar dos fichas del cliente' que
      from public.conta_cliente_union u join public.conta_cobro_cliente c on c.company_id = u.company_id and c.party_id in (u.kept_party_id, u.gone_party_id)
     where u.company_id = p_company and c.codigo_cliente = p_cliente and u.deshecho_at is null and u.hecho_at >= v_desde
    union all
    select a.quien, a.at, format('atar la ficha al cliente %s', a.codigo) from public.conta_cegid_atado a
     where a.company_id = p_company and a.codigo = p_cliente and a.at >= v_desde
    union all
    select c.updated_by_name, c.updated_at, 'unir su GoCardless a la ficha' from public.conta_cobro_cliente c
     where c.company_id = p_company and c.codigo_cliente = p_cliente and c.gc_casado_por = 'persona' and c.updated_at >= v_desde
  ) x order by x.at desc limit 1;

  for l in
    select i.gc_cobro_id clave, i.total, i.mandada_at, i.corregida_at, i.parte, i.origen_clave, i.mandada_por,
           (select c from public.conta_qbo_cambio_cliente c
             where c.company_id = p_company and c.mes = p_mes and c.serie = p_serie and (c.a = p_cliente or c.de = p_cliente)
               and (i.gc_cobro_id = any (c.claves) or regexp_replace(i.gc_cobro_id, ':reparto$', '') = any (c.claves))
             order by c.at desc limit 1) cambio
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = p_mes and i.serie = p_serie and i.cliente = p_cliente and i.estado in ('mandando', 'mandada', 'facturada')
     order by i.mandada_at, i.gc_cobro_id
  loop
    v_lineas := v_lineas + 1;
    v_total := v_total + l.total;
    v_lanzo := coalesce(v_lanzo, l.mandada_por);
    v_nueva := r.id is null or l.mandada_at > r.at or coalesce(l.corregida_at, '-infinity') > r.at or coalesce((l.cambio).at, '-infinity') > r.at;
    if not v_nueva then v_cubierto := v_cubierto + l.total; continue; end if;
    v_hay_nueva := true;
    v_q := null; v_at := null; v_dq := null;
    -- 1 · De una decisión del banco o de la tarjeta.
    if l.parte = 'decision' and l.origen_clave is not null then
      select b.quien, b.at into v_q, v_at from public.conta_banco_decision b where b.company_id = p_company and b.clave = l.origen_clave order by b.at desc limit 1;
      if v_at is not null then v_dq := case when l.origen_clave like 'tpv:%' then 'un cobro con tarjeta' else 'un cobro del banco' end; end if;
    end if;
    -- 2 · Llegó (o cambió) con «Cambiar el cliente» o «Repartir un cobro».
    if v_dq is null and (l.cambio).id is not null then
      v_q := (l.cambio).quien; v_at := (l.cambio).at;
      v_dq := case when (l.cambio).tipo = 'repartir' then format('repartir un cobro entre los clientes %s y %s', (l.cambio).de, (l.cambio).a)
                   else format('pasar la factura del cliente %s al %s', (l.cambio).de, (l.cambio).a) end;
    end if;
    -- 3 · Una corrección o un suplido vivos en esa línea.
    if v_dq is null then
      select x.quien, x.at, case x.tipo when 'no_se_factura' then '«No se factura»' when 'cliente' then 'cambiar a quién se factura' else 'corregir el servicio o el mes' end
        into v_q, v_at, v_dq
        from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.clave = l.clave and x.deshecho_at is null
       order by x.at desc limit 1;
    end if;
    if v_dq is null then
      select x.quien, x.at, 'marcar un suplido' into v_q, v_at, v_dq
        from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.clave = l.clave and x.deshecho_at is null
       order by x.at desc limit 1;
    end if;
    if v_dq is null and f.at is not null then v_q := f.quien; v_at := f.at; v_dq := f.que; end if;
    if v_dq is null then
      return jsonb_build_object('decidida', false, 'porque', format('La línea %s entró sin que nadie lo decidiera.', l.clave));
    end if;
    v_que := array_append(v_que, v_dq);
    if v_ultima is null or v_at > v_ultima then v_ultima := v_at; v_quien := public._conta_quien_decidio(v_q, v_at, l.mandada_por); end if;
  end loop;

  if v_lineas = 0 then return jsonb_build_object('decidida', false, 'porque', 'No tiene líneas mandadas.'); end if;

  if r.id is not null then
    -- De la factura entera, después de revisarla: correcciones y suplidos (hechos o deshechos) y lo que se fue.
    for d in
      select x.quien, x.at, case x.tipo when 'no_se_factura' then '«No se factura»' when 'cliente' then 'cambiar a quién se factura' else 'corregir el servicio o el mes' end que
        from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.at > r.at
      union all
      select coalesce(x.deshecho_por, x.quien), x.deshecho_at, 'deshacer una corrección' from public.conta_factura_correccion x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.deshecho_at > r.at
      union all
      select x.quien, x.at, 'marcar un suplido' from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.at > r.at
      union all
      select coalesce(x.deshecho_por, x.quien), x.deshecho_at, 'quitar un suplido' from public.conta_factura_suplido x
       where x.company_id = p_company and x.mes = v_mes and x.serie = p_serie and x.cliente = p_cliente and x.deshecho_at > r.at
      union all
      select c.quien, c.at, case when c.tipo = 'repartir' then format('repartir un cobro con el cliente %s', c.a) else format('pasar cobros al cliente %s', c.a) end
        from public.conta_qbo_cambio_cliente c
       where c.company_id = p_company and c.mes = p_mes and c.serie = p_serie and c.de = p_cliente and c.at > r.at
    loop
      v_cambio_factura := true;
      if d.que like 'pasar cobros%' or d.que like 'repartir%' then v_quitada := true; end if;
      v_que := array_append(v_que, d.que);
      if v_ultima is null or d.at > v_ultima then v_ultima := d.at; v_quien := public._conta_quien_decidio(d.quien, d.at, v_lanzo); end if;
    end loop;
    if v_cubierto <> r.total and not v_quitada then
      return jsonb_build_object('decidida', false, 'porque', format('Lo que había al revisarla suma %s y se revisó con %s, sin una decisión que lo explique.', v_cubierto, r.total));
    end if;
    if not v_hay_nueva and not v_cambio_factura and v_total = r.total then
      return jsonb_build_object('decidida', false, 'porque', 'No ha cambiado desde su revisión.');
    end if;
  end if;

  if v_ultima is null then return jsonb_build_object('decidida', false, 'porque', 'Ninguna decisión.'); end if;
  return jsonb_build_object('decidida', true, 'total', v_total, 'que', to_jsonb(array(select distinct unnest(v_que) order by 1)), 'quien', v_quien, 'decision_at', v_ultima);
end $decidida$;

-- Si la factura está decidida, su revisión «bien» al decidir (sustituye a la de antes). Devuelve si la escribió.
create or replace function public._conta_factura_revisar_por_decision(p_company uuid, p_mes text, p_serie text, p_cliente int)
returns boolean language plpgsql security definer set search_path = public as $revisar$
declare
  v jsonb;
  v_mes date := (p_mes || '-01')::date;
  v_cuenta uuid;
begin
  if p_company is null or p_mes is null or p_mes !~ '^\d{4}-\d{2}$' or p_serie is null or p_cliente is null or p_cliente <= 0 then return false; end if;
  v := public._conta_factura_decidida(p_company, p_mes, p_serie, p_cliente);
  if not coalesce((v->>'decidida')::boolean, false) then return false; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  update public.conta_factura_revision set sustituido_por = 'Revisada al decidir', sustituido_at = now()
   where company_id = p_company and mes = v_mes and serie = p_serie and cliente = p_cliente and sustituido_at is null;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, quien_id, at, por_decision, decision_at)
  values (v_cuenta, p_company, v_mes, p_serie, p_cliente, (v->>'total')::numeric, 'bien', null, v->>'quien', null, now(),
          left('Revisada al decidir: ' || (select string_agg(x, '; ') from jsonb_array_elements_text(v->'que') x), 500), (v->>'decision_at')::timestamptz);
  return true;
end $revisar$;

-- Los disparadores: la factura (o las dos, en un cambio de cliente) que toca la fila.
create or replace function public._conta_factura_revision_decision_tg()
returns trigger language plpgsql security definer set search_path = public as $tg$
begin
  if TG_TABLE_NAME = 'conta_cegid_incidencia' then
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.cliente);
    if TG_OP = 'UPDATE' and (old.cliente, old.serie) is distinct from (new.cliente, new.serie) then
      perform public._conta_factura_revisar_por_decision(old.company_id, old.mes, old.serie, old.cliente);
    end if;
  elsif TG_TABLE_NAME in ('conta_factura_correccion', 'conta_factura_suplido') then
    perform public._conta_factura_revisar_por_decision(new.company_id, to_char(new.mes, 'YYYY-MM'), new.serie, new.cliente);
  elsif TG_TABLE_NAME in ('conta_cegid_atado', 'conta_cliente_union', 'conta_cobro_cliente') then
    -- Una decisión sobre la ficha: las facturas de ese cliente de los meses que aún se facturan (el de antes y éste).
    perform public._conta_factura_revisar_por_decision(i.company_id, i.mes, i.serie, i.cliente)
       from (select distinct x.company_id, x.mes, x.serie, x.cliente from public.conta_cegid_incidencia x
              where x.company_id = new.company_id and x.estado in ('mandando', 'mandada', 'facturada')
                and x.mes >= to_char((now() at time zone 'Europe/Madrid') - interval '1 month', 'YYYY-MM')
                and x.cliente in (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = new.company_id and c.codigo_cliente is not null
                                   and (c.party_id = case when TG_TABLE_NAME = 'conta_cliente_union' then (to_jsonb(new)->>'kept_party_id')::uuid else (to_jsonb(new)->>'party_id')::uuid end
                                        or c.codigo_cliente = (to_jsonb(new)->>case when TG_TABLE_NAME = 'conta_cegid_atado' then 'codigo' else 'codigo_cliente' end)::int))) i;
  elsif TG_TABLE_NAME = 'conta_qbo_cambio_cliente' then
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.a);
    perform public._conta_factura_revisar_por_decision(new.company_id, new.mes, new.serie, new.de);
  end if;
  return null;
end $tg$;

drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cegid_incidencia;
create trigger conta_r23r_revisada_al_decidir after insert or update of cliente, serie, estado, total, base, corregida_at on public.conta_cegid_incidencia
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_correccion;
create trigger conta_r23r_revisada_al_decidir after insert or update of deshecho_at on public.conta_factura_correccion
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_suplido;
create trigger conta_r23r_revisada_al_decidir after insert or update of deshecho_at on public.conta_factura_suplido
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cegid_atado;
create trigger conta_r23r_revisada_al_decidir after insert on public.conta_cegid_atado
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cliente_union;
create trigger conta_r23r_revisada_al_decidir after insert or update of deshecho_at on public.conta_cliente_union
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cobro_cliente;
create trigger conta_r23r_revisada_al_decidir after update of gc_cliente_id, gc_casado_por, codigo_cliente, party_id on public.conta_cobro_cliente
  for each row execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_qbo_cambio_cliente;
create trigger conta_r23r_revisada_al_decidir after insert on public.conta_qbo_cambio_cliente
  for each row execute function public._conta_factura_revision_decision_tg();

comment on function public._conta_factura_decidida(uuid, text, text, int) is
  'R23r · Si el cambio de una factura de «Revisar las facturas» viene de decisiones de personas (banco o tarjeta, cambiar el cliente, repartir, corregir, suplidos). Solo lee.';
comment on function public._conta_factura_revisar_por_decision(uuid, text, text, int) is
  'R23r · Escribe la revisión «bien» al decidir («Revisada al decidir: …») de una factura decidida; sustituye a la de antes.';

revoke all on function public._conta_quien_decidio(text, timestamptz, text) from public, anon, authenticated;
revoke all on function public._conta_factura_decidida(uuid, text, text, int) from public, anon, authenticated;
revoke all on function public._conta_factura_revisar_por_decision(uuid, text, text, int) from public, anon, authenticated;
revoke all on function public._conta_factura_revision_decision_tg() from public, anon, authenticated;
