-- supabase/migrations/20261214T1305_fp2d_calendario_suspension.sql
--
-- FP2d (14/12) · LOS AVISOS DE IMPAGADO EN UNA SOLA PANTALLA, CON SU CALENDARIO Y LA SUSPENSIÓN DEL SERVICIO. Julio pide
-- que el calendario y los textos de los avisos de impagado sean configurables por empresa, y un cuarto modelo: la
-- suspensión del servicio por impago a partir de un día del mes (Anny: el 18). La suspensión la PREPARA el calendario y
-- sale solo cuando una persona la confirma (Julio, 14/12). Nada a medida de una empresa: de serie, sin suspensión.
--
--   1. AÑADE a conta_recobro_ajuste la columna suspension_dia (smallint, admite nulos, del 1 al 28; null = sin suspensión).
--   2. AÑADE conta_recobro_avisos(empresa): lee {avisos, cada_dias, suspension_dia, reclamar_solo, textos} (sin fila: los
--      de serie, 3 avisos cada 3 días, sin suspensión).
--   3. AÑADE conta_recobro_avisos_guardar(empresa, avisos, cada_dias, suspension_dia, textos, quien): valida y guarda el
--      calendario y los textos de una vez. Textos: claves «1»…«5» y «suspension»; huecos {nombre} {empresa} {mes}
--      {importe} {referencia} {formas} {dia_suspension}; {formas} obligatorio; {dia_suspension} solo con suspensión.
--      Solo un administrador o un encargado. No toca «Reclamar solo» (eso lo enciende Julio aparte).
--
-- Solo añade: no cambia ni rellena nada de lo que existe, no manda nada a nadie ni toca el camino del pedido.
-- Las funciones de la FP2c (conta_recobro_textos y _guardar) no se tocan: la pantalla pasa a usar éstas.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1305_fp2d_calendario_suspension.down.sql

alter table public.conta_recobro_ajuste add column if not exists suspension_dia smallint
  constraint conta_recobro_ajuste_suspension_dia check (suspension_dia is null or suspension_dia between 1 and 28);
comment on column public.conta_recobro_ajuste.suspension_dia is
  'FP2d · El día del mes (1–28) en que se prepara la suspensión del servicio por impago, tras los avisos. Null: sin suspensión.';

create or replace function public.conta_recobro_avisos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('avisos', coalesce(a.avisos, 3), 'cada_dias', coalesce(a.cada_dias, 3), 'suspension_dia', a.suspension_dia,
                            'reclamar_solo', coalesce(a.reclamar_solo, false), 'textos', coalesce(a.textos, '{}'::jsonb));
end $$;
revoke all on function public.conta_recobro_avisos(uuid) from public, anon;
grant execute on function public.conta_recobro_avisos(uuid) to authenticated;

create or replace function public.conta_recobro_avisos_guardar(p_company uuid, p_avisos integer, p_cada_dias integer, p_suspension_dia integer,
                                                               p_textos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_limpio jsonb := '{}'::jsonb; k text; v jsonb; v_asunto text; v_cuerpo text; v_malo text; v_cual text; v_n int;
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
      where g[1] not in ('nombre', 'empresa', 'mes', 'importe', 'referencia', 'formas', 'dia_suspension') limit 1;
    if v_malo is not null then raise exception '%: no existe el hueco {%}.', v_cual, v_malo using errcode = '22023'; end if;
    if position('{formas}' in v_cuerpo) = 0 then raise exception '%: falta {formas}; sin él, tu cliente no sabría cómo pagar.', v_cual using errcode = '22023'; end if;
    if p_suspension_dia is null and position('{dia_suspension}' in v_asunto || v_cuerpo) > 0 then
      raise exception '%: usa {dia_suspension} solo si pones un día de suspensión.', v_cual using errcode = '22023';
    end if;
    v_limpio := v_limpio || jsonb_build_object(k, jsonb_build_object('asunto', v_asunto, 'cuerpo', v_cuerpo));
  end loop;
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, textos, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_avisos, p_cada_dias, p_suspension_dia, nullif(v_limpio, '{}'::jsonb), now(), v_quien)
  on conflict (company_id) do update set avisos = excluded.avisos, cada_dias = excluded.cada_dias, suspension_dia = excluded.suspension_dia,
    textos = excluded.textos, cambiado_at = now(), cambiado_por = v_quien;
  select count(*) into v_n from jsonb_object_keys(v_limpio);
  return jsonb_build_object('ok', true, 'texto', format('Guardado: %s %s cada %s %s, %s; %s.',
    p_avisos, case when p_avisos = 1 then 'aviso' else 'avisos' end, p_cada_dias, case when p_cada_dias = 1 then 'día' else 'días' end,
    case when p_suspension_dia is null then 'sin suspensión' else format('suspensión el día %s del mes', p_suspension_dia) end,
    case when v_n = 0 then 'todos los textos de serie' when v_n = 1 then '1 texto propio' else format('%s textos propios', v_n) end));
end $$;
revoke all on function public.conta_recobro_avisos_guardar(uuid, integer, integer, integer, jsonb, text) from public, anon;
grant execute on function public.conta_recobro_avisos_guardar(uuid, integer, integer, integer, jsonb, text) to authenticated;
