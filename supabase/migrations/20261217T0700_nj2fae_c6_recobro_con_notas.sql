-- supabase/migrations/20261217T0700_nj2fae_c6_recobro_con_notas.sql
--
-- cambia: public._conta_recibo_devuelto_opciones · prueba: supabase/staging/sql/20261217_nj2fae_c6_recobro_prueba.sql
-- cambia: public.conta_gc_cobro_factura · prueba: supabase/staging/sql/20261217_nj2fae_c6_recobro_prueba.sql
--
-- C6 · Plan «Enero de Anny desde Sumied» (Julio, 16/12): el recobro de una nota de cargo devuelta. Decidido por Julio el
-- 16/12 9:47: cada mes su nota y su factura; cargo a cargo (nunca un cargo que junte dos meses); el reintento del
-- devuelto, otro día; el aviso enseña el total y cada pago va a la nota más antigua; aplazamiento solo caso a caso.
-- El recobro de siempre (conta_recibo_control, conta_impagados, avisos y carta) ya ve los cargos de las notas: son
-- cargos de GoCardless como los demás. Aquí, lo que le faltaba a la nota:
--
--   1. CAMBIA _conta_recibo_devuelto_opciones (misma firma, con respaldo): «Volver a pasar» un cargo devuelto también
--      con la cuenta REAL, pero solo si es de una nota de cargo (lo demás, como estaba: solo el sandbox). Los cerrojos del
--      cobro real los pone el servidor (conta-cobro: los tres de C3 y la confirmación de la persona). No se vuelve a pasar
--      ni se manda el enlace si la cuota ya está pagada por otra vía (_conta_cuota_devuelta_pagada: transferencia casada,
--      «pagado por otra vía» o un cargo nuevo). Devuelve además el número de la nota, el día del cargo devuelto y los
--      días que ya tienen otro cargo vivo del mismo mandato (para elegir OTRO día: nunca dos cargos el mismo día).
--   2. CAMBIA conta_gc_cobro_factura: un disparador que, cuando «Facturar el mes» factura un cobro del banco
--      («mov:<movimiento>») que paga el cargo devuelto de una nota (casado por K14 o «pagado por otra vía» con ese
--      movimiento), ata la nota a esa factura (estado «facturado» y su evento). La factura la sigue haciendo «Facturar el
--      mes», como hoy (R23x: lo devuelto se factura en el mes en que se paga); la nota no hace otra.
--
-- Nada en el camino del pedido. No cambia ninguna fila que exista al aplicarse. La función de antes se guarda tal cual
-- (_respaldar_funcion) y la vuelta atrás la restaura byte a byte.
-- Vuelta atrás: supabase/vuelta-atras/20261217T0700_nj2fae_c6_recobro_con_notas.down.sql

-- ── 1. Lo que se puede hacer con un cargo devuelto ─────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261217T0700_nj2fae_c6_recobro_con_notas');

