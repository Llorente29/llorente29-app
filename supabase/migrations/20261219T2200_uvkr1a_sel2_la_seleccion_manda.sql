-- supabase/migrations/20261219T2200_uvkr1a_sel2_la_seleccion_manda.sql
-- cambia: public.conta_notas_emitir · prueba: supabase/staging/sql/20261219_uvkr1a_sel2_la_seleccion_manda_prueba.sql
--
-- SEL2 · La selección manda (Julio 19/12): solo lo marcado en «Revisar el cobro» se numera, se avisa y se carga. Desmarcado = pendiente.
--   1. CAMBIA conta_notas_emitir: gana dos parámetros (p_ids, p_total_cent), por eso DROP + CREATE (regla 2, nunca una sobrecarga) con
--      respaldo antes. Con los dos a NULL hace lo de siempre (misma frase, mismas notas): el servidor (conta-cobro «enviar») la llama así.
--      Con ellos, RECUENTA: si algún recibo de la lista no se puede numerar (ya tiene número, no está aprobado, está parado, frena según
--      CB1…) o la suma no es el total que se confirmó, no numera NADA y dice quiénes y por qué. Lo no marcado no se toca.
--   2. AÑADE conta_cobro_candado(empresa, mes): el candado del cargo, solo lectura y solo el servidor. Una nota solo puede cargarse si
--      tiene su aviso (evento 'aviso_cargo') y lo que se carga = lo avisado y, mientras la suscripción de GoCardless siga viva, = su
--      proximo_cobro_importe. Tras la pausa de C4 manda lo avisado (CUO2 pondrá encima lo aprobado). Si no, no se carga y dice por qué.
-- No cambia ninguna fila al aplicarse. Vuelta atrás: supabase/vuelta-atras/20261219T2200_uvkr1a_sel2_la_seleccion_manda.down.sql

select public._respaldar_funcion('public.conta_notas_emitir(uuid,text,text)', '20261219T2200_uvkr1a_sel2_la_seleccion_manda');

drop function if exists public.conta_notas_emitir(uuid, text, text);

