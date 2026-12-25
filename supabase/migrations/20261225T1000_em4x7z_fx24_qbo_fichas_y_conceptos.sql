-- supabase/migrations/20261225T1000_em4x7z_fx24_qbo_fichas_y_conceptos.sql
--
-- FX24 · QBO: tres arreglos para poder facturar cobros de enero de 2027 (Julio, 25/12). No cambia ningún importe.
--   1. El cliente A tiene dos fichas y es la misma persona: se juntan (_conta_cliente_juntar, lo mismo que «Juntar con…») en la que tiene N.I.F.,
--      facturas y código de Cegid. La junta no pasa sus carteras, sus responsables ni su día de cargo: se pasan aquí.
--   2. El cliente B está en la ficha de una persona y se factura a su sociedad: pasan a la de la sociedad la cuota, su precio, la anotación de la
--      importación, el mandato y los dos controles de recibo. La ficha de la persona sigue igual, sin cobro propio.
--   3. El concepto de Cegid de dos suscripciones que no lo tenían elegido.
-- En 1 y 2 el cliente de GoCardless queda atado POR PERSONA (conta_gc_enlace): la lectura de cada noche respeta eso y ya no lo ata por el correo.
-- No toca GoCardless ni Cegid, ni recibos, ni facturas; nada va a clientes.
--
-- El repositorio es público: aquí no hay nombres ni identificadores de clientes. Cada fila se busca por el md5 de su id.
--
-- LA GUARDA: cada fila, tal como se midió el 25/12; si alguna no está así, para sin cambiar nada. Al final comprueba que enero y diciembre suman lo
-- mismo que antes en toda la empresa, que A y B cobran en enero lo de GoCardless y que a sus fichas no les falta ningún dato para la factura.
-- Lo de antes, en conta_fx24_respaldo. Vuelta atrás: supabase/vuelta-atras/20261225T1000_em4x7z_fx24_qbo_fichas_y_conceptos.down.sql
--
-- cambia: public.conta_linea, public.conta_tarifa, public.conta_gc_importacion, public.conta_mandato, public.conta_recibo_control · prueba: supabase/staging/sql/20261225_em4x7z_fx24_qbo_prueba.sql
-- cambia: public.conta_gc_cliente, public.conta_gc_enlace, public.conta_cobro_cliente · prueba: supabase/staging/sql/20261225_em4x7z_fx24_qbo_prueba.sql
-- cambia: public.conta_crm_cartera_cliente, public.conta_crm_cliente_responsable, public.conta_cobro_dia_cargo · prueba: supabase/staging/sql/20261225_em4x7z_fx24_qbo_prueba.sql
create table if not exists public.conta_fx24_respaldo (
  momento text not null check (momento in ('antes', 'tras_junta', 'nueva', 'junta')), tabla text not null, clave text not null, fila jsonb not null,
  guardado_at timestamptz not null default now(), primary key (momento, tabla, clave));
alter table public.conta_fx24_respaldo enable row level security;
revoke all on table public.conta_fx24_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (25/12, FX24)';
  v_cuenta uuid; v_n int; v_res jsonb; v_estado text; v_t text; v_dic numeric; v_ene numeric; r record;
  a_va uuid; a_queda uuid; a_gc text; a_linea uuid; a_enero constant numeric := 84.70;
  b_persona uuid; b_sociedad uuid; b_gc text; b_linea uuid; b_enero constant numeric := 242.00;
