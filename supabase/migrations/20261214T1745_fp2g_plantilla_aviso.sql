-- supabase/migrations/20261214T1745_fp2g_plantilla_aviso.sql
--
-- FP2g (14/12) · LA PLANTILLA DEL AVISO DE IMPAGADO, POR EMPRESA. Julio, con la primera prueba real en la mano: «este
-- correo no se parece en nada al previsto en los pdf». El aviso sale con la cara de los modelos aprobados: el logo de la
-- empresa, negritas, lo destacado en su color y su firma, con el saldo pendiente total (no «el recibo de noviembre» por
-- tres meses) y una fecha límite. Nada a medida de una empresa: cada una pone lo suyo; sin plantilla, con su nombre.
--
--   1. AÑADE a conta_recobro_ajuste la columna plantilla (jsonb, admite nulos): {nombre, firma, telefonos, correo, color,
--      dias_limite}. El logo NO va aquí: es el de Ajustes de la empresa (company.logo_path), el de sus facturas.
--   2. AÑADE conta_recobro_modelo(empresa): lo de conta_recobro_avisos más la plantilla, el color y si tiene logo.
--   3. AÑADE conta_recobro_modelo_guardar(empresa, avisos, cada_dias, suspension_dia, textos, plantilla, quien): como
--      conta_recobro_avisos_guardar, con los huecos nuevos {saldo_total} {fecha_limite} {firma} y la plantilla.
--
-- Solo añade: no cambia ni rellena nada de lo que existe, no manda nada a nadie ni toca el camino del pedido. Las
-- funciones de la FP2d (conta_recobro_avisos y _guardar) no se tocan: la pantalla pasa a usar éstas (se quitan otro día,
-- en dos pasos).
-- Vuelta atrás: supabase/vuelta-atras/20261214T1745_fp2g_plantilla_aviso.down.sql

alter table public.conta_recobro_ajuste add column if not exists plantilla jsonb
  constraint conta_recobro_ajuste_plantilla_objeto check (plantilla is null or jsonb_typeof(plantilla) = 'object');
comment on column public.conta_recobro_ajuste.plantilla is
  'FP2g · La plantilla del aviso de impagado: {"nombre","firma","telefonos","correo","color","dias_limite"}. Null: de serie (el nombre de la empresa, 3 días).';

