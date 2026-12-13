-- supabase/migrations/20261213T1016_aut1b_guardar_y_cobro.sql
--
-- AUT1b (13/12) · Las pantallas de facturas de los autónomos, fieles a la maqueta aprobada: «Propuesta por Sumied» →
-- «Guardar», con su número y su «Cobro factura» / «Pago factura»; y en otros ingresos / gastos, el vencimiento y los datos
-- del cobro o del pago.
--
-- Por qué: en la maqueta aprobada una factura emitida en Facturación (o una recibida aprobada en Compras) llega a los libros
-- como PROPUESTA (grupo, actividad y cobro que pone Sumied) y no entra en ellos hasta que alguien pulsa Guardar. Guardar
-- deja la fila de conta_estimacion_grupo (la del AUT1) con su NÚMERO (el de ERP10: uno más por empresa, documento y año)
-- y el cobro o pago que se ve en la ficha (vencimiento, fecha, medio, datos, importe).
--
-- SOLO AÑADE (el analizador lo dice «sigue»): no cambia ninguna función ni ningún dato que exista.
--   1. conta_estimacion_grupo: numero, cobro_vence, cobro_fecha, cobro_medio, cobro_datos, cobro_importe (admiten nulos).
--      Las filas que ya hay (las guardadas con el AUT1) se quedan sin número: lo cogen al volver a guardarlas.
--   2. conta_otro_movimiento: cobro_vence, cobro_datos (admiten nulos).
--   3. conta_estimacion_guardar: guarda grupo, actividad y cobro de una factura y le da su número si no lo tiene.
--      «Borrar» (quitarla de los libros, vuelve a propuesta) es la conta_estimacion_grupo_poner de siempre con grupo nulo.
--   4. conta_otro_guardar_entero: la conta_otro_guardar de siempre más el vencimiento y los datos, en una transacción.
--   5. conta_estimacion_guardar_varias y conta_estimacion_quitar_varias: «Guardar N marcadas» y su «Deshacer» de
--      «Últimas facturas» (trabajo en bloque, como el banco: nada uno a uno), todo o nada, en una transacción.
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace).

alter table public.conta_estimacion_grupo add column if not exists numero integer;
alter table public.conta_estimacion_grupo add column if not exists cobro_vence date;
alter table public.conta_estimacion_grupo add column if not exists cobro_fecha date;
alter table public.conta_estimacion_grupo add column if not exists cobro_medio text;
alter table public.conta_estimacion_grupo add column if not exists cobro_datos text;
alter table public.conta_estimacion_grupo add column if not exists cobro_importe numeric(14,2);
comment on column public.conta_estimacion_grupo.numero is 'AUT1b · El número de la factura en los libros (el «Número» de ERP10): uno más por empresa, documento y año, al guardarla.';
comment on column public.conta_estimacion_grupo.cobro_vence is 'AUT1b · «Cobro factura» / «Pago factura»: el vencimiento.';
comment on column public.conta_estimacion_grupo.cobro_fecha is 'AUT1b · «Cobro factura» / «Pago factura»: la fecha del cobro o del pago.';
comment on column public.conta_estimacion_grupo.cobro_medio is 'AUT1b · «Cobro factura» / «Pago factura»: el medio (transferencia, tarjeta, efectivo…).';
comment on column public.conta_estimacion_grupo.cobro_datos is 'AUT1b · «Cobro factura» / «Pago factura»: los datos (cuenta, n.º de cheque, de dónde se leyó).';
comment on column public.conta_estimacion_grupo.cobro_importe is 'AUT1b · «Cobro factura» / «Pago factura»: el importe cobrado o pagado.';

alter table public.conta_otro_movimiento add column if not exists cobro_vence date;
alter table public.conta_otro_movimiento add column if not exists cobro_datos text;
comment on column public.conta_otro_movimiento.cobro_vence is 'AUT1b · «Datos del cobro / del pago»: el vencimiento.';
comment on column public.conta_otro_movimiento.cobro_datos is 'AUT1b · «Datos del cobro / del pago»: los datos (cuenta, de dónde se leyó).';

