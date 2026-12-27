-- QBO · noviembre de 2026: catorce recibos repetidos (27/12). Decidido por Julio el 27/12 (tarjeta «Sí, quitar los repetidos»).
--
-- Las cuotas de catorce clientes pasaron a otra ficha y el recibo de noviembre de la ficha de antes se quedó: 35 cuotas salían dos veces y
-- noviembre decía 2.190,10 € de más. Aquí se ANULA el recibo sobrante de cada pareja (A19b: anulado = cero, con su motivo y su línea de
-- historia). No se borra nada y no se toca ningún cobro, factura, cuota ni el recibo que se queda. Sin nombres: el repositorio es público (T11).
--
-- LA GUARDA: los catorce tienen que seguir siendo de QBO y de noviembre, sin anular; cada cuota suya (mismo cobro y mismo importe) tiene que
-- estar en otro recibo de noviembre que se queda; y ninguno puede tener aviso, enlace, plan, parada ni suspensión. Si no, para sin cambiar nada.
--
-- cambia: public.conta_recibo_control · prueba: supabase/staging/sql/20261227_1qnhb9_recibos_repetidos_prueba.sql
create table if not exists public.conta_recnov_respaldo (id uuid primary key, fila jsonb not null, guardado_at timestamptz not null default now());
alter table public.conta_recnov_respaldo enable row level security;
revoke all on table public.conta_recnov_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_ids constant uuid[] := array['a9d099b9-9428-450d-a370-a09ea1a7b4f9','b1f74d62-1282-4faf-9435-e78120510c04','d7a572f1-a6b9-49a3-b27c-94eed26177bb','66433d74-6408-4a45-a655-43e26e36c62c','8332ecc2-671a-4d92-9d55-37d3d3be3639','2ff25933-7606-4225-af2b-cbb269ba814c','1bcba5f0-6475-437f-bb8f-b8567f7ae985','4702e259-8dc3-4702-b7f4-9fffbe60fd4b','b2a80baf-b8ca-416c-86b0-5969ff0f8ca7','65ed4633-1e87-4ce8-9100-5941816ca732','660cdfb7-4202-41e8-9252-97463bcf649d','5860d4ca-7225-4849-8fa9-d48fe49d8114','530780e1-fd09-4c56-9b12-83a33cb0ee03','cf13fc01-ab99-4ba7-849a-7e3ca5967226']::uuid[];
  v_motivo constant text := 'Recibo repetido: sus cuotas están en el recibo de la otra ficha.';
  v_r public.conta_recibo_control%rowtype;
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'recnov: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_recnov_respaldo) then raise notice 'recnov: ya aplicada; no se repite.'; return; end if;

  perform 1 from public.conta_recibo_control where company_id = v_qbo and mes = '2026-11' for update;
  select count(*) into v_n from public.conta_recibo_control where id = any(v_ids) and company_id = v_qbo and mes = '2026-11' and estado <> 'anulado';
  if v_n <> 14 then raise exception 'recnov: solo % de los 14 recibos están como se midieron; no se cambia nada.', v_n; end if;

  select count(*) into v_n
    from public.conta_recibo_control r cross join lateral jsonb_array_elements(r.lineas) x
   where r.id = any(v_ids)
     and not exists (select 1 from public.conta_recibo_control q cross join lateral jsonb_array_elements(q.lineas) y
                      where q.company_id = v_qbo and q.mes = '2026-11' and q.estado <> 'anulado' and q.id <> all(v_ids)
                        and y ->> 'id' = x ->> 'id' and y ->> 'cent' = x ->> 'cent'
                        -- lo que aquí sigue «en curso» puede constar ya cobrado en el que se queda
                        and (y ->> 'clase' = x ->> 'clase' or x ->> 'clase' = 'mandado'));
  if v_n <> 0 then raise exception 'recnov: % cuotas de los sobrantes no están en otro recibo; no se cambia nada.', v_n; end if;

  select (select count(*) from public.conta_recobro_aviso where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recobro_parada where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recobro_plan where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recobro_suspension where recibo_id = any(v_ids))
       + (select count(*) from public.conta_enlace_pago where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recobro_prueba where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recobro_semaforo_motivo where recibo_id = any(v_ids))
       + (select count(*) from public.conta_portal_incidencia where recibo_id = any(v_ids))
       + (select count(*) from public.conta_portal_operacion where recibo_id = any(v_ids))
       + (select count(*) from public.conta_recibo_pago_portal where recibo_id = any(v_ids))
       + (select count(*) from public.conta_cliente_suspension s
           where s.levantada_at is null and s.company_id = v_qbo
             and s.party_id in (select party_id from public.conta_recibo_control where id = any(v_ids)))
    into v_n;
  if v_n <> 0 then raise exception 'recnov: esos recibos o sus clientes tienen % avisos, planes o suspensiones; no se cambia nada.', v_n; end if;

  insert into public.conta_recnov_respaldo (id, fila) select r.id, to_jsonb(r) from public.conta_recibo_control r where r.id = any(v_ids);

  for v_r in select * from public.conta_recibo_control where id = any(v_ids) loop
    update public.conta_recibo_control
       set estado = 'anulado', igualado_at = now(), cambiado_at = now(), previsto_cent = 0, mandado_cent = 0, cobrado_cent = 0,
           devuelto_cent = 0, arrastrado_cent = 0, recargo_cent = 0, sin_cargo = false, devuelto_el = null, motivo_devuelto = null,
           cobrado_el = null, lineas = '[]'::jsonb, anulado_motivo = v_motivo
     where id = v_r.id;
    insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
      values (v_r.account_id, v_r.company_id, v_r.id, v_r.estado, 'anulado', v_motivo || public._conta_recibo_lo_que_tenia(v_r), null);
  end loop;

  -- El cerrojo: después, ninguna cuota de noviembre queda en dos recibos.
  select count(*) into v_n from (
    select x ->> 'id' from public.conta_recibo_control r cross join lateral jsonb_array_elements(r.lineas) x
     where r.company_id = v_qbo and r.mes = '2026-11' and r.estado <> 'anulado'
     group by 1 having count(distinct r.id) > 1) d;
  if v_n <> 0 then raise exception 'recnov: quedarían % cuotas en dos recibos; no se cambia nada.', v_n; end if;
end $$;
