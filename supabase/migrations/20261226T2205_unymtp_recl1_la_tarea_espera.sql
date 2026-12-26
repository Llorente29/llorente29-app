-- supabase/migrations/20261226T2205_unymtp_recl1_la_tarea_espera.sql
-- cambia: public._conta_crm_doc_cerrar_peticiones(uuid,uuid) · prueba: supabase/staging/sql/20261226_recl1_papeles_que_se_reclaman_prueba.sql
-- cambia: public.conta_crm_documentos_repasar(integer) · prueba: supabase/staging/sql/20261226_recl1_papeles_que_se_reclaman_prueba.sql
-- cambia: public.conta_crm_documento_peticion · prueba: supabase/staging/sql/20261226_recl1_papeles_que_se_reclaman_prueba.sql
--
-- RECL1 · Lo que cambia de los documentos de la ficha (FD14) para que los papeles se reclamen solos. Detrás de 20261226T2200:
--   1. Una petición puede ser solo de cosas sueltas, sin ningún requerido de la lista del despacho (la comprobación pedía al menos uno).
--   2. Una petición se cierra cuando ha llegado todo, también lo suelto. Las de antes no tienen nada suelto: se cierran igual.
--   3. La tarea «Reclamar documentos a…» espera mientras Sumied se lo está recordando al cliente. Con los recordatorios apagados, que es como nacen,
--      sale el mismo día que antes.
--   4. El reloj de los recordatorios: cada cinco minutos de 10 a 13. Con todo apagado no hace nada.
-- Las dos funciones, con su respaldo. No cambia ninguna fila. No manda nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2205_unymtp_recl1_la_tarea_espera.down.sql

select public._respaldar_funcion('public._conta_crm_doc_cerrar_peticiones(uuid,uuid)', '20261226T2205_unymtp_recl1_la_tarea_espera');
select public._respaldar_funcion('public.conta_crm_documentos_repasar(integer)', '20261226T2205_unymtp_recl1_la_tarea_espera');

alter table public.conta_crm_documento_peticion drop constraint if exists conta_crm_documento_peticion_requeridos_check;
alter table public.conta_crm_documento_peticion add constraint conta_crm_documento_peticion_requeridos_check check (cardinality(requeridos) <= 50);

