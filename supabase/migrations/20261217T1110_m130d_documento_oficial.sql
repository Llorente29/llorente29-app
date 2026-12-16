-- supabase/migrations/20261217T1110_m130d_documento_oficial.sql
--
-- M130d (16/12) · EL PDF OFICIAL DE UN MODELO PRESENTADO (el «Información de la presentación» de la AEAT, con el
-- justificante, el CSV y el modelo). Un 130 (o 131) presentado solo guardaba fecha, justificante y CSV; el documento que
-- vale ante la AEAT no estaba. La API de ERP10 no lo da y la AEAT solo lo entrega con certificado, así que se sube a mano.
--
-- AÑADE y nada más: seis columnas que admiten nulos en conta_modelo_fraccionado y una función nueva. No cambia ninguna
-- fila ni ninguna función que exista. Se puede pasar dos veces seguidas. Nada en el camino del pedido.
--   · El fichero va a conta-documentos (el almacén de siempre, solo PDF, 5 MB): <cuenta>/modelos/<empresa>/<modelo>-<año>-<T>-<huella>.pdf
--   · Solo un modelo PRESENTADO puede tener su PDF. Se puede sustituir (queda quién y cuándo). Si luego se deshace el
--     presentado y se vuelve a presentar, el PDF de la presentación anterior no vale: el cliente lo ignora si es anterior
--     a presentado_en (no hace falta tocar conta_modelo_deshacer_presentado).
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T1110_m130d_documento_oficial.down.sql

alter table public.conta_modelo_fraccionado
  add column if not exists documento_ruta text,
  add column if not exists documento_nombre text,
  add column if not exists documento_sha256 text,
  add column if not exists documento_bytes integer,
  add column if not exists documento_subido_en timestamptz,
  add column if not exists documento_subido_por_nombre text;

create or replace function public.conta_modelo_documento_guardar(
  p_company uuid, p_modelo text, p_ejercicio integer, p_trimestre integer,
  p_ruta text, p_nombre text, p_sha256 text, p_bytes integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  v_m public.conta_modelo_fraccionado;
  v_prefijo text;
  v_obj record;
begin
  select * into v_m from public.conta_modelo_fraccionado
   where company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre = p_trimestre for update;
  if v_m.id is null or v_m.estado is distinct from 'presentado' then
    raise exception 'Solo un modelo presentado tiene su PDF oficial: %.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre) using errcode = '23514';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'La huella del documento no es un sha256.' using errcode = '22023';
  end if;
  if p_nombre is null or p_nombre !~ '^[A-Za-z0-9._-]{1,120}\.pdf$' then
    raise exception 'El nombre del fichero no es válido (letras, cifras, punto, guion; termina en .pdf).' using errcode = '22023';
  end if;
  v_prefijo := v_account::text || '/modelos/' || p_company::text || '/' || p_modelo || '-' || p_ejercicio || '-' || p_trimestre || '-';
  if p_ruta is null or left(p_ruta, length(v_prefijo)) <> v_prefijo or substr(p_ruta, length(v_prefijo) + 1) !~ '^[0-9a-f]{16,64}\.pdf$' then
    raise exception 'La ruta del documento no es la de este modelo (%<huella>.pdf).', v_prefijo using errcode = '22023';
  end if;
  select o.name, (o.metadata->>'size')::bigint as bytes, o.metadata->>'mimetype' as tipo into v_obj
    from storage.objects o where o.bucket_id = 'conta-documentos' and o.name = p_ruta;
  if v_obj.name is null then
    raise exception 'El PDF no está subido (%): no se enlaza nada.', p_ruta using errcode = 'P0002';
  end if;
  if v_obj.bytes is not null and v_obj.bytes <> p_bytes then
    raise exception 'El PDF subido tiene % bytes y se dijeron %: no se enlaza.', v_obj.bytes, p_bytes using errcode = '22023';
  end if;
  if v_obj.tipo is not null and v_obj.tipo <> 'application/pdf' then
    raise exception 'Lo subido no es un PDF (%).', v_obj.tipo using errcode = '22023';
  end if;
  if v_m.documento_sha256 = p_sha256 and v_m.documento_subido_en >= v_m.presentado_en then
    return jsonb_build_object('ruta', v_m.documento_ruta, 'nombre', v_m.documento_nombre, 'ya_estaba', true,
      'texto', format('Ese PDF ya estaba guardado en %s.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre)));
  end if;
  update public.conta_modelo_fraccionado set documento_ruta = p_ruta, documento_nombre = p_nombre, documento_sha256 = p_sha256, documento_bytes = p_bytes,
    documento_subido_en = now(), documento_subido_por_nombre = v_quien, cambiado_en = now()
   where id = v_m.id;
  return jsonb_build_object('ruta', p_ruta, 'nombre', p_nombre, 'ya_estaba', false,
    'texto', format('PDF oficial guardado en %s: %s (%s bytes).', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre), p_nombre, p_bytes));
end $$;
comment on function public.conta_modelo_documento_guardar(uuid, text, integer, integer, text, text, text, integer) is
  'M130d · Enlaza al modelo presentado (130/131) su PDF oficial de la AEAT ya subido a conta-documentos. Comprueba ruta, huella, tamaño y tipo; se puede sustituir. Devuelve la frase de lo guardado.';
revoke all on function public.conta_modelo_documento_guardar(uuid, text, integer, integer, text, text, text, integer) from public, anon;
grant execute on function public.conta_modelo_documento_guardar(uuid, text, integer, integer, text, text, text, integer) to authenticated, service_role;
