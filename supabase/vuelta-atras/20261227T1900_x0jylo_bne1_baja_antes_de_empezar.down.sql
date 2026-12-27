-- supabase/vuelta-atras/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.down.sql
--
-- Vuelta atrás de la BNE1: la función, como estaba (20261106T2000). Una cuota quitada con ella no se repone: está en conta_gestoria_cambio («borrado»).
create or replace function public.conta_gestoria_baja_linea(p_linea uuid, p_mes date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_l public.conta_linea; v_mes date := date_trunc('month', p_mes)::date; v_serv text; v_cliente text; v_quien text;
begin
  select * into v_l from public.conta_linea where id = p_linea;
  if v_l.id is null then raise exception 'Esa línea no existe.' using errcode = 'P0002'; end if;
  perform public._conta_gestoria_puede(v_l.company_id);
  if v_mes is null then raise exception 'Di desde qué mes es la baja.' using errcode = '22023'; end if;
  if v_mes < v_l.desde then raise exception 'La baja no puede ser antes del alta (%).', public._conta_gestoria_mes(v_l.desde) using errcode = '22023'; end if;
  update public.conta_linea set hasta = v_mes, updated_at = now(), updated_by_name = public.conta_nombre_actor() where id = p_linea;
  select s.nombre into v_serv from public.conta_servicio s where s.id = v_l.servicio_id;
  select name into v_cliente from public.party where id = v_l.party_id;
  v_quien := coalesce(v_l.empleado_nombre, nullif(v_l.detalle, ''), v_serv);
  return jsonb_build_object('id', p_linea, 'frase', format('Baja de %s en %s de %s: %s se cobra entero y ya no se cobra desde %s.',
    v_quien, lower(v_serv), v_cliente, public._conta_gestoria_mes(v_mes), public._conta_gestoria_mes((v_mes + interval '1 month')::date)));
end $$;