begin
  select account_id into v_cuenta from public.company where id = v_qbo;
  if v_cuenta is null then raise notice 'fx24: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_fx24_respaldo) then raise notice 'fx24: ya aplicada; no se repite.'; return; end if;
  perform set_config('conta.cuota_tanda', 'FX24 · cuotas a su ficha (Julio 25/12)', true);
  perform set_config('conta_crm.sin_avisos', '1', true);

  select id into a_va from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '58354e71249ee78113c1d246130e65b6';
  select id into a_queda from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '32c735bac0c7d53a0c956bbf65e9077a';
  select id into b_persona from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '0b70e15856b731ed93e19ff352967ce8';
  select id into b_sociedad from public.party where account_id = v_cuenta and archived_at is null and md5(id::text) = '401866a6304acb0e9b7b343c746ae3eb';
  if a_va is null or a_queda is null or b_persona is null or b_sociedad is null then raise exception 'fx24: falta alguna de las cuatro fichas; no se cambia nada.'; end if;

  -- Cada cliente, tal como se midió: su cliente de GoCardless, su única suscripción activa, y su única cuota, precio, anotación y mandato.
  select g.gc_id, l.id into a_gc, a_linea
    from public.conta_gc_cliente g
    join public.conta_gc_enlace e on e.company_id = v_qbo and e.gc_cliente_id = g.gc_id and e.party_id = a_va and e.por = 'correo' and e.estado = 'atado'
    join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id = a_va and k.gc_cliente_id = g.gc_id and k.codigo_cliente is null
    join public.conta_gc_suscripcion s on s.company_id = v_qbo and s.gc_cliente_id = g.gc_id and s.estado = 'active' and s.importe = a_enero and s.proximo_cobro_fecha = date '2027-01-04'
    join public.conta_linea l on l.company_id = v_qbo and l.party_id = a_va and l.suscripcion_gc_id = s.gc_id and l.importe_propio = a_enero and l.hasta is null and l.baja_el is null
    join public.conta_gc_importacion i on i.company_id = v_qbo and i.suscripcion_gc_id = s.gc_id and i.party_id = a_va and i.linea_id = l.id
   where g.company_id = v_qbo and g.party_id = a_va and md5(g.gc_id) = '5789178b2fca147683c2b34dd272941d' and md5(l.id::text) = '82c592a71125bcb9cfc4b41471795d4a';
  select g.gc_id, l.id into b_gc, b_linea
    from public.conta_gc_cliente g
    join public.conta_gc_enlace e on e.company_id = v_qbo and e.gc_cliente_id = g.gc_id and e.party_id = b_persona and e.por = 'correo' and e.estado = 'atado'
    join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id = b_persona and k.gc_cliente_id = g.gc_id and k.codigo_cliente is null
    join public.conta_cobro_cliente o on o.company_id = v_qbo and o.party_id = b_sociedad and o.gc_cliente_id = g.gc_id and o.codigo_cliente is not null and o.forma_cobro = 'gocardless'
    join public.conta_gc_suscripcion s on s.company_id = v_qbo and s.gc_cliente_id = g.gc_id and s.estado = 'active' and s.importe = b_enero and s.proximo_cobro_fecha = date '2027-01-04'
    join public.conta_linea l on l.company_id = v_qbo and l.party_id = b_persona and l.suscripcion_gc_id = s.gc_id and l.importe_propio is null and l.hasta is null and l.baja_el is null
    join public.conta_tarifa t on t.company_id = v_qbo and t.party_id = b_persona and t.servicio_id = l.servicio_id and t.importe = b_enero and t.hasta is null
    join public.conta_gc_importacion i on i.company_id = v_qbo and i.suscripcion_gc_id = s.gc_id and i.party_id = b_persona and i.linea_id = l.id
   where g.company_id = v_qbo and g.party_id = b_persona and md5(g.gc_id) = 'fa6a9e908c017a6048971890c456c78e' and md5(l.id::text) = '592141805ab27968e9769f434a4f092c';
  if a_gc is null or b_gc is null then raise exception 'fx24: el cobro de GoCardless o la cuota de A o de B no están como se midieron; no se cambia nada.'; end if;
  for r in select x.ficha, x.lineas, x.tarifas, x.importaciones, x.mandatos, x.controles, x.gc
             from (select p ficha, (select count(*) from public.conta_linea where party_id = p) lineas, (select count(*) from public.conta_tarifa where party_id = p) tarifas,
                          (select count(*) from public.conta_gc_importacion where party_id = p) importaciones, (select count(*) from public.conta_mandato where party_id = p) mandatos,
                          (select count(*) from public.conta_recibo_control where party_id = p) controles, (select count(*) from public.conta_gc_cliente where party_id = p) gc
                     from unnest(array[a_va, a_queda, b_persona, b_sociedad]) p) x loop
    if (r.ficha = a_va and (r.lineas, r.tarifas, r.importaciones, r.mandatos, r.controles, r.gc) is distinct from (1, 1, 1, 1, 1, 1))
       or (r.ficha = b_persona and (r.lineas, r.tarifas, r.importaciones, r.mandatos, r.controles, r.gc) is distinct from (1, 1, 1, 1, 2, 1))
       or (r.ficha in (a_queda, b_sociedad) and (r.lineas, r.tarifas, r.importaciones, r.mandatos, r.controles, r.gc) is distinct from (0, 0, 0, 0, 0, 0)) then
      raise exception 'fx24: las cuotas, precios, mandatos o controles de las fichas no están como se midieron; no se cambia nada.';
    end if;
  end loop;
  if exists (select 1 from public.conta_crm_cartera_cliente where party_id = a_queda) or exists (select 1 from public.conta_crm_cliente_responsable where party_id = a_queda)
     or exists (select 1 from public.conta_cobro_dia_cargo where party_id = a_queda)
     or (select count(*) from public.conta_cobro_cliente where company_id = v_qbo and party_id = a_queda and codigo_cliente is not null and gc_cliente_id is null) <> 1 then
    raise exception 'fx24: la ficha de A que queda no está como se midió; no se cambia nada.';
  end if;

  -- Lo que ni la junta ni esta tanda pasan de ficha (medido: nada). Si apareciera algo, se quedaría atrás.
  foreach v_t in array array['conta_deuda_anterior', 'conta_recargo_perdonado', 'conta_cargo_extra', 'conta_cobro_fuera_mes', 'conta_cobro_paga_por', 'conta_precio', 'conta_cliente_paquete', 'conta_solicitud'] loop
    execute format('select count(*) from public.%I where party_id in ($1, $2)', v_t) into v_n using a_va, b_persona;
    if v_n > 0 then raise exception 'fx24: las fichas de origen tienen % filas en % que no se pasarían; no se cambia nada.', v_n, v_t; end if;
  end loop;

  select sum(public.conta_linea_al_mes(id, date '2026-12-01')), sum(public.conta_linea_al_mes(id, date '2027-01-01')) into v_dic, v_ene from public.conta_linea where company_id = v_qbo;

  -- Lo de antes de lo que se escribe aquí (la junta guarda lo suyo en conta_cliente_union).
  insert into public.conta_fx24_respaldo (momento, tabla, clave, fila)
    select 'antes', 'conta_linea', x.id::text, to_jsonb(x) from public.conta_linea x where x.party_id = b_persona
    union all select 'antes', 'conta_tarifa', x.id::text, to_jsonb(x) from public.conta_tarifa x where x.party_id = b_persona
    union all select 'antes', 'conta_gc_importacion', x.suscripcion_gc_id, to_jsonb(x) from public.conta_gc_importacion x where x.party_id = b_persona
    union all select 'antes', 'conta_mandato', x.id::text, to_jsonb(x) from public.conta_mandato x where x.party_id = b_persona
    union all select 'antes', 'conta_recibo_control', x.id::text, to_jsonb(x) from public.conta_recibo_control x where x.party_id = b_persona
    union all select 'antes', 'conta_gc_cliente', x.gc_id, to_jsonb(x) from public.conta_gc_cliente x where x.company_id = v_qbo and x.gc_id = b_gc
    union all select 'antes', 'conta_gc_enlace', x.gc_cliente_id, to_jsonb(x) from public.conta_gc_enlace x where x.company_id = v_qbo and x.gc_cliente_id = b_gc
    union all select 'antes', 'conta_cobro_cliente', x.party_id::text, to_jsonb(x) from public.conta_cobro_cliente x where x.company_id = v_qbo and x.party_id in (b_persona, b_sociedad)
    union all select 'antes', 'conta_crm_cartera_cliente', x.area, to_jsonb(x) from public.conta_crm_cartera_cliente x where x.party_id = a_va
    union all select 'antes', 'conta_crm_cliente_responsable', x.id::text, to_jsonb(x) from public.conta_crm_cliente_responsable x where x.party_id = a_va
    union all select 'antes', 'conta_cobro_dia_cargo', x.party_id::text, to_jsonb(x) from public.conta_cobro_dia_cargo x where x.company_id = v_qbo and x.party_id = a_va;

  -- 1 · A: la junta. Sus mensajes de error llevan los nombres de las fichas y el registro es público: solo se dice el código.
  begin
    v_res := public._conta_cliente_juntar(v_qbo, a_queda, a_va, 'Dos fichas de la misma persona (Julio, 25/12)', v_quien, false);
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate;
    v_res := null;
  end;
  if v_res is null then raise exception 'fx24: la junta de A no se ha podido hacer (%); no se cambia nada.', v_estado; end if;
  if (v_res -> 'queda' ->> 'id')::uuid is distinct from a_queda then raise exception 'fx24: la junta de A dejaría la otra ficha; no se cambia nada.'; end if;
  -- Cómo lo dejó la junta, de lo que se cambia después o reescribe la lectura de cada noche: sin esto no se podría deshacer.
  insert into public.conta_fx24_respaldo (momento, tabla, clave, fila)
    select 'junta', 'conta_cliente_union', v_res ->> 'union', '{}'::jsonb
    union all select 'tras_junta', 'conta_gc_cliente', x.gc_id, to_jsonb(x) from public.conta_gc_cliente x where x.company_id = v_qbo and x.gc_id = a_gc
    union all select 'tras_junta', 'conta_gc_enlace', x.gc_cliente_id, to_jsonb(x) from public.conta_gc_enlace x where x.company_id = v_qbo and x.gc_cliente_id = a_gc
    union all select 'tras_junta', 'conta_cobro_cliente', x.party_id::text, to_jsonb(x) from public.conta_cobro_cliente x where x.company_id = v_qbo and x.party_id = a_queda
    union all select 'tras_junta', 'conta_gestoria_cliente', x.party_id::text, to_jsonb(x) from public.conta_gestoria_cliente x where x.party_id in (a_queda, a_va)
    union all select 'tras_junta', 'conta_gestoria_diferencia', x.id::text, to_jsonb(x) from public.conta_gestoria_diferencia x where x.party_id = a_queda
    union all select 'tras_junta', 'conta_recibo_control', x.id::text, to_jsonb(x) from public.conta_recibo_control x where x.party_id = a_queda;
  update public.conta_crm_cartera_cliente set party_id = a_queda where party_id = a_va;
  update public.conta_crm_cliente_responsable set party_id = a_queda where party_id = a_va;
  update public.conta_cobro_dia_cargo set party_id = a_queda where company_id = v_qbo and party_id = a_va;

  -- 2 · B: el cobro, a la ficha de la sociedad.
  update public.conta_tarifa set party_id = b_sociedad where party_id = b_persona;
  update public.conta_linea set party_id = b_sociedad, updated_at = now(), updated_by_name = v_quien where party_id = b_persona;
  update public.conta_gc_importacion set party_id = b_sociedad where party_id = b_persona;
  update public.conta_mandato set party_id = b_sociedad where party_id = b_persona;
  update public.conta_recibo_control set party_id = b_sociedad where party_id = b_persona;
  update public.conta_cobro_cliente set gc_cliente_id = null, gc_casado_por = null, updated_at = now(), updated_by_name = v_quien where company_id = v_qbo and party_id = b_persona;

  -- 1 y 2 · El enlace, por persona, en los tres sitios y con su decisión: es lo que respeta la lectura de cada noche.
  for r in select x.gc, p.id party_id, p.name from (values (a_gc, a_queda), (b_gc, b_sociedad)) x (gc, party) join public.party p on p.id = x.party loop
    update public.conta_gc_cliente set party_id = r.party_id, casado_por = 'persona' where company_id = v_qbo and gc_id = r.gc;
    update public.conta_cobro_cliente set gc_casado_por = 'persona', updated_at = now(), updated_by_name = v_quien where company_id = v_qbo and party_id = r.party_id and gc_cliente_id = r.gc;
    with d as (
      insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, frase, quien_name)
      values (v_cuenta, v_qbo, 'enlace', r.party_id, r.gc, format('Enlazado: el cliente de GoCardless es «%s». Desde ahora sus cobros salen en su ficha.', r.name), v_quien)
      returning *)
    insert into public.conta_fx24_respaldo (momento, tabla, clave, fila) select 'nueva', 'conta_gestoria_decision', d.id::text, to_jsonb(d) from d;
    update public.conta_gc_enlace set party_id = r.party_id, por = 'persona', estado = 'atado', candidatas = '{}', porque = format('Julio dijo (25/12) que es «%s».', r.name),
           quien_name = v_quien, decidido_at = now(), updated_at = now()
     where company_id = v_qbo and gc_cliente_id = r.gc;
  end loop;

  -- 3 · Los dos conceptos. La factura sigue diciendo el texto de GoCardless.
  with d as (
    insert into public.conta_cegid_concepto_elegido (company_id, account_id, que, gc_id, concepto, quien)
    select v_qbo, v_cuenta, 'suscripcion', s.gc_id, x.concepto, v_quien
      from (values ('ca1ba97474c1c9f596044ce585041368', '96181c5dcef6ede95f7c69a8a54a0cdd', 84.70, '00001'),
                   ('da65337640ea0fb715eb4dfbb533cc08', '0c204a3f0afd58924558563a166fe86d', 193.60, '0008')) x (sub, ficha, importe, concepto)
      join public.conta_gc_suscripcion s on s.company_id = v_qbo and md5(s.gc_id) = x.sub and s.estado = 'active' and s.importe = x.importe
      join public.conta_gc_cliente g on g.company_id = v_qbo and g.gc_id = s.gc_cliente_id and md5(g.party_id::text) = x.ficha
    returning *)
  insert into public.conta_fx24_respaldo (momento, tabla, clave, fila) select 'nueva', 'conta_cegid_concepto_elegido', d.id::text, to_jsonb(d) from d;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'fx24: solo % de las 2 suscripciones sin concepto están como se midieron; no se cambia nada.', v_n; end if;

  -- La comprobación, con el precio que lee el cobro (conta_linea_al_mes).
  if (select sum(public.conta_linea_al_mes(id, date '2026-12-01')) from public.conta_linea where company_id = v_qbo) is distinct from v_dic
     or (select sum(public.conta_linea_al_mes(id, date '2027-01-01')) from public.conta_linea where company_id = v_qbo) is distinct from v_ene then
    raise exception 'fx24: el total de diciembre o de enero de la empresa cambiaría; no se cambia nada.';
  end if;
  select count(*) into v_n
    from (values (a_gc, a_queda, a_linea, a_enero), (b_gc, b_sociedad, b_linea, b_enero)) x (gc, party, linea, enero)
    join public.conta_linea l on l.id = x.linea and l.party_id = x.party
    join public.conta_gc_cliente g on g.company_id = v_qbo and g.gc_id = x.gc and g.party_id = x.party and g.casado_por = 'persona'
    join public.conta_gc_enlace e on e.company_id = v_qbo and e.gc_cliente_id = x.gc and e.party_id = x.party and e.por = 'persona' and e.estado = 'atado'
    join public.conta_cobro_cliente k on k.company_id = v_qbo and k.gc_cliente_id = x.gc and k.party_id = x.party and k.gc_casado_por = 'persona' and k.forma_cobro = 'gocardless'
   where public.conta_linea_al_mes(l.id, date '2027-01-01') = x.enero
     and (select sum(s.importe) from public.conta_gc_suscripcion s where s.company_id = v_qbo and s.gc_cliente_id = x.gc and s.estado = 'active') = x.enero
     and (select count(*) from public.conta_cobro_cliente o where o.company_id = v_qbo and o.gc_cliente_id = x.gc) = 1
     and public._conta_f3_ficha(v_qbo, k.codigo_cliente) is null
     -- El cobro del mes recorre las fichas del CRM: la suya tiene que salir, activa y con este cobro.
     and exists (select 1 from public.conta_consulta_clientes v where v.cliente_id = x.party and v.situacion = 'activo' and v.forma_de_cobro = 'gocardless' and v.cliente_en_gocardless = x.gc);
  if v_n <> 2 then raise exception 'fx24: después del cambio, % de 2 clientes cobran en enero lo de GoCardless en su ficha y se pueden facturar; no se cambia nada.', v_n; end if;
  raise notice 'fx24: 2 clientes en su ficha y 2 conceptos elegidos.';
end $$;
