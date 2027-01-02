-- supabase/migrations/20270102T1100_b8ucmc_ctl3_resumen_del_control.sql
--
-- CTL3 · Qué ha pasado con cada adjunto del correo, en una sola lectura: cuántos se han copiado, cuántos ya estaban y cuántos se han apartado,
-- con su motivo. Solo AÑADE una función que SOLO LEE. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1100_b8ucmc_ctl3_resumen_del_control.down.sql
create or replace function public._conta_drive_control_resumen(p_cuenta uuid, p_desde timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('que', q.e, 'motivo', q.m, 'cuantos', q.n) order by q.n desc), '[]'::jsonb) from (
    select a ->> 'e' e, a ->> 'm' m, count(*) n
      from public.conta_drive_correo c cross join lateral jsonb_array_elements(c.adjuntos) a
     where c.account_id = p_cuenta and c.momento_at >= p_desde group by 1, 2) q
$$;
comment on function public._conta_drive_control_resumen(uuid, timestamptz) is 'CTL3 · Los adjuntos del correo desde un día, contados por lo que ha pasado con ellos y su motivo. Solo lee.';
revoke all on function public._conta_drive_control_resumen(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._conta_drive_control_resumen(uuid, timestamptz) to service_role;
