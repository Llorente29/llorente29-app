-- supabase/migrations/20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano.sql
-- cambia: public.conta_despacho_erp10_casar · prueba: supabase/staging/sql/20261220_alt7e_lista_rapida_y_salida_a_mano_prueba.sql
-- cambia: public.conta_alta_bloque_revisar_cuadre · prueba: supabase/staging/sql/20261220_alt7e_lista_rapida_y_salida_a_mano_prueba.sql
--
-- ALT7e · Lo que falta para el primer lote real del alta en bloque (autonomos/alta_erp10/ALT7_especificacion.md, §2.2 y §8). Dos funciones
-- que ya existen, con respaldo, misma firma (nada de DROP). Ni tablas ni filas. Nada en el camino del pedido.
--
--   conta_despacho_erp10_casar(uuid,jsonb,uuid)   «Traer de la lista del despacho» no cabía en 8 s con las 1.564 empresas de ERP10 de QBO
--                                         (medido 20/12 01:30: «canceling statement due to statement timeout»; la lista nunca se ha
--                                         guardado). Cada empresa recorría todas las filas con regexp y un array de vistas que crecía
--                                         (cúbico). Ahora las filas de antes se normalizan una vez en una tabla temporal con índice y lo visto
--                                         se borra de ella. Mismo resultado, fila a fila.
--   conta_alta_bloque_revisar_cuadre(timestamptz)  Julio, 20/12: la salida a ERP10 NO se enciende sola. Si la primera noche cuadra al
--                                         céntimo, se apunta el cuadre y el ítem SIGUE EN PRUEBA hasta que un administrador pulse «Pasar a
--                                         salida real». El correo lo dice así. Lo demás (no cuadra, freno, encendida a mano) igual.
--
-- Vuelta atrás: supabase/vuelta-atras/20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano.down.sql (restaura las dos del respaldo).
-- Prueba (rollback): supabase/staging/sql/20261220_alt7e_lista_rapida_y_salida_a_mano_prueba.sql

select public._respaldar_funcion('public.conta_despacho_erp10_casar(uuid,jsonb,uuid)', '20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano');
select public._respaldar_funcion('public.conta_alta_bloque_revisar_cuadre(timestamptz)', '20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano');

