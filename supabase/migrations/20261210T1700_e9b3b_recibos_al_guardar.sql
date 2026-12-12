-- supabase/migrations/20261210T1700_e9b3b_recibos_al_guardar.sql
--
-- E9b · paso 3 · «Cobrado por otra vía» (10/12). Julio, 16:47: al guardar, el recibo queda bien del todo en ese momento
-- —estado, Cobrado, recargo, cifras de arriba y seguimiento—, sin esperar a la lectura de la noche. «O está pagado o no
-- está pagado.»
--
-- Hasta hoy, «Guardar» decidía el movimiento (conta_banco_cobro_decidir) y pasaba K14 de la empresa (el motor de verdad),
-- pero los recibos del mes (conta_recibo_control) solo los rehacía conta_recibos_control_igualar, que solo puede lanzar
-- el servidor: el recibo salía «Pagado» y a la vez sin lo cobrado hasta la noche.
--
--   1. AÑADE conta_recibos_control_rehacer(empresa, mes): lo mismo que hace la lectura de la noche con los recibos, para
--      una persona. Comprueba la empresa como K14 (_conta_banco_cobro_empresa: de su cuenta y administrador; o el
--      servidor) y llama a conta_recibos_control_igualar tal cual —no duplica nada— para ese mes y los siguientes hasta el
--      mes que viene (lo devuelto se arrastra a los meses de después). Devuelve lo que dijo cada mes.
--
-- Solo añade: no cambia ninguna función, tabla ni dato al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1700_e9b3b_recibos_al_guardar.down.sql

create or replace function public.conta_recibos_control_rehacer(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $rehacer$
declare
  v_c public.company;
  v_mes date;
  v_hasta date;
  v_meses jsonb := '[]'::jsonb;
  v_r jsonb;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  -- La misma puerta que K14: quien puede casar los cobros del banco de esta empresa puede rehacer sus recibos.
  v_c := public._conta_banco_cobro_empresa(p_company);
  v_mes := (p_mes || '-01')::date;
  -- Hasta el mes que viene (lo que rehace la lectura de cada noche), y nunca antes del mes pedido.
  v_hasta := greatest(v_mes, (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) + interval '1 month')::date);
  if v_hasta > (v_mes + interval '24 months')::date then raise exception 'Ese mes es demasiado antiguo para rehacerlo de una vez.' using errcode = '22023'; end if;
  while v_mes <= v_hasta loop
    v_r := public.conta_recibos_control_igualar(v_c.id, to_char(v_mes, 'YYYY-MM'));
    v_meses := v_meses || jsonb_build_array(v_r);
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return jsonb_build_object('meses', v_meses,
    'frase', (select string_agg(m->>'frase', ' ' order by o) from jsonb_array_elements(v_meses) with ordinality x(m, o)));
end $rehacer$;
revoke all on function public.conta_recibos_control_rehacer(uuid, text) from public, anon;
grant execute on function public.conta_recibos_control_rehacer(uuid, text) to authenticated, service_role;
comment on function public.conta_recibos_control_rehacer(uuid, text) is
  'E9b · paso 3 · Rehace los recibos (conta_recibo_control) de una empresa desde un mes (AAAA-MM) hasta el mes que viene, con conta_recibos_control_igualar tal cual: lo que hace la lectura de la noche, para la persona que acaba de casar un cobro («Cobrado por otra vía»). La misma puerta que K14 (_conta_banco_cobro_empresa: administrador de la cuenta, o el servidor).';
