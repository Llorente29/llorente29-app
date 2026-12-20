-- supabase/migrations/20261220T1030_w7l5m0_te2_apuntar_extra.sql
--
-- TE2 · «Trabajo extra» (botón de la ficha). Solo AÑADE: una columna nueva y una función nueva. No cambia nada en caliente.
--   · conta_cargo_extra.clave: la llave contra el doble clic. La pantalla genera una por intento de apuntar; si llega repetida
--     (doble clic, reintento de red), no se crea otro trabajo: se devuelve el primero. Índice único (empresa, cliente, clave, plazo).
--   · conta_trabajo_extra_apuntar(...): lo mismo que conta_trabajo_extra_anadir (TE1) más la clave. Regla 2: no se toca la firma de la
--     de TE1 (sería DROP + CREATE); la nueva la llama y marca la clave en los plazos que crea. Un bloqueo por (empresa, cliente, clave)
--     serializa dos llamadas simultáneas con la misma clave.
-- No cobra, no avisa, no cambia ninguna fila. Vuelta atrás: supabase/vuelta-atras/20261220T1030_w7l5m0_te2_apuntar_extra.down.sql
alter table public.conta_cargo_extra add column if not exists clave text;
create unique index if not exists conta_cargo_extra_clave_uq on public.conta_cargo_extra (company_id, party_id, clave, plazo) where clave is not null;
comment on column public.conta_cargo_extra.clave is 'TE2 · Llave de idempotencia del botón «Trabajo extra»: el mismo intento repetido no crea otro trabajo.';

create or replace function public.conta_trabajo_extra_apuntar(p_company uuid, p_party uuid, p_servicio uuid, p_concepto text, p_base_cent integer,
  p_forma text, p_plazos integer, p_primer_mes text, p_pedido_por text, p_medio text, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_clave text := nullif(btrim(coalesce(p_clave, '')), ''); v_trabajo uuid; v_r jsonb; v_plazos jsonb; v_estado text; v_n int; v_tot int; v_meses text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado apunta un trabajo extra a un cliente.' using errcode = '42501';
  end if;
  if v_clave is not null then
    if length(v_clave) > 80 then raise exception 'La clave del intento es demasiado larga.' using errcode = '22023'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_company::text || p_party::text || v_clave, 0));
    select trabajo_id into v_trabajo from public.conta_cargo_extra where company_id = p_company and party_id = p_party and clave = v_clave and trabajo_id is not null limit 1;
    if v_trabajo is not null then
      select jsonb_agg(jsonb_build_object('id', id, 'plazo', plazo, 'mes', mes, 'base_cent', base_cent, 'iva_cent', iva_cent, 'retencion_cent', retencion_cent, 'total_cent', total_cent) order by plazo),
             min(estado_aprobacion), count(*), sum(total_cent), string_agg(mes, ', ' order by plazo)
        into v_plazos, v_estado, v_n, v_tot, v_meses
        from public.conta_cargo_extra where trabajo_id = v_trabajo;
      return jsonb_build_object('trabajo_id', v_trabajo, 'estado_aprobacion', v_estado, 'total_trabajo_cent', v_tot, 'plazos', v_plazos, 'repetido', true,
        'frase', format('Ya estaba apuntado: %s en %s (%s). No se ha creado otro.', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, v_meses));
    end if;
  end if;
  v_r := public.conta_trabajo_extra_anadir(p_company, p_party, p_servicio, p_concepto, p_base_cent, p_forma, p_plazos, p_primer_mes, p_pedido_por, p_medio, null, true);
  if v_clave is not null then
    update public.conta_cargo_extra set clave = v_clave where trabajo_id = (v_r->>'trabajo_id')::uuid;
  end if;
  return v_r || jsonb_build_object('repetido', false);
end $$;
revoke all on function public.conta_trabajo_extra_apuntar(uuid, uuid, uuid, text, integer, text, integer, text, text, text, text) from public, anon;
grant execute on function public.conta_trabajo_extra_apuntar(uuid, uuid, uuid, text, integer, text, integer, text, text, text, text) to authenticated;
