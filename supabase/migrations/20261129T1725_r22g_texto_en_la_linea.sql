-- supabase/migrations/20261129T1725_r22g_texto_en_la_linea.sql
-- cambia: public.conta_factura_correccion_guardar · prueba: supabase/staging/sql/20261129_r22g_texto_en_la_linea_prueba.sql
--
-- R22g · «AÑADIR UN TEXTO» A UNA LÍNEA DE LA FACTURA (Julio, 29/11).
--
-- conta_factura_correccion_guardar (CAMBIA en caliente, misma firma): la corrección de tipo «servicio» acepta además
-- `texto`, lo que sale en la factura del cliente detrás del mes («Vigilancia de notificaciones · octubre 2026 · <texto>»).
-- Una sola línea, sin saltos, como mucho 80 letras; los espacios de más se quitan. Puede ir solo (sin cambiar el servicio
-- ni el mes) o con lo demás. Antes la función rehacía `datos` con lo que conocía y lo demás se perdía: un texto solo
-- daba «No has cambiado nada».
--
-- No hay tabla ni columna nueva: va en conta_factura_correccion.datos (jsonb), como el servicio, el mes y los
-- trabajadores. Se deshace como las demás (conta_factura_correccion_deshacer, sin cambios).
--
-- Cuerpo de partida, el de PRODUCCIÓN: md5 del cuerpo b9a30a928b3f64ae65184bc8535aa347 (6.629 letras), igual al de la
-- 20261129T0015_r22f_correcciones. Lo único que cambia: la variable v_texto, el bloque del texto y la frase de «No has
-- cambiado nada». Los permisos (revoke/grant) no cambian: create or replace con la misma firma los conserva.
--
-- No está en el camino del pedido: solo la llama «Revisar las facturas › Corregir».

-- La de antes, a su respaldo (la vuelta atrás la restaura de ahí, byte a byte).
select public._respaldar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261129T1725_r22g_texto_en_la_linea');

