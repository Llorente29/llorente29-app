-- supabase/migrations/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.sql
--
-- ALT7c2 · La noche del alta en bloque: LOS DOS DESPERTADORES Y LA REVISIÓN DEL CUADRE (autonomos/alta_erp10/ALT7_especificacion.md §2.2, §2.3,
-- §3). SOLO AÑADE: dos funciones nuevas y dos cron. No cambia ninguna fila ni ninguna función que exista. Nada en el camino del pedido.
--
--   conta_alta_bloque_despertar()        cron */3 22,23,0,1 UTC, afinado aquí a 00:00–02:45 de Madrid: si hay un ítem que reservar, llama a la
--                                        edge conta-erp10-alta-bloque (net.http_post, x-cron-secret del Vault, 150 s). SIN LOTE NO HACE NADA.
--   conta_alta_bloque_revisar_cuadre(p_ahora)   cron 10 5,6 UTC, afinado aquí a 07:10 de Madrid: mira la PRIMERA noche válida de cada ítem en prueba
--                                        y, si cuadra al céntimo (0 diferencias, los 4 libros, nivel 1), enciende la salida (sola, una vez);
--                                        si no cuadra, se queda en prueba con su causa cuadre_<libro> (y puede frenar el lote, §6); si no se
--                                        pudo cuadrar tres noches, lo dice. Manda UN correo por lote y noche con recuentos.
--
-- Mientras no exista un lote (la pantalla es ALT7d y el primer lote, ALT7e con el OK de Julio), los dos cron salen sin hacer nada.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.down.sql
-- Prueba (rollback): supabase/staging/sql/20261219_alt7c2_alta_en_bloque_noche_prueba.sql

-- 1 · Despertar a la edge ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_bloque_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_secreto text;
  v_ahora timestamptz := now();
  v_hora time := (now() at time zone 'Europe/Madrid')::time;
begin
  -- Ventana: no se despierta nada fuera de 00:00–02:45 de Madrid (pg_cron va en UTC: se programa ancho y aquí se afina).
  if v_hora >= time '02:45' then return; end if;
  -- Solo si hay algo que reservar: un ítem pendiente cuya espera ya pasó, o con la reserva caducada (5 minutos), en un lote vivo.
  if not exists (
    select 1 from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
     where b.estado in ('esperando', 'en_marcha')
       and ((i.estado = 'pendiente' and (i.siguiente_intento is null or i.siguiente_intento <= v_ahora))
         or (i.estado = 'en_curso' and i.reservado_desde < v_ahora - interval '5 minutes'))
  ) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-alta-bloque.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-alta-bloque',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
comment on function public.conta_alta_bloque_despertar() is
  'ALT7c2 · Cron de 00:00 a 02:45 de Madrid: si hay un ítem del alta en bloque que reservar, despierta a la edge conta-erp10-alta-bloque. Sin lote no hace nada.';
revoke all on function public.conta_alta_bloque_despertar() from public, anon, authenticated;

