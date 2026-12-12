-- supabase/migrations/20261216T0100_bancos_quitar_validar_de_la_base.sql
--
-- BANCOS SIN «POR VALIDAR», TAMBIÉN EN LA BASE (Julio, 08/12).
--
-- Desde el R08 (#747, 20/11) conciliar deja el asiento VALIDADO en la misma transacción, y el #1043 quitó del front la
-- bandeja «Por validar» de Bancos. En la base quedaban dos restos de esa bandeja en conta_pendientes (la 0490):
--   · la clave bancos_validar (movimientos casados con un asiento propuesto), que ya no lee nadie;
--   · el contador asientos_por_validar apartaba los propuestos del banco («se deciden en Bancos»), cuando Bancos ya no
--     valida nada: si quedara alguno, solo se decide en Asientos, y el front (lib/diario.ts, SE_DECIDE_EN sin bank)
--     ya lo cuenta allí. Con la base apartándolo, el número del menú y la lista de Asientos no dirían lo mismo.
-- Medido en producción el 08/12 (solo lectura): 0 asientos source_type 'bank' en propuesto o borrador; el cuerpo de
-- conta_pendientes es el de la 0490 (md5 a07ed82094799aecdcbf8a888d1de728). Hoy ningún número cambia.
--
-- cambia: public.conta_pendientes · prueba: supabase/staging/sql/20261216_bancos_quitar_validar_de_la_base_prueba.sql
--   La MISMA firma y los mismos permisos (create or replace los conserva). Devuelve siete claves (sin bancos_validar);
--   lo demás, igual que en la 0490. Respaldo antes (_respaldar_funcion), para la vuelta atrás byte a byte. Solo lee:
--   no escribe ninguna fila y no está en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T0100_bancos_quitar_validar_de_la_base.down.sql

select public._respaldar_funcion('public.conta_pendientes(uuid)', '20261216T0100_bancos_quitar_validar_de_la_base');

create or replace function public.conta_pendientes(p_company uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_acc uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_mirar jsonb;
  v_docs jsonb;
  v_para int; v_por int; v_asientos int; v_confirmar int; v_aclarar int;
begin
  select c.account_id into v_acc from public.company c where c.id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then
    raise exception 'Esa empresa no es tuya.' using errcode = '42501';
  end if;

  -- Compras: las filas crudas de «Qué tienes que mirar» (las agrupa el cliente).
  begin
    v_mirar := public.compras_mirar(v_acc);
  exception when others then v_mirar := null;
  end;

  -- Facturas recibidas: la misma llamada que su pantalla, los 12 meses de ventanaParaRevisar.
  begin
    v_docs := public.conta_documentos_recibidos(p_company,
                (date_trunc('month', v_hoy) - interval '11 months')::date,
                (date_trunc('month', v_hoy) + interval '1 month' - interval '1 day')::date);
    select count(*) filter (where f->>'estado' = 'para_mirar'), count(*) filter (where f->>'estado' = 'por_aclarar')
      into v_para, v_por
      from jsonb_array_elements(v_docs->'filas') f
     where f->>'tipo' = 'factura';
  exception when others then v_para := null; v_por := null;
  end;

  -- Asientos: lo de «Para revisar», menos lo que se decide en su sitio (la recibida, en Facturas recibidas) y lo que
  -- espera. Un propuesto del banco ya no se aparta: Bancos no valida nada desde el R08 (#747); si quedara alguno, se
  -- decide en Asientos y aquí cuenta.
  begin
    with esperan as materialized (
      select distinct w.entry_id from public.conta_esperan(p_company, date '1900-01-01', date '2999-12-31') w
    )
    select count(*) into v_asientos
      from public.journal_entry e
     where e.account_id = v_acc and e.company_id = p_company
       and e.status in ('propuesto', 'borrador')
       and not (e.status = 'propuesto' and e.source_type = 'supplier_invoice')
       and not exists (select 1 from esperan w where w.entry_id = e.id);
  exception when others then v_asientos := null;
  end;

  -- Bancos: las bandejas de Movimientos (Para confirmar y Por aclarar; «Por validar» ya no existe).
  begin
    select count(*) filter (where m.status = 'propuesto'),
           count(*) filter (where m.status in ('por_aclarar', 'pendiente', 'posible_repetido'))
      into v_confirmar, v_aclarar
      from public.bank_movement m
     where m.account_id = v_acc and m.company_id = p_company;
  exception when others then v_confirmar := null; v_aclarar := null;
  end;

  return jsonb_build_object(
    'compras_decidir', null,
    'compras_filas', v_mirar,
    'facturas_para_mirar', v_para,
    'facturas_por_aclarar', v_por,
    'asientos_por_validar', v_asientos,
    'bancos_confirmar', v_confirmar,
    'bancos_aclarar', v_aclarar);
end $$;

comment on function public.conta_pendientes(uuid) is
  'S02 · PR 3 (0490), sin «Por validar» de Bancos (20261216T0100). Solo lee. Lo que espera una acción de una persona en una empresa, contado una vez con la vara de su pantalla: compras_filas (compras_mirar crudo; compras_decidir lo agrupa el cliente con agruparAMirar, por eso va null), facturas_para_mirar y facturas_por_aclarar (conta_documentos_recibidos, 12 meses), asientos_por_validar (propuesto|borrador menos lo propuesto de una recibida, que se decide en Facturas recibidas, y lo que espera), bancos_confirmar y bancos_aclarar. Null = no se ha podido contar.';