-- Guardar una factura en los libros: su grupo, su actividad y su cobro o pago. La primera vez coge su número.
-- p_cobro: {"vence","fecha","medio","datos","importe"} (todo opcional; el importe con punto decimal).
create or replace function public.conta_estimacion_guardar(
  p_company uuid, p_documento text, p_documento_id uuid, p_grupo text, p_actividad uuid default null,
  p_cobro jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_tipo text;
  v_doc text;
  v_fecha date;
  v_grupo text := nullif(btrim(coalesce(p_grupo, '')), '');
  v_desc text;
  v_fila public.conta_estimacion_grupo;
  v_importe numeric;
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_c jsonb := coalesce(p_cobro, '{}'::jsonb);
begin
  if p_documento = 'emitida' then
    v_tipo := 'ingresos';
    select coalesce(number_text, series_code || '/' || number::text, 'sin número'), issue_date into v_doc, v_fecha from public.customer_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account and status <> 'borrador';
  elsif p_documento = 'recibida' then
    v_tipo := 'gastos';
    select coalesce(invoice_number, code, 'sin número'), invoice_date into v_doc, v_fecha from public.supplier_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account;
  else
    raise exception 'El documento es una factura emitida o recibida.' using errcode = '22023';
  end if;
  if v_doc is null then raise exception 'Esa factura no es de esta empresa.' using errcode = 'P0002'; end if;
  if v_grupo is null then raise exception 'Falta el grupo de %.', v_tipo using errcode = '22023'; end if;
  select descripcion into v_desc from public.conta_grupo_estimacion where tipo = v_tipo and codigo = v_grupo;
  if v_desc is null then raise exception 'El grupo de % «%» no existe.', v_tipo, v_grupo using errcode = '22023'; end if;
  if p_actividad is not null and not exists (select 1 from public.company_activity where id = p_actividad and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if nullif(v_c ->> 'importe', '') is not null and (v_c ->> 'importe') !~ '^-?[0-9]+(\.[0-9]{1,2})?$' then
    raise exception 'El importe del cobro es un número con dos decimales como mucho.' using errcode = '22023';
  end if;
  v_importe := nullif(v_c ->> 'importe', '')::numeric;

  -- El cerrojo de la empresa: dos personas no cogen el mismo número.
  perform 1 from public.company where id = p_company for update;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero,
    cobro_vence, cobro_fecha, cobro_medio, cobro_datos, cobro_importe, cambiado_en, cambiado_por, cambiado_por_nombre)
  values (v_account, p_company, p_documento, p_documento_id, p_actividad, v_grupo,
    coalesce((select max(g.numero) from public.conta_estimacion_grupo g
               left join public.customer_invoice ci on p_documento = 'emitida' and ci.id = g.documento_id
               left join public.supplier_invoice si on p_documento = 'recibida' and si.id = g.documento_id
              where g.company_id = p_company and g.documento = p_documento
                and extract(year from coalesce(ci.issue_date, si.invoice_date)) = extract(year from v_fecha)), 0) + 1,
    nullif(v_c ->> 'vence', '')::date, nullif(v_c ->> 'fecha', '')::date, nullif(btrim(coalesce(v_c ->> 'medio', '')), ''),
    nullif(btrim(coalesce(v_c ->> 'datos', '')), ''), v_importe, now(), auth.uid(), v_quien)
  on conflict (documento, documento_id) do update set actividad_id = excluded.actividad_id, grupo = excluded.grupo,
    numero = coalesce(public.conta_estimacion_grupo.numero, excluded.numero),
    cobro_vence = excluded.cobro_vence, cobro_fecha = excluded.cobro_fecha, cobro_medio = excluded.cobro_medio,
    cobro_datos = excluded.cobro_datos, cobro_importe = excluded.cobro_importe,
    cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre
  returning * into v_fila;

  return jsonb_build_object('numero', v_fila.numero, 'grupo', v_grupo, 'actividad_id', p_actividad,
    'texto', format('Guardada la factura %s con el número %s: grupo %s %s%s. Ya entra en el libro de %s.', v_doc, v_fila.numero, v_grupo, v_desc,
      case when v_fila.cobro_fecha is not null then format(', %s el %s', case when p_documento = 'emitida' then 'cobrada' else 'pagada' end, to_char(v_fila.cobro_fecha, 'DD/MM/YYYY')) else '' end,
      v_tipo));
end $$;
comment on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) is
  'AUT1b · Guarda en los libros una factura emitida o recibida de un autónomo en estimación: grupo, actividad y cobro o pago; la primera vez le da su número (uno más por empresa, documento y año). Devuelve el número y la frase de lo guardado.';
revoke all on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) to authenticated, service_role;

