-- cambia: public.conta_crm_clientes_importar · prueba: supabase/staging/sql/20261215_crm26_campos_importar_prueba.sql
-- cambia: public._conta_crm_campo_valor · prueba: supabase/staging/sql/20261215_crm26_campos_importar_prueba.sql
-- supabase/migrations/20261215T1700_crm26_arreglos.sql
--
-- CRM26 · Arreglos tras la revisión del PR #1199 (la 1400 ya está en producción; no se toca). Cambia DOS funciones que
-- esa tanda acaba de crear y que nadie usa aún (la pantalla de importar sale con esta tanda): conta_crm_clientes_importar
-- y _conta_crm_campo_valor, con la misma firma.
--   · El NIF manda sea de tipo «extranjero» o esté el cliente archivado: si es de un archivado, la fila da error («restáuralo
--     antes») en vez de tumbar la parte entera con 23505 (ux_party_nif los cuenta todos); una fila que choca por unicidad
--     es un error de esa fila.
--   · Con NIF en la fila, correo y teléfono ya no casan con un cliente que tiene OTRO NIF (autónomo y su SL comparten ambos):
--     se crea el nuevo. Solo casan con uno SIN NIF y de su mismo nombre, y entonces se le pone el NIF del fichero y se avisa.
--     Desempate estable (el más antiguo).
--   · p_probar nulo es vista previa, no importación.
--   · «1.500» es mil quinientos, no 1,5.
-- Vuelta atrás: supabase/vuelta-atras/20261215T1700_crm26_arreglos.down.sql (deja las de la 1400).

select public._respaldar_funcion('public._conta_crm_campo_valor(text,jsonb,text,jsonb)', '20261215T1700_crm26_arreglos');
select public._respaldar_funcion('public.conta_crm_clientes_importar(uuid,jsonb,text,boolean)', '20261215T1700_crm26_arreglos');

