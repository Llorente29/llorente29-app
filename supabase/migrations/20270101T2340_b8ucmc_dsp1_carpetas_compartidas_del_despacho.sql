-- 20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho.sql
--
-- DSP1 · LA CARPETA DE TODOS LOS CLIENTES DE UN DESPACHO, SIN PERMISOS DE GOOGLE. Hasta hoy, que Sumied encontrara
-- sola la carpeta de cada cliente pedía el permiso completo del Drive del despacho. Ahora basta con compartir la
-- carpeta de arriba, como Lector, con el correo del lector de Sumied:
--   1 · conta_drive_carpeta.madre_compartida: de qué carpeta compartida cuelga. Con ella, se lee con el lector.
--   2 · conta_drive_carpetas_poner: las que ha confirmado una persona, de varias empresas a la vez. Se leen como las que
--       encuentra Sumied: por lotes, sin nóminas ni modelos, y con el tope de gasto del mes.
--   3 · El aviso de que se ha llegado al tope salía solo para despachos con permiso de Google: ahora, para todos.
-- No cambia ninguna carpeta de las que ya se leen.
--
-- cambia: public.conta_drive_carpeta · prueba: supabase/staging/sql/20270101_b8ucmc_dsp1_carpetas_compartidas_del_despacho_prueba.sql
-- cambia: public._conta_drive_avisar() · prueba: supabase/staging/sql/20270101_b8ucmc_dsp1_carpetas_compartidas_del_despacho_prueba.sql

alter table public.conta_drive_carpeta add column if not exists madre_compartida text check (madre_compartida ~ '^[A-Za-z0-9_-]{10,100}$');
comment on column public.conta_drive_carpeta.madre_compartida is
  'DSP1. La carpeta de clientes que el despacho compartió con el lector de Sumied y de la que cuelga esta. Con ella, esta se lee con el lector. Null: como siempre.';