-- Un otro ingreso u otro gasto con su vencimiento y los datos del cobro o del pago: lo de siempre y, en la misma
-- transacción, esos dos datos.
create or replace function public.conta_otro_guardar_entero(
  p_company uuid, p_tipo text, p_id uuid, p_fecha date, p_actividad uuid, p_lineas jsonb,
  p_tercero_nombre text default null, p_tercero_nif text default null, p_cobro_fecha date default null,
  p_cobro_medio text default null, p_cobro_vence date default null, p_cobro_datos text default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
begin
  r := public.conta_otro_guardar(p_company, p_tipo, p_id, p_fecha, p_actividad, p_lineas, p_tercero_nombre, p_tercero_nif,
    p_cobro_fecha, p_cobro_medio, p_quien_nombre);
  update public.conta_otro_movimiento set cobro_vence = p_cobro_vence, cobro_datos = nullif(btrim(coalesce(p_cobro_datos, '')), '')
   where id = (r ->> 'id')::uuid and company_id = p_company;
  return r;
end $$;
comment on function public.conta_otro_guardar_entero(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, date, text, text) is
  'AUT1b · conta_otro_guardar más el vencimiento y los datos del cobro o del pago, en la misma transacción. Devuelve lo mismo.';
revoke all on function public.conta_otro_guardar_entero(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, date, text, text) from public, anon;
grant execute on function public.conta_otro_guardar_entero(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, date, text, text) to authenticated, service_role;

-- Guardar en bloque las marcadas: [{"id","grupo","actividad","cobro":{…}}]. Todo o nada (una que falle para todas y dice cuál).
create or replace function public.conta_estimacion_guardar_varias(p_company uuid, p_documento text, p_facturas jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x record;
  r jsonb;
  v_n int := 0;
  v_min int;
  v_max int;
  v_ids uuid[] := '{}';
begin
  if p_facturas is null or jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then
    raise exception 'No hay ninguna factura marcada.' using errcode = '22023';
  end if;
  for x in select value, ordinality from jsonb_array_elements(p_facturas) with ordinality loop
    begin
      r := public.conta_estimacion_guardar(p_company, p_documento, (x.value ->> 'id')::uuid, x.value ->> 'grupo',
        nullif(x.value ->> 'actividad', '')::uuid, x.value -> 'cobro', p_quien_nombre);
    exception when others then
      raise exception 'La factura % de las marcadas no se ha podido guardar (%): no se ha guardado ninguna.', x.ordinality, sqlerrm using errcode = sqlstate;
    end;
    v_n := v_n + 1;
    v_min := least(coalesce(v_min, (r ->> 'numero')::int), (r ->> 'numero')::int);
    v_max := greatest(coalesce(v_max, (r ->> 'numero')::int), (r ->> 'numero')::int);
    v_ids := v_ids || (x.value ->> 'id')::uuid;
  end loop;
  return jsonb_build_object('guardadas', v_n, 'desde', v_min, 'hasta', v_max, 'ids', to_jsonb(v_ids),
    'texto', format('Guardadas %s %s con los números %s a %s. Ya entran en el libro de %s.', v_n, case when v_n = 1 then 'factura' else 'facturas' end,
      v_min, v_max, case p_documento when 'emitida' then 'ingresos' else 'gastos' end));
end $$;
comment on function public.conta_estimacion_guardar_varias(uuid, text, jsonb, text) is
  'AUT1b · «Guardar N marcadas» de «Últimas facturas»: guarda en los libros varias facturas (conta_estimacion_guardar de cada una), todo o nada. Devuelve cuántas, los números y la frase.';
revoke all on function public.conta_estimacion_guardar_varias(uuid, text, jsonb, text) from public, anon;
grant execute on function public.conta_estimacion_guardar_varias(uuid, text, jsonb, text) to authenticated, service_role;

-- El «Deshacer» del bloque: las quita de los libros (vuelven a ser propuestas).
create or replace function public.conta_estimacion_quitar_varias(p_company uuid, p_documento text, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_n int;
begin
  delete from public.conta_estimacion_grupo where company_id = p_company and account_id = v_account and documento = p_documento and documento_id = any(coalesce(p_ids, '{}'));
  get diagnostics v_n = row_count;
  return jsonb_build_object('quitadas', v_n, 'texto', format('Deshecho: %s %s fuera de los libros; vuelven a ser propuestas de Sumied.', v_n, case when v_n = 1 then 'factura' else 'facturas' end));
end $$;
comment on function public.conta_estimacion_quitar_varias(uuid, text, uuid[]) is
  'AUT1b · El «Deshacer» de «Guardar N marcadas»: quita de los libros esas facturas (vuelven a ser propuestas). Devuelve cuántas y la frase.';
revoke all on function public.conta_estimacion_quitar_varias(uuid, text, uuid[]) from public, anon;
grant execute on function public.conta_estimacion_quitar_varias(uuid, text, uuid[]) to authenticated, service_role;
