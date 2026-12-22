-- supabase/migrations/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.sql
-- cambia: public.conta_erp10_cuadre_avisar · prueba: supabase/staging/sql/20261223_wdpn13_cn5c_faltan_en_los_dos_prueba.sql
--
-- CN5c (22/12) · El cuadre de cada noche de una sociedad (QBO) con ERP10 mira también las emitidas que FALTAN EN LOS DOS LADOS: las que están en la
-- facturación de Cegid (DiezREC) y no en la contabilidad de ERP10 ni en Sumied, y los saltos de numeración de cada serie.
--
-- AÑADE conta_erp10_cuadre_sociedad_cegid: las facturas copiadas de Cegid de unos ejercicios, en corto. Solo lee.
-- CAMBIA, con su respaldo, conta_erp10_cuadre_avisar: el correo de la noche dice esas dos clases con su nombre; lo demás, igual.
-- No escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.down.sql

-- ── 1 · Las facturas de la facturación de Cegid ─────────────────────────────────────────────────────────────────────────
-- [ejercicio, serie, número, total en céntimos, fecha] de cada una: miles de facturas en poco sitio. La forma: FacturaDeCegid.
create or replace function public.conta_erp10_cuadre_sociedad_cegid(p_company uuid, p_ejercicios integer[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_array(f.ejercicio, f.serie, f.codigo, round(f.total * 100)::bigint,
                                              case when f.fecha_cegid::text ~ '^20[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])$'
                                                   then substr(f.fecha_cegid::text, 1, 4) || '-' || substr(f.fecha_cegid::text, 5, 2) || '-' || substr(f.fecha_cegid::text, 7, 2) end)
                            order by f.ejercicio, f.serie, f.codigo), '[]'::jsonb)
    from public.conta_cegid_factura f
   where f.company_id = p_company and f.ejercicio = any (p_ejercicios)
$$;
comment on function public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[]) is
  'CN5c · Las facturas de la facturación de Cegid (DiezREC) copiadas en Sumied de unos ejercicios: ejercicio, serie, número, total en céntimos y fecha. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[]) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[]) to service_role;

-- ── 2 · El correo de la noche ───────────────────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261223T0920_wdpn13_cn5c_faltan_en_los_dos');
create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
  v_soc integer := 0; v_soc_msg text := ''; v_x record; v_que text;