create or replace function public.conta_factura_correccion_guardar(p_company uuid, p_mes date, p_serie text, p_cliente integer, p_clave text, p_tipo text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $guardar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_base numeric;
  v_d jsonb := '{}'::jsonb;
  v_concepto text; v_mesv text; v_texto text; v_t jsonb; v_suma numeric := 0; v_n int := 0; v_nombre text; v_imp numeric;
  v_motivo text; v_factura text; v_frase text;
  v_id uuid;
  v_dicho text;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if v_k is null then raise exception 'Falta la línea de la factura.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Falta lo corregido.' using errcode = '22023'; end if;
  -- La línea: el cobro mandado vivo de ese cliente y esa serie, del mes de la factura.
  select i.base into v_base from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.gc_cobro_id = v_k and i.cliente = p_cliente and upper(trim(i.serie)) = v_s
     and i.mes = to_char(p_mes, 'YYYY-MM') and i.estado in ('mandando', 'mandada', 'facturada');
  if not found then raise exception 'Esa línea no está entre lo mandado del cliente % en la serie % de este mes.', p_cliente, v_s using errcode = 'P0002'; end if;

  if p_tipo = 'servicio' then
    v_concepto := nullif(trim(coalesce(p_datos->>'concepto', '')), '');
    v_mesv := nullif(trim(coalesce(p_datos->>'mes', '')), '');
    if v_concepto is not null then
      if v_concepto !~ '^[0-9]{1,6}$' then raise exception 'El servicio no es un concepto de Cegid.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('concepto', v_concepto);
    end if;
    if v_mesv is not null then
      if v_mesv !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes del servicio va como AAAA-MM.' using errcode = '22023'; end if;
      if to_date(v_mesv || '-01', 'YYYY-MM-DD') > p_mes or to_date(v_mesv || '-01', 'YYYY-MM-DD') < (p_mes - interval '24 months')::date then
        raise exception 'El mes del servicio tiene que ser de los dos años de antes de la factura, como mucho el de la factura.' using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('mes', v_mesv);
    end if;
    if p_datos ? 'trabajadores' and jsonb_typeof(p_datos->'trabajadores') = 'array' and jsonb_array_length(p_datos->'trabajadores') > 0 then
      for v_t in select * from jsonb_array_elements(p_datos->'trabajadores') loop
        v_nombre := nullif(regexp_replace(trim(coalesce(v_t->>'nombre', '')), '\s+', ' ', 'g'), '');
        if v_nombre is null then raise exception 'Escribe el nombre de cada trabajador.' using errcode = '22023'; end if;
        if length(v_nombre) > 80 then raise exception 'El nombre de un trabajador es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
        begin v_imp := (v_t->>'importe')::numeric; exception when others then v_imp := null; end;
        if v_imp is null or v_imp <= 0 or v_imp <> round(v_imp, 2) then raise exception 'El importe de % va en euros, de más de 0 y con dos decimales.', v_nombre using errcode = '22023'; end if;
        v_suma := v_suma + v_imp; v_n := v_n + 1;
        if v_n > 50 then raise exception 'Como mucho 50 trabajadores en una línea.' using errcode = '22023'; end if;
      end loop;
      if v_base is null or v_suma <> v_base then
        raise exception 'Los trabajadores suman %, y la línea es de % (sin IVA): tienen que sumar lo mismo.', public._conta_gestoria_euros(v_suma), public._conta_gestoria_euros(coalesce(v_base, 0)) using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('trabajadores', (select jsonb_agg(jsonb_build_object('nombre', regexp_replace(trim(x->>'nombre'), '\s+', ' ', 'g'), 'importe', round((x->>'importe')::numeric, 2)))
        from jsonb_array_elements(p_datos->'trabajadores') x));
    end if;
    -- R22g · «Añadir un texto»: sale en la factura del cliente detrás del mes. Una línea, como mucho 80 letras.
    if coalesce(p_datos->>'texto', '') ~ '[[:cntrl:]]' then raise exception 'El texto va en una sola línea.' using errcode = '22023'; end if;
    v_texto := nullif(regexp_replace(trim(coalesce(p_datos->>'texto', '')), '\s+', ' ', 'g'), '');
    if v_texto is not null then
      if length(v_texto) > 80 then raise exception 'El texto es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('texto', v_texto);
    end if;
    if v_d = '{}'::jsonb then raise exception 'No has cambiado nada: elige el servicio, el mes, los trabajadores o escribe un texto.' using errcode = '22023'; end if;
    v_dicho := format('Apuntada la corrección de la línea en la factura del cliente %s.', p_cliente);
  else
    v_motivo := p_datos->>'motivo';
    if v_motivo = 'ya_facturado' then
      v_factura := nullif(trim(coalesce(p_datos->>'factura', '')), '');
      if v_factura is null then raise exception 'Escribe en qué factura está ya (por ejemplo 2026/1/0412).' using errcode = '22023'; end if;
      if length(v_factura) > 30 then raise exception 'El número de la factura es demasiado largo: como mucho 30 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'factura', v_factura);
      v_dicho := format('Apuntado: la línea no se factura, ya está en la %s. Sale de la factura del cliente %s.', v_factura, p_cliente);
    elsif v_motivo = 'no_es_cliente' then
      v_frase := nullif(regexp_replace(trim(coalesce(p_datos->>'frase', '')), '\s+', ' ', 'g'), '');
      if v_frase is null then raise exception 'Escribe en una frase qué es este cobro.' using errcode = '22023'; end if;
      if length(v_frase) > 200 then raise exception 'La frase es demasiado larga: como mucho 200 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'frase', v_frase);
      v_dicho := format('Apuntado: la línea no se factura, no es de un cliente («%s»). Sale de la factura del cliente %s.', v_frase, p_cliente);
    else
      raise exception 'Di por qué no se factura: ya estaba facturado o no es de un cliente.' using errcode = '22023';
    end if;
  end if;

  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_cuenta, p_company, p_mes, p_cliente, v_s, v_k, p_tipo, v_d, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', v_dicho);
end $guardar$;

comment on function public.conta_factura_correccion_guardar(uuid, date, text, integer, text, text, jsonb) is
  'R22f · «Corregir» una línea de una factura de QBO: el servicio o el mes (y los trabajadores de la laboral, que suman la base al céntimo), o que no se factura (ya facturado, con la factura; o no es de un cliente, con qué es). R22g · Y «Añadir un texto» (datos.texto, una línea, como mucho 80 letras), que sale en la factura detrás del mes. Una viva por línea y tipo; la anterior queda deshecha. Solo quien puede en la gestoría.';
