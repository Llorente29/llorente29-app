-- supabase/migrations/20261230T2320_4ujgub_req2_lectura_y_plazo.sql
--
-- REQ2 · Lo que ha salido al mirar las primeras cartas de verdad (30/12):
--   1. La IA rechazaba el molde de la lectura y todas se quedaban en «error». Arreglada la función, conta_cyn_lectura_repescar las vuelve a poner en la
--      cola: una vez por versión de la lectura, para que una carta que de verdad no se lee no dé vueltas.
--   2. El plazo que se propone es el que dice la carta («15 días hábiles», «un mes», las quincenas de una providencia) contado desde el día en que se abrió,
--      no el de la tabla. Lo que no se entiende seguro no se propone. Lo sigue poniendo una persona.
--
-- No envía nada, no avisa a nadie y no pone ningún plazo. Nada en el camino del pedido.
-- cambia: public.conta_cyn_lectura · prueba: supabase/staging/sql/20261230_req2_lectura_y_plazo_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T2320_4ujgub_req2_lectura_y_plazo.down.sql

alter table public.conta_cyn_lectura add column if not exists version integer not null default 1;
comment on column public.conta_cyn_lectura.version is 'REQ2 · Con qué versión de la lectura se ha intentado por última vez.';

create or replace function public.conta_cyn_lectura_repescar(p_version integer) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el servidor.' using errcode = '42501'; end if;
  update public.conta_cyn_lectura set estado = 'pendiente', intentos = 0, tomada_at = null, fallo = null, version = p_version where estado = 'error' and version < p_version;
  get diagnostics n = row_count;
  return n;
end $$;

-- Hasta cuándo, con las palabras de la carta. {hasta} o nada. El último día, si es inhábil, pasa al siguiente hábil.
create or replace function public.conta_cyn_plazo_carta(p_texto text, p_desde date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  t text := translate(lower(coalesce(p_texto, '')), 'áéíóúü', 'aeiouu');
  c constant jsonb := '{"un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cinco": 5, "diez": 10, "quince": 15, "veinte": 20, "treinta": 30}';
  m text[]; v_n integer; v_mes date := date_trunc('month', p_desde)::date; v_primera boolean := extract(day from p_desde) <= 15; v date;
begin
  if p_desde is null or t = '' then return null; end if;
  if t ~ 'quincena|entre (el |los )?(dias? )?(1|uno|primero) y (el )?15' then
    -- La de apremio (art. 62.5 LGT) acaba el 20 del mismo mes o el 5 del siguiente; la de pago voluntario (62.2), un mes más tarde.
    if t ~ '20 (de|del) (mismo|dicho|ese|este|propio)' then v := case when v_primera then v_mes + 19 else (v_mes + interval '1 month')::date + 4 end;
    elsif t ~ '20 (de|del) (mes )?(posterior|siguiente|inmediato)' then v := case when v_primera then (v_mes + interval '1 month')::date + 19 else (v_mes + interval '2 months')::date + 4 end;
    else return null; end if;
  else
    m := regexp_match(t, '(\d{1,2}|un|uno|una|dos|tres|cinco|diez|quince|veinte|treinta)\s*(?:\(\s*[a-z0-9]+\s*\)\s*)?(dias?|mes|meses)\M(?:\s+(habiles|naturales))?');
    if m is null then return null; end if;
    v_n := coalesce((c ->> m[1])::integer, case when m[1] ~ '^\d+$' then m[1]::integer end);
    if v_n is null or v_n = 0 or (m[2] like 'mes%' and v_n > 6) then return null; end if;
    if m[2] like 'mes%' then v := (p_desde + make_interval(months => v_n))::date;
    elsif coalesce(m[3], 'habiles') = 'habiles' then v := public._conta_crm_habiles(p_desde, v_n);
    else v := p_desde + v_n; end if;
  end if;
  return jsonb_build_object('hasta', public._conta_crm_habiles(v - 1, 1));
end $$;

revoke all on function public.conta_cyn_lectura_repescar(integer), public.conta_cyn_plazo_carta(text, date) from public, anon;
revoke all on function public.conta_cyn_lectura_repescar(integer) from authenticated;
grant execute on function public.conta_cyn_lectura_repescar(integer) to service_role;
grant execute on function public.conta_cyn_plazo_carta(text, date) to authenticated, service_role;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