create or replace function public.conta_drive_carpetas_poner(p_cuenta uuid, p_madre text, p_carpetas jsonb, p_desde date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; v_empresa uuid; v_carpeta text; v_puestas integer := 0; v_no integer := 0;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  if p_madre is null or p_madre !~ '^[A-Za-z0-9_-]{10,100}$' then raise exception 'Falta la carpeta de los clientes.' using errcode = '22023'; end if;
  if p_desde is null then raise exception 'Falta desde qué fecha se cargan las facturas.' using errcode = '22023'; end if;
  if jsonb_typeof(p_carpetas) is distinct from 'array' or jsonb_array_length(p_carpetas) = 0 then raise exception 'No hay ninguna carpeta elegida.' using errcode = '22023'; end if;
  if jsonb_array_length(p_carpetas) > 1000 then raise exception 'Son demasiadas carpetas de una vez.' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(p_carpetas) loop
    v_empresa := (x->>'empresa')::uuid; v_carpeta := x->>'carpeta';
    if not exists (select 1 from public.company c where c.id = v_empresa and c.account_id = p_cuenta) then raise exception 'Una de las empresas no es de este despacho.' using errcode = '42501'; end if;
    if v_carpeta is null or v_carpeta !~ '^[A-Za-z0-9_-]{10,100}$' then raise exception 'Una de las carpetas no es de Drive.' using errcode = '22023'; end if;
    -- La empresa que ya tiene la suya no se toca, y una carpeta no es de dos empresas: mezclaría dos contabilidades.
    if exists (select 1 from public.conta_drive_carpeta k where k.company_id = v_empresa or (k.account_id = p_cuenta and k.folder_id = v_carpeta)) then
      v_no := v_no + 1; continue;
    end if;
    insert into public.conta_drive_carpeta (account_id, company_id, folder_id, nombre, desde, activa, automatica, madre_compartida, creada_por, cambiada_por)
    values (p_cuenta, v_empresa, v_carpeta, left(nullif(trim(x->>'nombre'), ''), 300), p_desde, true, true, p_madre, p_quien_nombre, p_quien_nombre);
    v_puestas := v_puestas + 1;
  end loop;
  return jsonb_build_object('puestas', v_puestas, 'ya_tenian', v_no);
end $$;
comment on function public.conta_drive_carpetas_poner(uuid, text, jsonb, date, text) is
  'DSP1. Enciende la lectura de las carpetas de Drive de varias empresas del despacho, las que ha confirmado una persona. A la que ya tiene carpeta no la toca.';
revoke all on function public.conta_drive_carpetas_poner(uuid, text, jsonb, date, text) from public, anon;
grant execute on function public.conta_drive_carpetas_poner(uuid, text, jsonb, date, text) to authenticated, service_role;

select public._respaldar_funcion('public._conta_drive_avisar()', '20270101T2340_b8ucmc_dsp1_carpetas_compartidas_del_despacho');
CREATE OR REPLACE FUNCTION public._conta_drive_avisar()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare x record; v_g jsonb; v_id bigint; v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'; v_frenados integer := 0; v_sin_leer integer := 0; v_sin_entrar integer := 0; v_a_mano integer := 0;
begin
  -- Con el techo diario de avisos lleno, encolar_alerta calla y lo apunta en aviso_callado: hoy no se vuelve a probar, mañana sí.
  for x in select c.account_id from (select distinct k.account_id from public.conta_drive_carpeta k where k.automatica and k.activa) c
            where not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_tope' and q.account_id = c.account_id and q.created_at >= v_hoy) loop
    v_g := public._conta_drive_gasto(x.account_id);
    if (v_g->>'frenado')::boolean then
      v_frenados := v_frenados + 1;
      perform public.encolar_alerta(p_kind => 'conta_drive_tope', p_subject => 'Drive: la lectura se ha parado por el gasto',
        p_message => format('Leer las carpetas de Drive de los clientes ha llegado a su tope de este mes: %s $ de %s $, contando %s que se están leyendo. No se manda nada más hasta el mes que viene o hasta que se suba el tope. No se pierde ningún fichero: siguen en Drive y se leerán después.',
          to_char((v_g->>'esperado')::numeric, 'FM999990.00'), to_char((v_g->>'tope')::numeric, 'FM999990.00'), v_g->>'en_lote'),
        p_debounce_kind => 'conta_drive_tope:' || left(x.account_id::text, 8) || ':' || to_char(now() at time zone 'Europe/Madrid', 'YYYYMM'), p_debounce_window => interval '32 days', p_account_id => x.account_id);
    end if;
  end loop;

  for x in select f.account_id, array_agg(f.id) ids, count(*) n, count(distinct f.company_id) c
             from public.conta_drive_fichero f left join public.document_inbox b on b.id = f.inbox_id
            where f.estado = 'error' and f.avisado_at is null and public._conta_drive_agotado(f.intentos_documento, f.intentos, b.read_failure, b.read_failure_cause)
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_leer' and q.account_id = f.account_id and q.created_at >= v_hoy)
            group by f.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_leer', p_subject => 'Drive: ' || case when x.n = 1 then '1 fichero no se ha podido leer' else x.n || ' ficheros no se han podido leer' end,
      p_message => format('Sumied ha dejado de intentar leer %s de %s. Hay que mirarlos a mano: están en Documentos de su empresa, y desde ahí se pueden leer otra vez o escribir a mano. Los que no estén ahí siguen solo en Drive: no se han podido bajar, o traen varias facturas y no se sabe por dónde separarlas.',
        case when x.n = 1 then '1 fichero de Drive' else x.n || ' ficheros de Drive' end, case when x.c = 1 then '1 cliente' else x.c || ' clientes' end),
      p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_fichero set avisado_at = now() where id = any(x.ids);
      v_sin_leer := v_sin_leer + x.n;
    end if;
  end loop;
  for x in select r.account_id, array_agg(r.id) ids, sum(t.n) n, count(*) c
             from public.conta_drive_reparto r, lateral (select count(*) n from generate_series(1, jsonb_array_length(r.partes)) k
                    where not exists (select 1 from public.conta_drive_fichero f where f.carpeta_id = r.carpeta_id and f.drive_id = r.drive_id || '#' || k and f.md5 = r.md5 || '#' || k
                                         and (f.estado <> 'error' or f.avisado_at is not null))
                      and not exists (select 1 from public.conta_drive_lote l where l.carpeta_id = r.carpeta_id and l.fichero->>'driveId' = r.drive_id || '#' || k)) t
            where r.estado = 'varias' and r.avisado_en is null and r.cambiado_en < now() - interval '2 days' and t.n > 0
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_entrar' and q.account_id = r.account_id and q.created_at >= v_hoy)
            group by r.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_entrar', p_subject => 'Drive: ' || case when x.n = 1 then '1 factura de un PDF con varias no ha entrado' else x.n || ' facturas de PDF con varias no han entrado' end,
      p_message => format('Llevan más de dos días sin entrar %s de %s que traen varias. Puede que hayan quitado el PDF de la carpeta de Drive o que no se deje leer. Las demás facturas de esos PDF sí han entrado.',
        case when x.n = 1 then '1 factura' else x.n || ' facturas' end, case when x.c = 1 then '1 PDF' else x.c || ' PDF' end), p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_reparto set avisado_en = now() where id = any(x.ids);
      v_sin_entrar := v_sin_entrar + x.n;
    end if;
  end loop;
  -- Los que esperan a una persona, en cuanto se sabe: nadie los va a leer solo.
  for x in select r.account_id, array_agg(r.id) ids, count(*) n, (array_agg(format('«%s» (%s)', coalesce(r.nombre, 'sin nombre'), coalesce(e.legal_name, 'sin empresa')) order by r.cambiado_en, r.id))[1:10] cuales
             from public.conta_drive_reparto r left join public.company e on e.id = r.company_id
            where r.estado = 'a_mano' and r.avisado_en is null
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_entrar' and q.account_id = r.account_id and q.created_at >= v_hoy)
            group by r.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_entrar', p_subject => 'Drive: ' || case when x.n = 1 then '1 PDF con varias facturas espera a que alguien lo mire' else x.n || ' PDF con varias facturas esperan a que alguien los mire' end,
      p_message => format('De %s de Drive se leyó una factura, trae más, y no se sabe cuál de ellas es la que ya está. Las demás no han entrado, para no apuntar ninguna dos veces: %s%s.',
        case when x.n = 1 then '1 PDF' else x.n || ' PDF' end, array_to_string(x.cuales, ', '), case when x.n > 10 then ' y ' || (x.n - 10) || ' más' else '' end), p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_reparto set avisado_en = now() where id = any(x.ids);
      v_a_mano := v_a_mano + x.n;
    end if;
  end loop;
  return jsonb_build_object('frenados', v_frenados, 'sin_leer', v_sin_leer, 'sin_entrar', v_sin_entrar, 'a_mano', v_a_mano);
end $function$;
revoke all on function public._conta_drive_avisar() from public, anon, authenticated;
grant execute on function public._conta_drive_avisar() to service_role;
