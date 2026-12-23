-- supabase/migrations/20261221T2340_9wg07y_alta_bloque_sin_tope.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261221_alta_bloque_sin_tope_prueba.sql
-- cambia: public.conta_alta_bloque · prueba: supabase/staging/sql/20261221_alta_bloque_sin_tope_prueba.sql
--
-- Julio, 21/12: «¿por qué no todos los que pueda?». El lote del alta en bloque deja de tener el tope de 30: entran todos los verdes con un
-- solo OK y, como la vuelta de noche va de uno en uno (00:00–02:45), lo que no cabe sigue pendiente y continúa las noches siguientes (eso
-- ya lo hacía conta_alta_bloque_reservar). El freno (más de 3 o del 10 % por la misma causa) no cambia. 2.000 es solo un límite de cordura.
-- Nada en el camino del pedido; ni filas que se muevan. Vuelta atrás: supabase/vuelta-atras/20261221T2340_9wg07y_alta_bloque_sin_tope.down.sql

select public._respaldar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261221T2340_9wg07y_alta_bloque_sin_tope');

alter table public.conta_alta_bloque drop constraint if exists conta_alta_bloque_n_items_check;
alter table public.conta_alta_bloque add constraint conta_alta_bloque_n_items_check check (n_items >= 1 and n_items <= 2000);

create or replace function public.conta_alta_bloque_crear(p_despacho uuid, p_items jsonb, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nombre text;
  v_lote uuid;
  v_n integer;
  v_malos text[] := '{}';
  v_vistos text[] := '{}';
  r record;
  v_cod text;
  v_reg text;
  v_s public.conta_semaforo_autonomo;
begin
  v_nombre := public._conta_alta_bloque_admin(p_despacho);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'No hay ningún autónomo que dar de alta.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 2000 then
    raise exception 'Como mucho 2.000 autónomos por lote.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_texto, '')), '') is null then
    raise exception 'Falta la frase que se confirmó.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_alta_bloque b where b.account_id = p_despacho and b.estado in ('esperando', 'en_marcha', 'frenado')) then
    raise exception 'Ya hay un lote abierto en este despacho: espera a que acabe, o anúlalo.' using errcode = '55006';
  end if;

  -- Validar todos antes de escribir nada.
  for r in select e.value as it from jsonb_array_elements(p_items) e loop
    v_cod := public._conta_semaforo_codigo(r.it ->> 'codigo');
    v_reg := r.it ->> 'regimen';
    if v_cod is null then v_malos := v_malos || ('«' || coalesce(r.it ->> 'codigo', '?') || '» (código no válido)'); continue; end if;
    if v_cod = any (v_vistos) then v_malos := v_malos || (v_cod || ' (repetido)'); continue; end if;
    v_vistos := v_vistos || v_cod;
    if v_reg is null or v_reg not in ('simplificada', 'normal') then v_malos := v_malos || (v_cod || ' (falta elegir la modalidad)'); continue; end if;
    select * into v_s from public.conta_semaforo_autonomo s where s.account_id = p_despacho and s.codigo = v_cod;
    if not found then v_malos := v_malos || (v_cod || ' (no está en el semáforo)');
    elsif v_s.quitado_en is not null then v_malos := v_malos || (v_cod || ' (quitado del semáforo)');
    elsif v_s.tipo_contabilidad is distinct from 1 then v_malos := v_malos || (v_cod || ' (módulos o sin tipo)');
    elsif v_s.error is not null then v_malos := v_malos || (v_cod || ' (la última lectura falló)');
    elsif v_s.leido_en is null or v_s.leido_en < now() - interval '30 days' then
      v_malos := v_malos || (v_cod || ' (leído hace ' || coalesce((extract(day from now() - v_s.leido_en))::integer::text, '?') || ' días)');
    elsif public._conta_alta_bloque_empresa_de(p_despacho, v_cod) is not null then v_malos := v_malos || (v_cod || ' (ya está en Sumied)');
    elsif exists (select 1 from public.conta_alta_bloque_item i where i.account_id = p_despacho and i.codigo = v_cod and i.estado in ('pendiente', 'en_curso')) then
      v_malos := v_malos || (v_cod || ' (ya está en otro lote)');
    end if;
  end loop;
  if cardinality(v_malos) > 0 then
    raise exception 'Estos % ya no pasan: %. Quítalos y vuelve a darle.', cardinality(v_malos), array_to_string(v_malos, ', ') using errcode = '22023';
  end if;

  v_n := jsonb_array_length(p_items);
  begin
    insert into public.conta_alta_bloque (account_id, n_items, ok_por, ok_por_nombre, ok_texto)
      values (p_despacho, v_n, auth.uid(), v_nombre, btrim(p_texto)) returning id into v_lote;
  exception when unique_violation then
    raise exception 'Ya hay un lote abierto en este despacho: espera a que acabe, o anúlalo.' using errcode = '55006';
  end;
  insert into public.conta_alta_bloque_ok (lote_id, que, por, por_nombre, texto) values (v_lote, 'lanzar', auth.uid(), v_nombre, btrim(p_texto));

  -- Orden: de menos a más movimientos y después por código (los pequeños destapan pronto un fallo de sistema).
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, tramo, movimientos)
  select v_lote, p_despacho, x.codigo, row_number() over (order by x.mov, x.codigo::bigint), x.regimen, x.leido_en, x.tramo, x.mov
    from (
      select s.codigo, e.value ->> 'regimen' as regimen, s.leido_en,
             nullif(s.lectura #>> '{actividad,tramo}', '')::smallint as tramo,
             coalesce(nullif(s.lectura #>> '{actividad,movimientos}', '')::integer, 0) as mov
        from jsonb_array_elements(p_items) e
        join public.conta_semaforo_autonomo s on s.account_id = p_despacho and s.codigo = public._conta_semaforo_codigo(e.value ->> 'codigo')
    ) x;

  return jsonb_build_object('lote_id', v_lote, 'n', v_n,
    'texto', format('Lote preparado: %s autónomos. Empieza esta noche (00:00–02:45); los que no quepan siguen las noches siguientes. OK de %s, %s.', v_n, v_nombre, public._conta_alta_bloque_cuando(now())));
end $$;
comment on function public.conta_alta_bloque_crear(uuid, jsonb, text) is
  'ALT7a · Prepara un lote de alta nocturna (máx. 2.000; lo que no cabe una noche sigue la siguiente) con el OK del administrador: valida código a código (todos o ninguno) y guarda el OK con quién, cuándo y la frase. Devuelve {lote_id, n, texto}.';
revoke all on function public.conta_alta_bloque_crear(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_alta_bloque_crear(uuid, jsonb, text) to authenticated;