-- 1 · La lista de ERP10, en un tiempo que cabe ─────────────────────────────────────────────────────────────────────────
create or replace function public.conta_despacho_erp10_casar(p_despacho uuid, p_empresas jsonb, p_quien uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_nif text;
  v_id uuid;
  v_company uuid;
  v_antes record;
  v_dato jsonb;
  v_codigo text;
  v_nuevas int := 0;
  v_cambiadas int := 0;
  v_bajas int := 0;
  v_faltan int := 0;
  v_total int := 0;
  v_repetidos text[] := '{}';
  v_ahora timestamptz := now();
begin
  if not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    raise exception 'Esa cuenta no es un despacho.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_empresas) is distinct from 'array' or jsonb_array_length(p_empresas) = 0 then
    raise exception 'ERP10 no ha dado ninguna empresa: no se cambia nada.' using errcode = '22023';
  end if;

  -- ALT7e · Las filas que ya estaban, con su NIF normalizado, UNA sola vez. Antes cada empresa de la lista recorría todas las filas con
  -- regexp y un array de vistas que crecía: con las 1.564 de QBO no cabía en los 8 s de PostgREST. Solo las de antes pueden casar por NIF
  -- o por código (lo que se inserta aquí ya queda visto), así que casar contra esta copia y quitar de ella lo visto es lo mismo que antes.
  drop table if exists pg_temp._casar_previas;
  create temp table _casar_previas on commit drop as
    select d.id, d.codigo, d.creado_en,
           nullif(upper(regexp_replace(coalesce(d.erp10 ->> 'nif', c.tax_id, p.tax_id, ''), '[\s.\-]', '', 'g')), '') as nif,
           nullif(btrim(coalesce(d.erp10 ->> 'nif', c.tax_id, p.tax_id, '')), '') is null as sin_nif
      from public.conta_despacho_empresa d
      left join public.company c on c.id = d.company_id
      left join public.party p on p.id = d.party_id
     where d.account_id = p_despacho;
  create index on pg_temp._casar_previas (nif);
  create index on pg_temp._casar_previas (codigo);
  analyze pg_temp._casar_previas;

  for e in
    select * from jsonb_to_recordset(p_empresas) as x(codigo text, nif text, nombre text, comercial text, poblacion text, provincia text,
      alta date, baja date, laboral boolean, contabilidad text, obligaciones boolean, renta boolean, facturacion boolean, facturacion_servicios boolean)
  loop
    if e.codigo is null or e.codigo !~ '^[0-9A-Za-z]{1,10}$' then continue; end if;
    v_total := v_total + 1;
    v_nif := nullif(upper(regexp_replace(coalesce(e.nif, ''), '[\s.\-]', '', 'g')), '');
    v_dato := jsonb_strip_nulls(jsonb_build_object(
      'nif', v_nif, 'nombre', nullif(btrim(e.nombre), ''), 'comercial', nullif(btrim(e.comercial), ''),
      'poblacion', nullif(btrim(e.poblacion), ''), 'provincia', nullif(btrim(e.provincia), ''), 'alta', e.alta, 'baja', e.baja,
      'laboral', coalesce(e.laboral, false),
      'contabilidad', case when e.contabilidad in ('general', 'directa', 'modulos') then e.contabilidad end,
      'obligaciones', coalesce(e.obligaciones, false), 'renta', coalesce(e.renta, false),
      'facturacion', coalesce(e.facturacion, false), 'facturacion_servicios', coalesce(e.facturacion_servicios, false)));
    if e.baja is not null and e.baja <= current_date then v_bajas := v_bajas + 1; end if;

    -- a) por NIF (si hay varias, la de su mismo código; después la que no tiene código; después la más antigua)
    v_id := null;
    if v_nif is not null then
      select v.id into v_id from pg_temp._casar_previas v
       where v.nif = v_nif
       order by (v.codigo is not distinct from e.codigo) desc, (v.codigo is null) desc, v.creado_en, v.id
       limit 1;
    end if;
    -- b) una empresa de la propia cuenta del despacho, sin fila, con ese NIF
    if v_id is null and v_nif is not null then
      select c.id into v_company
        from public.company c
       where c.account_id = p_despacho
         and upper(regexp_replace(coalesce(c.tax_id, ''), '[\s.\-]', '', 'g')) = v_nif
         and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = c.id)
       order by c.created_at, c.id limit 1;
      if v_company is not null then
        insert into public.conta_despacho_empresa (account_id, origen, company_id, creado_por, cambiado_por)
        values (p_despacho, 'erp10', v_company, p_quien, p_quien) returning id into v_id;
        v_company := null;
      end if;
    end if;
    -- c) por código, cuando no se sabe su NIF
    if v_id is null then
      select v.id into v_id from pg_temp._casar_previas v
       where v.codigo = e.codigo and v.sin_nif
       limit 1;
    end if;

    -- El código de ERP10, si ninguna otra fila del despacho lo tiene.
    v_codigo := e.codigo;
    if exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo = e.codigo and d.id is distinct from v_id) then
      v_repetidos := v_repetidos || e.codigo;
      v_codigo := null;
    end if;

    if v_id is null then
      -- d) Solo en ERP10
      insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10, erp10_leida_en, creado_por, cambiado_por)
      values (p_despacho, v_codigo, 'erp10', v_dato, v_ahora, p_quien, p_quien) returning id into v_id;
      v_nuevas := v_nuevas + 1;
    else
      select d.codigo, d.origen, d.erp10, d.erp10_falta_desde into v_antes from public.conta_despacho_empresa d where d.id = v_id;
      update public.conta_despacho_empresa d
         set codigo = coalesce(v_codigo, d.codigo), origen = 'erp10', erp10 = v_dato, erp10_leida_en = v_ahora, erp10_falta_desde = null,
             cambiado_en = case when (d.codigo, d.origen, d.erp10, d.erp10_falta_desde) is distinct from (coalesce(v_codigo, d.codigo), 'erp10', v_dato, null::timestamptz)
                                then v_ahora else d.cambiado_en end,
             cambiado_por = case when (d.codigo, d.origen, d.erp10, d.erp10_falta_desde) is distinct from (coalesce(v_codigo, d.codigo), 'erp10', v_dato, null::timestamptz)
                                 then p_quien else d.cambiado_por end
       where d.id = v_id;
      if (v_antes.codigo, v_antes.origen, v_antes.erp10, v_antes.erp10_falta_desde) is distinct from (coalesce(v_codigo, v_antes.codigo), 'erp10', v_dato, null::timestamptz) then
        v_cambiadas := v_cambiadas + 1;
      end if;
    end if;
    delete from pg_temp._casar_previas where id = v_id;  -- vista
  end loop;

  if v_total = 0 then raise exception 'ERP10 no ha dado ninguna empresa con código: no se cambia nada.' using errcode = '22023'; end if;

  -- Las que estaban en ERP10 y ya no salen: se marcan (nunca se borran).
  update public.conta_despacho_empresa d
     set erp10_falta_desde = v_ahora, cambiado_en = v_ahora, cambiado_por = p_quien
   where d.account_id = p_despacho and d.origen = 'erp10' and d.id in (select v.id from pg_temp._casar_previas v) and d.erp10_falta_desde is null;
  select count(*) into v_faltan from public.conta_despacho_empresa d
   where d.account_id = p_despacho and d.origen = 'erp10' and d.id in (select v.id from pg_temp._casar_previas v) and d.erp10_falta_desde is not null;

  insert into public.conta_despacho_erp10_lectura (account_id, leida_en, leida_por, total, nuevas, cambiadas, bajas, faltan, codigo_repetido)
  values (p_despacho, v_ahora, p_quien, v_total, v_nuevas, v_cambiadas, v_bajas, v_faltan, v_repetidos)
  on conflict (account_id) do update set leida_en = excluded.leida_en, leida_por = excluded.leida_por, total = excluded.total,
    nuevas = excluded.nuevas, cambiadas = excluded.cambiadas, bajas = excluded.bajas, faltan = excluded.faltan,
    codigo_repetido = excluded.codigo_repetido;

  return jsonb_build_object('leida_en', v_ahora, 'total', v_total, 'nuevas', v_nuevas, 'cambiadas', v_cambiadas, 'bajas', v_bajas,
                            'faltan', v_faltan, 'codigo_repetido', to_jsonb(v_repetidos));