create or replace function public._conta_crm_doc_cerrar_peticiones(p_cuenta uuid, p_party uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare p record; v_n int := 0; v_texto text; v_pedidos int;
begin
  for p in select x.* from public.conta_crm_documento_peticion x
            where x.account_id = p_cuenta and x.party_id = p_party and x.cerrada_at is null for update loop
    if not exists (select 1 from unnest(p.requeridos) q
                    where not exists (select 1 from public._conta_crm_doc_estado(p_cuenta, p_party) e
                                       where e.requerido_id = q and e.estado = 'tiene')
                      and exists (select 1 from public.conta_crm_documento_requerido rq where rq.id = q and rq.activo))
       -- RECL1 · Y lo suelto: lo pedido que no está en la lista del despacho.
       and not exists (select 1 from public.conta_crm_papel_suelto s where s.peticion_id = p.id and s.recibido_at is null) then
      v_pedidos := cardinality(p.requeridos) + (select count(*) from public.conta_crm_papel_suelto s where s.peticion_id = p.id);
      v_texto := 'Cerrada: ya están ' || case when v_pedidos = 1 then 'el documento' else 'los ' || v_pedidos || ' documentos' end || '.';
      update public.conta_crm_documento_peticion set cerrada_at = now(), cerrada_motivo = v_texto where id = p.id;
      if p.tarea_id is not null and exists (select 1 from public.conta_crm_tarea t where t.id = p.tarea_id and t.account_id = p_cuenta
                                               and t.hecha_at is null and t.archivado_at is null) then
        update public.conta_crm_tarea set estado = 'hecha' where id = p.tarea_id and account_id = p_cuenta;
        insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
        values (p_cuenta, 'tarea', p.tarea_id, 'sistema', null, v_texto);
      end if;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;

create or replace function public.conta_crm_documentos_repasar(p_lote integer default 200) returns integer
language plpgsql security definer set search_path = public as $$
declare p record; v_clave text; v_t uuid; v_resp record; v_faltan text; v_cliente text; v_n int := 0;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa las peticiones.' using errcode = '42501'; end if;
  for p in select x.* from public.conta_crm_documento_peticion x
            where x.cerrada_at is null and x.tarea_id is null and x.recordar_el <= public._conta_crm_hoy()
              -- RECL1 · Mientras Sumied se lo recuerda al cliente, la tarea espera: nace cuando contesta, falla o se acaban las veces.
              and not public._conta_crm_papeles_se_reclama(x.account_id, x.id)
            order by x.recordar_el limit p_lote for update skip locked loop
    -- Si entretanto llegó todo, se cierra y no hace falta tarea.
    if public._conta_crm_doc_cerrar_peticiones(p.account_id, p.party_id) > 0
       and exists (select 1 from public.conta_crm_documento_peticion where id = p.id and cerrada_at is not null) then
      continue;
    end if;
    v_clave := 'peticion:' || p.id::text;
    select t.id into v_t from public.conta_crm_tarea t where t.account_id = p.account_id and t.auto_clave = v_clave
     order by (t.hecha_at is null and t.archivado_at is null) desc, t.creado_at desc limit 1;
    if v_t is null then
      -- RECL1 · Lo que falta, también lo suelto.
      select string_agg('· ' || f.nombre, E'\n' order by f.orden, f.nombre) into v_faltan from public._conta_crm_papeles_faltan(p.id) f;
      select pa.name into v_cliente from public.party pa where pa.id = p.party_id and pa.account_id = p.account_id;
      select * into v_resp from public.conta_crm_responsable_de(p.account_id, p.party_id, 'general');
      begin
        insert into public.conta_crm_tarea (account_id, registro_id, party_id, titulo, detalle, vence_at, responsable_id, etiquetas,
                                            origen, origen_mensaje_id, auto_mensajes, auto_clave, auto_motivo)
        values (p.account_id, p.registro_id, p.party_id,
                left('Reclamar documentos a ' || coalesce(nullif(btrim(v_cliente), ''), 'el cliente'), 200),
                concat_ws(E'\n\n', 'Pedidos el ' || to_char(p.creada_at at time zone 'Europe/Madrid', 'DD/MM/YYYY') || ' a ' || p.para
                                     || ' y todavía faltan:', v_faltan,
                          'Creada sola por el recordatorio de la petición. Se cierra sola cuando llegue todo.',
                          case when v_resp.user_id is null then 'Sin responsable: ' || coalesce(v_resp.aviso, 'nadie lleva a este cliente.') else v_resp.aviso end),
                (public._conta_crm_habiles(public._conta_crm_hoy(), 2) + time '18:00') at time zone 'Europe/Madrid', v_resp.user_id,
                array['creada sola'], 'automatica', p.mensaje_id, case when p.mensaje_id is not null then array[p.mensaje_id] end,
                v_clave, 'documento_falta')
        returning id into v_t;
      exception when unique_violation then
        select t.id into v_t from public.conta_crm_tarea t where t.account_id = p.account_id and t.auto_clave = v_clave
         and t.hecha_at is null and t.archivado_at is null;
      end;
      v_n := v_n + 1;
    end if;
    update public.conta_crm_documento_peticion set tarea_id = v_t where id = p.id;
  end loop;
  return v_n;
end $$;

do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-papeles') then perform cron.unschedule('conta-crm-papeles'); end if;
    -- Hora UTC: de 8 a 12 cubre las 10 a 13 de Madrid en invierno y en verano; la función mira la de Madrid.
    perform cron.schedule('conta-crm-papeles', '*/5 8-12 * * 1-5', $cron$select public.conta_crm_papeles_pasada()$cron$);
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
