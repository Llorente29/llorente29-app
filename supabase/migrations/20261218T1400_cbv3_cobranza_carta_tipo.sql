-- supabase/migrations/20261218T1400_cbv3_cobranza_carta_tipo.sql
-- cambia: public.conta_crm_cobranza_gestion · prueba: supabase/staging/sql/20261218_cbv3_cobranza_carta_prueba.sql
--
-- CBV3 · Cobranza viva, entrega 3 (1 de 2): la gestión «carta». Desde la fila de la cobranza, «Reclamar» manda el aviso
-- de impagado con el sistema de Facturación › Recibos y cobros (la edge conta-recobro-enviar, la de «Reclamar ahora», con
-- la sesión de quien pulsa; la base decide el aviso, el calendario y el correo). Si sale, el CRM apunta una gestión
-- «carta» en conta_crm_cobranza_gestion.
--
-- AÑADE una restricción (se puede pasar dos veces): con nombre propio, admite los cinco tipos (los cuatro de la 1030 y
-- «carta»). Para el análisis es «cambia» (una restricción en una tabla que existe: revisa sus filas, todas de los cuatro
-- tipos, y no cambia ninguna); por eso la cabecera. Mientras siga la de la 1030 (la que pone Postgres, conta_crm_cobranza_gestion_tipo_check), «carta» no
-- cabe: la quita la 1401, que va detrás. No cambia ninguna fila. No toca nada de la cuenta A (cobros, recobro, recibos).
-- Y AÑADE conta_crm_cobranza_ajuste_leer(cuenta), nueva y de solo lectura, para la tarjeta de los ajustes del CRM.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1400_cbv3_cobranza_carta_tipo.down.sql

set local lock_timeout = '20s';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'conta_crm_cobranza_gestion_tipo_ck' and conrelid = 'public.conta_crm_cobranza_gestion'::regclass) then
    alter table public.conta_crm_cobranza_gestion add constraint conta_crm_cobranza_gestion_tipo_ck
      check (tipo in ('promesa', 'justificante', 'confirmado', 'llamada', 'carta'));
  end if;
end $$;

-- CBV3 · La tarjeta «Cobranza de fin de mes» de los ajustes del CRM: lo que hay y si quien mira puede cambiarlo (el mismo
-- criterio que conta_crm_cobranza_ajuste_guardar y conta_crm_cobranza_generar: _conta_crm_admin_de). SOLO LEE. Nueva.
create or replace function public.conta_crm_cobranza_ajuste_leer(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.conta_crm_cobranza_ajuste;
begin
  if not (p_cuenta = any (public.current_user_account_ids()::uuid[])) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  select * into a from public.conta_crm_cobranza_ajuste where account_id = p_cuenta;
  return jsonb_build_object('encendida', coalesce(a.encendida, false), 'dias_vence', coalesce(a.dias_vence, 10),
    'cambiado_at', a.cambiado_at, 'puede_cambiar', public._conta_crm_admin_de(p_cuenta));
end $$;
revoke all on function public.conta_crm_cobranza_ajuste_leer(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_ajuste_leer(uuid) to authenticated, service_role;