begin
  perform pg_advisory_xact_lock(hashtext('cuadre_erp10-' || v_noche::text));
  if not p_final and (exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche and r.desde >= now() - interval '10 minutes')) then
    return jsonb_build_object('enviado', false, 'motivo', 'faltan empresas por cuadrar');
  end if;
  for v_r in
    select c.company_id, coalesce(co.trade_name, co.legal_name) as empresa, c.estado, c.motivo, c.ejercicios,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as abiertas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 1) as g1,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 2) as g2,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 3) as g3,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde = v_noche and d.resuelta_en is null) as nuevas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde < v_noche and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as siguen,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en = v_noche) as resueltas
      from public.conta_erp10_cuadre c join public.company co on co.id = c.company_id
     where c.origen = 'noche' and c.noche = v_noche
     order by coalesce(co.trade_name, co.legal_name)
  loop
    v_n := v_n + 1;
    -- CN5b · Una sociedad: una cifra (sus diferencias), su desglose, que la suma, y sus números; arriba del todo.
    if public.conta_erp10_cuadre_es_sociedad(v_r.company_id) and v_r.estado <> 'no_se_pudo' then
      if v_r.abiertas > 0 then
        v_soc := v_soc + v_r.abiertas::integer;
        select string_agg(format('%s %s', z.n, case z.libro when 'emitida' then case when z.n = 1 then 'factura emitida' else 'facturas emitidas' end
                                                             when 'recibida' then case when z.n = 1 then 'recibida' else 'recibidas' end
                                                             when 'cobro' then case when z.n = 1 then 'cobro o pago' else 'cobros y pagos' end
                                                             else case when z.n = 1 then 'asiento más' else 'asientos más' end end), ', '
                          order by array_position(array['emitida', 'recibida', 'cobro', 'asiento'], z.libro)) into v_que
          from (select d.libro, count(*) as n from public.conta_erp10_cuadre_diferencia d
                 where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios) group by d.libro) z;
        v_soc_msg := v_soc_msg || format(E'• %s: %s con ERP10: %s (nuevas %s, siguen %s; resueltas esta noche %s).\n',
                                         v_r.empresa, case when v_r.abiertas = 1 then '1 diferencia' else v_r.abiertas || ' diferencias' end, v_que, v_r.nuevas, v_r.siguen, v_r.resueltas);
        for v_x in
          select z.que, count(*) as n, string_agg(z.factura, ', ' order by z.factura) filter (where z.k <= 10) as cuales
            from (select case d.libro when 'emitida' then '1 Emitidas' when 'recibida' then '2 Recibidas' when 'cobro' then '3 Cobros y pagos' else '4 Otros asientos' end
                         || case d.campo when 'solo_sumied' then ', no están en ERP10' when 'sin_asiento' then ', sin su asiento validado en Sumied'
                                         when 'solo_erp10' then ', están en ERP10 y no en Sumied' when 'distinta' then ', no coinciden'
                                         when 'sin_libro' then ', con su asiento en Sumied pero fuera del libro'
                                         when 'solo_cegid' then ', están en la facturación de Cegid y ni en ERP10 ni en Sumied'
                                         when 'salto' then ', faltan esos números en los dos lados' else ', de ERP10, sin saber si son emitidas' end as que,
                         coalesce(d.factura, 'sin número') as factura, row_number() over (partition by d.libro, d.campo order by d.factura) as k
                    from public.conta_erp10_cuadre_diferencia d
                   where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios)) z
           group by z.que order by z.que
        loop
          v_soc_msg := v_soc_msg || format(E'    · %s: %s (%s%s)\n', substr(v_x.que, 3), v_x.n, v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select count(*) as n, string_agg(z.cuenta, ', ' order by z.cuenta) filter (where z.k <= 10) as cuales
            from (select t.cuenta, row_number() over (order by t.cuenta) as k from (select distinct d.cuenta from public.conta_erp10_cuadre_sociedad_detalle d where d.company_id = v_r.company_id and d.tipo = 'saldo') t) z
          having count(*) > 0
        loop
          v_soc_msg := v_soc_msg || format(E'    Por eso no %s (%s%s).\n', case when v_x.n = 1 then 'es igual el saldo de 1 cuenta' else 'son iguales los saldos de ' || v_x.n || ' cuentas' end,
                                           v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select d.motivo, count(*) as n from public.conta_erp10_cuadre_sociedad_detalle d
           where d.company_id = v_r.company_id and d.tipo = 'espera' group by d.motivo order by count(*) desc, d.motivo
        loop
          v_soc_msg := v_soc_msg || format(E'    Aparte, %s a pasar a ERP10 (no %s): %s\n', case when v_x.n = 1 then '1 espera' else v_x.n || ' esperan' end,
                                           case when v_x.n = 1 then 'es una diferencia' else 'son diferencias' end, v_x.motivo);
        end loop;
      end if;
      continue;
    end if;
    if v_r.estado = 'no_se_pudo' then
      v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se pudo cuadrar (%s).\n', v_r.empresa, v_r.motivo);
    elsif v_r.abiertas > 0 then
      v_dif := v_dif + v_r.abiertas::integer;
      v_msg := v_msg || format(E'• %s: no cuadra, %s diferencias abiertas (en trimestre presentado %s, en casillas %s, en documentos %s): nuevas %s, siguen %s, resueltas esta noche %s.\n',
                               v_r.empresa, v_r.abiertas, v_r.g1, v_r.g2, v_r.g3, v_r.nuevas, v_r.siguen, v_r.resueltas);
    end if;
  end loop;
  -- Las que no llegaron a cuadrar esta noche (última vuelta): también se dicen.
  if p_final then
    for v_r in
      select coalesce(co.trade_name, co.legal_name) as empresa
        from (select company_id from public.conta_erp10_cuadre_por_cuadrar(v_noche)
              union select s.company_id from public.conta_erp10_cuadre_sociedades_pendientes(v_noche) s
               -- La que ya cayó esta noche está arriba, con su motivo.
               where not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = s.company_id and c.origen = 'noche' and c.noche = v_noche)) p
        join public.company co on co.id = p.company_id order by coalesce(co.trade_name, co.legal_name)
    loop
      v_n := v_n + 1; v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se llegó a cuadrar.\n', v_r.empresa);
    end loop;
  end if;
  if v_dif = 0 and v_caidas = 0 and v_soc = 0 then
    return jsonb_build_object('enviado', false, 'motivo', 'todo cuadra', 'empresas', v_n, 'con_diferencias', 0, 'no_se_pudo', 0, 'facturas_sociedad', 0);
  end if;
  v_asunto := case when v_caidas > 0 and v_dif > 0 then format('Cuadre con ERP10: %s diferencias y %s empresas sin cuadrar', v_dif, v_caidas)
                   when v_dif > 0 then format('Cuadre con ERP10: %s diferencias abiertas', v_dif)
                   else format('Cuadre con ERP10: %s empresas no se han podido cuadrar', v_caidas) end;
  -- Las de una sociedad van delante: en el asunto y en el texto.
  if v_soc > 0 then
    v_asunto := format('Cuadre con ERP10: %s de sociedades', case when v_soc = 1 then '1 diferencia' else v_soc || ' diferencias' end)
      || case when v_dif > 0 then format(' · %s diferencias de autónomos', v_dif) else '' end
      || case when v_caidas > 0 then format(' · %s empresas sin cuadrar', v_caidas) else '' end;
  end if;
  v_id := public.encolar_alerta('cuadre_erp10', v_asunto,
            'Cuadre nocturno Sumied ↔ ERP10 del ' || to_char(v_noche, 'DD/MM/YYYY') || E':\n' || v_soc_msg || v_msg
            || E'\nEl detalle, documento a documento, está en la pantalla «Cuadre con ERP10» (Contabilidad › Libros › Cierre). Sin diferencias no hay correo; una noche que no se pudo cuadrar también avisa.',
            'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'ya avisado esta noche' else 'avisado' end,
                            'empresas', v_n, 'con_diferencias', v_dif, 'no_se_pudo', v_caidas, 'facturas_sociedad', v_soc);
end;
$$;
comment on function public.conta_erp10_cuadre_avisar(date, boolean) is
  'CN2a, CN5a, CN5b y CN5c · Cuando ya no queda ninguna empresa por cuadrar (o en la última vuelta, p_final), UN correo con el resumen de la noche si hay diferencias o una empresa sin cuadrar: delante, las diferencias de las sociedades (facturas, cobros y asientos) con sus números, los saldos que mueven y lo que espera; de los autónomos, recuentos.';
revoke all on function public.conta_erp10_cuadre_avisar(date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_avisar(date, boolean) to service_role;
