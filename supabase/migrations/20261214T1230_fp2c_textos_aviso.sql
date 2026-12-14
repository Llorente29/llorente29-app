-- supabase/migrations/20261214T1230_fp2c_textos_aviso.sql
--
-- FP2c (14/12) · LOS TEXTOS DEL AVISO DE IMPAGADO, POR EMPRESA. Ajustes › Pagos y TPV deja escribir el asunto y el mensaje
-- de cada aviso (1, 2, 3…); sin texto propio, el de serie. Nada a medida de una empresa.
--
--   1. AÑADE a conta_recobro_ajuste la columna textos (jsonb, admite nulos): {"1": {"asunto": …, "cuerpo": …}, "2": …}.
--      Las columnas asunto y cuerpo de la R24r no se tocan (nunca tuvieron pantalla).
--   2. AÑADE conta_recobro_textos(empresa): lee {avisos, textos} de la empresa (sin fila: 3 avisos y sin textos propios).
--   3. AÑADE conta_recobro_textos_guardar(empresa, textos, quien): valida (asunto y mensaje, largos, solo los huecos
--      {nombre} {empresa} {mes} {importe} {referencia} {formas}, y {formas} obligatorio) y guarda. Un objeto vacío
--      devuelve todos los avisos al texto de serie. Solo un administrador o un encargado.
--
-- Solo añade: no cambia ni rellena nada de lo que existe, no manda nada a nadie ni toca el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1230_fp2c_textos_aviso.down.sql

alter table public.conta_recobro_ajuste add column if not exists textos jsonb
  constraint conta_recobro_ajuste_textos_objeto check (textos is null or jsonb_typeof(textos) = 'object');
comment on column public.conta_recobro_ajuste.textos is
  'FP2c · Los textos propios del aviso de impagado: {"1": {"asunto": …, "cuerpo": …}, …}. Falta un aviso = el texto de serie.';

create or replace function public.conta_recobro_textos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('avisos', coalesce(a.avisos, 3), 'textos', coalesce(a.textos, '{}'::jsonb));
end $$;
revoke all on function public.conta_recobro_textos(uuid) from public, anon;
grant execute on function public.conta_recobro_textos(uuid) to authenticated;

create or replace function public.conta_recobro_textos_guardar(p_company uuid, p_textos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_limpio jsonb := '{}'::jsonb; k text; v jsonb; v_asunto text; v_cuerpo text; v_malo text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado cambia los textos de los avisos.' using errcode = '42501';
  end if;
  if p_textos is null or jsonb_typeof(p_textos) <> 'object' then raise exception 'Los textos no tienen la forma esperada.' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_textos) loop
    if k !~ '^[1-5]$' then raise exception 'Solo hay avisos del 1 al 5.' using errcode = '22023'; end if;
    if jsonb_typeof(v) <> 'object' then raise exception 'El aviso % no tiene la forma esperada.', k using errcode = '22023'; end if;
    v_asunto := btrim(coalesce(v->>'asunto', '')); v_cuerpo := btrim(coalesce(v->>'cuerpo', ''));
    if v_asunto = '' or v_cuerpo = '' then raise exception 'Aviso %: escribe el asunto y el mensaje.', k using errcode = '22023'; end if;
    if length(v_asunto) > 200 then raise exception 'Aviso %: el asunto es demasiado largo (máximo 200 letras).', k using errcode = '22023'; end if;
    if length(v_cuerpo) > 4000 then raise exception 'Aviso %: el mensaje es demasiado largo (máximo 4000 letras).', k using errcode = '22023'; end if;
    select g[1] into v_malo from regexp_matches(v_asunto || E'\n' || v_cuerpo, '\{([^{}]*)\}', 'g') as m(g)
      where g[1] not in ('nombre', 'empresa', 'mes', 'importe', 'referencia', 'formas') limit 1;
    if v_malo is not null then raise exception 'Aviso %: no existe el hueco {%}.', k, v_malo using errcode = '22023'; end if;
    if position('{formas}' in v_cuerpo) = 0 then raise exception 'Aviso %: falta {formas}; sin él, tu cliente no sabría cómo pagar.', k using errcode = '22023'; end if;
    v_limpio := v_limpio || jsonb_build_object(k, jsonb_build_object('asunto', v_asunto, 'cuerpo', v_cuerpo));
  end loop;
  insert into public.conta_recobro_ajuste (company_id, account_id, textos, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, nullif(v_limpio, '{}'::jsonb), now(), v_quien)
  on conflict (company_id) do update set textos = nullif(v_limpio, '{}'::jsonb), cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('ok', true, 'texto', case
    when v_limpio = '{}'::jsonb then 'Guardado: todos los avisos vuelven al texto de serie.'
    else format('Guardado: %s %s con texto propio; el resto, el de serie.', (select count(*) from jsonb_object_keys(v_limpio)),
                case when (select count(*) from jsonb_object_keys(v_limpio)) = 1 then 'aviso' else 'avisos' end) end);
end $$;
revoke all on function public.conta_recobro_textos_guardar(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_recobro_textos_guardar(uuid, jsonb, text) to authenticated;
