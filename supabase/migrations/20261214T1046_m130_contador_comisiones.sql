-- supabase/migrations/20261214T1046_m130_contador_comisiones.sql
--
-- M130 (14/12) · El contador de «Revisar el banco» (BAN1) cuenta también las comisiones de GoCardless por aprobar (duda 4
-- del BAN2, decidida por Julio el 14/12: «ningún gasto sin factura»; lo que está por aprobar no entra en el 130 y el 130
-- avisa con este contador, sin bloquear).
--
-- Una comisión de GoCardless (conta_banco_comision, estado por_aprobar) va en el abono de su remesa, no en un cargo: hasta
-- hoy el contador no la veía. Ahora «por aprobar» suma los cargos por aprobar Y las comisiones por aprobar de las remesas
-- del periodo, y dice cuántas de ellas son comisiones (por_aprobar.comisiones). Las comisiones «en la factura» de
-- GoCardless, aprobadas o apartadas no cuentan. Lo demás, igual.
--
-- CAMBIA EN CALIENTE (misma firma, misma forma de lo que devuelve, con una clave más):
-- cambia: public.conta_banco_est_contador · prueba: supabase/staging/sql/20261214_m130_modelos_prueba.sql
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1046_m130_contador_comisiones.down.sql (restaura la de antes de su respaldo).

-- Respaldo de la función de antes (_respaldar_funcion), para la vuelta atrás.
select public._respaldar_funcion('public.conta_banco_est_contador(uuid,date,date)', '20261214T1046_m130_contador_comisiones');

create or replace function public.conta_banco_est_contador(p_company uuid, p_desde date, p_hasta date)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (
    select b.amount, v.estado from public.bank_movement b left join public.conta_banco_revision v on v.movement_id = b.id
     where b.company_id = p_company and b.op_date between p_desde and p_hasta and b.amount <> 0 and b.status <> 'posible_repetido'
       and public.belongs_to_account(b.account_id)
  ), c as (
    select count(*) n, coalesce(sum(k.importe), 0) importe from public.conta_banco_comision k
     where k.company_id = p_company and k.estado = 'por_aprobar' and k.fecha between p_desde and p_hasta and public.belongs_to_account(k.account_id)
  )
  select jsonb_build_object(
    'cargos_sin_gasto', jsonb_build_object('n', count(*) filter (where amount < 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida')),
                                           'importe', coalesce(sum(-amount) filter (where amount < 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida')), 0)),
    'por_aprobar', jsonb_build_object('n', count(*) filter (where amount < 0 and estado = 'por_aprobar') + (select n from c),
                                      'importe', coalesce(sum(-amount) filter (where amount < 0 and estado = 'por_aprobar'), 0) + (select importe from c),
                                      'comisiones', (select n from c), 'comisiones_importe', (select importe from c)),
    'abonos_sin_ingreso', jsonb_build_object('n', count(*) filter (where amount > 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida', 'por_aprobar')),
                                             'importe', coalesce(sum(amount) filter (where amount > 0 and coalesce(estado, 'sin_casar') in ('sin_casar', 'pedida', 'por_aprobar')), 0)))
    from m
$$;
comment on function public.conta_banco_est_contador(uuid, date, date) is
  'BAN1 · M130 · Los contadores de «Revisar el banco» de un periodo: cargos sin gasto (n, importe), gastos por aprobar (los cargos por aprobar y, desde el M130, las comisiones de GoCardless por aprobar: comisiones, comisiones_importe) y abonos sin ingreso. Lo que está por aprobar NO está en el libro ni en el 130: el Modelo 130 lo lee de aquí para avisar antes de presentar.';
revoke all on function public.conta_banco_est_contador(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_est_contador(uuid, date, date) to authenticated, service_role;
