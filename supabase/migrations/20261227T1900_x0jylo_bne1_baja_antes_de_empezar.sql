-- supabase/migrations/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.sql
-- cambia: public.conta_gestoria_baja_linea(uuid,date) · prueba: supabase/staging/sql/20261227_bne1_baja_antes_de_empezar_prueba.sql
--
-- BNE1 · Dar de baja una cuota que todavía no ha empezado. En «Frente a GoCardless», «Dar de baja desde enero de 2027» pone el último mes cobrado
-- en diciembre; si la cuota empieza en enero, la función decía «La baja no puede ser antes del alta» y no había forma de quitarla desde la pantalla
-- (pasó con una de QBO, CLQ1, y pararía la aprobación de enero de Anny el 29/12, que exige lo mismo que hay en GoCardless).
--   · Solo una cuota que viene de GoCardless (con su suscripción): si el último mes cobrado es justo el de antes de que empiece, y su primer mes aún
--     no ha llegado, la cuota no se cobra nunca: se quita.
--     Queda entera en conta_gestoria_cambio («borrado»), con quién la quitó, y el candado de las cuotas aprobadas sigue mirando quién puede.
--   · Solo se quita si GoCardless ya no la cobra: su suscripción leída como cancelada o acabada, y ningún cobro suyo vivo desde que empieza (cancelar
--     la suscripción no anula un cobro ya creado). Quitada, la lectura de la noche no la vuelve a crear.
--   · Con un precio de unos meses apuntado, tampoco: se iría con ella sin quedar en el historial.
--   · Todo lo demás (también lo que piden el portal y la pestaña de Bitrix24 sobre una cuota sin suscripción), igual que antes, con los mismos textos.
-- No cambia el importe de ninguna cuota. No toca GoCardless, cobros, recibos ni facturas; nada va a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.down.sql
select public._respaldar_funcion('public.conta_gestoria_baja_linea(uuid,date)', '20261227T1900_x0jylo');
create or replace function public.conta_gestoria_baja_linea(p_linea uuid, p_mes date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_l public.conta_linea; v_mes date := date_trunc('month', p_mes)::date; v_serv text; v_cliente text; v_quien text; v_no_empieza boolean;
begin
  select * into v_l from public.conta_linea where id = p_linea;
  if v_l.id is null then raise exception 'Esa línea no existe.' using errcode = 'P0002'; end if;
  perform public._conta_gestoria_puede(v_l.company_id);
  if v_mes is null then raise exception 'Di desde qué mes es la baja.' using errcode = '22023'; end if;
  v_no_empieza := v_l.tipo = 'cuota' and v_l.suscripcion_gc_id is not null and v_mes = (v_l.desde - interval '1 month')::date
              and v_l.desde > date_trunc('month', now() at time zone 'Europe/Madrid')::date;
  if v_mes < v_l.desde and not v_no_empieza then
    raise exception 'La baja no puede ser antes del alta (%).', public._conta_gestoria_mes(v_l.desde) using errcode = '22023';
  end if;
  select s.nombre into v_serv from public.conta_servicio s where s.id = v_l.servicio_id;
  select name into v_cliente from public.party where id = v_l.party_id;
  v_quien := coalesce(v_l.empleado_nombre, nullif(v_l.detalle, ''), v_serv);
  if v_no_empieza then
    if not exists (select 1 from public.conta_gc_suscripcion g where g.company_id = v_l.company_id and g.gc_id = v_l.suscripcion_gc_id
                    and g.estado in ('cancelled', 'finished')) then
      raise exception 'GoCardless todavía la cobra: cancélala allí, pulsa «Leer ahora» y vuelve a darla de baja.' using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro b where b.company_id = v_l.company_id and b.suscripcion_gc_id = v_l.suscripcion_gc_id and b.fecha >= v_l.desde
                and coalesce(b.estado, '') not in ('cancelled', 'failed', 'customer_approval_denied')) then
      raise exception 'GoCardless ya tiene hecho un cobro de esta cuota desde %: anúlalo allí, pulsa «Leer ahora» y vuelve a darla de baja.',
        public._conta_gestoria_mes(v_l.desde) using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_linea_precio_mes m where m.linea_id = p_linea) then
      raise exception 'Esta cuota tiene apuntado un precio de unos meses y no se puede quitar desde aquí.' using errcode = '23514';
    end if;
    -- Primero se firma, para que el historial diga quién la quitó.
    update public.conta_linea set updated_at = now(), updated_by_name = public.conta_nombre_actor() where id = p_linea;
    delete from public.conta_linea where id = p_linea;
    return jsonb_build_object('id', p_linea, 'frase', format('Baja de %s en %s de %s: empezaba en %s, así que no se cobra ningún mes. La cuota se quita y queda en su historial.',
      v_quien, lower(v_serv), v_cliente, public._conta_gestoria_mes(v_l.desde)));
  end if;
  update public.conta_linea set hasta = v_mes, updated_at = now(), updated_by_name = public.conta_nombre_actor() where id = p_linea;
  return jsonb_build_object('id', p_linea, 'frase', format('Baja de %s en %s de %s: %s se cobra entero y ya no se cobra desde %s.',
    v_quien, lower(v_serv), v_cliente, public._conta_gestoria_mes(v_mes), public._conta_gestoria_mes((v_mes + interval '1 month')::date)));
end $$;
