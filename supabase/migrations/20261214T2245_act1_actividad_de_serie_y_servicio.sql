-- supabase/migrations/20261214T2245_act1_actividad_de_serie_y_servicio.sql
--
-- ACT1 (14/12) · LA ACTIVIDAD DE CADA FACTURA DE UN AUTÓNOMO. Decisión de Julio (13/12, 11:19): tiene que valer para cualquier
-- autónomo; criterios en orden, se para en el primero que decide (src/modules/conta/estimacion/actividad.ts):
--   1. por lo que se factura: cada producto o servicio del catálogo lleva su actividad;
--   2. por la serie, si el autónomo factura con una serie por actividad;
--   3. una sola actividad activa → esa;
--   4. lo que no sale de Sumied: por el historial del cliente o del proveedor y la lectura del concepto, con confianza alta;
--   5. comprobación: la retención profesional (15 % / 7 %) solo corresponde a actividades profesionales;
--   6. si nada decide: «Actividad por asignar», con aviso delante del 130. Nunca se adivina.
-- Lo que viene de ERP10 ya trae su actividad y no se modifica.
--
-- Esta migración da el sitio a los criterios 1 y 2:
--   · invoice_series.actividad_id: la actividad de una serie de facturación (Ajustes › Tablas generales › Numeración de
--     facturas, campo «Actividad» en su ficha);
--   · conta_servicio.actividad_id: la actividad de un servicio del catálogo de Facturación de un despacho (Tarifa y
--     paquetes, campo «Actividad» en la ficha del servicio).
-- Las dos nulas: sin poner, la serie o el servicio no deciden y se pasa al criterio siguiente. Si la actividad se borra, la
-- serie o el servicio se quedan sin ella (on delete set null), nunca con una actividad que no existe.
--
-- Y la función que pone la actividad a un servicio desde su ficha (conta_tarifa_servicio_actividad): conta_servicio solo se
-- escribe por funciones (como «Qué incluye», conta_tarifa_servicio_incluye), y la función comprueba que la actividad es de
-- la misma empresa. Una serie se escribe como hasta ahora, por su tabla (invoice_series_update); su ficha solo ofrece las
-- actividades de su empresa.
--
-- SOLO AÑADE (el analizador: «sigue»): dos columnas que admiten nulos, con su clave ajena, y una función nueva. No cambia
-- ninguna función ni ningún dato que exista. Nada en el camino del pedido. Se puede pasar dos veces seguidas.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T2245_act1_actividad_de_serie_y_servicio.down.sql

alter table public.invoice_series add column if not exists actividad_id uuid references public.company_activity(id) on delete set null;
comment on column public.invoice_series.actividad_id is
  'ACT1 · La actividad del autónomo a la que van las facturas de esta serie (criterio 2). Nula: la serie no decide.';

alter table public.conta_servicio add column if not exists actividad_id uuid references public.company_activity(id) on delete set null;
comment on column public.conta_servicio.actividad_id is
  'ACT1 · La actividad del autónomo a la que va lo facturado con este servicio del catálogo (criterio 1). Nula: no decide.';

-- La actividad de un servicio del catálogo, desde su ficha (Tarifa y paquetes). Nula: sin poner. Devuelve la frase (regla 8).
create or replace function public.conta_tarifa_servicio_actividad(p_company uuid, p_servicio uuid, p_actividad uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_s public.conta_servicio; v_a public.company_activity;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado cambia la tarifa.' using errcode = '42501'; end if;
  select * into v_s from public.conta_servicio where id = p_servicio and company_id = p_company;
  if v_s.id is null then raise exception 'Ese servicio no está.' using errcode = 'P0002'; end if;
  if p_actividad is not null then
    select * into v_a from public.company_activity where id = p_actividad and company_id = p_company;
    if v_a.id is null then raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023'; end if;
  end if;
  update public.conta_servicio set actividad_id = p_actividad where id = p_servicio;
  return jsonb_build_object('frase', case when p_actividad is null
    then format('%s: sin actividad. Lo que se facture con él no decide la actividad de la factura.', v_s.nombre)
    else format('%s va a la actividad %s%s: las facturas con este servicio irán a ella en los libros y en el 130.', v_s.nombre,
                coalesce(v_a.erp10_number::text || ' · ', ''), v_a.description) end);
end $$;
revoke all on function public.conta_tarifa_servicio_actividad(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_tarifa_servicio_actividad(uuid, uuid, uuid) to authenticated, service_role;