-- 2 · Revisar el cuadre de la primera noche (07:10) ───────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_bloque_revisar_cuadre(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_madrid timestamp := coalesce(p_ahora, now()) at time zone 'Europe/Madrid';
  v_noche date := (coalesce(p_ahora, now()) at time zone 'Europe/Madrid')::date;
  v_it public.conta_alta_bloque_item;
  v_c public.conta_erp10_cuadre;
  v_libro text; v_causa text; v_texto text; v_n integer; v_b public.conta_alta_bloque;
  v_encendidas integer := 0; v_con_dif integer := 0; v_esperan integer := 0;
  v_lote uuid; v_msg text; v_cuadran integer; v_prueba integer; v_fallo integer; v_salt integer; v_pend integer; v_total integer;
  v_correos integer := 0; v_nuevos uuid[] := '{}'; v_tocados uuid[] := '{}';
begin
  -- Sin comprobar auth.role(): el cron (pg_cron) no lleva sesión; la protege el revoke de abajo (solo service_role y el cron la ejecutan).
  -- Solo a las 07:xx de Madrid (pg_cron va en UTC: se programa a las 05 y las 06 UTC y aquí se afina). Dos llamadas seguidas no repiten nada.
  if extract(hour from v_madrid)::int <> 7 then return jsonb_build_object('hecho', false, 'motivo', 'no es la hora'); end if;

  for v_it in
    select i.* from public.conta_alta_bloque_item i
     where i.estado = 'en_prueba' and i.company_id is not null and i.noche_cuadre is not null and i.cuadre_id is null
     order by i.lote_id, i.orden for update of i skip locked
  loop
    -- Encendida a mano en Ajustes (esa función no borra la marca de prueba): el ítem pasa a en_salida tal cual, sin tocar quién la encendió.
    if exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_it.company_id and s.encendida) then
      update public.conta_erp10_salida_empresa set en_prueba_item = null where company_id = v_it.company_id and en_prueba_item = v_it.id;
      update public.conta_alta_bloque_item set estado = 'en_salida', en_salida_en = v_ahora, en_salida_por = null, causa = null,
             causa_texto = 'Encendida a mano en Ajustes › Salida a ERP10.', actualizado_en = now() where id = v_it.id;
      v_tocados := v_tocados || v_it.lote_id;
      continue;
    end if;
    -- Si la salida ya no está en prueba por este ítem (y no está encendida), no hay nada que revisar.
    if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_it.company_id and s.en_prueba_item = v_it.id) then continue; end if;
    -- La primera noche VÁLIDA: la primera pasada de noche desde noche_cuadre que cuadra o no cuadra (no_se_pudo no cuenta).
    select * into v_c from public.conta_erp10_cuadre c
     where c.company_id = v_it.company_id and c.origen = 'noche' and c.noche >= v_it.noche_cuadre and c.estado in ('cuadra', 'no_cuadra')
     order by c.noche limit 1;
    if not found then
      select count(distinct c.noche)::integer into v_n from public.conta_erp10_cuadre c
       where c.company_id = v_it.company_id and c.origen = 'noche' and c.noche >= v_it.noche_cuadre and c.estado = 'no_se_pudo';
      if not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = v_it.company_id) then
        v_texto := 'No hay nada que cuadrar: ERP10 no tiene documentos de esta empresa. Pásala a salida real tú cuando quieras.';
      elsif v_n >= 3 then
        v_texto := 'Sigue en prueba: no se ha podido cuadrar en 3 noches.';
      else v_texto := null; end if;
      if v_texto is not null then
        update public.conta_alta_bloque_item set causa_texto = v_texto, actualizado_en = now() where id = v_it.id and causa_texto is distinct from v_texto;
      end if;
      v_esperan := v_esperan + 1;
      continue;
    end if;

    if v_c.estado = 'cuadra' and v_c.diferencias = 0 and v_c.libros @> array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto'] and 1 = any (v_c.niveles) then
      -- Cuadra al céntimo en la primera noche válida: sale sola a salida real (el OK del lote ya lo cubre). libro_sola no se toca (su OK SYN2 es aparte).
      update public.conta_erp10_salida_empresa set encendida = true, en_prueba_item = null, cambiado_por = null,
             cambiado_por_nombre = 'Alta en bloque · cuadró la primera noche', cambiado_en = now()
       where company_id = v_it.company_id and en_prueba_item = v_it.id;
      update public.conta_alta_bloque_item set estado = 'en_salida', en_salida_en = v_ahora, en_salida_por = null,
             cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, causa = null, causa_texto = null, actualizado_en = now() where id = v_it.id;
      v_encendidas := v_encendidas + 1; v_tocados := v_tocados || v_it.lote_id;
    else
      -- No cuadra (o cuadra a medias): se queda en prueba PARA SIEMPRE hasta que una persona lo cierre con «Pasar a salida real». La causa: el libro con más diferencias abiertas.
      select case when d.libro in ('emitida', 'recibida', 'otro_ingreso', 'otro_gasto') then d.libro else 'casillas' end into v_libro
        from public.conta_erp10_cuadre_diferencia d where d.company_id = v_it.company_id and d.resuelta_en is null
       group by case when d.libro in ('emitida', 'recibida', 'otro_ingreso', 'otro_gasto') then d.libro else 'casillas' end
       order by count(*) desc, 1 limit 1;
      v_causa := 'cuadre_' || coalesce(v_libro, 'otro');
      update public.conta_alta_bloque_item set cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, causa = v_causa,
             causa_texto = format('No cuadró la primera noche (%s diferencias): se queda en prueba hasta que una persona lo cierre.', v_c.diferencias), actualizado_en = now() where id = v_it.id;
      v_con_dif := v_con_dif + 1; v_nuevos := v_nuevos || v_it.id; v_tocados := v_tocados || v_it.lote_id;
    end if;
  end loop;

  -- El freno por las causas cuadre_* (§6): n(causa) > 3 o n(causa) > 10 % del lote. Frena lo que quede para las noches siguientes.
  for v_b in select * from public.conta_alta_bloque b where b.id = any (v_tocados) loop
    select i.causa, count(*)::integer into v_causa, v_n from public.conta_alta_bloque_item i
     where i.lote_id = v_b.id and i.id = any (v_nuevos) and i.causa like 'cuadre\_%'
     group by i.causa having count(*) > 3 or count(*) > 0.10 * v_b.n_items order by count(*) desc, i.causa limit 1;
    if v_causa is not null then
      -- Solo cuentan los que no cuadraron ESTA noche (así un «Seguir» no vuelve a frenar por lo de antes). Si el lote ya acabó, no queda nada que frenar: solo el aviso.
      update public.conta_alta_bloque set estado = 'frenado', frenado_causa = v_causa, frenado_n = v_n, frenado_en = now() where id = v_b.id and estado in ('esperando', 'en_marcha');
      begin
        perform public.encolar_alerta('alta_bloque', 'Alta en bloque parada: ' || v_n || ' no cuadran (' || v_causa || ')',
          'El lote de alta nocturna de autónomos (' || v_b.n_items || E' códigos) se ha parado: ' || v_n || ' empresas no cuadraron la primera noche por la misma causa. '
          || E'No se da de alta nada más hasta que un administrador pulse «Seguir» (con un OK nuevo) o anule lo que falta.',
          'alta_bloque-freno-' || v_b.id::text || '-' || v_causa || '-' || v_n, interval '20 hours', null, null, null, 'critico');
      exception when others then null;
      end;
    end if;
  end loop;

  -- El correo: UNO por lote y noche, solo recuentos (sin nombres, NIF ni importes). Solo los lotes que esta revisión ha tocado (encendidas, con diferencias o encendidas a mano).
  for v_lote in
    select b.id from public.conta_alta_bloque b where b.id = any (v_tocados) and b.estado <> 'anulado'
  loop
    select count(*) filter (where (pasos #>> '{alta,ok}') = 'true'), count(*) filter (where estado = 'en_salida' and cuadre_estado = 'cuadra'),
           count(*) filter (where estado = 'en_prueba'), count(*) filter (where estado = 'fallo'), count(*) filter (where estado = 'saltado'),
           count(*) filter (where estado in ('pendiente', 'en_curso')), count(*)
      into v_total, v_cuadran, v_prueba, v_fallo, v_salt, v_pend, v_n
      from public.conta_alta_bloque_item where lote_id = v_lote;
    v_msg := format(E'Lote de alta nocturna: %s dados de alta; %s cuadran al céntimo y ya salen a ERP10; %s siguen en prueba (sin cuadrar o esperando su primer cuadre); %s fallaron; %s necesitan una persona; %s quedan para otra noche.',
                    v_total, v_cuadran, v_prueba, v_fallo, v_salt, v_pend);
    begin
      if public.encolar_alerta('alta_bloque_noche', 'Alta en bloque de esta noche: ' || v_total || ' dados de alta, ' || v_cuadran || ' cuadran', v_msg,
           'alta_bloque_noche-' || v_lote::text || '-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'alto') is not null then
        v_correos := v_correos + 1;
      end if;
    exception when others then null;
    end;
  end loop;

  return jsonb_build_object('hecho', true, 'encendidas', v_encendidas, 'con_diferencias', v_con_dif, 'esperando_cuadre', v_esperan, 'correos', v_correos);
end $$;
comment on function public.conta_alta_bloque_revisar_cuadre(timestamptz) is
  'ALT7c2 · SOLO service_role, cron 07:10 de Madrid (p_ahora solo para probar). La PRIMERA noche válida de cada ítem en prueba: cuadra al céntimo (0 dif., 4 libros, nivel 1) → salida real sola; no cuadra → se queda en prueba con cuadre_<libro>; frena el lote si n > 3 o > 10 %. Un correo por lote y noche, solo recuentos.';
revoke all on function public.conta_alta_bloque_revisar_cuadre(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_alta_bloque_revisar_cuadre(timestamptz) to service_role;

-- 3 · Los cron (solo si existen pg_cron y el secreto del Vault, como el del cuadre). Sin lote, no hacen nada. ──────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-despertar') then perform cron.unschedule('conta-alta-bloque-despertar'); end if;
      perform cron.schedule('conta-alta-bloque-despertar', '*/3 22,23,0,1 * * *', $cron$select public.conta_alta_bloque_despertar()$cron$);
      if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-revisar-cuadre') then perform cron.unschedule('conta-alta-bloque-revisar-cuadre'); end if;
      perform cron.schedule('conta-alta-bloque-revisar-cuadre', '10 5,6 * * *', $cron$select public.conta_alta_bloque_revisar_cuadre()$cron$);
    end if;
  end if;
end $$;