create or replace function public._conta_crm_campo_valor(p_tipo text, p_opciones jsonb, p_nombre text, p_valor jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare t text; v numeric; d date; o jsonb; r jsonb := '[]'::jsonb; x text;
begin
  if p_valor is null or p_valor = 'null'::jsonb then return null; end if;
  if jsonb_typeof(p_valor) = 'array' then
    if p_tipo <> 'lista_multiple' then raise exception '«%» admite un solo valor.', p_nombre using errcode = '22023'; end if;
    for x in select jsonb_array_elements_text(p_valor) loop
      r := r || coalesce(public._conta_crm_campo_valor('lista', p_opciones, p_nombre, to_jsonb(x)), '[]'::jsonb);
    end loop;
    return case when jsonb_array_length(r) = 0 then null else r end;
  end if;
  t := btrim(case when jsonb_typeof(p_valor) = 'string' then p_valor #>> '{}' else p_valor::text end);
  if t = '' then return null; end if;
  case p_tipo
    when 'texto', 'texto_largo' then return to_jsonb(left(t, case p_tipo when 'texto' then 300 else 5000 end));
    when 'correo' then
      t := public._conta_crm_correo(t);
      if t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception '«%» no es un correo.', t using errcode = '22023'; end if;
      return to_jsonb(t);
    when 'telefono' then
      t := public._conta_crm_tel(t);
      if t is null or length(regexp_replace(t, '[^0-9]', '', 'g')) < 6 then raise exception 'El teléfono de «%» no es válido.', p_nombre using errcode = '22023'; end if;
      return to_jsonb(t);
    when 'numero', 'importe' then
      t := replace(replace(t, '€', ''), ' ', '');
      if t ~ '^\d{1,3}(\.\d{3})+$' then t := replace(t, '.', ''); end if;
      if t ~ ',' then t := replace(replace(t, '.', ''), ',', '.'); end if;
      begin v := t::numeric; exception when others then
        raise exception '«%» no es un número para «%».', t, p_nombre using errcode = '22023';
      end;
      return to_jsonb(case p_tipo when 'importe' then round(v, 2) else v end);
    when 'fecha' then
      begin
        d := case when t ~ '^\d{4}-\d{1,2}-\d{1,2}' then left(t, 10)::date
                  when t ~ '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$' then to_date(regexp_replace(t, '[.-]', '/', 'g'), 'DD/MM/YYYY')
                  when t ~ '^\d{1,2}[/.-]\d{1,2}[/.-]\d{2}$' then to_date(regexp_replace(t, '[.-]', '/', 'g'), 'DD/MM/YY') end;
      exception when others then d := null; end;
      if d is null or d < date '1900-01-01' or d > date '2200-01-01' then raise exception '«%» no es una fecha para «%» (día/mes/año).', t, p_nombre using errcode = '22023'; end if;
      return to_jsonb(to_char(d, 'YYYY-MM-DD'));
    when 'si_no' then
      if lower(t) in ('si', 'sí', 's', 'true', '1', 'x', 'yes') then return 'true'::jsonb; end if;
      if lower(t) in ('no', 'n', 'false', '0') then return 'false'::jsonb; end if;
      raise exception '«%» no es «sí» ni «no» para «%».', t, p_nombre using errcode = '22023';
    when 'lista', 'lista_multiple' then
      if p_tipo = 'lista_multiple' then
        return public._conta_crm_campo_valor('lista_multiple', p_opciones, p_nombre, to_jsonb(regexp_split_to_array(t, '\s*[;,|]\s*')));
      end if;
      select e into o from jsonb_array_elements(coalesce(p_opciones -> 'opciones', '[]'::jsonb)) e
       where lower(e ->> 'clave') = lower(t) or lower(e ->> 'nombre') = lower(t)
          or public._f01_normalizar(e ->> 'nombre') = public._f01_normalizar(t) limit 1;
      if o is null then raise exception '«%» no es una de las opciones de «%».', t, p_nombre using errcode = '22023'; end if;
      return to_jsonb(o ->> 'clave');
    else raise exception 'El campo «%» no se rellena desde aquí.', p_nombre using errcode = '22023';
  end case;
end $$;

create or replace function public.conta_crm_clientes_importar(p_cuenta uuid, p_filas jsonb, p_fichero text default null, p_probar boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  f jsonb; v_obj uuid; v_atr jsonb; v_det jsonb := '[]'::jsonb; v_res jsonb;
  v_nombre text; v_nif text; v_nif_est text; v_correo text; v_tel text; v_party uuid; v_como text; v_avisos jsonb; v_datos jsonb;
  v_antes jsonb; v_puestos int; k text; a jsonb; v jsonb; v_quien text; v_id uuid;
  v_arch timestamptz;
  n_nuevos int := 0; n_comp int := 0; n_err int := 0; n_av int := 0;
begin
  perform public._conta_crm_campos_admin(p_cuenta);
  p_probar := coalesce(p_probar, true);
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'El fichero no trae filas.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_filas) > 1000 then raise exception 'Como mucho 1.000 filas de cada vez.' using errcode = '22023'; end if;
  v_quien := case when auth.uid() is not null then public._conta_crm_persona_nombre(p_cuenta, auth.uid()) end;

  begin
    v_obj := public._conta_crm_cliente_objeto(p_cuenta);
    select jsonb_object_agg(at.clave, jsonb_build_object('tipo', at.tipo, 'opciones', at.opciones, 'nombre', at.nombre))
      into v_atr from public.conta_crm_atributo at where at.objeto_id = v_obj and at.archivado_at is null;

    for f in select x from jsonb_array_elements(p_filas) x loop
      v_avisos := '[]'::jsonb; v_party := null; v_como := null; v_datos := '{}'::jsonb;
      begin
        v_nombre := nullif(left(btrim(regexp_replace(coalesce(f ->> 'nombre', ''), '\s+', ' ', 'g')), 200), '');
        v_nif := public.party_nif(nullif(btrim(coalesce(f ->> 'nif', '')), ''));
        v_nif_est := public._conta_crm_nif_estado(v_nif);
        if v_nif is not null and v_nif_est not in ('valido', 'extranjero') then
          v_avisos := v_avisos || to_jsonb('El NIF «' || (f ->> 'nif') || '» no es válido: no se guarda.'); v_nif := null;
        end if;
        if v_nif_est = 'falta' then v_nif := null; end if;
        -- Correo y teléfono van como campos (y sirven para encontrar al cliente).
        v_correo := null; v_tel := null;
        if nullif(btrim(coalesce(f ->> 'correo', '')), '') is not null then
          begin v_correo := public._conta_crm_campo_valor('correo', '{}', 'Correo', f -> 'correo') #>> '{}';
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb(sqlerrm || ' No se guarda.'); end;
        end if;
        if nullif(btrim(coalesce(f ->> 'telefono', '')), '') is not null then
          begin v_tel := public._conta_crm_campo_valor('telefono', '{}', 'Teléfono', f -> 'telefono') #>> '{}';
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb('El teléfono «' || (f ->> 'telefono') || '» no es válido: no se guarda.'); end;
        end if;
        if v_nombre is null then raise exception 'Sin nombre: no se importa.' using errcode = 'CR026'; end if;
        if v_correo is not null then v_datos := v_datos || jsonb_build_object('correo', v_correo); end if;
        if v_tel is not null then v_datos := v_datos || jsonb_build_object('telefono', v_tel); end if;
        for k, v in select * from jsonb_each(coalesce(f -> 'campos', '{}'::jsonb)) loop
          a := v_atr -> k;
          continue when a is null or k in ('correo', 'telefono');
          begin
            v := public._conta_crm_campo_valor(a ->> 'tipo', a -> 'opciones', a ->> 'nombre', v);
            if v is not null then v_datos := v_datos || jsonb_build_object(k, v); end if;
          exception when sqlstate '22023' then v_avisos := v_avisos || to_jsonb(sqlerrm || ' Se deja vacío.');
          end;
        end loop;

        -- ¿Quién es? NIF válido, luego correo, luego teléfono (en sus datos o en sus fichas de Bitrix24).
        -- El NIF manda, sea del tipo que sea y esté el cliente archivado o no (ux_party_nif los cuenta todos).
        if v_nif is not null then
          select id, archived_at into v_party, v_arch from public.party where account_id = p_cuenta and tax_id = v_nif
           order by (archived_at is null) desc, created_at limit 1;
          if v_party is not null and v_arch is not null then
            raise exception 'Ese NIF es de un cliente archivado: restáuralo antes de importarlo.' using errcode = 'CR026';
          end if;
          if v_party is not null then v_como := 'nif'; end if;
        end if;
        if v_party is null and v_correo is not null then
          select d.party_id into v_party from public.conta_crm_cliente_dato d join public.party p on p.id = d.party_id and p.archived_at is null
           where d.account_id = p_cuenta and d.datos ->> 'correo' = v_correo and (v_nif is null or (p.tax_id is null and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre))) order by p.created_at limit 1;
          if v_party is null then
            select fu.party_id into v_party from public.conta_crm_fuente fu join public.party p on p.id = fu.party_id and p.archived_at is null
             where fu.account_id = p_cuenta and fu.correo = v_correo and fu.borrado_externo_at is null and fu.tipo in ('company', 'contact') and (v_nif is null or (p.tax_id is null and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre)))
             order by (fu.tipo = 'company') desc, p.created_at limit 1;
          end if;
          if v_party is not null then v_como := 'correo'; end if;
        end if;
        if v_party is null and v_tel is not null then
          select d.party_id into v_party from public.conta_crm_cliente_dato d join public.party p on p.id = d.party_id and p.archived_at is null
           where d.account_id = p_cuenta and d.datos ->> 'telefono' = v_tel and (v_nif is null or (p.tax_id is null and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre))) order by p.created_at limit 1;
          if v_party is null then
            select fu.party_id into v_party from public.conta_crm_fuente fu join public.party p on p.id = fu.party_id and p.archived_at is null
             where fu.account_id = p_cuenta and fu.telefono = v_tel and fu.borrado_externo_at is null and fu.tipo in ('company', 'contact') and (v_nif is null or (p.tax_id is null and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre)))
             order by (fu.tipo = 'company') desc, p.created_at limit 1;
          end if;
          if v_party is not null then v_como := 'telefono'; end if;
        end if;

        if v_party is not null then
          -- COMPLETAR: solo lo vacío; lo que choca, se avisa y no se toca.
          if v_nif is not null and exists (select 1 from public.party where id = v_party and tax_id is distinct from v_nif and tax_id is not null) then
            v_avisos := v_avisos || to_jsonb('En Sumied tiene otro NIF: no se cambia.'::text);
          end if;
          if v_nif is not null and v_como <> 'nif' then
            update public.party set tax_id = v_nif where id = v_party and tax_id is null;
            if found then v_avisos := v_avisos || to_jsonb('No tenía NIF: se le pone el del fichero.'::text); end if;
          end if;
          select coalesce(datos, '{}'::jsonb) into v_antes from public.conta_crm_cliente_dato where party_id = v_party for update;
          v_antes := coalesce(v_antes, '{}'::jsonb);
          v_puestos := 0;
          for k, v in select * from jsonb_each(v_datos) loop
            if not (v_antes ? k) then v_antes := v_antes || jsonb_build_object(k, v); v_puestos := v_puestos + 1;
            elsif v_antes -> k is distinct from v then
              v_avisos := v_avisos || to_jsonb('«' || coalesce(v_atr -> k ->> 'nombre', k) || '» ya tiene otro valor en Sumied: no se cambia.');
            end if;
          end loop;
          if v_puestos > 0 then
            insert into public.conta_crm_cliente_dato as d (party_id, account_id, datos, actualizado_por)
            values (v_party, p_cuenta, v_antes, auth.uid())
            on conflict (party_id) do update set datos = excluded.datos, actualizado_at = now(), actualizado_por = auth.uid();
            insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
            values (p_cuenta, v_party, 'sistema', 'Completado desde la importación' || coalesce(' de «' || left(p_fichero, 120) || '»', '')
                    || ': ' || v_puestos || case when v_puestos = 1 then ' campo vacío rellenado.' else ' campos vacíos rellenados.' end, auth.uid());
          end if;
          n_comp := n_comp + 1;
          v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'completar', 'party_id', v_party, 'como', v_como,
                   'nombre', (select name from public.party where id = v_party), 'puestos', v_puestos, 'avisos', v_avisos));
        else
          if exists (select 1 from public.party p where p.account_id = p_cuenta and p.archived_at is null
                        and public._conta_crm_clave_nombre(p.name) = public._conta_crm_clave_nombre(v_nombre)) then
            v_avisos := v_avisos || to_jsonb('Ya hay otro cliente que se llama igual (sin NIF, correo ni teléfono en común): se crea aparte. Si es el mismo, únelos desde su ficha.'::text);
          end if;
          insert into public.party (account_id, name, tax_id, source, created_by, created_by_name)
          values (p_cuenta, v_nombre, v_nif, 'crm', auth.uid(), v_quien) returning id into v_party;
          if v_datos <> '{}'::jsonb then
            insert into public.conta_crm_cliente_dato (party_id, account_id, datos, actualizado_por) values (v_party, p_cuenta, v_datos, auth.uid());
          end if;
          insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
          values (v_party, p_cuenta, 'inactivo', true, false, 'Importado de un fichero: sin cobro activo en GoCardless', null, false, null, 0, now())
          on conflict (party_id) do nothing;
          insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
          values (p_cuenta, v_party, 'sistema', 'Dado de alta en Sumied desde la importación' || coalesce(' de «' || left(p_fichero, 120) || '»', '')
                  || ' (fila ' || coalesce(f ->> 'n', '?') || ').', auth.uid());
          n_nuevos := n_nuevos + 1;
          v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'nuevo', 'party_id', v_party, 'nombre', v_nombre, 'avisos', v_avisos));
        end if;
        if jsonb_array_length(v_avisos) > 0 then n_av := n_av + 1; end if;
      exception when sqlstate 'CR026' or sqlstate '22023' or sqlstate '23505' then
        n_err := n_err + 1;
        v_det := v_det || jsonb_build_array(jsonb_build_object('n', f -> 'n', 'accion', 'error', 'nombre', v_nombre, 'error', sqlerrm, 'avisos', v_avisos));
      end;
    end loop;

    v_res := jsonb_build_object('probar', p_probar, 'filas', jsonb_array_length(p_filas), 'nuevos', n_nuevos, 'completados', n_comp,
                                'errores', n_err, 'avisos', n_av, 'detalle', v_det);
    if coalesce(p_probar, true) then
      -- La vista previa no deja nada: se deshace todo lo de este bloque (v_res se queda).
      raise exception 'crm26 vista previa' using errcode = 'CR027';
    end if;
  exception when sqlstate 'CR027' then
    return v_res || jsonb_build_object('importacion', null);
  end;

  insert into public.conta_crm_importacion (account_id, fichero, por, por_nombre, filas, nuevos, completados, errores, avisos, detalle)
  values (p_cuenta, left(p_fichero, 200), auth.uid(), v_quien, jsonb_array_length(p_filas), n_nuevos, n_comp, n_err, n_av,
          (select coalesce(jsonb_agg(jsonb_build_object('n', d -> 'n', 'accion', d -> 'accion', 'party_id', d -> 'party_id', 'nombre', d -> 'nombre')), '[]'::jsonb)
             from jsonb_array_elements(v_det) d))
  returning id into v_id;
  return v_res || jsonb_build_object('importacion', v_id);
end $$;
revoke all on function public.conta_crm_clientes_importar(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.conta_crm_clientes_importar(uuid, jsonb, text, boolean) to authenticated, service_role;
