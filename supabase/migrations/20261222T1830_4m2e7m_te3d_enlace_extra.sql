-- supabase/migrations/20261222T1830_4m2e7m_te3d_enlace_extra.sql
--
-- cambia: public.conta_enlace_pago · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_cargo_extra · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_enlace_pago_ver(text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_enlace_pago_datos(text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public._s01_enlace_cobrar(uuid,numeric,text,text,text,date) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_medios(uuid,uuid) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_aprobar(uuid,boolean,text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_cargo_extra_anular(uuid,text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_anular(uuid,text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_extra_nota_preparar(uuid) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_extra_nota_emitir(uuid,integer) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_extra_nota_anular(uuid,text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_extra_nota_avisada(uuid,integer,date,text,text,text) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public._conta_extra_nota_cargo_quitado() · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public._conta_trabajo_extra_pausar_tras_devolucion() · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_trabajo_extra_reanudar(uuid) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
-- cambia: public.conta_envio_factura_extra_empezar(uuid) · prueba: supabase/staging/sql/20261222_4m2e7m_te3d_enlace_extra_prueba.sql
--
-- TE3d · EL ENLACE DE PAGO (tarjeta o Bizum) DE UN TRABAJO EXTRA (spec: TE3_especificacion.md). Con 0 notas extra y 0 trabajos «por enlace» (hoy son 0), nada cambia.
--
--   · AÑADE conta_enlace_pago.extra_nota_id (el enlace puede ser de la NOTA de un trabajo extra; un enlace abierto por nota) y conta_cargo_extra.creado_por
--     (quién apuntó el trabajo: el nombre en que se emite la nota de los plazos que salen solos). El CHECK de «de qué es el enlace» admite ahora tres cosas:
--     factura, recibo o nota extra (esta, además, con su factura atada al enlace al facturarse, para que el casado de abonos de la pasarela la vea como cualquier otra).
--   · AÑADE conta_enlace_pago_extra(nota) (el enlace abierto de la nota), _te3d_enlace_extra_cobrado (lo que hace el aviso de la pasarela: nota «cobrada» y su factura al
--     momento), _conta_extra_nota_facturar_enlace (la factura con el patrón de TE3c, con el cobro contra la pasarela como un enlace de factura) y
--     conta_extra_notas_del_dia(empresa) (cada día, tras la lectura de GoCardless: emite la nota de cada plazo por enlace que ya toca y reintenta facturas que fallaron).
--   · CAMBIA EN CALIENTE (respaldo antes, byte a byte en la vuelta atrás):
--       conta_enlace_pago_ver, conta_enlace_pago_datos y _s01_enlace_cobrar aprenden el tipo «extra» (para factura y recibo hacen lo mismo, línea por línea).
--       conta_trabajo_extra_medios ofrece «enlace»; _anadir lo admite (para «aparte» y para cuota/plazos; el enlace no necesita mandato de GoCardless);
--       _aprobar, conta_cargo_extra_anular, conta_trabajo_extra_anular, el disparador del cargo quitado, _preparar y _emitir tratan un cargo «por enlace» como uno con nota
--       propia (no entra en la nota del mes); _anular y el disparador anulan también el enlace abierto; conta_extra_nota_avisada admite una nota sin día de cargo.
--   Los plazos por enlace salen en el mes del plazo (el día 1 en adelante); el aviso con el enlace lo manda una persona (conta-cobro-aviso, con sus tres cerrojos).
-- No cobra, no avisa a nadie y no cambia ninguna fila existente. Vuelta atrás: supabase/vuelta-atras/{NAME}.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ─────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_enlace_pago_ver(text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_enlace_pago_datos(text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_medios(uuid,uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_anadir(uuid,uuid,uuid,text,integer,text,integer,text,text,text,numeric,boolean)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_cargo_extra_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_extra_nota_preparar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_extra_nota_emitir(uuid,integer)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_extra_nota_anular(uuid,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_extra_nota_avisada(uuid,integer,date,text,text,text)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public._conta_extra_nota_cargo_quitado()', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public._conta_trabajo_extra_pausar_tras_devolucion()', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_trabajo_extra_reanudar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');
select public._respaldar_funcion('public.conta_envio_factura_extra_empezar(uuid)', '20261222T1830_4m2e7m_te3d_enlace_extra');

-- ── 2 · La tabla y las columnas ───────────────────────────────────────────────────────────────────────────────
alter table public.conta_cargo_extra add column if not exists creado_por uuid;
comment on column public.conta_cargo_extra.creado_por is 'TE3d · Quién apuntó el trabajo extra (auth.uid()): en su nombre se emite la nota de un plazo por enlace que sale sola.';
alter table public.conta_enlace_pago add column if not exists extra_nota_id uuid references public.conta_extra_nota(id) on delete restrict;
comment on column public.conta_enlace_pago.extra_nota_id is 'TE3d · La nota de un trabajo extra (conta_extra_nota) que paga este enlace; importe_cent es el total de la nota. Al facturarse, invoice_id apunta a su factura.';
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago add constraint conta_enlace_pago_de_que check (
  (recibo_id is not null and invoice_id is null and extra_nota_id is null and importe_cent is not null)
  or (recibo_id is null and extra_nota_id is null and invoice_id is not null and importe_cent is null)
  or (recibo_id is null and extra_nota_id is not null and importe_cent is not null)) not valid;
alter table public.conta_enlace_pago validate constraint conta_enlace_pago_de_que;
create unique index if not exists conta_enlace_pago_extra_abierto on public.conta_enlace_pago (extra_nota_id) where status = 'abierto' and extra_nota_id is not null;

-- ── 3 · Lo nuevo ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_enlace_pago_extra(p_nota uuid)
returns text language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_viejo public.conta_enlace_pago; v_token text; v_serv boolean := coalesce(auth.role(), '') = 'service_role';
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null or not (v_serv or public.belongs_to_account(n.account_id)) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not v_serv and not public.current_user_is_admin_or_manager_of(n.account_id) then
    raise exception 'Solo un administrador o un encargado prepara el enlace de pago de un trabajo extra.' using errcode = '42501';
  end if;
  if public._conta_extra_sin_aprobar(n.cargo_extra_id) is not null then raise exception '%. No se prepara el enlace.', public._conta_extra_sin_aprobar(n.cargo_extra_id) using errcode = '22023'; end if;
  if n.medio <> 'enlace' then raise exception 'La nota % se cobra por domiciliación, no por enlace de pago.', coalesce(n.numero, 'sin número') using errcode = '22023'; end if;
  if n.numero is null or n.estado not in ('emitida', 'avisada') then
    raise exception 'La nota % no está por pagar (está «%»).', coalesce(n.numero, 'sin número'), n.estado using errcode = '22023';
  end if;
  if public._s01_proveedor_enlace(n.company_id) is null then return null; end if;
  select * into v_viejo from public.conta_enlace_pago where extra_nota_id = n.id and status = 'abierto';
  if v_viejo.id is not null then return v_viejo.token; end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.conta_enlace_pago (account_id, company_id, extra_nota_id, importe_cent, token) values (n.account_id, n.company_id, n.id, n.total_cent, v_token);
  update public.conta_extra_nota set enlace_id = (select id from public.conta_enlace_pago where token = v_token), updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'enlace', format('Enlace de pago preparado para %s (%s).', n.numero, public._conta_gestoria_euros(n.total_cent / 100.0)), '{}'::jsonb, 'Sumied');
  return v_token;
end $$;
revoke all on function public.conta_enlace_pago_extra(uuid) from public, anon;
grant execute on function public.conta_enlace_pago_extra(uuid) to authenticated, service_role;


create or replace function public._conta_extra_nota_facturar_enlace(p_nota uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_aj jsonb; v_antes jsonb; v_id uuid; v_g jsonb; v_ev jsonb; v_numero text; v_fecha date; v_cobro date; v_tipo uuid;
  v_705 uuid; v_lin jsonb := '[]'::jsonb; v_fact jsonb; v_x jsonb; v_cli text; v_nombre text; v_pago uuid; v_entry uuid; v_total numeric; v_wl uuid;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_con_ret boolean; en public.conta_enlace_pago; v_uid uuid; v_nom text; v_metodo text; v_as jsonb;
begin
  perform 1 from public.conta_enlace_pago where extra_nota_id = p_nota for update;
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.invoice_id is not null then return jsonb_build_object('ya', true, 'factura', n.invoice_id); end if;
  if n.estado not in ('cobrada', 'facturada') then raise exception 'Esa nota no está cobrada por enlace: no hay factura.' using errcode = '23514'; end if;
  select * into en from public.conta_enlace_pago where extra_nota_id = n.id and status = 'pagado' order by pagado_at desc limit 1;
  if en.id is null then raise exception 'Esa nota no tiene un pago por enlace: no hay factura.' using errcode = '23514'; end if;
  -- Nunca una factura que no cuadre con lo cobrado: si se pagó otra cantidad, no se factura sola.
  if round(coalesce(en.importe, 0) * 100) <> n.total_cent then
    raise exception 'Se pagaron % € y la nota es de % €: no se factura sola; se revisa a mano.', en.importe, n.total_cent / 100.0 using errcode = '23514';
  end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id;
  v_uid := coalesce(n.emitida_por, e.creado_por);
  v_nom := coalesce(n.emitida_por_name, e.creado_por_name, 'Sumied');
  if v_uid is null then raise exception 'No se sabe quién apuntó el trabajo: la factura se emite en su nombre.' using errcode = '23514'; end if;
  v_metodo := case when en.metodo = 'bizum' then 'bizum' else 'tarjeta' end;
  v_aj := public._conta_cobro_ajustes(n.company_id);
  if round(coalesce(e.iva_pct, 0), 2) <> round((v_aj->>'iva_pct')::numeric, 2) then
    raise exception 'El trabajo extra lleva IVA al % %% y la empresa factura al % %%: no se emite sola; se factura a mano.', e.iva_pct, v_aj->>'iva_pct' using errcode = '23514';
  end if;
  v_fecha := v_hoy;
  v_cobro := least(coalesce(n.confirmado_el, v_hoy), v_hoy);
  v_con_ret := exists (select 1 from jsonb_array_elements(n.lineas) x where coalesce((x->>'retencionPct')::numeric, 0) > 0);
  v_antes := public._conta_cobro_como(v_uid, n.account_id);
  begin
    v_705 := public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_nom);
    select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = (v_aj->>'iva_pct')::numeric limit 1;
    if v_tipo is null then raise exception 'No encuentro el IVA general al % %%.', v_aj->>'iva_pct' using errcode = '23514'; end if;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (n.account_id, n.company_id, public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_iva', 'IVA repercutido ' || (v_aj->>'iva_pct') || ' %', v_nom),
            'tax_rate', v_tipo::text, 'repercutido', 'manual')
    on conflict (company_id, entity, entity_id, role) do nothing;
    v_cli := public._conta_cobro_cuenta_cliente(n.company_id, n.party_id, v_nom);
    if v_con_ret then
      perform public._conta_cobro_cuenta(n.company_id, v_aj->>'cuenta_retencion', 'Hacienda Pública, retenciones y pagos a cuenta', v_nom);
    end if;
    for v_x in select * from jsonb_array_elements(n.lineas) loop
      v_wl := null;
      if coalesce((v_x->>'retencionPct')::numeric, 0) > 0 then
        select id into v_wl from public.withholding_rate where is_system and rate = (v_x->>'retencionPct')::numeric
           and code = case when (v_x->>'retencionPct')::numeric = 7 then 'profesional_inicio' else 'profesional' end limit 1;
        if v_wl is null then raise exception 'No encuentro la retención del % %% de «%».', v_x->>'retencionPct', v_x->>'concepto' using errcode = '23514'; end if;
      end if;
      v_lin := v_lin || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('concepto', v_x->>'concepto', 'cantidad', (v_x->>'cantidad')::numeric,
        'precio', (v_x->>'precioCent')::numeric / 100, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705, 'retencion_id', v_wl)));
    end loop;
    -- La cuota de IVA de la línea, la del cargo (una sola línea por nota extra): el total sale justo el cobrado.
    v_fact := jsonb_build_object('lineas', (select jsonb_agg(x || jsonb_build_object('ivaCent', e.iva_cent)) from jsonb_array_elements(n.lineas) x));
    v_g := public.conta_venta_guardar(n.company_id, null, jsonb_build_object('cliente_id', n.party_id, 'fecha', v_fecha, 'serie', v_aj->>'serie',
      'notas', 'Nota de cargo ' || n.numero || ' · Trabajo extra, cobrado con ' || case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end || ' por enlace de pago.'), v_lin, v_nom);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- Nunca una factura que no cuadra con su cobro.
    if round(v_total * 100) <> n.total_cent then
      raise exception 'La factura saldría por % € y el cobro fue de % €: no se emite.', v_total, n.total_cent / 100.0 using errcode = '23514';
    end if;
    v_ev := public.conta_venta_emitir(v_id, v_nom);
    select number_text into v_numero from public.customer_invoice where id = v_id;
    perform public.conta_venta_cobrar(v_id, v_cobro, n.total_cent / 100.0, v_metodo, 'Enlace de pago · ' || n.numero, v_nom);
    select id into v_pago from public.customer_invoice_payment where invoice_id = v_id order by created_at desc limit 1;
    -- El asiento del cobro: la pasarela contra la 430 del cliente, como el de cualquier enlace de pago (el banco lo casa luego al abonar).
    v_as := public._s01_asiento_cobro(v_pago, en.proveedor);
    if v_as->>'asiento' is null then raise exception 'No se ha podido hacer el asiento del cobro: %.', v_as->>'motivo' using errcode = '23514'; end if;
    v_entry := (v_as->>'asiento')::uuid;
    update public.conta_enlace_pago set payment_id = v_pago, invoice_id = v_id where id = en.id;
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  update public.conta_extra_nota set invoice_id = v_id, asiento_cobro = v_entry, confirmado_el = v_cobro, estado = 'facturada', updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'facturada', format('Pagado con %s el %s y facturado: %s.', case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end, to_char(v_cobro, 'DD/MM/YYYY'), v_numero),
    jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry, 'nota', n.numero), v_nom);
  return jsonb_build_object('factura', v_id, 'numero', v_numero, 'asiento', v_entry);
end $$;
revoke all on function public._conta_extra_nota_facturar_enlace(uuid) from public, anon, authenticated;


-- Lo que hace el aviso de la pasarela cuando paga el enlace de una nota extra: el enlace queda «pagado», la nota «cobrada» y se factura al momento.
-- Lo que falle al facturar no deshace el cobro: queda dicho en el historial y el reintento diario (conta_extra_notas_del_dia) lo vuelve a intentar.
create or replace function public._te3d_enlace_extra_cobrado(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text, p_fecha date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; n public.conta_extra_nota; v_metodo text; v_msg text; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_con text;
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  select * into n from public.conta_extra_nota where id = e.extra_nota_id for update;
  v_metodo := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end;
  v_con := case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), proveedor = p_proveedor where id = e.id;
  if n.id is null or n.estado in ('cancelada', 'anulada') then
    -- Pagaron una nota que se quitó mientras tanto: no se factura; hay que devolverlo.
    if n.id is not null then
      perform public._conta_extra_nota_evento(n.id, 'fallo', format('Se pagaron %s con %s por el enlace de una nota ya quitada: hay que devolverlo.', public.conta_euros_exactos(p_importe), v_con),
        jsonb_build_object('importe', p_importe, 'enlace', e.id), 'Sumied');
    end if;
    return jsonb_build_object('hecho', true, 'apuntado', 0, 'sobra', coalesce(p_importe, 0), 'asiento', null);
  end if;
  update public.conta_extra_nota set estado = 'cobrada', confirmado_el = coalesce(p_fecha, v_hoy), updated_at = now() where id = n.id and estado not in ('cobrada', 'facturada');
  perform public._conta_extra_nota_evento(n.id, 'cobrada', format('Pagado con %s por el enlace: %s (%s).', v_con, public.conta_euros_exactos(p_importe), case p_proveedor when 'redsys' then 'TPV del banco' else 'Stripe' end),
    jsonb_build_object('importe', p_importe, 'metodo', v_metodo, 'proveedor', p_proveedor, 'enlace', e.id), 'Sumied');
  begin
    perform public._conta_extra_nota_facturar_enlace(n.id);
  exception when others then
    get stacked diagnostics v_msg = message_text;
    perform public._conta_extra_nota_evento(n.id, 'fallo', 'Cobrada, pero no se ha podido facturar todavía: ' || v_msg || ' Se vuelve a intentar cada día.', jsonb_build_object('enlace', e.id), 'Sumied');
  end;
  return jsonb_build_object('hecho', true, 'apuntado', least(coalesce(p_importe, 0), n.total_cent / 100.0), 'sobra', greatest(coalesce(p_importe, 0) - n.total_cent / 100.0, 0), 'asiento', null);
end $$;
revoke all on function public._te3d_enlace_extra_cobrado(uuid, numeric, text, text, text, date) from public, anon, authenticated;

-- Cada día (tras la lectura de GoCardless, desde el edge): emite la nota de cada plazo por enlace que ya toca (su mes ha llegado) y reintenta las facturas que fallaron.
-- NO manda ningún aviso: la nota queda «emitida» y una persona manda el aviso con el enlace (conta-cobro-aviso, con sus tres cerrojos).
create or replace function public.conta_extra_notas_del_dia(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mes text := to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM'); x record; v_nota uuid; v_emitidas int := 0; v_reintentos int := 0; v_fallos int := 0; v_msg text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  for x in
    select ce.id as cargo, ce.total_cent, n.id as nota from public.conta_cargo_extra ce
      left join public.conta_extra_nota n on n.cargo_extra_id = ce.id
     where ce.company_id = p_company and ce.medio = 'enlace' and ce.forma in ('cuota', 'plazos') and ce.anulado_at is null and ce.pausado_at is null
       and ce.estado_aprobacion in ('no_hace_falta', 'aprobado') and ce.mes <= v_mes and (n.id is null or n.estado = 'preparada')
     order by ce.mes, ce.plazo limit 50
  loop
    v_nota := x.nota;
    begin
      if v_nota is null then v_nota := public.conta_extra_nota_preparar(x.cargo); end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      raise warning 'TE3d · no se ha podido preparar la nota del cargo %: %', x.cargo, v_msg;
      v_nota := null; v_fallos := v_fallos + 1; continue;
    end;
    begin
      perform public.conta_extra_nota_emitir(v_nota, x.total_cent);
      v_emitidas := v_emitidas + 1;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      if not exists (select 1 from public.conta_extra_nota_evento v where v.nota_id = v_nota and v.tipo = 'fallo' and v.frase like 'No se ha podido emitir%' and v.at > now() - interval '20 hours') then
        perform public._conta_extra_nota_evento(v_nota, 'fallo', 'No se ha podido emitir la nota del plazo: ' || v_msg, '{}'::jsonb, 'Sumied');
      end if;
    end;
  end loop;
  for x in select n.id from public.conta_extra_nota n where n.company_id = p_company and n.medio = 'enlace' and n.estado = 'cobrada' and n.invoice_id is null order by n.updated_at limit 50 loop
    begin
      perform public._conta_extra_nota_facturar_enlace(x.id);
      v_reintentos := v_reintentos + 1;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      if not exists (select 1 from public.conta_extra_nota_evento v where v.nota_id = x.id and v.tipo = 'fallo' and v.frase = 'No se ha podido facturar: ' || v_msg and v.at > now() - interval '20 hours') then
        perform public._conta_extra_nota_evento(x.id, 'fallo', 'No se ha podido facturar: ' || v_msg, '{}'::jsonb, 'Sumied');
      end if;
    end;
  end loop;
  return jsonb_build_object('emitidas', v_emitidas, 'facturadas', v_reintentos, 'fallos', v_fallos);
end $$;
revoke all on function public.conta_extra_notas_del_dia(uuid) from public, anon, authenticated;
grant execute on function public.conta_extra_notas_del_dia(uuid) to service_role;

-- ── 4 · Lo que cambia en caliente ──────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_enlace_pago_ver(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v public.customer_invoice; c record; co public.company; v_prov text; r public.conta_recibo_control; xn public.conta_extra_nota;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into e from public.conta_enlace_pago where token = p_token;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = e.company_id;
  v_prov := public._s01_proveedor_enlace(e.company_id);
  if e.status = 'abierto' then
    update public.conta_enlace_pago set aperturas = aperturas + 1, abierto_at = now() where id = e.id;
  end if;
  -- TE3d · El enlace de la NOTA de un trabajo extra: se paga el total de la nota; el «número» es el de la nota (NC-…).
  if e.extra_nota_id is not null then
    select * into xn from public.conta_extra_nota where id = e.extra_nota_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when xn.id is null or xn.estado in ('cobrada', 'facturada', 'cancelada', 'anulada') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'extra', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', xn.numero, 'concepto', (select x.concepto from public.conta_cargo_extra x where x.id = xn.cargo_extra_id), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  -- FP2a · El enlace de un RECIBO impagado: lo que se paga es el importe del enlace; no hay factura ni fechas.
  if e.recibo_id is not null then
    select * into r from public.conta_recibo_control where id = e.recibo_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when r.id is null or r.estado in ('pagado', 'incobrable', 'anulado') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'recibo', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', 'Recibo ' || right(r.mes, 2) || '/' || left(r.mes, 4), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  select * into v from public.customer_invoice where id = e.invoice_id;
  select * into c from public.conta_factura_cobro where invoice_id = e.invoice_id;
  return jsonb_build_object(
    'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                   when c.pendiente < 0.005 then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
    'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
    'factura', v.number_text, 'fecha', v.issue_date, 'vence', v.due_date, 'total', c.total, 'pendiente', c.pendiente,
    'proveedor', coalesce(e.proveedor, v_prov),
    'metodos', public._s01_metodos_enlace(e.company_id),
    'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
end $$;

create or replace function public.conta_enlace_pago_datos(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enlace', e.id, 'estado', e.status, 'empresa_id', e.company_id, 'factura_id', e.invoice_id, 'recibo_id', e.recibo_id, 'extra_nota_id', e.extra_nota_id,
                            'tipo', case when e.extra_nota_id is not null then 'extra' when e.recibo_id is not null then 'recibo' else 'factura' end,
                            'factura', case when e.extra_nota_id is not null then xn.numero when e.recibo_id is not null then 'Recibo ' || right(rc.mes, 2) || '/' || left(rc.mes, 4) else v.number_text end,
                            'pendiente', case when e.extra_nota_id is not null or e.recibo_id is not null then e.importe_cent / 100.0 else c.pendiente end,
                            'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'correo', nullif(lower(trim(v.email_to)), ''),
                            'stripe', s.stripe_account_id, 'modo', s.modo, 'tarjeta', s.tarjeta, 'bizum', s.bizum,
                            'proveedor', public._s01_proveedor_enlace(e.company_id),
                            'redsys', case when r.company_id is not null then jsonb_build_object('comercio', r.comercio, 'terminal', r.terminal, 'bizum', r.bizum,
                                                                                                  'modo', r.modo, 'cobra', r.cobra) end)
    from public.conta_enlace_pago e
    left join public.customer_invoice v on v.id = e.invoice_id
    left join public.conta_factura_cobro c on c.invoice_id = e.invoice_id
    left join public.conta_recibo_control rc on rc.id = e.recibo_id
    left join public.conta_extra_nota xn on xn.id = e.extra_nota_id
    join public.company co on co.id = e.company_id
    left join public.conta_cobro_stripe s on s.company_id = e.company_id
    left join public.conta_cobro_redsys r on r.company_id = e.company_id
   where e.token = p_token
$$;


create or replace function public._s01_enlace_cobrar(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text, p_fecha date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v public.customer_invoice; v_queda numeric; v_apunta numeric; v_pago uuid; v_metodo text;
        v_as jsonb; v_texto_asiento text := '';
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  if e.id is null then return jsonb_build_object('hecho', false, 'motivo', 'no_existe'); end if;
  if e.status = 'pagado' then return jsonb_build_object('hecho', false, 'motivo', 'ya_cobrado'); end if;
  -- FP2a · El enlace de un recibo impagado no tiene factura: no apunta cobro ni asiento (el dinero se casa en Bancos, K14).
  if e.recibo_id is not null then return public._fp2a_enlace_recibo_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor); end if;
  -- TE3d · El enlace de la nota de un trabajo extra: cobra la nota y la factura al momento (no hay devolución tardía con tarjeta o Bizum).
  if e.extra_nota_id is not null then return public._te3d_enlace_extra_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor, p_fecha); end if;
  select * into v from public.customer_invoice where id = e.invoice_id for update;
  v_metodo := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end;
  v_queda := v.total - coalesce((select sum(amount) from public.customer_invoice_payment where invoice_id = v.id), 0);
  v_apunta := least(coalesce(p_importe, 0), greatest(v_queda, 0));
  if v_apunta > 0 then
    insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by_name)
    values (v.account_id, v.company_id, v.id, coalesce(p_fecha, public.conta_hoy()), v_apunta, v_metodo,
            'Enlace de pago (' || case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end || ')', 'Sumied')
    returning id into v_pago;
    -- El asiento del cobro (la pasarela contra la 430). Lo que falle aquí no deshace el cobro: se dice.
    begin
      v_as := public._s01_asiento_cobro(v_pago, p_proveedor);
    exception when others then
      v_as := jsonb_build_object('asiento', null, 'motivo', sqlerrm);
    end;
    v_texto_asiento := case when v_as->>'asiento' is not null
      then format(' Asiento: %s, contra la 430 del cliente.', case p_proveedor when 'redsys' then 'TPV del banco · por abonar' else 'Stripe · por abonar' end)
      else format(' Sin asiento: %s.', v_as->>'motivo') end;
  end if;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), payment_id = v_pago,
         proveedor = p_proveedor
   where id = e.id;
  perform public._conta_venta_evento(v.id, 'cobro',
    format('Cobro de %s con %s por el enlace de pago%s', public.conta_euros_exactos(p_importe), case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end,
      case when coalesce(p_importe, 0) > v_apunta then format(': se apuntan %s, lo que quedaba; el resto, %s, lo tiene %s y hay que devolverlo.',
                                                       public.conta_euros_exactos(v_apunta), public.conta_euros_exactos(p_importe - v_apunta),
                                                       case when p_proveedor = 'redsys' then 'el banco' else 'Stripe' end)
           when v_queda - v_apunta < 0.005 then ': cobrada entera.' else format('; quedan %s.', public.conta_euros_exactos(v_queda - v_apunta)) end)
      || v_texto_asiento,
    jsonb_build_object('importe', p_importe, 'apuntado', v_apunta, 'metodo', v_metodo, 'enlace', e.id, 'proveedor', p_proveedor, 'asiento', v_as->>'asiento'), 'Sumied');
  return jsonb_build_object('hecho', true, 'factura', v.id, 'apuntado', v_apunta, 'sobra', greatest(coalesce(p_importe, 0) - v_apunta, 0),
                            'asiento', v_as->>'asiento');
end $$;

create or replace function public.conta_trabajo_extra_medios(p_company uuid, p_party uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_gc text; v_enlace boolean; v_pref text; v_disp jsonb := '[]'::jsonb; v_def text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select m.gc_id into v_gc from public.conta_cobro_cliente cc join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active') limit 1;
  select exists (select 1 from jsonb_array_elements(public.conta_formas_pago(p_company)->'formas') f where f->>'forma' in ('tarjeta', 'bizum') and f->>'estado' = 'lista' and (f->>'encendida')::boolean)
    into v_enlace;
  select medio_extra into v_pref from public.conta_cobro_cliente where company_id = p_company and party_id = p_party;
  if v_gc is not null then v_disp := v_disp || jsonb_build_array(jsonb_build_object('medio', 'domiciliacion', 'ofrecido', true)); end if;
  if v_enlace then v_disp := v_disp || jsonb_build_array(jsonb_build_object('medio', 'enlace', 'ofrecido', true)); end if;
  v_def := case when v_pref = 'domiciliacion' and v_gc is not null then 'domiciliacion' when v_pref = 'enlace' and v_enlace then 'enlace'
                when v_gc is not null then 'domiciliacion' when v_enlace then 'enlace' end;
  return jsonb_build_object('disponibles', v_disp, 'preferido', v_pref, 'por_defecto', v_def,
    'umbral_visto_bueno_cent', coalesce((select umbral_visto_bueno_cent from public.conta_gestoria_ajustes where company_id = p_company), 30000),
    'hay_aprobadores', exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company));
end $$;

create or replace function public.conta_trabajo_extra_anadir(p_company uuid, p_party uuid, p_servicio uuid, p_concepto text, p_base_cent integer,
  p_forma text default 'cuota', p_plazos integer default 1, p_primer_mes text default null, p_pedido_por text default null,
  p_medio text default 'domiciliacion', p_iva_pct numeric default null, p_con_retencion boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes0 text; v_mes text; v_i int := 0; v_r public.conta_recibo;
  v_iva_pct numeric; v_ret_pct numeric := 0; v_con_iva boolean; v_ent text; v_gc text; v_umbral int; v_trabajo uuid := gen_random_uuid(); v_estado text := 'no_hace_falta';
  v_concepto text := btrim(coalesce(p_concepto, '')); v_n int; v_base int; v_resto int; v_b int; v_iva int; v_ret int; v_tot int; v_id uuid; v_nota uuid;
  v_total_iva int; v_plazos jsonb := '[]'::jsonb; v_meses text[] := '{}'; v_frase text; v_pedido text := nullif(btrim(coalesce(p_pedido_por, '')), '');
begin
  select account_id, entity_kind into v_cuenta, v_ent from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado apunta un trabajo extra a un cliente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = v_cuenta) then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if v_concepto = '' then raise exception 'Falta el concepto del trabajo.' using errcode = '22023'; end if;
  if length(v_concepto) > 200 then raise exception 'El concepto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if p_base_cent is null or p_base_cent <= 0 or p_base_cent > 100000000 then raise exception 'La base del trabajo tiene que ser mayor que cero.' using errcode = '22023'; end if;
  if p_servicio is not null and not exists (select 1 from public.conta_servicio where id = p_servicio and company_id = p_company and activo) then
    raise exception 'Ese servicio no está en el catálogo de la empresa.' using errcode = 'P0002';
  end if;
  if p_forma is null or p_forma not in ('cuota', 'plazos', 'aparte') then raise exception 'La forma de cobro tiene que ser «con la cuota», «en plazos» o «ahora, aparte».' using errcode = '22023'; end if;
  v_n := case when p_forma in ('cuota', 'aparte') then 1 else coalesce(p_plazos, 0) end;
  if p_forma = 'cuota' and coalesce(p_plazos, 1) <> 1 then raise exception '«Con la cuota» es un solo plazo.' using errcode = '22023'; end if;
  if p_forma = 'aparte' and p_primer_mes is not null then raise exception '«Ahora, aparte» se cobra ya: no lleva mes de partida.' using errcode = '22023'; end if;
  if p_forma = 'aparte' and coalesce(p_plazos, 1) <> 1 then raise exception '«Ahora, aparte» es un solo cobro.' using errcode = '22023'; end if;
  if p_forma = 'plazos' and (v_n < 2 or v_n > 6) then raise exception 'En plazos: de 2 a 6.' using errcode = '22023'; end if;
  if p_medio is null or p_medio not in ('domiciliacion', 'enlace') then
    raise exception 'El medio de pago tiene que ser domiciliación o enlace.' using errcode = '22023';
  end if;
  -- TE3d · Por enlace: la empresa tiene que tener tarjeta o Bizum «listo y encendido» (lo mismo que ofrece conta_trabajo_extra_medios).
  if p_medio = 'enlace' and not exists (select 1 from jsonb_array_elements(public.conta_formas_pago(p_company)->'formas') f
                                         where f->>'forma' in ('tarjeta', 'bizum') and f->>'estado' = 'lista' and (f->>'encendida')::boolean) then
    raise exception 'Esta empresa no tiene tarjeta ni Bizum listos en Ajustes › Pagos y TPV: no se puede cobrar por enlace de pago.' using errcode = '22023';
  end if;

  select coalesce(precios_con_iva, true), coalesce(iva_pct, 21), coalesce(umbral_visto_bueno_cent, 30000) into v_con_iva, v_iva_pct, v_umbral
    from public.conta_gestoria_ajustes where company_id = p_company;
  if not found then v_con_iva := true; v_iva_pct := 21; v_umbral := 30000; end if;
  if v_con_iva then
    raise exception 'Esta empresa cobra con el IVA incluido en la tarifa: el cargo extra solo se admite, de momento, en empresas con tarifas en base (sin IVA).' using errcode = '22023';
  end if;
  if p_iva_pct is not null and p_iva_pct <> v_iva_pct then
    raise exception 'El cargo extra lleva el IVA de la empresa (% %%): la factura de la nota sale con él.', v_iva_pct using errcode = '22023';
  end if;

  -- Contra el mandato que ya tiene (domiciliación): sin mandato vivo no hay a qué cargar y no se crea ninguno.
  select m.gc_id into v_gc from public.conta_cobro_cliente cc
    join public.conta_gc_mandato m on m.company_id = cc.company_id and m.gc_cliente_id = cc.gc_cliente_id
   where cc.company_id = p_company and cc.party_id = p_party and cc.gc_cliente_id is not null
     and m.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
   order by m.creado desc nulls last limit 1;
  if v_gc is null and p_medio = 'domiciliacion' then raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. Se le da de alta el mandato antes.' using errcode = '22023'; end if;

  if p_con_retencion and v_ent = 'self_employed' then
    select coalesce(max(w.rate), 0) into v_ret_pct from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.account_id = v_cuenta and f.party_id = p_party and w.code in ('profesional', 'profesional_inicio');
  end if;

  -- Los meses: el pedido o el primero libre desde el actual, y uno más por plazo. Ninguno con nota emitida.
  -- TE3a · «Ahora, aparte» no va en la nota del mes: su mes es el actual y no mira las notas del mes.
  if p_forma = 'aparte' then
    v_meses := array[to_char(v_hoy, 'YYYY-MM')];
  elsif p_primer_mes is not null then
    if p_primer_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
    if p_primer_mes < to_char(v_hoy, 'YYYY-MM') then raise exception 'No se añaden cargos a un mes que ya pasó.' using errcode = '22023'; end if;
    v_mes0 := p_primer_mes;
  else
    v_mes0 := to_char(v_hoy, 'YYYY-MM');
    while v_i < 24 loop
      select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes0;
      exit when p_medio = 'enlace' or v_r.id is null or (v_r.numero is null and v_r.estado = 'preparado');
      v_mes0 := to_char((to_date(v_mes0, 'YYYY-MM') + interval '1 month')::date, 'YYYY-MM'); v_i := v_i + 1;
    end loop;
    if v_i >= 24 then raise exception 'No se ha encontrado un mes sin nota emitida.' using errcode = '22023'; end if;
  end if;
  for v_i in 0 .. case when p_forma = 'aparte' then -1 else v_n - 1 end loop
    v_mes := to_char((to_date(v_mes0, 'YYYY-MM') + make_interval(months => v_i))::date, 'YYYY-MM');
    select * into v_r from public.conta_recibo where company_id = p_company and party_id = p_party and mes = v_mes;
    if p_medio = 'domiciliacion' and v_r.id is not null and (v_r.numero is not null or v_r.estado <> 'preparado') then
      raise exception 'La nota de % ya está emitida o enviada: no cambia. Elige otro mes de partida.', v_mes using errcode = '22023';
    end if;
    v_meses := v_meses || v_mes;
  end loop;

  -- ¿Pide visto bueno? Solo donde hay aprobadores: «otro trabajo» (sin servicio) o un total con IVA por encima del umbral.
  v_total_iva := p_base_cent + round(p_base_cent * v_iva_pct / 100.0)::int;
  if exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company) and (p_servicio is null or v_total_iva > v_umbral) then
    v_estado := 'pendiente';
  end if;

  v_base := p_base_cent / v_n; v_resto := p_base_cent - v_base * v_n;
  for v_i in 1 .. v_n loop
    v_b := v_base + case when v_i = v_n then v_resto else 0 end;
    v_iva := round(v_b * v_iva_pct / 100.0)::int; v_ret := round(v_b * v_ret_pct / 100.0)::int; v_tot := v_b + v_iva - v_ret;
    if v_tot <= 0 then raise exception 'El plazo % no puede quedar en cero o menos.', v_i using errcode = '22023'; end if;
    insert into public.conta_cargo_extra (account_id, company_id, party_id, mes, concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, creado_por_name,
                                          servicio_id, trabajo_id, plazo, plazos, forma, medio, pedido_por, estado_aprobacion, creado_por)
    values (v_cuenta, p_company, p_party, v_meses[v_i], case when v_n > 1 then left(v_concepto, 186) || format(' (plazo %s/%s)', v_i, v_n) else v_concepto end,
            v_b, v_iva_pct, v_iva, v_ret_pct, v_ret, v_tot, v_quien, p_servicio, v_trabajo, v_i, v_n, p_forma, p_medio, v_pedido, v_estado, auth.uid())
    returning id into v_id;
    v_nota := null;
    if v_estado = 'no_hace_falta' and p_forma = 'aparte' then
      v_nota := public.conta_extra_nota_preparar(v_id);
    elsif v_estado = 'no_hace_falta' and p_medio = 'domiciliacion' then
      v_nota := public._conta_cargo_extra_tocar_nota(p_company, p_party, v_meses[v_i], v_id, v_concepto, v_b, v_tot, v_quien);
    end if;
    v_plazos := v_plazos || jsonb_build_array(jsonb_build_object('id', v_id, 'plazo', v_i, 'mes', v_meses[v_i], 'nota', v_nota,
      'base_cent', v_b, 'iva_cent', v_iva, 'retencion_cent', v_ret, 'total_cent', v_tot));
  end loop;
  select sum((x->>'total_cent')::int) into v_tot from jsonb_array_elements(v_plazos) x;
  v_frase := case when v_estado = 'pendiente'
      then format('Espera el visto bueno de un autorizado (%s): %s en %s.', case when p_servicio is null then 'es otro trabajo' else 'más de ' || public._conta_gestoria_euros(v_umbral / 100.0) end,
                  public._conta_gestoria_euros(v_total_iva / 100.0) || ' con IVA', case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
      when p_forma = 'aparte' then format('Apuntado: %s para cobrar ahora, aparte, con su propia nota%s.', public._conta_gestoria_euros(v_tot / 100.0), case when p_medio = 'enlace' then ' y un enlace de pago' else '' end)
      when p_medio = 'enlace' then format('Apuntado: %s en %s para pagar con tarjeta o Bizum (%s): cada plazo sale con su enlace en su mes.', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, array_to_string(v_meses, ', '))
      else format('Apuntado: %s en %s (%s).', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end, array_to_string(v_meses, ', ')) end;
  return jsonb_build_object('trabajo_id', v_trabajo, 'estado_aprobacion', v_estado, 'total_trabajo_cent', v_tot, 'plazos', v_plazos, 'frase', v_frase);
end $$;

create or replace function public.conta_trabajo_extra_aprobar(p_trabajo uuid, p_si boolean, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_company uuid; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0; v_tot int := 0; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select company_id, account_id into v_company, v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_company is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador(v_company) then
    raise exception 'Solo una persona con el permiso «Aprobar cuotas» da el visto bueno a un trabajo extra.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null) then
    raise exception 'Ese trabajo no espera visto bueno (ya está decidido o quitado).' using errcode = '22023';
  end if;
  if p_si is null then raise exception 'Falta decir si se aprueba o se rechaza.' using errcode = '22023'; end if;
  if not p_si and v_motivo is null then raise exception 'Para rechazar, di el motivo.' using errcode = '22023'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and estado_aprobacion = 'pendiente' and anulado_at is null order by plazo for update loop
    v_n := v_n + 1; v_tot := v_tot + v_x.total_cent;
    if p_si and v_x.pausado_at is null and v_x.forma <> 'aparte' and v_x.mes < to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') then
      raise exception 'El mes % ya pasó: no se puede aprobar este trabajo. Recházalo y vuelve a apuntarlo con otro mes de partida.', v_x.mes using errcode = '22023';
    end if;
    if p_si then
      update public.conta_cargo_extra set estado_aprobacion = 'aprobado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now() where id = v_x.id;
      if v_x.forma = 'aparte' then
        -- TE3a · el aparte tiene su propia nota: se prepara ahora, en el mes en que se aprueba.
        update public.conta_cargo_extra set mes = to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM') where id = v_x.id;
        perform public.conta_extra_nota_preparar(v_x.id);
      elsif v_x.pausado_at is null and v_x.medio = 'domiciliacion' then
        perform public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_x.mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
      end if;
    else
      update public.conta_cargo_extra set estado_aprobacion = 'rechazado', aprobado_por = auth.uid(), aprobado_por_name = v_quien, aprobado_at = now(),
             anulado_at = now(), anulado_motivo = 'Rechazado: ' || v_motivo where id = v_x.id;
    end if;
  end loop;
  if v_n = 0 then raise exception 'Ese trabajo ya lo ha decidido otra persona.' using errcode = '22023'; end if;
  return jsonb_build_object('trabajo_id', p_trabajo, 'aprobado', p_si, 'plazos', v_n, 'total_cent', v_tot,
    'frase', case when p_si and exists (select 1 from public.conta_cargo_extra where trabajo_id = p_trabajo and forma = 'aparte') then format('Aprobado: %s para cobrar aparte, con su propia nota.', public._conta_gestoria_euros(v_tot / 100.0))
                  when p_si then format('Aprobado: %s en %s. Entra en las notas de sus meses (o, por enlace, en su mes con su enlace).', public._conta_gestoria_euros(v_tot / 100.0), case when v_n = 1 then '1 plazo' else v_n || ' plazos' end)
                  else format('Rechazado: %s no se cobrará.', public._conta_gestoria_euros(v_tot / 100.0)) end);
end $$;

create or replace function public.conta_cargo_extra_anular(p_id uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.conta_cargo_extra; v_nota public.conta_recibo; v_quien text := public.conta_nombre_actor();
begin
  select * into v_e from public.conta_cargo_extra where id = p_id for update;
  if v_e.id is null or not public.belongs_to_account(v_e.account_id) then raise exception 'Ese cargo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_e.account_id) then raise exception 'Solo un administrador o un encargado quita un cargo.' using errcode = '42501'; end if;
  if v_e.anulado_at is not null then return jsonb_build_object('id', v_e.id, 'frase', 'Ese cargo ya estaba quitado.'); end if;
  -- TE3a · un «aparte» no está en la nota del mes: no se mira ni se toca. Su nota extra se cancela con el disparador (o se niega si ya se cargó).
  if v_e.forma = 'aparte' or v_e.medio = 'enlace' then
    update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = p_id;
    return jsonb_build_object('id', v_e.id, 'frase', 'Cargo quitado: no se cobrará.');
  end if;
  select * into v_nota from public.conta_recibo where company_id = v_e.company_id and party_id = v_e.party_id and mes = v_e.mes for update;
  if v_nota.id is not null and (v_nota.numero is not null or v_nota.estado <> 'preparado') then
    raise exception 'La nota % ya está emitida: no cambia. Si no se ha cargado, se anula la nota entera.', coalesce(v_nota.numero, v_e.mes) using errcode = '22023';
  end if;
  update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = p_id;
  if v_nota.id is not null then
    update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
     where id = v_nota.id and numero is null and estado = 'preparado';
    perform public._conta_cobro_evento(v_nota.id, 'cargo_extra_quitado', format('Cargo extra «%s» quitado de la nota de %s.', v_e.concepto, v_e.mes),
      jsonb_build_object('extra', v_e.id, 'motivo', p_motivo), v_quien);
  end if;
  return jsonb_build_object('id', v_e.id, 'frase', format('Cargo quitado de la nota de %s.', v_e.mes));
end $$;

create or replace function public.conta_trabajo_extra_anular(p_trabajo uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_cuenta uuid; v_q int := 0; v_k int := 0;
begin
  select account_id into v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado quita un trabajo extra.' using errcode = '42501'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and anulado_at is null order by plazo loop
    if v_x.forma = 'aparte' or v_x.medio = 'enlace' then
      -- TE3a · su nota extra se cancela con el disparador; nunca se mira la nota del mes.
      if exists (select 1 from public.conta_extra_nota nn where nn.cargo_extra_id = v_x.id and nn.estado not in ('preparada', 'emitida', 'avisada', 'cancelada', 'anulada')) then
        v_k := v_k + 1;   -- TE3d · ya cobrado o con cargo: se queda, como un plazo en una nota emitida
      else
        update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = v_x.id; v_q := v_q + 1;
      end if;
    elsif v_x.estado_aprobacion = 'pendiente' or v_x.pausado_at is not null then
      -- No están en ninguna nota: se anulan sin tocar la nota de su mes.
      update public.conta_cargo_extra set anulado_at = now(), anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '') where id = v_x.id; v_q := v_q + 1;
    elsif exists (select 1 from public.conta_recibo r where r.company_id = v_x.company_id and r.party_id = v_x.party_id and r.mes = v_x.mes and (r.numero is not null or r.estado <> 'preparado')) then
      v_k := v_k + 1;
    else
      perform public.conta_cargo_extra_anular(v_x.id, p_motivo); v_q := v_q + 1;
    end if;
  end loop;
  return jsonb_build_object('trabajo_id', p_trabajo, 'quitados', v_q, 'se_quedan', v_k,
    'frase', case when v_k = 0 then format('Trabajo quitado: %s plazo(s).', v_q) else format('Quitados %s plazo(s); %s ya están en una nota emitida y se quedan.', v_q, v_k) end);
end $$;

create or replace function public._conta_extra_nota_cargo_quitado()
returns trigger language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota;
begin
  if (new.forma <> 'aparte' and new.medio <> 'enlace') or old.anulado_at is not null or new.anulado_at is null then return new; end if;
  perform 1 from public.conta_enlace_pago where extra_nota_id = (select x.id from public.conta_extra_nota x where x.cargo_extra_id = new.id) for update;
  select * into n from public.conta_extra_nota where cargo_extra_id = new.id for update;
  if n.id is null or n.estado in ('cancelada', 'anulada') then return new; end if;
  if n.estado not in ('preparada', 'emitida', 'avisada') or n.gc_cobro_id is not null then
    raise exception 'La nota % ya se cargó o se pagó: el cargo no se quita.', coalesce(n.numero, 'sin número') using errcode = '22023';
  end if;
  update public.conta_enlace_pago set status = 'anulado' where extra_nota_id = n.id and status = 'abierto';
  update public.conta_extra_nota set estado = case when numero is null then 'cancelada' else 'anulada' end, anulada_motivo = coalesce(new.anulado_motivo, 'Cargo quitado'), updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, case when n.numero is null then 'cancelada' else 'anulada' end, 'Se quitó el cargo extra: la nota queda sin efecto.',
    jsonb_build_object('motivo', new.anulado_motivo), 'Sumied');
  return new;
end $$;

create or replace function public.conta_extra_nota_preparar(p_cargo uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare e public.conta_cargo_extra; v_id uuid;
begin
  select * into e from public.conta_cargo_extra where id = p_cargo for update;
  if e.id is null then raise exception 'Ese cargo no está.' using errcode = 'P0002'; end if;
  if e.forma <> 'aparte' and e.medio <> 'enlace' then raise exception 'Solo un cargo «ahora, aparte» o por enlace de pago tiene nota propia.' using errcode = '22023'; end if;
  if e.anulado_at is not null or e.estado_aprobacion not in ('no_hace_falta', 'aprobado') or e.pausado_at is not null then
    raise exception 'Ese cargo está quitado, en pausa o espera visto bueno: no se prepara su nota.' using errcode = '22023';
  end if;
  select id into v_id from public.conta_extra_nota where cargo_extra_id = e.id;
  if v_id is not null then return v_id; end if;
  insert into public.conta_extra_nota (account_id, company_id, party_id, cargo_extra_id, medio, lineas, total_cent)
  values (e.account_id, e.company_id, e.party_id, e.id, e.medio,
          jsonb_build_array(jsonb_build_object('concepto', e.concepto, 'cantidad', 1, 'precioCent', e.base_cent, 'ivaPct', e.iva_pct, 'retencionPct', e.retencion_pct)),
          e.total_cent)
  returning id into v_id;
  perform public._conta_extra_nota_evento(v_id, 'preparada', format('Nota preparada: %s (%s).', e.concepto, public._conta_gestoria_euros(e.total_cent / 100.0)),
    jsonb_build_object('cargo', e.id, 'total_cent', e.total_cent), coalesce(e.creado_por_name, 'Sumied'));
  return v_id;
end $$;

create or replace function public.conta_extra_nota_emitir(p_nota uuid, p_total_cent integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_cuenta uuid; v_servidor boolean := coalesce(auth.role(), '') = 'service_role'; v_quien text;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_ultimo int; v_num text; v_cargo_el date;
begin
  select account_id into v_cuenta from public.conta_extra_nota where id = p_nota;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite la nota de un trabajo extra.' using errcode = '42501';
  end if;
  v_quien := case when v_servidor then 'Sumied' else public.conta_nombre_actor() end;
  if p_total_cent is null then raise exception 'Falta el total que se confirma.' using errcode = '22023'; end if;
  -- Orden de bloqueos: cargo → nota → contador (el mismo que sigue quitar un cargo: el cargo, luego su nota). Una nota del mes y una extra a la vez se esperan en el contador.
  perform 1 from public.conta_cargo_extra where id = (select cargo_extra_id from public.conta_extra_nota where id = p_nota) for update;
  select * into n from public.conta_extra_nota where id = p_nota for update;
  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (n.company_id, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = n.company_id and anio = v_anio for update;
  if n.estado <> 'preparada' then raise exception 'Esa nota ya no está por emitir (está «%»).', n.estado using errcode = '22023'; end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id for update;
  if e.anulado_at is not null then raise exception 'Ese trabajo extra está quitado: no se emite.' using errcode = '22023'; end if;
  if e.estado_aprobacion not in ('no_hace_falta', 'aprobado') then raise exception 'Ese trabajo extra espera el visto bueno de un autorizado: no se emite todavía.' using errcode = '22023'; end if;
  if e.pausado_at is not null then raise exception 'Ese trabajo extra está en pausa: no se emite.' using errcode = '22023'; end if;
  if n.total_cent <> e.total_cent then raise exception 'El total de la nota (%) no coincide con el del cargo (%): no se emite.', n.total_cent, e.total_cent using errcode = '22023'; end if;
  -- CUO4 · Donde se exige aprobar, solo lo aprobado y de un cliente que cuadra.
  if public._conta_extra_sin_aprobar(e.id) is not null then raise exception '%. No se emite.', public._conta_extra_sin_aprobar(e.id) using errcode = '22023'; end if;
  if p_total_cent <> n.total_cent then
    raise exception 'No se emite: la nota es de % y se ha confirmado %.', public._conta_gestoria_euros(n.total_cent / 100.0), public._conta_gestoria_euros(p_total_cent / 100.0) using errcode = '22023';
  end if;
  if n.medio = 'domiciliacion' then
    if public._conta_extra_mandato_vivo(n.company_id, n.party_id) is null then
      raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. No se emite.' using errcode = '22023';
    end if;
    v_cargo_el := public._conta_extra_cargo_el(v_hoy);
  else
    -- TE3d · Por enlace de pago no hay cargo ni mandato: hace falta que la empresa tenga una pasarela lista (tarjeta o Bizum).
    if public._s01_proveedor_enlace(n.company_id) is null then
      raise exception 'Esta empresa no tiene tarjeta ni Bizum listos en Ajustes › Pagos y TPV: no hay con qué cobrar por enlace. No se emite.' using errcode = '22023';
    end if;
    v_cargo_el := null;
  end if;
  if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
  v_ultimo := v_ultimo + 1;
  v_num := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
  update public.conta_extra_nota set numero = v_num, emitida_at = now(), emitida_por = coalesce(auth.uid(), e.creado_por), emitida_por_name = v_quien, estado = 'emitida', cargo_el = v_cargo_el,
         lineas = jsonb_build_array(jsonb_build_object('concepto', e.concepto, 'cantidad', 1, 'precioCent', e.base_cent, 'ivaPct', e.iva_pct, 'retencionPct', e.retencion_pct)),
         updated_at = now() where id = n.id;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = n.company_id and anio = v_anio;
  perform public._conta_extra_nota_evento(n.id, 'emitida', case when v_cargo_el is null then format('Nota %s emitida: %s, para pagar con tarjeta o Bizum por enlace.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0))
      else format('Nota %s emitida: %s, que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM/YYYY')) end,
    jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el), v_quien);
  return jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el,
    'frase', case when v_cargo_el is null then format('Emitida %s: %s para pagar con tarjeta o Bizum.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0))
      else format('Emitida %s: %s que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM')) end);
end $$;

create or replace function public.conta_extra_nota_anular(p_nota uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), ''); v_quien text := public.conta_nombre_actor(); v_nuevo text;
begin
  perform 1 from public.conta_enlace_pago where extra_nota_id = p_nota for update;
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null or not public.belongs_to_account(n.account_id) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(n.account_id) then raise exception 'Solo un administrador o un encargado anula la nota de un trabajo extra.' using errcode = '42501'; end if;
  if v_motivo is null then raise exception 'Para anular, di el motivo.' using errcode = '22023'; end if;
  if n.estado in ('cancelada', 'anulada') then return jsonb_build_object('nota', n.id, 'frase', 'Esa nota ya estaba quitada.'); end if;
  if n.estado not in ('preparada', 'emitida', 'avisada') or n.gc_cobro_id is not null then
    raise exception 'La nota % ya se cargó o se pagó: no se anula aquí.', coalesce(n.numero, 'sin número') using errcode = '22023';
  end if;
  v_nuevo := case when n.numero is null then 'cancelada' else 'anulada' end;
  update public.conta_enlace_pago set status = 'anulado' where extra_nota_id = n.id and status = 'abierto';
  update public.conta_extra_nota set estado = v_nuevo, anulada_motivo = v_motivo, updated_at = now() where id = n.id;
  update public.conta_cargo_extra set anulado_at = coalesce(anulado_at, now()), anulado_motivo = coalesce(anulado_motivo, v_motivo) where id = n.cargo_extra_id;
  perform public._conta_extra_nota_evento(n.id, v_nuevo, format('%s: %s.', case when v_nuevo = 'anulada' then 'Nota ' || n.numero || ' anulada' else 'Nota quitada antes de emitir' end, v_motivo),
    jsonb_build_object('motivo', v_motivo), v_quien);
  return jsonb_build_object('nota', n.id, 'estado', v_nuevo,
    'frase', case when v_nuevo = 'anulada' then format('Anulada %s: no se cobrará.', n.numero) else 'Quitada: no se cobrará.' end);
end $$;

create or replace function public.conta_extra_nota_avisada(p_nota uuid, p_total_cent integer, p_cargo_el date, p_para text, p_gmail text, p_por_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota;
begin
  select * into n from public.conta_extra_nota where id = p_nota for update;
  if n.id is null then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if n.estado not in ('emitida', 'avisada') then raise exception 'La nota % no está por avisar (está «%»).', coalesce(n.numero, n.id::text), n.estado using errcode = '22023'; end if;
  if n.numero is null or (n.cargo_el is null and n.medio = 'domiciliacion') then raise exception 'La nota no está emitida: no se avisa.' using errcode = '22023'; end if;
  if p_total_cent is distinct from n.total_cent or p_cargo_el is distinct from n.cargo_el then
    raise exception 'Lo avisado (% el %) no es la nota (% el %): no se apunta.', p_total_cent, p_cargo_el, n.total_cent, n.cargo_el using errcode = '22023';
  end if;
  update public.conta_extra_nota set estado = 'avisada', aviso_at = now(), updated_at = now() where id = n.id;
  perform public._conta_extra_nota_evento(n.id, 'avisada',
    case when n.cargo_el is null then format('Aviso con enlace de pago %s enviado a %s (%s).', n.numero, coalesce(p_para, '—'), public._conta_gestoria_euros(n.total_cent / 100.0))
         else format('Aviso de cargo %s enviado a %s (%s, cargo el %s).', n.numero, coalesce(p_para, '—'), public._conta_gestoria_euros(n.total_cent / 100.0), to_char(n.cargo_el, 'DD/MM')) end,
    jsonb_build_object('para', p_para, 'gmail', p_gmail, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el), coalesce(p_por_name, 'Sumied'));
  return jsonb_build_object('numero', n.numero, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el);
end $$;

create or replace function public._conta_trabajo_extra_pausar_tras_devolucion()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_x record; v_y record; v_n int := 0; v_emit int := 0;
begin
  if new.gc_estado is not distinct from old.gc_estado or new.gc_estado not in ('failed', 'charged_back') then return new; end if;
  for v_x in select e.trabajo_id, e.plazo, e.company_id, e.party_id from public.conta_cargo_extra e
              where e.company_id = new.company_id and e.party_id = new.party_id and e.mes = new.mes and e.anulado_at is null and e.trabajo_id is not null
                and e.estado_aprobacion in ('no_hace_falta', 'aprobado') and e.pausado_at is null loop
    for v_y in select * from public.conta_cargo_extra e where e.trabajo_id = v_x.trabajo_id and e.plazo > v_x.plazo and e.anulado_at is null and e.pausado_at is null and e.medio = 'domiciliacion' loop
      -- Un plazo cuya nota ya está emitida no se puede frenar aquí: se avisa en el evento y lo decide una persona.
      if exists (select 1 from public.conta_recibo r where r.company_id = v_y.company_id and r.party_id = v_y.party_id and r.mes = v_y.mes and (r.numero is not null or r.estado <> 'preparado')) then
        v_emit := v_emit + 1; continue;
      end if;
      update public.conta_cargo_extra set pausado_at = now(), pausado_motivo = format('El plazo %s del mismo trabajo se devolvió (nota de %s).', v_x.plazo, new.mes) where id = v_y.id;
      -- Su nota, si no está emitida, suelta la línea: se la toca para que el disparador la recalcule.
      update public.conta_recibo set lineas = lineas, decision = case when decision = 'este_mes_no' then decision else 'pendiente' end, updated_at = now()
       where company_id = v_y.company_id and party_id = v_y.party_id and mes = v_y.mes and numero is null and estado = 'preparado';
      v_n := v_n + 1;
    end loop;
  end loop;
  if v_n > 0 or v_emit > 0 then
    perform public._conta_cobro_evento(new.id, 'trabajo_extra_pausado', format('Se devolvió esta nota: %s plazo(s) siguientes de su trabajo extra quedan en pausa hasta que una persona los reanude.%s', v_n,
        case when v_emit > 0 then format(' Ojo: %s plazo(s) siguientes ya están en una nota emitida y no se pueden pausar; revísalos.', v_emit) else '' end),
      jsonb_build_object('plazos_pausados', v_n, 'plazos_ya_emitidos', v_emit), 'Sumied');
  end if;
  return new;
end $$;

create or replace function public.conta_trabajo_extra_reanudar(p_trabajo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x public.conta_cargo_extra; v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_n int := 0;
begin
  select account_id into v_cuenta from public.conta_cargo_extra where trabajo_id = p_trabajo limit 1;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese trabajo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado reanuda un trabajo extra.' using errcode = '42501'; end if;
  for v_x in select * from public.conta_cargo_extra where trabajo_id = p_trabajo and anulado_at is null and pausado_at is not null order by plazo for update loop
    update public.conta_cargo_extra set pausado_at = null, pausado_motivo = null where id = v_x.id;
    if v_x.estado_aprobacion in ('no_hace_falta', 'aprobado') and v_x.medio = 'domiciliacion' then
      perform public._conta_cargo_extra_tocar_nota(v_x.company_id, v_x.party_id, v_x.mes, v_x.id, v_x.concepto, v_x.base_cent, v_x.total_cent, v_quien);
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then return jsonb_build_object('trabajo_id', p_trabajo, 'reanudados', 0, 'frase', 'Ese trabajo no tenía plazos en pausa.'); end if;
  return jsonb_build_object('trabajo_id', p_trabajo, 'reanudados', v_n, 'frase', format('Reanudado: %s plazo(s) vuelven a sus notas.', v_n));
end $$;

create or replace function public.conta_envio_factura_extra_empezar(p_invoice uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n public.conta_extra_nota; v_antes jsonb; v_e jsonb;
begin
  select * into n from public.conta_extra_nota where invoice_id = p_invoice and numero is not null limit 1;
  if n.id is null then raise exception 'Esa factura no es de una nota de trabajo extra.' using errcode = 'P0002'; end if;
  if coalesce(n.enviado_por, case when n.medio = 'enlace' then n.emitida_por end) is null then raise exception 'No se sabe quién mandó el cargo de la nota %: la factura se envía en su nombre.', n.numero using errcode = '23514'; end if;
  v_antes := public._conta_cobro_como(coalesce(n.enviado_por, case when n.medio = 'enlace' then n.emitida_por end), n.account_id);
  begin
    v_e := public.conta_envio_factura_empezar(p_invoice, false, 'Sumied (al cobrarse la ' || n.numero || ')');
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  return v_e || jsonb_build_object('nota', n.numero);
end $$;