create or replace function public.conta_recobro_modelo(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_color text; v_logo text; a public.conta_recobro_ajuste;
begin
  select account_id, color, logo_path into v_cuenta, v_color, v_logo from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('avisos', coalesce(a.avisos, 3), 'cada_dias', coalesce(a.cada_dias, 3), 'suspension_dia', a.suspension_dia,
                            'reclamar_solo', coalesce(a.reclamar_solo, false), 'textos', coalesce(a.textos, '{}'::jsonb),
                            'plantilla', coalesce(a.plantilla, '{}'::jsonb), 'color', v_color, 'logo_path', v_logo);
end $$;
revoke all on function public.conta_recobro_modelo(uuid) from public, anon;
grant execute on function public.conta_recobro_modelo(uuid) to authenticated;

create or replace function public.conta_recobro_modelo_guardar(p_company uuid, p_avisos integer, p_cada_dias integer, p_suspension_dia integer,
                                                               p_textos jsonb, p_plantilla jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_limpio jsonb := '{}'::jsonb; k text; v jsonb; v_asunto text; v_cuerpo text; v_malo text; v_cual text; v_n int;
  v_pl jsonb; v_campo text; v_valor text; v_dias int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado cambia los avisos de impagado.' using errcode = '42501';
  end if;
  if p_avisos is null or p_avisos < 1 or p_avisos > 5 then raise exception 'De 1 a 5 avisos.' using errcode = '22023'; end if;
  if p_cada_dias is null or p_cada_dias < 1 or p_cada_dias > 15 then raise exception 'Entre aviso y aviso, de 1 a 15 días.' using errcode = '22023'; end if;
  if p_suspension_dia is not null and (p_suspension_dia < 1 or p_suspension_dia > 28) then
    raise exception 'La suspensión, un día del mes del 1 al 28.' using errcode = '22023';
  end if;
  -- FP2g · La plantilla: nombre, firma, teléfonos y correo (hasta 120 letras), color #RRGGBB y días para pagar (1–30).
  if p_plantilla is null or jsonb_typeof(p_plantilla) <> 'object' then raise exception 'La plantilla no tiene la forma esperada.' using errcode = '22023'; end if;
  v_pl := '{}'::jsonb;
  foreach v_campo in array array['nombre', 'firma', 'telefonos', 'correo', 'color'] loop
    v_valor := btrim(regexp_replace(coalesce(p_plantilla->>v_campo, ''), '[[:cntrl:]]', ' ', 'g'));
    if length(v_valor) > 120 then raise exception 'Plantilla: % demasiado largo (máximo 120 letras).', v_campo using errcode = '22023'; end if;
    if v_campo = 'correo' and v_valor <> '' and v_valor !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'Plantilla: el correo de la firma no parece un correo.' using errcode = '22023';
    end if;
    if v_campo = 'color' and v_valor <> '' and v_valor !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Plantilla: el color, como #0B6B67.' using errcode = '22023'; end if;
    if v_valor <> '' then v_pl := v_pl || jsonb_build_object(v_campo, v_valor); end if;
  end loop;
  if coalesce(p_plantilla->>'dias_limite', '') !~ '^[0-9]{1,2}$' then raise exception 'Plantilla: los días para pagar, de 1 a 30.' using errcode = '22023'; end if;
  v_dias := (p_plantilla->>'dias_limite')::int;
  if v_dias < 1 or v_dias > 30 then raise exception 'Plantilla: los días para pagar, de 1 a 30.' using errcode = '22023'; end if;
  v_pl := v_pl || jsonb_build_object('dias_limite', v_dias);
  if p_textos is null or jsonb_typeof(p_textos) <> 'object' then raise exception 'Los textos no tienen la forma esperada.' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_textos) loop
    if k !~ '^[1-5]$' and k <> 'suspension' then raise exception 'Solo hay avisos del 1 al 5 y el de suspensión.' using errcode = '22023'; end if;
    v_cual := case when k = 'suspension' then 'Suspensión' else 'Aviso ' || k end;
    if k = 'suspension' and p_suspension_dia is null then
      raise exception 'Hay texto de suspensión pero no un día de suspensión: pon el día o vuelve el texto al de serie.' using errcode = '22023';
    end if;
    if jsonb_typeof(v) <> 'object' then raise exception '%: no tiene la forma esperada.', v_cual using errcode = '22023'; end if;
    v_asunto := btrim(coalesce(v->>'asunto', '')); v_cuerpo := btrim(coalesce(v->>'cuerpo', ''));
    if v_asunto = '' or v_cuerpo = '' then raise exception '%: escribe el asunto y el mensaje.', v_cual using errcode = '22023'; end if;
    if length(v_asunto) > 200 then raise exception '%: el asunto es demasiado largo (máximo 200 letras).', v_cual using errcode = '22023'; end if;
    if length(v_cuerpo) > 4000 then raise exception '%: el mensaje es demasiado largo (máximo 4000 letras).', v_cual using errcode = '22023'; end if;
    select g[1] into v_malo from regexp_matches(v_asunto || E'\n' || v_cuerpo, '\{([^{}]*)\}', 'g') as m(g)
      where g[1] not in ('nombre', 'empresa', 'mes', 'importe', 'saldo_total', 'fecha_limite', 'referencia', 'formas', 'dia_suspension', 'firma') limit 1;
    if v_malo is not null then raise exception '%: no existe el hueco {%}.', v_cual, v_malo using errcode = '22023'; end if;
    if position('{formas}' in v_cuerpo) = 0 then raise exception '%: falta {formas}; sin él, tu cliente no sabría cómo pagar.', v_cual using errcode = '22023'; end if;
    if p_suspension_dia is null and position('{dia_suspension}' in v_asunto || v_cuerpo) > 0 then
      raise exception '%: usa {dia_suspension} solo si pones un día de suspensión.', v_cual using errcode = '22023';
    end if;
    v_limpio := v_limpio || jsonb_build_object(k, jsonb_build_object('asunto', v_asunto, 'cuerpo', v_cuerpo));
  end loop;
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, textos, plantilla, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_avisos, p_cada_dias, p_suspension_dia, nullif(v_limpio, '{}'::jsonb), v_pl, now(), v_quien)
  on conflict (company_id) do update set avisos = excluded.avisos, cada_dias = excluded.cada_dias, suspension_dia = excluded.suspension_dia,
    textos = excluded.textos, plantilla = excluded.plantilla, cambiado_at = now(), cambiado_por = v_quien;
  select count(*) into v_n from jsonb_object_keys(v_limpio);
  return jsonb_build_object('ok', true, 'texto', format('Guardado: %s %s cada %s %s, %s; %s.',
    p_avisos, case when p_avisos = 1 then 'aviso' else 'avisos' end, p_cada_dias, case when p_cada_dias = 1 then 'día' else 'días' end,
    case when p_suspension_dia is null then 'sin suspensión' else format('suspensión el día %s del mes', p_suspension_dia) end,
    case when v_n = 0 then 'todos los textos de serie' when v_n = 1 then '1 texto propio' else format('%s textos propios', v_n) end)
    || format(' Firma: %s; para pagar, %s %s desde el aviso.', coalesce(v_pl->>'firma', 'el nombre de la empresa'), v_dias, case when v_dias = 1 then 'día' else 'días' end));
end $$;
revoke all on function public.conta_recobro_modelo_guardar(uuid, integer, integer, integer, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_recobro_modelo_guardar(uuid, integer, integer, integer, jsonb, jsonb, text) to authenticated;
