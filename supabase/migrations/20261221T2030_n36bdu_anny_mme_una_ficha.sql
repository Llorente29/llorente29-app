-- supabase/migrations/20261221T2030_n36bdu_anny_mme_una_ficha.sql
--
-- Anny · enero de 2027: un cliente con DOS fichas (Julio, 21/12, la aprobación de enero se para por él). GoCardless le cobra
-- 190,80 € al mes (180 € de base, con IVA y retención). Su cuota y su cliente de GoCardless están en la ficha con NIF y
-- facturas (la de la contabilidad); su enlace con Bitrix24 y su forma de cobro, en otra ficha sin NIF. El cobro del mes recorre
-- las fichas del CRM: encontraba la que no tiene cuota («sin cuota en Sumied») y nunca la que sí. Lo previsto del mes empareja
-- por la ficha de GoCardless y por eso decía que cuadraba.
--
-- Arreglo: «Juntar con…» (_conta_cliente_juntar, R23m), lo mismo que hace la pantalla. Queda la ficha con la contabilidad; a ella
-- pasan la forma de cobro, el enlace con Bitrix24, sus fichas y los controles de recibo; la otra se archiva (no se borra). Antes
-- se quita el control de diciembre de la ficha que queda, que está ANULADO y vacío (0 €), porque la junta no deja dos controles
-- del mismo mes. La cuota no cambia: sigue en 180 € de base, 190,80 € como GoCardless.
--
-- LA GUARDA: las dos fichas, el cliente de GoCardless, la cuota y el control anulado tal como se midieron; si no, para sin tocar.
-- Al final: la ficha que queda es cliente activo del CRM, con la forma de cobro de GoCardless y una cuota de enero que cobra
-- lo de GoCardless. Lo de antes, en conta_qf3_respaldo (el control quitado y el número de la junta), para la vuelta atrás.
-- Nada va a clientes; no toca GoCardless, recibos ni facturas.
--
-- cambia: public.conta_recibo_control, public.party, public.conta_cobro_cliente, public.conta_gestoria_cliente · prueba: supabase/staging/sql/20261221_qf3_qbo_prueba.sql
do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_queda constant uuid := '4f38c8eb-113c-4093-aacf-ca24e4a45870';
  v_seva constant uuid := 'b20ea230-274b-42b2-9b77-caf0b1b30cf8';
  v_ctrl constant uuid := 'e1c56aed-3bfb-46b9-a41b-8be76f4551d3';
  v_res jsonb; v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'mme: sin Anny (staging); no se hace nada.'; return; end if;
  if exists (select 1 from public.conta_qf3_respaldo where tabla = 'conta_cliente_union') then raise notice 'mme: ya aplicada; no se repite.'; return; end if;

  if (select count(*) from public.party where id in (v_queda, v_seva) and archived_at is null) <> 2
     or not exists (select 1 from public.conta_gc_cliente where company_id = v_anny and gc_id = 'CU01MAPESQ3HRVWCFY72FYPHKJDX' and party_id = v_queda)
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_anny and party_id = v_seva and gc_cliente_id = 'CU01MAPESQ3HRVWCFY72FYPHKJDX')
     or not exists (select 1 from public.conta_linea where id = 'bec326d0-2dcf-450b-91d3-717780f3120d' and party_id = v_queda and company_id = v_anny
                      and suscripcion_gc_id = 'SB01M08SHSGPBHPHVST5EQGM2FY5' and importe_propio = 180 and hasta is null)
     or not exists (select 1 from public.conta_recibo_control where id = v_ctrl and party_id = v_queda and company_id = v_anny and mes = '2026-12'
                      and estado = 'anulado' and coalesce(cobrado_cent, 0) = 0 and coalesce(previsto_cent, 0) = 0 and lineas = '[]'::jsonb)
  then raise exception 'mme: las fichas no están como se midieron (21/12 20:40Z); no se toca nada.'; end if;

  insert into public.conta_qf3_respaldo (tabla, clave, fila) select 'conta_recibo_control', c.id, to_jsonb(c) from public.conta_recibo_control c where c.id = v_ctrl;
  delete from public.conta_recibo_control where id = v_ctrl;

  v_res := public._conta_cliente_juntar(v_anny, v_queda, v_seva,
    'Dos fichas del mismo cliente: el cobro de enero buscaba la que no tiene cuota (Julio, 21/12)', 'Tanda QF3 · Claude', false);
  if (v_res -> 'queda' ->> 'id')::uuid is distinct from v_queda then raise exception 'mme: la junta dejó la otra ficha: %', v_res; end if;
  insert into public.conta_qf3_respaldo (tabla, clave, fila) values ('conta_cliente_union', (v_res ->> 'union')::uuid, v_res);

  select count(*) into v_n from public.conta_consulta_clientes v
   where v.cliente_id = v_queda and v.situacion = 'activo' and v.forma_de_cobro = 'gocardless' and v.cliente_en_gocardless = 'CU01MAPESQ3HRVWCFY72FYPHKJDX';
  if v_n <> 1 then raise exception 'mme: tras juntar, la ficha no queda como cliente activo con GoCardless (%).', v_n; end if;
  if public.conta_linea_al_mes('bec326d0-2dcf-450b-91d3-717780f3120d', date '2027-01-01') is distinct from 180.00 then
    raise exception 'mme: la cuota de enero ya no vale 180 € de base.'; end if;
  raise notice 'mme: %', v_res ->> 'frase';
end $$;
