-- supabase/migrations/20261219T1600_24n8lg_p27b_renta_referencia.sql
--
-- P27b (19/12) · LA RENTA DE REFERENCIA DEL 130 (RDL 43/2026, desde 2027). SOLO AÑADE.
-- El 130 del año N va al 19 % (cifra de negocios < 250.000 €) o queda exonerado (cifra < 85.000 € y Renta a devolver al menos
-- los pagos fraccionados) según la Renta de N − 2. Se guarda en la fila de conta_estimacion_ejercicio DEL AÑO DE ESA RENTA:
--   · renta_cifra_negocios: importe neto de la cifra de negocios de las actividades económicas.
--   · renta_dias_actividad: días de actividad si empezó ese año (para elevar al año); nulo, el año entero.
--   · renta_sin_actividad: ninguna actividad ese año (19 % directo).
--   · renta_cuota_diferencial: la de la Renta (negativa, a devolver).
--   · renta_pagos_fraccionados: la suma de los 130/131 de ese año.
-- El cálculo vive en supabase/functions/_shared/estimacion/pagoFraccionado130.ts, APAGADO hasta la convalidación del RDL
-- (RDL_43_2026_CONVALIDADO). Esta tanda no mueve ninguna fila: solo añade columnas vacías y una función.

alter table public.conta_estimacion_ejercicio add column if not exists renta_cifra_negocios numeric(14, 2);
alter table public.conta_estimacion_ejercicio add column if not exists renta_dias_actividad integer;
alter table public.conta_estimacion_ejercicio add column if not exists renta_sin_actividad boolean;
alter table public.conta_estimacion_ejercicio add column if not exists renta_cuota_diferencial numeric(14, 2);
alter table public.conta_estimacion_ejercicio add column if not exists renta_pagos_fraccionados numeric(14, 2);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'conta_estimacion_ejercicio_renta_ok') then
    alter table public.conta_estimacion_ejercicio add constraint conta_estimacion_ejercicio_renta_ok check (
      (renta_cifra_negocios is null or renta_cifra_negocios >= 0)
      and (renta_dias_actividad is null or renta_dias_actividad between 1 and 366)
      and (renta_pagos_fraccionados is null or renta_pagos_fraccionados >= 0));
  end if;
end $$;

comment on column public.conta_estimacion_ejercicio.renta_cifra_negocios is
  'P27b · Importe neto de la cifra de negocios de la Renta de este ejercicio. Con él, el 130 de dos años después va al 19 % (< 250.000 €) o se exonera (< 85.000 €). RDL 43/2026.';
comment on column public.conta_estimacion_ejercicio.renta_dias_actividad is
  'P27b · Días de actividad de este ejercicio si empezó en él (la cifra se eleva al año). Nulo: el año entero.';
comment on column public.conta_estimacion_ejercicio.renta_sin_actividad is
  'P27b · Ninguna actividad económica en este ejercicio: el 130 de dos años después va al 19 %.';
comment on column public.conta_estimacion_ejercicio.renta_cuota_diferencial is
  'P27b · Cuota diferencial de la Renta de este ejercicio (negativa: a devolver). Para la exoneración del 130 (art. 101.11 LIRPF).';
comment on column public.conta_estimacion_ejercicio.renta_pagos_fraccionados is
  'P27b · Suma de los pagos fraccionados (130/131) ingresados en este ejercicio. Para la exoneración del 130.';

-- Lo teclea una persona de la cuenta en Ajustes del 130 (o lo pondrá la Renta de Sumied). Nulos: sin poner.
create or replace function public.conta_estimacion_renta_referencia(p_company uuid, p_ejercicio integer, p_cifra_negocios numeric,
  p_dias_actividad integer, p_sin_actividad boolean, p_cuota_diferencial numeric, p_pagos_fraccionados numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_eur text;
begin
  if p_ejercicio is null or p_ejercicio not between 2000 and 2100 then raise exception 'Falta el ejercicio de la Renta.' using errcode = '22023'; end if;
  if p_cifra_negocios is not null and (p_cifra_negocios < 0 or p_cifra_negocios <> round(p_cifra_negocios, 2)) then raise exception 'La cifra de negocios va en positivo y con dos decimales como mucho.' using errcode = '22023'; end if;
  if p_dias_actividad is not null and p_dias_actividad not between 1 and 366 then raise exception 'Los días de actividad van de 1 a 366.' using errcode = '22023'; end if;
  if p_cuota_diferencial is not null and p_cuota_diferencial <> round(p_cuota_diferencial, 2) then raise exception 'La cuota diferencial lleva dos decimales como mucho.' using errcode = '22023'; end if;
  if p_pagos_fraccionados is not null and (p_pagos_fraccionados < 0 or p_pagos_fraccionados <> round(p_pagos_fraccionados, 2)) then raise exception 'Los pagos fraccionados van en positivo y con dos decimales como mucho.' using errcode = '22023'; end if;
  insert into public.conta_estimacion_ejercicio (account_id, company_id, ejercicio, renta_cifra_negocios, renta_dias_actividad, renta_sin_actividad,
    renta_cuota_diferencial, renta_pagos_fraccionados, cambiado_por_nombre)
  values (v_account, p_company, p_ejercicio, p_cifra_negocios, p_dias_actividad, p_sin_actividad, p_cuota_diferencial, p_pagos_fraccionados, public.conta_nombre_actor())
  on conflict (company_id, ejercicio) do update set renta_cifra_negocios = excluded.renta_cifra_negocios, renta_dias_actividad = excluded.renta_dias_actividad,
    renta_sin_actividad = excluded.renta_sin_actividad, renta_cuota_diferencial = excluded.renta_cuota_diferencial,
    renta_pagos_fraccionados = excluded.renta_pagos_fraccionados, cambiado_en = now(), cambiado_por_nombre = excluded.cambiado_por_nombre;
  v_eur := coalesce(replace(replace(replace(to_char(p_cifra_negocios, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.') || ' €', 'sin poner');
  return jsonb_build_object('texto', format('Guardada la Renta de %s: cifra de negocios %s%s; cuota diferencial %s; pagos fraccionados %s. Cuenta para el 130 de %s.',
    p_ejercicio, case when coalesce(p_sin_actividad, false) then 'sin actividad' else v_eur end,
    case when p_dias_actividad is not null then format(' (%s días de actividad)', p_dias_actividad) else '' end,
    coalesce(replace(replace(replace(to_char(p_cuota_diferencial, 'FMS999G999G990D00'), ',', '#'), '.', ','), '#', '.') || ' €', 'sin poner'),
    coalesce(replace(replace(replace(to_char(p_pagos_fraccionados, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.') || ' €', 'sin poner'),
    p_ejercicio + 2));
end $$;
comment on function public.conta_estimacion_renta_referencia(uuid, integer, numeric, integer, boolean, numeric, numeric) is
  'P27b · Guarda lo de la Renta de un ejercicio que decide el 130 de dos años después (RDL 43/2026): cifra de negocios, días de actividad, sin actividad, cuota diferencial y pagos fraccionados. Devuelve la frase.';
revoke all on function public.conta_estimacion_renta_referencia(uuid, integer, numeric, integer, boolean, numeric, numeric) from public, anon;
grant execute on function public.conta_estimacion_renta_referencia(uuid, integer, numeric, integer, boolean, numeric, numeric) to authenticated, service_role;
