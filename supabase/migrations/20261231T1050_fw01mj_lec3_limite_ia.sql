-- supabase/migrations/20261231T1050_fw01mj_lec3_limite_ia.sql
--
-- LEC3 · El 31/12 la IA llegó a su límite de gasto y las cartas buenas gastaban sus tres intentos como si no se dejaran leer. Las funciones ya paran sin
-- gastarlos; esto recupera lo que se quedó por el camino:
--   1. Un correo que falló tres veces se vuelve a mirar al día siguiente, hasta tres días. Antes se quedaba sin leer para siempre.
--   2. La carta sin cliente que falló por el límite se repasa cuando vuelva la IA.
--
-- No toca ninguna fila, no envía nada y no avisa a nadie. Nada en el camino del pedido.
-- cambia: public.conta_cyn_correo_mirados(uuid,text[]) · prueba: supabase/staging/sql/20261231_lec3_limite_ia_prueba.sql
-- cambia: public.conta_cyn_correo_sin_cliente(uuid,integer) · prueba: supabase/staging/sql/20261231_lec3_limite_ia_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261231T1050_fw01mj_lec3_limite_ia.down.sql

select public._respaldar_funcion('public.conta_cyn_correo_mirados(uuid, text[])', '20261231T1050_fw01mj_lec3_limite_ia');
select public._respaldar_funcion('public.conta_cyn_correo_sin_cliente(uuid, integer)', '20261231T1050_fw01mj_lec3_limite_ia');

-- De estos correos, los que ya no hay que mirar.
create or replace function public.conta_cyn_correo_mirados(p_buzon uuid, p_ids text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(gmail_id), '{}') from public.conta_cyn_correo_mirado
   where buzon_id = p_buzon and gmail_id = any (p_ids) and (resultado <> 'error' or intentos >= 5 or (intentos >= 3 and mirado_at > now() - interval '20 hours'))
$$;

create or replace function public.conta_cyn_correo_sin_cliente(p_cuenta uuid, p_tope integer default 8) returns table (id uuid, ruta text, asunto text, correo_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, a.ruta, n.asunto, n.creado_at
    from public.conta_cyn_notificacion n
    join lateral (select y.ruta from public.conta_crm_archivo y where y.objeto = 'notificacion' and y.objeto_id = n.id and y.borrado_at is null and y.ruta like p_cuenta::text || '/correo/%' order by y.ruta limit 1) a on true
   where n.account_id = p_cuenta and n.origen = 'correo' and n.estado = 'sin_abrir' and n.party_id is null and coalesce(n.propuesta ->> 'repasada', '') <> '2' and (coalesce((n.propuesta ->> 'repaso_intentos')::integer, 0) < 3 or n.propuesta ->> 'repaso_fallo' ~* 'usage limit')
   order by n.puesta_at desc, n.id limit least(greatest(p_tope, 0), 50)
$$;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