end $$;
comment on function public.conta_despacho_erp10_casar(uuid, jsonb, uuid) is
  'E7b · Casa la lista de empresas leída de ERP10 con la del despacho (por NIF; después por código): actualiza código, origen y lo de ERP10, crea las que faltan («Solo en ERP10»), marca las que ya no salen y nunca borra. Solo la llama el servidor (conta-erp10-empresas), después de comprobar que quien pulsa es administrador del despacho. ALT7e: las filas de antes se casan contra una copia temporal con índice (cabe en 8 s con 1.564).';

-- 2 · La salida a ERP10 no se enciende sola ─────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_bloque_revisar_cuadre(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_madrid timestamp := coalesce(p_ahora, now()) at time zone 'Europe/Madrid';
  v_noche date := (coalesce(p_ahora, now()) at time zone 'Europe/Madrid')::date;
  v_it public.conta_alta_bloque_item;
  v_c public.conta_erp10_cuadre;
  v_libro text; v_causa text; v_texto text; v_n integer; v_b public.conta_alta_bloque;
  v_cuadran_hoy integer := 0; v_con_dif integer := 0; v_esperan integer := 0;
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
      -- ALT7e (Julio, 20/12): la salida a ERP10 NO se enciende sola. Cuadra al céntimo en la primera noche válida: se apunta el cuadre y se
      -- queda en prueba, lista para que un administrador pulse «Pasar a salida real» (conta_alta_bloque_encender, que vuelve a mirar el último cuadre).
      update public.conta_alta_bloque_item set cuadre_id = v_c.id, cuadre_estado = v_c.estado, cuadre_diferencias = v_c.diferencias, causa = null,
             causa_texto = 'Cuadró al céntimo la primera noche. Sigue en prueba hasta que un administrador pulse «Pasar a salida real».', actualizado_en = now()
       where id = v_it.id;
      v_cuadran_hoy := v_cuadran_hoy + 1; v_tocados := v_tocados || v_it.lote_id;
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

  -- El correo: UNO por lote y noche, solo recuentos (sin nombres, NIF ni importes). Solo los lotes que esta revisión ha tocado (cuadran, con diferencias o encendidas a mano).
  for v_lote in
    select b.id from public.conta_alta_bloque b where b.id = any (v_tocados) and b.estado <> 'anulado'
  loop
    select count(*) filter (where (pasos #>> '{alta,ok}') = 'true'), count(*) filter (where estado = 'en_prueba' and cuadre_estado = 'cuadra' and coalesce(cuadre_diferencias, 0) = 0),
           count(*) filter (where estado = 'en_prueba' and cuadre_estado is distinct from 'cuadra'), count(*) filter (where estado = 'fallo'), count(*) filter (where estado = 'saltado'),
           count(*) filter (where estado in ('pendiente', 'en_curso')), count(*)
      into v_total, v_cuadran, v_prueba, v_fallo, v_salt, v_pend, v_n
      from public.conta_alta_bloque_item where lote_id = v_lote;
    v_msg := format(E'Lote de alta nocturna: %s dados de alta; %s cuadran al céntimo y esperan a que un administrador los pase a salida a ERP10; %s siguen en prueba (sin cuadrar o esperando su primer cuadre); %s fallaron; %s necesitan una persona; %s quedan para otra noche.',
                    v_total, v_cuadran, v_prueba, v_fallo, v_salt, v_pend);
    begin
      if public.encolar_alerta('alta_bloque_noche', 'Alta en bloque de esta noche: ' || v_total || ' dados de alta, ' || v_cuadran || ' cuadran', v_msg,
           'alta_bloque_noche-' || v_lote::text || '-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'alto') is not null then
        v_correos := v_correos + 1;
      end if;
    exception when others then null;
    end;
  end loop;

  return jsonb_build_object('hecho', true, 'encendidas', 0, 'cuadran', v_cuadran_hoy, 'con_diferencias', v_con_dif, 'esperando_cuadre', v_esperan, 'correos', v_correos);
end $$;
comment on function public.conta_alta_bloque_revisar_cuadre(timestamptz) is
  'ALT7c2/ALT7e · SOLO service_role, cron 07:10 de Madrid (p_ahora solo para probar). La PRIMERA noche válida de cada ítem en prueba: cuadra al céntimo (0 dif., 4 libros, nivel 1) → se apunta y SIGUE EN PRUEBA hasta «Pasar a salida real» (Julio 20/12: no se enciende sola); no cuadra → se queda en prueba con cuadre_<libro>; frena el lote si n > 3 o > 10 %. Un correo por lote y noche, solo recuentos.';