create or replace function public._conta_recibo_devuelto_opciones(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_cliente text; v_pagado boolean; v_veces int; v_personas jsonb;
  v_enlace text; v_pasar text;
  -- C6 · Pagada por otra vía (la vara del recobro), el cargo devuelto y los días con otro cargo vivo del mandato.
  v_otra_el date; v_otra_por text; v_otra_via text; v_cargo_el date; v_mandato text; v_ocupados jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  if v_r.id is null then return null; end if;
  select name into v_cliente from public.party where id = v_r.party_id;
  v_pagado := public._conta_portal_devuelto_pagado(v_r.id);
  -- Las veces que se ha vuelto a pasar: desde la gestoría y desde el portal del cliente.
  select (select count(*) from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'pasado_de_nuevo')
       + (select count(*) from public.conta_portal_operacion where recibo_id = v_r.id and tipo = 'reintentar' and estado = 'hecha') into v_veces;
  select coalesce(jsonb_agg(jsonb_build_object('acceso_id', a.id, 'para', lower(a.correo), 'nombre', a.nombre) order by a.nombre, a.correo), '[]'::jsonb) into v_personas
    from public.conta_portal_acceso a
   where a.account_id = v_r.account_id and a.party_id = v_r.party_id and a.revocado_at is null and a.permiso = 'todo';
  if v_r.gc_cobro_id is not null then
    select x.el, x.por, x.via into v_otra_el, v_otra_por, v_otra_via from public._conta_cuota_devuelta_pagada(v_r.company_id, v_r.gc_cobro_id) x;
    select g.fecha, g.mandato_gc_id into v_cargo_el, v_mandato from public.conta_gc_cobro g where g.company_id = v_r.company_id and g.gc_id = v_r.gc_cobro_id;
  end if;
  select coalesce(jsonb_agg(distinct g.fecha order by g.fecha), '[]'::jsonb) into v_ocupados
    from public.conta_gc_cobro g
   where v_mandato is not null and g.company_id = v_r.company_id and g.mandato_gc_id = v_mandato
     and g.gc_id is distinct from v_r.gc_cobro_id and g.fecha >= v_hoy
     and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted');

  v_enlace := case
    when v_r.estado not in ('devuelto', 'retrocedido') then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || ').'
    when jsonb_array_length(v_personas) = 0 then 'Nadie de este cliente puede pagar en su espacio: invítalo primero.'
  end;
  v_pasar := case
    when v_r.estado = 'retrocedido' then 'Lo reclamó el cliente a su banco: no se vuelve a pasar. Mándale el enlace para pagar.'
    when v_r.estado <> 'devuelto' then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || '). No se vuelve a pasar.'
    when v_r.gc_estado is distinct from 'failed' or v_r.gc_cobro_id is null then 'Solo se vuelve a pasar un recibo que devolvió el banco.'
    when v_r.asiento_cobro is not null then 'Ya estaba contabilizado como cobrado: mándale el enlace para pagar.'
    -- C6 · Con la cuenta real, solo el cargo de una nota de cargo (lo demás, como estaba).
    when v_r.entorno is distinct from 'pruebas' and v_r.numero is null then 'Con la cuenta real de GoCardless solo se vuelve a pasar el cargo de una nota de cargo.'
    when v_veces >= 3 then 'Ya se ha pasado de nuevo tres veces: GoCardless no deja más. Mándale el enlace para pagar.'
  end;
  return jsonb_build_object(
    'recibo_id', v_r.id, 'empresa_id', v_r.company_id, 'cliente_id', v_r.party_id, 'cliente', v_cliente, 'mes', v_r.mes,
    'importe_cent', coalesce(v_r.cobrar_cent, v_r.total_cent), 'estado', v_r.estado, 'gc_estado', v_r.gc_estado,
    'gc_cobro_id', v_r.gc_cobro_id, 'entorno', v_r.entorno, 'pagado_en_el_portal', v_pagado, 'veces_pasado', v_veces,
    'personas', v_personas,
    'nota', v_r.numero, 'motivo', v_r.motivo_devolucion, 'cargado_el', v_cargo_el, 'ocupados', v_ocupados,
    'pagado_otra_via', case when v_otra_el is not null then jsonb_build_object('el', v_otra_el, 'por', v_otra_por, 'via', v_otra_via) end,
    'enlace', jsonb_build_object('puede', v_enlace is null, 'porque', v_enlace),
    'pasar', jsonb_build_object('puede', v_pasar is null, 'porque', v_pasar));
end $$;
revoke all on function public._conta_recibo_devuelto_opciones(uuid) from public, anon, authenticated;
grant execute on function public._conta_recibo_devuelto_opciones(uuid) to service_role;

-- ── 2. La nota devuelta que «Facturar el mes» factura al pagarse por el banco ─────────────────────────────────────────
-- Cuando «Facturar el mes» factura un cobro del banco que paga el cargo devuelto de una nota de cargo (K14 o «pagado por
-- otra vía» con ese movimiento), la nota queda atada a esa factura. Nunca dos facturas de una nota.
create or replace function public._conta_c6_nota_facturada_aparte()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_mov uuid; v_x record; v_numero text;
begin
  -- Solo los cobros del banco: «mov:<movimiento>» o «mov:<movimiento>:lN» (una línea de un cobro repartido).
  if new.gc_id !~ '^mov:[0-9a-f-]{36}(:|$)' then return new; end if;
  v_mov := substr(new.gc_id, 5, 36)::uuid;
  select number_text into v_numero from public.customer_invoice where id = new.invoice_id;
  for v_x in
    select r.id, r.numero
      from public.conta_recibo r
     where r.company_id = new.company_id and r.numero is not null and r.invoice_id is null
       and r.estado in ('devuelto', 'retrocedido')
       and r.gc_cobro_id in (select b.gc_id from public.conta_banco_cobro_recibo b where b.company_id = new.company_id and b.movement_id = v_mov
                             union
                             select o.gc_id from public.conta_gc_cobro_otra_via o where o.company_id = new.company_id and o.movement_id = v_mov)
     for update of r
  loop
    update public.conta_recibo set invoice_id = new.invoice_id, estado = 'facturado', updated_at = now() where id = v_x.id;
    perform public._conta_cobro_evento(v_x.id, 'facturado',
      format('Pagada por transferencia y facturada en «Facturar el mes»: %s. La nota no hace otra factura.', coalesce(v_numero, 'sin número')),
      jsonb_build_object('factura', new.invoice_id, 'numero', v_numero, 'cobro', new.gc_id, 'nota', v_x.numero), null);
  end loop;
  return new;
end $$;
revoke all on function public._conta_c6_nota_facturada_aparte() from public, anon, authenticated;
drop trigger if exists trg_conta_gc_cobro_factura_c6_nota on public.conta_gc_cobro_factura;
create trigger trg_conta_gc_cobro_factura_c6_nota
  after insert on public.conta_gc_cobro_factura
  for each row execute function public._conta_c6_nota_facturada_aparte();
