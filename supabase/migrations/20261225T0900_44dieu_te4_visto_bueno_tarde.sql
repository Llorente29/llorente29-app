-- supabase/migrations/20261225T0900_44dieu_te4_visto_bueno_tarde.sql
--
-- cambia: public.conta_trabajo_extra_aprobar(uuid,boolean,text) · prueba: supabase/staging/sql/20261225_44dieu_te4_visto_bueno_tarde_prueba.sql
--
-- TE4 · EL VISTO BUENO QUE LLEGA TARDE. Un trabajo extra que espera visto bueno guarda el mes que se eligió al apuntarlo. Si el visto bueno llegaba después del día de cargo
-- de ese mes, el cargo entraba en la nota de un mes ya cobrado y no se cobraba nunca. Ahora, al aprobar, si en su mes ya no puede entrar pasa al siguiente que sí, y lo dice.
--   · AÑADE _conta_extra_mes_cargo (qué día se carga la nota de un cliente en un mes: la misma regla que conta_cobro_para_enviar) y _conta_extra_mes_porque (por qué un cargo no
--     puede entrar ya en ese mes, o null si puede: nota emitida, fuera ese mes, cargo pasado o sin los dos días hábiles de SEPA). Son las reglas de mesesElegibles() en pantalla.
--   · CAMBIA EN CALIENTE conta_trabajo_extra_aprobar (respaldo antes): con el mes todavía a tiempo hace lo mismo que antes, con la misma frase; y si el cobro de
--     ese mes ya estaba aprobado, añade que hay que volver a aprobarlo. En plazos, siguen en orden y uno
--     por mes. «Ahora, aparte» y «por enlace» no cambian, y rechazar tampoco.
-- No cobra, no avisa a nadie y no cambia ninguna fila existente. Vuelta atrás: supabase/vuelta-atras/20261225T0900_44dieu_te4_visto_bueno_tarde.down.sql

-- Se escribió sobre la versión de TE3d. Si otra rama la ha cambiado desde entonces, se para en vez de pisarla.
do $$
declare v text := pg_get_functiondef('public.conta_trabajo_extra_aprobar(uuid,boolean,text)'::regprocedure);
begin
  if md5(v) <> 'a7058420cb0cf0968f28a8a11fb48516' and v not like '%TE4 · Con la cuota%' then
    raise exception 'conta_trabajo_extra_aprobar no es la versión sobre la que se escribió TE4: hay que juntar los dos cambios antes de aplicar esto.';
  end if;
end $$;

select public._respaldar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261225T0900_44dieu_te4_visto_bueno_tarde');

create or replace function public._conta_extra_mes_cargo(p_company uuid, p_party uuid, p_mes text)
returns date language sql stable security definer set search_path = public as $$
  select coalesce(case when d.dia is null then cm.cargo_el end,
    make_date(substr(p_mes, 1, 4)::int, substr(p_mes, 6, 2)::int,
      least(coalesce(d.dia, a.dia_cargo, 4)::int, extract(day from (to_date(p_mes, 'YYYY-MM') + interval '1 month - 1 day'))::int)))
  from (select 1) x
  left join public.conta_cobro_dia_cargo d on d.company_id = p_company and d.party_id = p_party
  left join public.conta_cobro_mes cm on cm.company_id = p_company and cm.mes = p_mes
  left join public.conta_gestoria_ajustes a on a.company_id = p_company
$$;
revoke all on function public._conta_extra_mes_cargo(uuid, uuid, text) from public, anon, authenticated;