create function public.conta_notas_emitir(p_company uuid, p_mes text, p_quien text default null, p_ids uuid[] default null, p_total_cent bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_anio int; v_quien text; v_x record; v_n int := 0; v_ultimo int; v_primero text; v_ult text; v_cent bigint := 0;
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  v_frenan uuid[]; v_frenan_nom text; v_quedan int := 0;
  v_elige boolean := p_ids is not null; v_dist int; v_buenos int := 0; v_buenos_cent bigint := 0; v_malos text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite las notas de cargo.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if (p_ids is null) <> (p_total_cent is null) then raise exception 'La lista y el total se dan juntos.' using errcode = '22023'; end if;
  v_anio := substr(p_mes, 1, 4)::int;
  select coalesce(array_agg((x ->> 'party_id')::uuid), '{}')
    into v_frenan
    from jsonb_array_elements(public._conta_cobro_comprobar_filas(p_company, p_mes, null)) x where x ->> 'estado' = 'frena';
  v_quien := case when v_servidor then coalesce(nullif(btrim(p_quien), ''), 'Sumied') else public.conta_nombre_actor() end;

  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (p_company, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = p_company and anio = v_anio for update;
  -- SEL2 · Con lista: recuento antes de numerar nada (con el cerrojo del contador ya cogido: dos emisiones a la vez esperan una a otra). Lo marcado tiene que ser, uno a uno, numerable, y sumar lo que se confirmó.
  if v_elige then
    select count(distinct i) into v_dist from unnest(p_ids) i;
    if v_dist = 0 then
      return jsonb_build_object('n', 0, 'cent', 0, 'frenadas', 0, 'ok', false, 'frase', 'No se ha emitido nada: no hay ningún recibo marcado.');
    end if;
    select count(*), coalesce(sum(coalesce(r.cobrar_cent, r.total_cent)), 0)::bigint into v_buenos, v_buenos_cent
      from public.conta_recibo r
     where r.id = any (p_ids) and r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null and not (r.party_id = any (v_frenan));
    if v_buenos <> v_dist or v_buenos_cent <> p_total_cent then
      select string_agg(coalesce(p.name, 'un recibo') || case
               when r.id is null then ' (no está en este mes)'
               when r.numero is not null then ' (ya tiene la nota ' || r.numero || ')'
               when r.estado <> 'preparado' then ' (ya no está preparado)'
               when r.decision is distinct from 'aprobado' then ' (no está aprobado)'
               when cardinality(r.parado) > 0 then ' (está parado)'
               when r.cobrar_cent is null then ' (sin importe a cobrar)'
               when r.party_id = any (v_frenan) then ' (su ficha frena: mira «Así se le cobra»)'
               else '' end, ', ' order by p.name)
        into v_malos
        from unnest(p_ids) i
        left join public.conta_recibo r on r.id = i and r.company_id = p_company and r.mes = p_mes
        left join public.party p on p.id = r.party_id
       where r.id is null or r.numero is not null or r.estado <> 'preparado' or r.decision <> 'aprobado' or cardinality(r.parado) > 0
          or r.cobrar_cent is null or r.party_id = any (v_frenan);
      return jsonb_build_object('n', 0, 'cent', 0, 'frenadas', 0, 'ok', false,
        'frase', case when v_malos is not null
                      then format('No se ha emitido ninguna nota: de los %s marcados, no se pueden numerar: %s. Desmárcalos o arréglalos.', v_dist, v_malos)
                      else format('No se ha emitido ninguna nota: habías confirmado %s y ahora la suma de lo marcado es %s. Vuelve a mirarlo y confirma.',
                                  public._conta_gestoria_euros(p_total_cent / 100.0), public._conta_gestoria_euros(v_buenos_cent / 100.0)) end);
    end if;
  end if;

  for v_x in
    select r.id, coalesce(r.cobrar_cent, r.total_cent) cent
      from public.conta_recibo r
      left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
      left join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null
       and not (r.party_id = any (v_frenan))
       and (not v_elige or r.id = any (p_ids))
     order by cc.codigo_cliente nulls last, lower(coalesce(p.name, '')), r.id
     for update of r
  loop
    if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
    v_ultimo := v_ultimo + 1;
    v_ult := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
    v_primero := coalesce(v_primero, v_ult);
    update public.conta_recibo set numero = v_ult, emitida_at = now(), emitida_por_name = v_quien, updated_at = now() where id = v_x.id;
    perform public._conta_cobro_evento(v_x.id, 'emitida', format('Nota de cargo %s emitida: %s.', v_ult, public._conta_gestoria_euros(v_x.cent / 100.0)), jsonb_build_object('numero', v_ult), v_quien);
    v_n := v_n + 1; v_cent := v_cent + v_x.cent;
  end loop;
  -- Con lista, lo que queda sin numerar es lo desmarcado: no es un «frena». Sin lista, como siempre.
  select count(*), string_agg(p.name, ', ' order by p.name) into v_quedan, v_frenan_nom from public.conta_recibo r
    join public.party p on p.id = r.party_id
   where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado' and r.decision = 'aprobado'
     and cardinality(r.parado) = 0 and r.cobrar_cent is not null and r.party_id = any (v_frenan) and (not v_elige or r.id = any (p_ids));
  -- Con lista, lo numerado tiene que ser exactamente lo confirmado; si no, se deshace todo (también la numeración).
  if v_elige and (v_n <> v_dist or v_cent <> p_total_cent) then
    raise exception 'La emisión no coincide con lo confirmado (%, %): no se ha numerado nada.', v_n, v_cent using errcode = '23514';
  end if;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = p_company and anio = v_anio;
  return jsonb_build_object('n', v_n, 'desde', v_primero, 'hasta', v_ult, 'cent', v_cent, 'frenadas', v_quedan, 'ok', v_n > 0,
    'frase', case when v_n = 0 and v_quedan > 0 then format('No se ha emitido ninguna nota de %s: %s frenan (%s). Arréglalas o déjalas fuera este mes.', p_mes, v_quedan, v_frenan_nom)
                  when v_n = 0 then format('No hay notas de %s por emitir: emitir pide el recibo aprobado y sin nada que lo pare.', p_mes)
                  when v_n = 1 then format('Emitida la nota %s por %s.', v_primero, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end
                  else format('Emitidas %s notas, de la %s a la %s, por %s.', v_n, v_primero, v_ult, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end end);
end $$;

revoke all on function public.conta_notas_emitir(uuid, text, text, uuid[], bigint) from public, anon;
grant execute on function public.conta_notas_emitir(uuid, text, text, uuid[], bigint) to authenticated, service_role;

-- El candado del cargo. Una fila por nota numerada del mes que aún no se ha enviado: si puede cargarse y, si no, por qué.
create or replace function public.conta_cobro_candado(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb := '[]'::jsonb; v_r record; v_avisado bigint; v_gc bigint; v_n_gc int; v_ok boolean; v_motivo text; v_dia_aviso text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'El candado del cargo lo lee solo el servidor.' using errcode = '42501'; end if;
  for v_r in
    select r.id, r.numero, coalesce(r.cobrar_cent, r.total_cent) cent, r.party_id, r.cargo_el
      from public.conta_recibo r
     where r.company_id = p_company and r.mes = p_mes and r.numero is not null and r.estado = 'preparado' and r.anulada_motivo is null
  loop
    v_ok := true; v_motivo := null; v_avisado := null; v_gc := null;
    -- 1 · El aviso: el último que se mandó, con el importe que decía.
    select nullif(e.detalle ->> 'total_cent', '')::bigint into v_avisado
      from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
    if not exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo') then
      v_ok := false; v_motivo := format('La nota %s no tiene su aviso de cargo: primero se avisa al cliente y luego se carga.', v_r.numero);
    elsif v_avisado is null then
      v_ok := false; v_motivo := format('El aviso de la nota %s no guardó el importe que decía: no se puede comprobar que se carga lo avisado.', v_r.numero);
    elsif v_avisado <> v_r.cent then
      v_ok := false; v_motivo := format('La nota %s se avisó por %s y ahora se cobraría %s: no se carga hasta que coincidan.', v_r.numero,
        public._conta_gestoria_euros(v_avisado / 100.0), public._conta_gestoria_euros(v_r.cent / 100.0));
    end if;
    -- 1b · El día: el aviso dijo «cargo el dd/mm»; si la fecha de la nota cambió después, no se carga otro día.
    if v_ok then
      select e.detalle ->> 'cargo_el' into v_dia_aviso from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
      if v_dia_aviso is not null and v_dia_aviso <> coalesce(v_r.cargo_el::text, (select m.cargo_el::text from public.conta_cobro_mes m where m.company_id = p_company and m.mes = p_mes), '') then
        v_ok := false; v_motivo := format('La nota %s se avisó con cargo el %s y ahora la fecha es otra: no se carga hasta que coincidan.', v_r.numero, v_dia_aviso);
      end if;
    end if;
    -- 2 · GoCardless, mientras su suscripción siga viva en el mes: lo que cobrará GoCardless es lo que se carga.
    if v_ok then
      select count(*), coalesce(sum(round(s.proximo_cobro_importe * 100)), 0)::bigint into v_n_gc, v_gc
        from public.conta_cobro_cliente cc
        join public.conta_gc_suscripcion s on s.company_id = cc.company_id and s.gc_cliente_id = cc.gc_cliente_id
       where cc.company_id = p_company and cc.party_id = v_r.party_id and cc.gc_cliente_id is not null
         and s.estado = 'active' and s.proximo_cobro_fecha is not null and to_char(s.proximo_cobro_fecha, 'YYYY-MM') = p_mes;
      if v_n_gc > 0 and v_gc <> v_r.cent then
        v_ok := false; v_motivo := format('La nota %s sería de %s y GoCardless tiene %s para este cliente: no se carga hasta que coincidan.', v_r.numero,
          public._conta_gestoria_euros(v_r.cent / 100.0), public._conta_gestoria_euros(v_gc / 100.0));
      elsif v_n_gc = 0 then v_gc := null; end if;
    end if;
    v_out := v_out || jsonb_build_object('recibo_id', v_r.id, 'numero', v_r.numero, 'ok', v_ok, 'motivo', v_motivo, 'avisado_cent', v_avisado, 'gc_cent', v_gc, 'cobrar_cent', v_r.cent);
  end loop;
  return v_out;
end $$;

revoke all on function public.conta_cobro_candado(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_candado(uuid, text) to service_role;
