-- Vuelta atrás de DSP1. Las carpetas que se encendieron compartiendo la de arriba se apagan (sin la función nueva no se
-- pueden leer); lo que ya trajeron se queda. El aviso del tope, como estaba.
update public.conta_drive_carpeta set activa = false, cambiada_at = now(), cambiada_por = 'Vuelta atrás DSP1' where madre_compartida is not null and activa;
drop function if exists public.conta_drive_carpetas_poner(uuid, text, jsonb, date, text);
CREATE OR REPLACE FUNCTION public._conta_drive_avisar()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare x record; v_g jsonb; v_id bigint; v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'; v_frenados integer := 0; v_sin_leer integer := 0; v_sin_entrar integer := 0; v_a_mano integer := 0;
begin
  -- Con el techo diario de avisos lleno, encolar_alerta calla y lo apunta en aviso_callado: hoy no se vuelve a probar, mañana sí.
  for x in select c.account_id from public.conta_drive_conexion c where exists (select 1 from public.conta_drive_carpeta k where k.account_id = c.account_id and k.automatica and k.activa)
             and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_tope' and q.account_id = c.account_id and q.created_at >= v_hoy) loop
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
alter table public.conta_drive_carpeta drop column if exists madre_compartida;
