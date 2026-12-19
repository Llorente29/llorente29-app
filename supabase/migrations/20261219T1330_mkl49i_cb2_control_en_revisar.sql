-- supabase/migrations/20261219T1330_mkl49i_cb2_control_en_revisar.sql
-- cambia: public.conta_notas_emitir · prueba: supabase/staging/sql/20261219_cb2_control_en_revisar_prueba.sql
--
-- CB2 · El control en «Revisar el cobro» (plan CB1–CB5 aprobado por Julio 19/12, cobro_ficha_cb.md).
--   1. CAMBIA conta_notas_emitir (misma firma): no da número a la nota de una ficha que frena según CB1
--      (_conta_cobro_comprobar_filas, estado 'frena'); la frase dice cuántas quedan sin número y quiénes son. Respaldo antes de cambiarla.
--   2. AÑADE conta_cobro_dejar_fuera(recibo, motivo): «Dejar fuera este mes» con motivo (mínimo 3 letras), que queda en lo que le ha
--      pasado al recibo. Es el «este mes no» de siempre, con su porqué. Una nota con número no se deja fuera aquí: se anula (conta_nota_anular).
-- No cambia ninguna fila al aplicarse. Solo se ve al emitir. Vuelta atrás: supabase/vuelta-atras/20261219T1330_mkl49i_cb2_control_en_revisar.down.sql

select public._respaldar_funcion('public.conta_notas_emitir(uuid,text,text)', '20261219T1330_mkl49i_cb2_control_en_revisar');

create or replace function public.conta_notas_emitir(p_company uuid, p_mes text, p_quien text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_anio int; v_quien text; v_x record; v_n int := 0; v_ultimo int; v_primero text; v_ult text; v_cent bigint := 0;
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
  v_frenan uuid[]; v_frenan_nom text; v_quedan int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite las notas de cargo.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_anio := substr(p_mes, 1, 4)::int;
  -- CB2 · Las fichas que frenan (la misma vara que «Así se le cobra» y «Revisar el cobro»: _conta_cobro_comprobar_filas) no se numeran.
  select coalesce(array_agg((x ->> 'party_id')::uuid), '{}')
    into v_frenan
    from jsonb_array_elements(public._conta_cobro_comprobar_filas(p_company, p_mes, null)) x where x ->> 'estado' = 'frena';
  -- El nombre lo pone el servidor (la persona que pulsó en conta-cobro); desde la pantalla, siempre quien está dentro.
  v_quien := case when v_servidor then coalesce(nullif(btrim(p_quien), ''), 'Sumied') else public.conta_nombre_actor() end;
  -- El contador de la empresa y el año, bloqueado mientras se numera (dos emisiones a la vez esperan una a otra).
  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (p_company, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = p_company and anio = v_anio for update;
  for v_x in
    select r.id, coalesce(r.cobrar_cent, r.total_cent) cent
      from public.conta_recibo r
      left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
      left join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null
       and not (r.party_id = any (v_frenan))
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
  select count(*), string_agg(p.name, ', ' order by p.name) into v_quedan, v_frenan_nom from public.conta_recibo r
    join public.party p on p.id = r.party_id
   where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado' and r.decision = 'aprobado'
     and cardinality(r.parado) = 0 and r.cobrar_cent is not null and r.party_id = any (v_frenan);
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = p_company and anio = v_anio;
  return jsonb_build_object('n', v_n, 'desde', v_primero, 'hasta', v_ult, 'cent', v_cent, 'frenadas', v_quedan,
    'frase', case when v_n = 0 and v_quedan > 0 then format('No se ha emitido ninguna nota de %s: %s frenan (%s). Arréglalas o déjalas fuera este mes.', p_mes, v_quedan, v_frenan_nom)
                  when v_n = 0 then format('No hay notas de %s por emitir: emitir pide el recibo aprobado y sin nada que lo pare.', p_mes)
                  when v_n = 1 then format('Emitida la nota %s por %s.', v_primero, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end
                  else format('Emitidas %s notas, de la %s a la %s, por %s.', v_n, v_primero, v_ult, public._conta_gestoria_euros(v_cent / 100.0)) || case when v_quedan > 0 then format(' Quedan sin número %s que frenan: %s.', v_quedan, v_frenan_nom) else '' end end);
end $$;

create or replace function public.conta_cobro_dejar_fuera(p_recibo uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.conta_recibo; v_quien text := public.conta_nombre_actor(); v_nombre text; v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  select * into v_r from public.conta_recibo where id = p_recibo for update;
  if v_r.id is null or not public.belongs_to_account(v_r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_r.account_id) then raise exception 'Solo un administrador o un encargado decide el cobro.' using errcode = '42501'; end if;
  if v_r.estado <> 'preparado' then raise exception 'Ese recibo ya se ha enviado: no se puede cambiar.' using errcode = '23514'; end if;
  if v_r.numero is not null then raise exception 'La nota % ya tiene número: se anula con su motivo, no se deja fuera.', v_r.numero using errcode = '23514'; end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then raise exception 'Di por qué se deja fuera este mes (de 3 a 200 letras).' using errcode = '22023'; end if;
  update public.conta_recibo set decision = 'este_mes_no', decidido_por_name = v_quien, decidido_at = now(), updated_at = now() where id = p_recibo;
  select name into v_nombre from public.party where id = v_r.party_id and account_id = v_r.account_id;
  perform public._conta_cobro_evento(p_recibo, 'este_mes_no', format('Este mes no se cobra: %s.', v_motivo), jsonb_build_object('motivo', v_motivo), v_quien);
  return jsonb_build_object('frase', format('%s se queda fuera de %s: %s.', coalesce(v_nombre, 'El cliente'), v_r.mes, v_motivo));
end $$;

revoke all on function public.conta_cobro_dejar_fuera(uuid, text) from public, anon;
grant execute on function public.conta_cobro_dejar_fuera(uuid, text) to authenticated;
