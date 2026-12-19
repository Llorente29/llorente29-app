-- cambia: public.conta_erp10_cuadre_avisar · prueba: supabase/staging/sql/20261219_cn2_fix_aviso_nombre_prueba.sql
-- CN2a · ARREGLO. El correo del cuadre nunca salió: conta_erp10_cuadre_avisar leía company.name, que no existe (las columnas son legal_name y
-- trade_name) y daba 42703. Misma función, mismo contrato; el nombre sale de coalesce(trade_name, legal_name). Solo se reemplaza esa función.
-- Devuelve {enviado, motivo, empresas, con_diferencias, no_se_pudo}. Solo manda si ya no queda ninguna empresa por cuadrar (ni pendiente
-- ni reservada) y hay alguna diferencia abierta o alguna noche «no_se_pudo». Una clave por noche (20 h de ventana).
-- p_final (la última vuelta del cron, a las 06:50): lo que sigue sin cuadrar —no se llegó, o la función no corrió— cuenta como «no se pudo
-- cuadrar» y el correo sale igual: el silencio nunca es «cuadrado». Las diferencias que se cuentan son las de los ejercicios que la pasada
-- comparó (lo que ya nadie compara no se repite cada noche).
select public._respaldar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261219T0900_v3fr3o_cn2_fix_aviso_nombre');

create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('cuadre_erp10-' || v_noche::text));
  if not p_final and (exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche and r.desde >= now() - interval '10 minutes')) then
    return jsonb_build_object('enviado', false, 'motivo', 'faltan empresas por cuadrar');
  end if;
  for v_r in
    select c.company_id, coalesce(co.trade_name, co.legal_name) as empresa, c.estado, c.motivo,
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
      select coalesce(co.trade_name, co.legal_name) as empresa from public.conta_erp10_cuadre_por_cuadrar(v_noche) p join public.company co on co.id = p.company_id order by coalesce(co.trade_name, co.legal_name)
    loop
      v_n := v_n + 1; v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se llegó a cuadrar.\n', v_r.empresa);
    end loop;
  end if;
  if v_dif = 0 and v_caidas = 0 then
    return jsonb_build_object('enviado', false, 'motivo', 'todo cuadra', 'empresas', v_n, 'con_diferencias', 0, 'no_se_pudo', 0);
  end if;
  v_asunto := case when v_caidas > 0 and v_dif > 0 then format('Cuadre con ERP10: %s diferencias y %s empresas sin cuadrar', v_dif, v_caidas)
                   when v_dif > 0 then format('Cuadre con ERP10: %s diferencias abiertas', v_dif)
                   else format('Cuadre con ERP10: %s empresas no se han podido cuadrar', v_caidas) end;
  v_id := public.encolar_alerta('cuadre_erp10', v_asunto,
            'Cuadre nocturno Sumied ↔ ERP10 del ' || to_char(v_noche, 'DD/MM/YYYY') || E':\n' || v_msg
            || E'\nEl detalle (documento a documento) irá en la pantalla «Cuadre con ERP10» (Cierre). Sin diferencias no hay correo; una noche que no se pudo cuadrar también avisa.',
            'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'ya avisado esta noche' else 'avisado' end,
                            'empresas', v_n, 'con_diferencias', v_dif, 'no_se_pudo', v_caidas);
end;
$$;
comment on function public.conta_erp10_cuadre_avisar(date, boolean) is
  'CN2a · Cuando ya no queda ninguna empresa por cuadrar (o en la última vuelta, p_final), UN correo con el resumen de la noche (recuentos, sin importes) si hay diferencias o una empresa sin cuadrar.';
revoke all on function public.conta_erp10_cuadre_avisar(date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_avisar(date, boolean) to service_role;