create or replace function public._conta_extra_mes_porque(p_company uuid, p_party uuid, p_mes text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_r public.conta_recibo; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_cargo date := public._conta_extra_mes_cargo(p_company, p_party, p_mes); v_d date := v_hoy; v_n int := 0;
begin
  select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes;
  if v_r.id is not null and (v_r.numero is not null or v_r.estado <> 'preparado') then return 'su nota ya está emitida'; end if;
  if v_r.decision = 'este_mes_no' or exists (select 1 from public.conta_cobro_fuera_mes f where f.company_id = p_company and f.party_id = p_party and f.mes = p_mes and f.vuelto_at is null) then
    return 'este mes no se le cobra';
  end if;
  if v_cargo < v_hoy then return 'su cargo ya ha pasado'; end if;
  while v_n < 2 loop v_d := v_d + 1; if public._conta_dia_sepa(v_d) then v_n := v_n + 1; end if; end loop;
  if v_cargo < v_d then return 'ya no da tiempo a cargarlo'; end if;
  return null;
end $$;
revoke all on function public._conta_extra_mes_porque(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.conta_trabajo_extra_aprobar(p_trabajo uuid, p_si boolean, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_company uuid; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0; v_tot int := 0; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_mes text; v_previo text; v_porque text; v_nota uuid; v_meses text[] := '{}'; v_movidos jsonb := '[]'::jsonb; v_frase text; v_otra_vez text;
begin
  select company_id, account_id into v_company, v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_company is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador(v_company) then
    raise exception 'Solo una persona con el permiso «Aprobar cuotas» da el visto bueno a un trabajo extra.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null) then
    raise exception 'Ese trabajo no espera visto bueno (ya está decidido o quitado).' using errcode = '22023';
  end if;
  if p_si is null then raise exception 'Falta decir si se aprueba o se rechaza.' using errcode = '22023'; end if;
  if not p_si and v_motivo is null then raise exception 'Para rechazar, di el motivo.' using errcode = '22023'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null order by plazo for update loop
    v_n := v_n + 1; v_tot := v_tot + v_x.total_cent;
    -- TE4 · Con la cuota o en plazos, por domiciliación: si el cargo de su mes ya no llega, pasa al siguiente mes sin cobrar. Los plazos siguen en orden, uno por mes.
    if p_si and v_x.pausado_at is null and v_x.forma <> 'aparte' and v_x.medio = 'domiciliacion' then
      v_mes := v_x.mes; v_porque := null;
      if v_previo is not null and v_mes <= v_previo then v_mes := to_char((to_date(v_previo, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); v_porque := 'el plazo anterior ya va en él'; end if;
      for v_i in 1 .. 37 loop
        if v_i = 37 then raise exception 'No se ha encontrado un mes en que cobrar este trabajo desde %. Recházalo y vuelve a apuntarlo.', v_x.mes using errcode = '22023'; end if;
        exit when public._conta_extra_mes_porque(v_company, v_x.party_id, v_mes) is null;
        v_porque := coalesce(v_porque, public._conta_extra_mes_porque(v_company, v_x.party_id, v_mes));
        v_mes := to_char((to_date(v_mes, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM');
      end loop;
      v_previo := v_mes; v_meses := v_meses || v_mes;
      if v_mes <> v_x.mes then
        v_movidos := v_movidos || jsonb_build_array(jsonb_build_object('plazo', v_x.plazo, 'de', v_x.mes, 'a', v_mes, 'porque', v_porque, 'cargo_el', public._conta_extra_mes_cargo(v_company, v_x.party_id, v_mes)));
        update public.conta_cargo_extra set mes = v_mes where id = v_x.id;
      end if;
    elsif p_si and v_x.pausado_at is null and v_x.forma <> 'aparte' and v_x.mes < to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') then
      raise exception 'El mes % ya pasó: no se puede aprobar este trabajo. Recházalo y vuelve a apuntarlo con otro mes de partida.', v_x.mes using errcode = '22023';
    end if;
    if p_si then
      update public.conta_cargo_extra set estado_aprobacion = 'aprobado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now() where id = v_x.id;
      if v_x.forma = 'aparte' then
        -- TE3a · el aparte tiene su propia nota: se prepara ahora, en el mes en que se aprueba.
        update public.conta_cargo_extra set mes = to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') where id = v_x.id;
        perform public.conta_extra_nota_preparar(v_x.id);
      elsif v_x.pausado_at is null and v_x.medio = 'domiciliacion' then
        v_nota := public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
        if v_mes <> v_x.mes then
          perform public._conta_cobro_evento(v_nota, 'cargo_extra_movido', format('El cargo extra «%s» iba en la nota de %s y pasa a la de %s: al dar el visto bueno, en %s ya no podía entrar (%s).', v_x.concepto, v_x.mes, v_mes, v_x.mes, v_porque),
            jsonb_build_object('extra', v_x.id, 'de', v_x.mes, 'a', v_mes), v_quien);
        end if;
      end if;
    else
      update public.conta_cargo_extra set estado_aprobacion = 'rechazado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now(),
             anulado_at = now(), anulado_motivo = 'Rechazado: ' || v_motivo where id = v_x.id;
    end if;
  end loop;
  if v_n = 0 then raise exception 'Ese trabajo ya lo ha decidido otra persona.' using errcode = '22023'; end if;
  if jsonb_array_length(v_movidos) > 0 then
    v_frase := format('Aprobado: %s en %s. En %s ya no podía entrar (%s): ', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, v_movidos->0->>'de', v_movidos->0->>'porque')
      || case when v_n = 1 then format('pasa a la nota de %s, que se carga el %s.', v_meses[1], to_char((v_movidos->0->>'cargo_el')::date, 'DD/MM')) else format('sus plazos quedan en %s.', array_to_string(v_meses, ', ')) end;
  end if;
  -- El cobro de un mes ya aprobado no lleva este cargo: se dice cuál, se haya movido o no.
  select string_agg(distinct mes, ' y ' order by mes) into v_otra_vez from public.conta_cuota_aprobacion where company_id = v_company and estado = 'vigente' and mes = any (v_meses);
  v_otra_vez := coalesce(' El cobro de ' || v_otra_vez || ' ya estaba aprobado: hay que volver a aprobarlo.', '');
  return jsonb_build_object('trabajo_id', p_trabajo, 'aprobado', p_si, 'plazos', v_n, 'total_cent', v_tot, 'movidos', v_movidos,
    'frase', case when v_frase is not null then v_frase || v_otra_vez
                  when p_si and exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and forma = 'aparte') then format('Aprobado: %s para cobrar aparte, con su propia nota.', public._conta_gestoria_euros(v_tot / 100.0))
                  when p_si then format('Aprobado: %s en %s. Entra en las notas de sus meses (o, por enlace, en su mes con su enlace).', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end) || v_otra_vez
                  else format('Rechazado: %s no se cobrará.', public._conta_gestoria_euros(v_tot / 100.0)) end);
end $$;
