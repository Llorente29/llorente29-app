-- supabase/vuelta-atras/20261213T1940_ban2_comision_en_factura.down.sql
--
-- Vuelta atrás de la 20261213T1940 (BAN2 · 2): fuera las funciones de la factura de GoCardless; las comisiones que iban en
-- la factura vuelven a «Por aprobar» (no estaban en el libro); el CHECK de estado y conta_banco_est_deshacer_remesas como
-- los dejó la 1835.
drop function if exists public.conta_banco_est_comisiones_a_factura(uuid, uuid[]);
drop function if exists public.conta_banco_est_comisiones_factura(uuid, date, date);
drop function if exists public.conta_banco_est_facturas_gc(uuid, date, date);
drop function if exists public._conta_banco_est_factura_gc(uuid, date);
alter table public.conta_banco_comision drop constraint if exists conta_banco_comision_factura;
update public.conta_banco_comision set estado = 'por_aprobar' where estado = 'en_factura';
alter table public.conta_banco_comision drop constraint if exists conta_banco_comision_estado_check;
alter table public.conta_banco_comision add constraint conta_banco_comision_estado_check check (estado in ('por_aprobar', 'aprobado', 'apartado'));
alter table public.conta_banco_comision drop column if exists antes;
alter table public.conta_banco_comision drop column if exists factura_id;
create or replace function public.conta_banco_est_deshacer_remesas(p_company uuid, p_lote uuid default null, p_movimientos uuid[] default null, p_comisiones uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  c public.conta_banco_comision;
  r jsonb;
  v_remesas uuid[];
  n_com int := 0;
  n_quitadas int := 0;
  n_mov int := 0;
  v_partes text[] := '{}';
begin
  if p_lote is null and coalesce(cardinality(p_movimientos), 0) = 0 and coalesce(cardinality(p_comisiones), 0) = 0 then
    raise exception 'No hay nada que deshacer.' using errcode = '22023';
  end if;
  -- Las remesas casadas que se deshacen: su comisión se va con ellas.
  select coalesce(array_agg(movement_id), '{}') into v_remesas from public.conta_banco_revision
   where company_id = p_company and account_id = v_account and gc_payout_id is not null and estado = 'casado'
     and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')));
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and movement_id = any(v_remesas) for update loop
    -- Primero la comisión y después su gasto (la clave ajena pondría otro_id a nulo en una aprobada).
    delete from public.conta_banco_comision where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_quitadas := n_quitadas + 1;
  end loop;
  -- Las comisiones decididas de ese lote o sueltas: vuelven a «Por aprobar».
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and estado <> 'por_aprobar'
            and ((p_lote is not null and lote = p_lote) or id = any(coalesce(p_comisiones, '{}'))) for update loop
    update public.conta_banco_comision set estado = 'por_aprobar', otro_id = null, lote = null, quien = null, quien_nombre = null, decidida_en = null where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_com := n_com + 1;
  end loop;
  -- Lo de BAN1 (y el casado de las remesas), por su función.
  if exists (select 1 from public.conta_banco_revision where company_id = p_company and account_id = v_account and estado <> 'sin_casar'
               and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')))) then
    r := public.conta_banco_est_deshacer(p_company, p_lote, p_movimientos);
    n_mov := coalesce((r ->> 'deshechos')::int, 0);
  end if;
  update public.conta_banco_revision set gc_payout_id = null where company_id = p_company and movement_id = any(v_remesas) and estado = 'sin_casar';
  if n_mov + n_com + n_quitadas = 0 then raise exception 'No hay nada que deshacer: ya estaba deshecho.' using errcode = 'P0002'; end if;
  if n_mov > 0 then v_partes := v_partes || format('%s %s como estaba%s', n_mov, case when n_mov = 1 then 'movimiento vuelve' else 'movimientos vuelven' end, case when n_mov = 1 then '' else 'n' end); end if;
  if n_quitadas > 0 then v_partes := v_partes || format('%s %s de esas remesas fuera', n_quitadas, case when n_quitadas = 1 then 'comisión' else 'comisiones' end); end if;
  if n_com > 0 then v_partes := v_partes || format('%s %s de GoCardless otra vez por aprobar', n_com, case when n_com = 1 then 'comisión' else 'comisiones' end); end if;
  return jsonb_build_object('deshechos', n_mov, 'comisiones', n_com + n_quitadas,
    'texto', format('Deshecho: %s; lo que había entrado en el libro ya no está.', array_to_string(v_partes, '; ')));
end $$;
comment on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) is
  'BAN2 · Deshacer de «Revisar el banco» (estimación) con las remesas y las comisiones de GoCardless: las comisiones decididas vuelven a «Por aprobar» (fuera del libro su gasto); el casado de una remesa se lleva su comisión; lo demás por conta_banco_est_deshacer. Devuelve la frase.';
revoke all on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) to authenticated, service_role;
