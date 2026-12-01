-- supabase/migrations/20261130T2120_r23m_suplido_recibido_y_lineas.sql
-- cambia: public.conta_qbo_relacion_del_mes · prueba: supabase/staging/sql/20261130_r23m_suplido_recibido_prueba.sql
-- cambia: public.conta_factura_correccion_guardar · prueba: supabase/staging/sql/20261130_r23m_suplido_recibido_prueba.sql
-- cambia: public.conta_factura_correccion_deshacer · prueba: supabase/staging/sql/20261130_r23m_suplido_recibido_prueba.sql
-- cambia: public.conta_banco_decision · prueba: supabase/staging/sql/20261130_r23m_suplido_recibido_prueba.sql
--
-- R23m (30/11) · Dos piezas de «Facturar el mes» de QBO, las dos con lo que QBO contestó sobre los cobros de noviembre:
--
-- A · EL SUPLIDO RECIBIDO (regla de QBO, Anny, 30/11): lo que un cliente paga por adelantado para un trámite que QBO paga
--     por él (notaría, registro…) NO se factura al cobrarlo. Va a una cuenta de pasivo 555 a nombre del cliente o de la
--     sociedad («Suplidos <nombre>», como las 23 que QBO ya tiene) y, cuando acaba el trámite, se factura la parte de
--     suplido y la de ingreso (como la 1/2516). Por eso:
--       1 · conta_banco_decision (CAMBIA): la decisión «suplido_recibido» de un cobro del banco o con tarjeta que aún no
--           está en ninguna línea, con su 555 (cuenta_id), a nombre de quién (titular) y su asiento propuesto (asiento_id).
--       2 · _conta_qbo_cuenta_555 (AÑADE): la 555 de ese nombre (la elegida; la única que lo lleva; o una nueva
--           «Suplidos <nombre>», la siguiente libre, como la 521 del R23d). conta_qbo_cuentas_555 (AÑADE, solo lee): las 555
--           de la empresa con su saldo, las de ese nombre primero, y la siguiente libre, para elegir en pantalla.
--       3 · _conta_qbo_suplido_asiento (AÑADE): el asiento PROPUESTO del cobro: debe la 572 del banco donde entró el dinero
--           (el del abono, si fue con tarjeta), haber la 555. Serie 4, como los cobros de GoCardless (X33). Lo valida una
--           persona. _conta_qbo_suplido_asiento_quitar (AÑADE): lo quita mientras sea una propuesta; validado, para.
--       4 · conta_banco_suplido_recibido y conta_banco_suplido_recibido_deshacer (AÑADEN): «Es un suplido recibido» en
--           Pendientes, para un cobro que aún no está en ninguna línea (si lo está, se dice dónde se marca), y deshacerlo.
--       5 · conta_factura_correccion_guardar y _deshacer (CAMBIAN, misma firma, con respaldo): «No se factura» acepta el
--           motivo «suplido_recibido» (en «Revisar las facturas › Corregir»): la línea sale de la factura y va a la 555,
--           con su asiento propuesto; al deshacer, el asiento se va con ella.
-- B · UN COBRO, VARIAS LÍNEAS: conta_banco_decision_linea (AÑADE). Una decisión de facturar con varias líneas, cada una con
--     su concepto de Cegid (y su serie: Contasimple va en la 3), su texto y sus céntimos; suman lo cobrado menos lo que
--     paga facturas que ya existen. La línea 1 es la clave del cobro y las demás «<clave>:l2»…«:l9».
-- C · conta_qbo_relacion_del_mes (CAMBIA, misma firma, con respaldo): una tercera salida para un cobro, «Suplido recibido: a
--     la 555 de X» (ni factura ni pago de factura), que cuenta en el cuadre al céntimo; las líneas «:l2»…«:l9»; y
--     «pagos_a_cuenta»: cada factura que ya existía y se paga en parte este mes (Julio, 30/11: Tejera paga 100 € de la
--     1/2275 y le quedan 21 €), con su total, lo pagado este mes, lo pagado antes a cuenta (lo apuntado en Sumied) y lo
--     que le queda, para la lista de facturas de QBO.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido.
-- sin hueco: el fichero no retira ningún asiento ni resumen del día al aplicarse. Solo _conta_qbo_suplido_asiento_quitar
-- borra, cuando una persona deshace o cambia un suplido recibido, SU asiento propuesto (nunca uno validado), que no es de
-- ningún día de ventas.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2120_r23m_suplido_recibido_y_lineas.down.sql

do $previa$ begin
  if to_regclass('public.conta_banco_decision_parte') is null then
    raise exception 'R23m · 2120: falta la tanda 1 del R23l (conta_banco_decision_parte): primero su real.';
  end if;
end $previa$;

-- A1 · La decisión «suplido recibido»
-- Sin claves ajenas a company_account ni a journal_entry: no se bloquea el plan contable ni los asientos al aplicarse (el
-- 30/11 el ensayo de staging perdió la conexión esperando ese cerrojo). Lo comprueban las funciones que las escriben.
alter table public.conta_banco_decision add column if not exists cuenta_id uuid;
alter table public.conta_banco_decision add column if not exists titular text check (titular is null or length(titular) between 1 and 120);
alter table public.conta_banco_decision add column if not exists asiento_id uuid;
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_decision_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_decision_check
  check (decision = any (array['paga_factura', 'facturar', 'no_es_cobro', 'suplido_recibido']));
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_suplido_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_suplido_check
  check ((decision = 'suplido_recibido') = (cuenta_id is not null and titular is not null));
comment on column public.conta_banco_decision.cuenta_id is 'R23m · Un suplido recibido: la 555 a la que va.';
comment on column public.conta_banco_decision.titular is 'R23m · Un suplido recibido: a nombre de quién (el cliente o la sociedad).';
comment on column public.conta_banco_decision.asiento_id is 'R23m · Un suplido recibido: su asiento propuesto (banco → 555).';

-- B · Las líneas de una decisión de facturar
create table if not exists public.conta_banco_decision_linea (
  company_id  uuid not null,
  clave       text not null,
  n           smallint not null check (n between 1 and 9),
  concepto    text not null check (concepto ~ '^[0-9A-Z]{1,5}$'),
  texto       text check (texto is null or length(texto) <= 250),
  cent        bigint not null check (cent > 0),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  quien       text,
  at          timestamptz not null default now(),
  primary key (company_id, clave, n),
  foreign key (company_id, clave) references public.conta_banco_decision (company_id, clave) on delete cascade
);
comment on table public.conta_banco_decision_linea is
  'R23m · Las líneas de una decisión de facturar un cobro del banco o con tarjeta (conta_banco_decision): concepto de Cegid, texto y céntimos de cada una. La 1 lleva la clave del cobro y las demás «<clave>:l<n>».';
alter table public.conta_banco_decision_linea enable row level security;
drop policy if exists conta_banco_decision_linea_leer on public.conta_banco_decision_linea;
create policy conta_banco_decision_linea_leer on public.conta_banco_decision_linea for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_banco_decision_linea from anon;
grant select on public.conta_banco_decision_linea to authenticated;
grant all on public.conta_banco_decision_linea to service_role;

-- A2 · La 555 de un nombre
create or replace function public._conta_qbo_cuentas_555(p_company uuid, p_titular text)
returns table (id uuid, code text, name text, saldo_cent bigint, coincide boolean) language sql stable security definer set search_path = public as $cuenta$
  select a.id, a.code, a.name,
         coalesce((select round(sum(l.credit - l.debit) * 100)::bigint from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                    where l.company_account_id = a.id and e.status = 'validado'), 0),
         public.compras_nombre_norm(p_titular) is not null
           and ' ' || coalesce(public.compras_nombre_norm(a.name), '') || ' ' like '% ' || public.compras_nombre_norm(p_titular) || ' %'
    from public.company_account a
   where a.company_id = p_company and a.code like '555%' and a.code <> '55500000' and a.status = 'activa'
   order by 5 desc, a.code $cuenta$;
revoke all on function public._conta_qbo_cuentas_555(uuid, text) from public, anon, authenticated;

create or replace function public._conta_qbo_cuenta_555(p_company uuid, p_titular text, p_elegida uuid, p_crear boolean, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $cuenta$
declare v_id uuid; v_n int; v_lista text; v_r jsonb; v_t text := nullif(regexp_replace(trim(coalesce(p_titular, '')), '\s+', ' ', 'g'), '');
begin
  if p_elegida is not null then
    select id into v_id from public.company_account where id = p_elegida and company_id = p_company and code like '555%' and code <> '55500000' and status = 'activa';
    if v_id is null then raise exception 'La cuenta elegida para el suplido recibido no es una 555 activa de esta empresa.' using errcode = '23514'; end if;
    return v_id;
  end if;
  if v_t is null then raise exception 'Falta a nombre de quién es el suplido.' using errcode = '22023'; end if;
  select count(*) into v_n from public._conta_qbo_cuentas_555(p_company, v_t) x where x.coincide;
  if v_n = 1 then select x.id into v_id from public._conta_qbo_cuentas_555(p_company, v_t) x where x.coincide; return v_id; end if;
  if v_n > 1 then
    select string_agg(x.code || ' (' || x.name || ')', ', ' order by x.code) into v_lista from public._conta_qbo_cuentas_555(p_company, v_t) x where x.coincide;
    raise exception 'Hay varias 555 de «%»: %. Elige la cuenta en pantalla.', v_t, v_lista using errcode = '23514';
  end if;
  if not p_crear then return null; end if;
  v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');
  return (v_r->>'id')::uuid;
end $cuenta$;
comment on function public._conta_qbo_cuenta_555(uuid, text, uuid, boolean, text) is
  'R23m · Interna: la 555 de un suplido recibido: la elegida, la única que lleva ese nombre, o (con p_crear) una nueva «Suplidos <nombre>», la siguiente libre.';
revoke all on function public._conta_qbo_cuenta_555(uuid, text, uuid, boolean, text) from public, anon, authenticated;

create or replace function public.conta_qbo_cuentas_555(p_company uuid, p_titular text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $cuenta$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'siguiente', public.company_account_siguiente(p_company, '555', coalesce((select length(code) from public.company_account where company_id = p_company limit 1), 8)),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'saldo_cent', x.saldo_cent, 'coincide', x.coincide))
                          from public._conta_qbo_cuentas_555(p_company, p_titular) x), '[]'::jsonb));
end $cuenta$;
comment on function public.conta_qbo_cuentas_555(uuid, text) is
  'R23m · Las 555 de la empresa (sin la genérica 55500000) con su saldo acreedor, las que llevan ese nombre primero, y el código de la siguiente libre. Solo lee.';
revoke all on function public.conta_qbo_cuentas_555(uuid, text) from public, anon;
grant execute on function public.conta_qbo_cuentas_555(uuid, text) to authenticated;

-- A3 · El asiento propuesto: banco → 555
create or replace function public._conta_qbo_suplido_asiento(p_company uuid, p_clave text, p_cent bigint, p_cta555 uuid, p_titular text, p_quien text)
returns uuid language plpgsql security definer set search_path = public as $propuesta$
declare v_mov uuid; v_ta uuid; v_fecha date; v_572 text; v_555 text; v_r jsonb;
begin
  if p_clave like 'mov:%' then
    v_mov := substr(p_clave, 5)::uuid;
  elsif p_clave like 'tpv:%' then
    select t.movement_id into v_mov from public.conta_banco_cobro_tarjeta t
     where t.company_id = p_company and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = p_clave;
    if v_mov is null then raise exception 'Ese pago con tarjeta aún no ha entrado en el banco: el suplido se apunta cuando llegue el abono.' using errcode = '23514'; end if;
  else
    raise exception 'Un suplido recibido es un cobro del banco o con tarjeta.' using errcode = '22023';
  end if;
  select m.treasury_account_id, m.op_date into v_ta, v_fecha from public.bank_movement m where m.id = v_mov and m.company_id = p_company;
  if v_ta is null then raise exception 'No encuentro la entrada del banco de ese cobro.' using errcode = 'P0002'; end if;
  v_572 := public._bank_cuenta_572(v_ta);
  if v_572 is null then raise exception 'El banco donde entró ese cobro no tiene su 572.' using errcode = '23514'; end if;
  select code into v_555 from public.company_account where id = p_cta555 and company_id = p_company;
  v_r := public._journal_entry_proponer(p_company,
    jsonb_build_object('series', 4, 'fecha', v_fecha, 'source_type', 'customer_payment',
      'source_id', md5(p_company::text || ':suplido_recibido:' || p_clave)::uuid,
      'concepto', 'Suplido recibido · ' || p_titular, 'confianza', 'seguro',
      'porque', 'Suplido recibido de un cliente (regla de QBO del 30/11): no se factura al cobrarlo; va a su 555 hasta que acabe el trámite.'),
    jsonb_build_array(
      jsonb_build_object('cuenta', v_572, 'debe', p_cent / 100.0, 'haber', 0, 'concepto', 'Suplido recibido · ' || p_titular, 'comun', true),
      jsonb_build_object('cuenta', v_555, 'debe', 0, 'haber', p_cent / 100.0, 'concepto', 'Suplido recibido · ' || p_titular, 'comun', true)),
    null, p_quien, auth.uid());
  return (v_r->>'id')::uuid;
end $propuesta$;
comment on function public._conta_qbo_suplido_asiento(uuid, text, bigint, uuid, text, text) is
  'R23m · Interna: el asiento PROPUESTO de un suplido recibido: debe la 572 del banco donde entró (el del abono, si fue con tarjeta), haber la 555. Serie 4. Lo valida una persona.';
revoke all on function public._conta_qbo_suplido_asiento(uuid, text, bigint, uuid, text, text) from public, anon, authenticated;

create or replace function public._conta_qbo_suplido_asiento_quitar(p_entry uuid)
returns void language plpgsql security definer set search_path = public as $quita$
declare v_e public.journal_entry;
begin
  if p_entry is null then return; end if;
  select * into v_e from public.journal_entry where id = p_entry for update;
  if v_e.id is null then return; end if;
  if v_e.status not in ('propuesto', 'borrador') then
    raise exception 'El asiento del suplido recibido ya está validado (%/%): anúlalo antes de cambiarlo.', v_e.series, v_e.number using errcode = '23514';
  end if;
  delete from public.journal_entry where id = p_entry;
end $quita$;
comment on function public._conta_qbo_suplido_asiento_quitar(uuid) is
  'R23m · Interna: quita el asiento propuesto de un suplido recibido que se deshace o se cambia; si ya está validado, para.';
revoke all on function public._conta_qbo_suplido_asiento_quitar(uuid) from public, anon, authenticated;

-- A4 · «Es un suplido recibido» en Pendientes, y deshacerlo
create or replace function public.conta_banco_suplido_recibido(p_company uuid, p_clave text, p_titular text, p_cuenta uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $suplidorecibido$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_t text := nullif(regexp_replace(trim(coalesce(p_titular, '')), '\s+', ' ', 'g'), '');
  v_cent bigint; v_cta uuid; v_code text; v_nombre text; v_antes jsonb; v_asiento uuid; v_linea record;
begin
  if v_k is null or v_k !~ '^(mov|tpv):' then raise exception 'Un suplido recibido es un cobro del banco o con tarjeta.' using errcode = '22023'; end if;
  if v_t is null then raise exception 'Escribe a nombre de quién es el suplido (el cliente o la sociedad).' using errcode = '22023'; end if;
  if length(v_t) > 120 then raise exception 'El nombre es demasiado largo: como mucho 120 letras.' using errcode = '22023'; end if;
  if v_k like 'mov:%' then
    select round(b.importe * 100)::bigint into v_cent from public.conta_banco_cobro b where b.company_id = p_company and 'mov:' || b.movement_id = v_k;
  else
    select round(t.importe * 100)::bigint into v_cent from public.conta_banco_cobro_tarjeta t where t.company_id = p_company and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = v_k;
  end if;
  if v_cent is null then raise exception 'Ese cobro no es de esta empresa.' using errcode = 'P0002'; end if;
  select i.cliente, i.serie, i.mes into v_linea from public.conta_cegid_incidencia i
   where i.company_id = p_company and (i.origen_clave = v_k or i.gc_cobro_id = v_k) and i.estado in ('mandando', 'mandada', 'facturada') limit 1;
  if found then
    raise exception 'Este cobro ya está en la factura del cliente % (serie %): márcalo allí, en «Revisar las facturas» › Corregir › No se factura › Es un suplido recibido.', v_linea.cliente, v_linea.serie using errcode = '55000';
  end if;
  v_cta := public._conta_qbo_cuenta_555(p_company, v_t, p_cuenta, true, public.conta_nombre_actor());
  select code, name into v_code, v_nombre from public.company_account where id = v_cta;
  select to_jsonb(d) - 'company_id' - 'account_id' - 'clave' into v_antes from public.conta_banco_decision d where d.company_id = p_company and d.clave = v_k;
  perform public._conta_qbo_suplido_asiento_quitar(nullif(v_antes->>'asiento_id', '')::uuid);
  v_asiento := public._conta_qbo_suplido_asiento(p_company, v_k, v_cent, v_cta, v_t, public.conta_nombre_actor());
  delete from public.conta_banco_decision_linea where company_id = p_company and clave = v_k;
  delete from public.conta_banco_decision_parte where company_id = p_company and clave = v_k;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes, cuenta_id, titular, asiento_id)
  values (p_company, v_cuenta, v_k, 'suplido_recibido', null, null, null, null, public.conta_nombre_actor(), v_antes - 'asiento_id', v_cta, v_t, v_asiento)
  on conflict (company_id, clave) do update set decision = excluded.decision, concepto = null, cliente = null, texto = null, factura = null,
    quien = excluded.quien, at = now(), antes = excluded.antes, cuenta_id = excluded.cuenta_id, titular = excluded.titular, asiento_id = excluded.asiento_id;
  -- Sale de Pendientes (si estaba): ya está aplicado.
  update public.conta_factura_pendiente set resuelto_por = public.conta_nombre_actor(), resuelto_por_id = auth.uid(), resuelto_at = now(),
         resuelto_mes = greatest(mes, date_trunc('month', now() at time zone 'Europe/Madrid')::date)
   where company_id = p_company and clave = v_k and deshecho_at is null and resuelto_at is null;
  return jsonb_build_object('cuenta', v_code, 'asiento_id', v_asiento,
    'frase', format('Apuntado: es un suplido recibido de %s €. No se factura: va a la %s (%s), con su asiento propuesto banco → %s.',
      public._conta_qbo_eur(v_cent), v_code, v_nombre, v_code));
end $suplidorecibido$;
comment on function public.conta_banco_suplido_recibido(uuid, text, text, uuid) is
  'R23m · «Es un suplido recibido» de un cobro del banco o con tarjeta que aún no está en ninguna línea: su 555 (la elegida, la del nombre o una nueva), su asiento propuesto banco → 555, y fuera de Pendientes. Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_suplido_recibido(uuid, text, text, uuid) from public, anon;
grant execute on function public.conta_banco_suplido_recibido(uuid, text, text, uuid) to authenticated;

create or replace function public.conta_banco_suplido_recibido_deshacer(p_company uuid, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $deshacer$
declare v_d public.conta_banco_decision;
begin
  perform public._conta_gestoria_puede(p_company);
  select * into v_d from public.conta_banco_decision where company_id = p_company and clave = p_clave and decision = 'suplido_recibido' for update;
  if v_d.clave is null then raise exception 'Ese cobro no está apuntado como suplido recibido.' using errcode = 'P0002'; end if;
  perform public._conta_qbo_suplido_asiento_quitar(v_d.asiento_id);
  delete from public.conta_banco_decision where company_id = p_company and clave = p_clave;
  return jsonb_build_object('frase', 'Deshecho: ya no es un suplido recibido y su asiento propuesto se ha quitado. El cobro vuelve a estar por decidir.');
end $deshacer$;
comment on function public.conta_banco_suplido_recibido_deshacer(uuid, text) is
  'R23m · Deshace «Es un suplido recibido»: quita su asiento propuesto (validado, para) y la decisión. Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_suplido_recibido_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_banco_suplido_recibido_deshacer(uuid, text) to authenticated;

-- A5 · «No se factura › Es un suplido recibido» en «Revisar las facturas»
select public._respaldar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261130T2120_r23m_suplido_recibido_y_lineas');
create or replace function public.conta_factura_correccion_guardar(p_company uuid, p_mes date, p_serie text, p_cliente integer, p_clave text, p_tipo text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $guardar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_base numeric;
  v_d jsonb := '{}'::jsonb;
  v_concepto text; v_mesv text; v_texto text; v_t jsonb; v_suma numeric := 0; v_n int := 0; v_nombre text; v_imp numeric;
  v_motivo text; v_factura text; v_frase text;
  v_id uuid;
  v_dicho text;
  v_titular text; v_cta uuid; v_cta_code text; v_cta_nombre text; v_total bigint; v_origen text; v_asiento uuid; v_antes jsonb;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if v_k is null then raise exception 'Falta la línea de la factura.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Falta lo corregido.' using errcode = '22023'; end if;
  -- La línea: el cobro mandado vivo de ese cliente y esa serie, del mes de la factura.
  select i.base, round(i.total * 100)::bigint, coalesce(i.origen_clave, i.gc_cobro_id) into v_base, v_total, v_origen from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.gc_cobro_id = v_k and i.cliente = p_cliente and upper(trim(i.serie)) = v_s
     and i.mes = to_char(p_mes, 'YYYY-MM') and i.estado in ('mandando', 'mandada', 'facturada');
  if not found then raise exception 'Esa línea no está entre lo mandado del cliente % en la serie % de este mes.', p_cliente, v_s using errcode = 'P0002'; end if;

  if p_tipo = 'servicio' then
    v_concepto := nullif(trim(coalesce(p_datos->>'concepto', '')), '');
    v_mesv := nullif(trim(coalesce(p_datos->>'mes', '')), '');
    if v_concepto is not null then
      if v_concepto !~ '^[0-9]{1,6}$' then raise exception 'El servicio no es un concepto de Cegid.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('concepto', v_concepto);
    end if;
    if v_mesv is not null then
      if v_mesv !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes del servicio va como AAAA-MM.' using errcode = '22023'; end if;
      if to_date(v_mesv || '-01', 'YYYY-MM-DD') > p_mes or to_date(v_mesv || '-01', 'YYYY-MM-DD') < (p_mes - interval '24 months')::date then
        raise exception 'El mes del servicio tiene que ser de los dos años de antes de la factura, como mucho el de la factura.' using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('mes', v_mesv);
    end if;
    if p_datos ? 'trabajadores' and jsonb_typeof(p_datos->'trabajadores') = 'array' and jsonb_array_length(p_datos->'trabajadores') > 0 then
      for v_t in select * from jsonb_array_elements(p_datos->'trabajadores') loop
        v_nombre := nullif(regexp_replace(trim(coalesce(v_t->>'nombre', '')), '\s+', ' ', 'g'), '');
        if v_nombre is null then raise exception 'Escribe el nombre de cada trabajador.' using errcode = '22023'; end if;
        if length(v_nombre) > 80 then raise exception 'El nombre de un trabajador es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
        begin v_imp := (v_t->>'importe')::numeric; exception when others then v_imp := null; end;
        if v_imp is null or v_imp <= 0 or v_imp <> round(v_imp, 2) then raise exception 'El importe de % va en euros, de más de 0 y con dos decimales.', v_nombre using errcode = '22023'; end if;
        v_suma := v_suma + v_imp; v_n := v_n + 1;
        if v_n > 50 then raise exception 'Como mucho 50 trabajadores en una línea.' using errcode = '22023'; end if;
      end loop;
      if v_base is null or v_suma <> v_base then
        raise exception 'Los trabajadores suman %, y la línea es de % (sin IVA): tienen que sumar lo mismo.', public._conta_gestoria_euros(v_suma), public._conta_gestoria_euros(coalesce(v_base, 0)) using errcode = '22023';
      end if;
      v_d := v_d || jsonb_build_object('trabajadores', (select jsonb_agg(jsonb_build_object('nombre', regexp_replace(trim(x->>'nombre'), '\s+', ' ', 'g'), 'importe', round((x->>'importe')::numeric, 2)))
        from jsonb_array_elements(p_datos->'trabajadores') x));
    end if;
    -- R22g · «Añadir un texto»: sale en la factura del cliente detrás del mes. Una línea, como mucho 80 letras.
    if coalesce(p_datos->>'texto', '') ~ '[[:cntrl:]]' then raise exception 'El texto va en una sola línea.' using errcode = '22023'; end if;
    v_texto := nullif(regexp_replace(trim(coalesce(p_datos->>'texto', '')), '\s+', ' ', 'g'), '');
    if v_texto is not null then
      if length(v_texto) > 80 then raise exception 'El texto es demasiado largo: como mucho 80 letras.' using errcode = '22023'; end if;
      v_d := v_d || jsonb_build_object('texto', v_texto);
    end if;
    if v_d = '{}'::jsonb then raise exception 'No has cambiado nada: elige el servicio, el mes, los trabajadores o escribe un texto.' using errcode = '22023'; end if;
    v_dicho := format('Apuntada la corrección de la línea en la factura del cliente %s.', p_cliente);
  else
    v_motivo := p_datos->>'motivo';
    if v_motivo = 'ya_facturado' then
      v_factura := nullif(trim(coalesce(p_datos->>'factura', '')), '');
      if v_factura is null then raise exception 'Escribe en qué factura está ya (por ejemplo 2026/1/0412).' using errcode = '22023'; end if;
      if length(v_factura) > 30 then raise exception 'El número de la factura es demasiado largo: como mucho 30 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'factura', v_factura);
      v_dicho := format('Apuntado: la línea no se factura, ya está en la %s. Sale de la factura del cliente %s.', v_factura, p_cliente);
    elsif v_motivo = 'no_es_cliente' then
      v_frase := nullif(regexp_replace(trim(coalesce(p_datos->>'frase', '')), '\s+', ' ', 'g'), '');
      if v_frase is null then raise exception 'Escribe en una frase qué es este cobro.' using errcode = '22023'; end if;
      if length(v_frase) > 200 then raise exception 'La frase es demasiado larga: como mucho 200 letras.' using errcode = '22023'; end if;
      v_d := jsonb_build_object('motivo', v_motivo, 'frase', v_frase);
      v_dicho := format('Apuntado: la línea no se factura, no es de un cliente («%s»). Sale de la factura del cliente %s.', v_frase, p_cliente);
    elsif v_motivo = 'suplido_recibido' then
      -- R23m · Regla de QBO (30/11): un suplido recibido no se factura al cobrarlo. Va a la 555 a nombre del cliente o de la
      -- sociedad (la elegida, la suya o una nueva «Suplidos <nombre>»), con su asiento propuesto banco → 555.
      v_titular := nullif(regexp_replace(trim(coalesce(p_datos->>'titular', '')), '\s+', ' ', 'g'), '');
      if v_titular is null then raise exception 'Escribe a nombre de quién es el suplido (el cliente o la sociedad).' using errcode = '22023'; end if;
      if length(v_titular) > 120 then raise exception 'El nombre es demasiado largo: como mucho 120 letras.' using errcode = '22023'; end if;
      v_cta := public._conta_qbo_cuenta_555(p_company, v_titular, nullif(p_datos->>'cuenta_id', '')::uuid, true, public.conta_nombre_actor());
      select code, name into v_cta_code, v_cta_nombre from public.company_account where id = v_cta;
      -- Si ya había otro suplido recibido en esta línea, su asiento propuesto se va con él.
      select datos into v_antes from public.conta_factura_correccion
       where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = 'no_se_factura' and deshecho_at is null;
      perform public._conta_qbo_suplido_asiento_quitar(nullif(v_antes->>'asiento_id', '')::uuid);
      v_asiento := public._conta_qbo_suplido_asiento(p_company, v_origen, v_total, v_cta, v_titular, public.conta_nombre_actor());
      v_d := jsonb_build_object('motivo', v_motivo, 'titular', v_titular, 'cuenta_id', v_cta, 'cuenta', v_cta_code, 'asiento_id', v_asiento);
      v_dicho := format('Apuntado: la línea no se factura, es un suplido recibido. Va a la %s (%s), con su asiento propuesto. Sale de la factura del cliente %s.', v_cta_code, v_cta_nombre, p_cliente);
    else
      raise exception 'Di por qué no se factura: ya estaba facturado, no es de un cliente o es un suplido recibido.' using errcode = '22023';
    end if;
  end if;

  -- R23m · La que se sustituye, si era un suplido recibido de otra vez, deja su asiento propuesto.
  if p_tipo = 'no_se_factura' and v_motivo <> 'suplido_recibido' then
    perform public._conta_qbo_suplido_asiento_quitar((select nullif(c.datos->>'asiento_id', '')::uuid from public.conta_factura_correccion c
      where c.company_id = p_company and c.mes = p_mes and c.serie = v_s and c.cliente = p_cliente and c.clave = v_k and c.tipo = 'no_se_factura' and c.deshecho_at is null));
  end if;
  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_cuenta, p_company, p_mes, p_cliente, v_s, v_k, p_tipo, v_d, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', v_dicho);
end $guardar$;

comment on function public.conta_factura_correccion_guardar(uuid, date, text, integer, text, text, jsonb) is
  'R22f · «Corregir» una línea de una factura de QBO: el servicio o el mes (y los trabajadores de la laboral, que suman la base al céntimo), o que no se factura (ya facturado, con la factura; o no es de un cliente, con qué es). R22g · Y «Añadir un texto» (datos.texto, una línea, como mucho 80 letras), que sale en la factura detrás del mes. Una viva por línea y tipo; la anterior queda deshecha. R23m: o un suplido recibido (datos.titular y, si se elige, datos.cuenta_id), que va a la 555 con su asiento propuesto. Solo quien puede en la gestoría.';

select public._respaldar_funcion('public.conta_factura_correccion_deshacer(uuid,date,text,int,text,text)', '20261130T2120_r23m_suplido_recibido_y_lineas');
create or replace function public.conta_factura_correccion_deshacer(p_company uuid, p_mes date, p_serie text, p_cliente int, p_clave text, p_tipo text)
returns jsonb language plpgsql security definer set search_path = public as $deshacer$
declare
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_n int;
begin
  perform public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_k is null or coalesce(p_cliente, 0) <= 0 then raise exception 'Faltan la serie, el cliente o la línea.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('servicio', 'no_se_factura', 'cliente') then raise exception 'Esa corrección no existe.' using errcode = '22023'; end if;
  -- R23m · Un suplido recibido deshecho se lleva su asiento propuesto (si ya está validado, para: se anula antes).
  perform public._conta_qbo_suplido_asiento_quitar((select nullif(c.datos->>'asiento_id', '')::uuid from public.conta_factura_correccion c
    where c.company_id = p_company and c.mes = p_mes and c.serie = v_s and c.cliente = p_cliente and c.clave = v_k and c.tipo = p_tipo and c.deshecho_at is null
      and c.datos->>'motivo' = 'suplido_recibido'));
  update public.conta_factura_correccion set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and tipo = p_tipo and deshecho_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Esa línea no tiene esa corrección.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', case p_tipo
    when 'no_se_factura' then format('Deshecho: la línea vuelve a la factura del cliente %s.', p_cliente)
    else format('Deshecha la corrección: la línea vuelve a salir como viene en la factura del cliente %s.', p_cliente) end);
end $deshacer$;

-- C · La relación del mes, con el suplido recibido, las líneas «:l2»…«:l9» y los pagos a cuenta
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2120_r23m_suplido_recibido_y_lineas');
create or replace function public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_m text; v_fin date; v_r record; v_partes jsonb; v_cobros jsonb := '[]'::jsonb; v_fuera jsonb := '[]'::jsonb;
  v_imp bigint; v_nueva bigint; v_exist bigint; v_fue bigint; v_resto bigint; v_i record; v_num text; v_tpv jsonb := '{}'::jsonb;
  v_cobrado bigint := 0; v_t_nueva bigint := 0; v_t_exist bigint := 0; v_t_pend bigint := 0; v_t_dif bigint := 0;
  v_facturas jsonb; v_total_f bigint; v_motivo text; v_prop text; v_rec record; v_todos boolean; v_n_rec int; v_x jsonb;
  v_cli int; v_nombre text; v_mesant date;
  v_claves text[]; v_supl bigint; v_t_supl bigint := 0; v_cta text; v_pagos jsonb := '[]'::jsonb; v_acuenta jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  v_m := to_char(p_mes, 'YYYY-MM'); v_fin := (p_mes + interval '1 month')::date; v_mesant := (p_mes - interval '1 month')::date;

  -- Las facturas de Cegid con su número entero («2026/1/2745») y su día.
  -- Los pagos con tarjeta que el CRM da por facturados: su factura de Cegid. Primero, con su cliente: la del mismo cliente
  -- e importe más cercana en el tiempo (hasta 62 días antes o 20 después: la factura final se hace después del pago) (y que ese pago sea también el más cercano para ella). Después, sin cliente: la
  -- única de ese importe y ese mismo día, si ningún otro pago la pide. Si no, sin número, con las posibles.
  with tpv as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, (t.pagado_en at time zone 'Europe/Madrid')::date dia, round(t.importe * 100)::bigint cent,
           coalesce(d.cliente, cc.codigo_cliente, t.cegid_codigo) cliente
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
      left join public.conta_cobro_cliente cc on cc.company_id = t.company_id and cc.party_id = t.party_id
     where t.company_id = p_company and t.movement_id is not null and t.etapa = 'factura_final' and d.clave is null
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
  ), fac as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo num, f.serie || '/' || f.codigo corto, f.cliente, round(f.total * 100)::bigint cent, to_date(f.fecha_cegid::text, 'YYYYMMDD') dia
      from public.conta_cegid_factura f where f.company_id = p_company and f.fecha_cegid between 19000101 and 29991231 and f.total is not null
  ), usadas as (
    select d.factura corto from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
    union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company
  ), a as (
    select t.clave, f.num, row_number() over (partition by t.clave order by abs(f.dia - t.dia), f.num) rc,
           row_number() over (partition by f.num order by abs(f.dia - t.dia), t.clave) rf
      from tpv t join fac f on f.cliente = t.cliente and f.cent = t.cent and f.dia between t.dia - 62 and t.dia + 20
     where t.cliente is not null and f.corto not in (select corto from usadas)
  ), pa as (select clave, num from a where rc = 1 and rf = 1),
  b as (
    select t.clave, f.num, count(*) over (partition by t.clave) nc, count(*) over (partition by f.num) nf
      from tpv t join fac f on f.cent = t.cent and f.dia = t.dia
     where t.clave not in (select clave from pa) and f.num not in (select num from pa) and f.corto not in (select corto from usadas)
  ), pb as (select clave, num from b where nc = 1 and nf = 1),
  posibles as (
    select t.clave, string_agg(distinct f.num, ', ') lista
      from tpv t join fac f on f.cent = t.cent and f.dia between t.dia - 31 and t.dia + 20 and (t.cliente is null or f.cliente = t.cliente)
     where t.clave not in (select clave from pa union select clave from pb) and f.corto not in (select corto from usadas)
       and f.num not in (select num from pa union select num from pb)
     group by t.clave
  )
  select coalesce(jsonb_object_agg(t.clave, jsonb_build_object('num', coalesce(pa.num, pb.num), 'por', case when pa.num is not null then 'cliente' when pb.num is not null then 'importe' end,
           'posibles', po.lista)), '{}'::jsonb) into v_tpv
    from tpv t left join pa on pa.clave = t.clave left join pb on pb.clave = t.clave left join posibles po on po.clave = t.clave;

  -- Los cobros del mes: GoCardless, banco (sin el abono del TPV ni la vía «otra») y tarjeta (cada pago con su abono);
  -- y los de meses de antes que se resolvieron para facturarse en este.
  for v_r in
    with gc as (
      select g.gc_id clave, 'GoCardless'::text via, 'gc'::text tipo, g.fecha, round(g.importe * 100)::bigint cent, array[g.gc_id] claves,
             (select c.codigo_cliente from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
                join public.conta_cobro_cliente c on c.company_id = mm.company_id and c.party_id = gcl.party_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id and c.codigo_cliente is not null limit 1) cliente_ficha,
             (select gcl.party_id from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id limit 1) party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, null::date mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= p_mes and g.fecha < v_fin and g.estado in ('confirmed', 'paid_out')
    ), bc as (
      select 'mov:' || b.movement_id clave, 'Banco'::text via, 'banco'::text tipo, b.fecha, round(b.importe * 100)::bigint cent,
             array['mov:' || b.movement_id, 'mov:' || b.movement_id || ':recargo'] || array(select 'mov:' || b.movement_id || ':l' || g from generate_series(2, 9) g) || coalesce((select array_agg(r.gc_id) from public.conta_banco_cobro_recibo r where r.company_id = b.company_id and r.movement_id = b.movement_id), '{}') claves,
             (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = b.company_id and c.party_id = b.party_id) cliente_ficha, b.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, null::text etapa, b.estado, b.via via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = b.company_id and pt.clave = 'mov:' || b.movement_id and d.clave is not null) dpartes, d.cuenta_id dcuenta, d.titular dtitular
        from public.conta_banco_cobro b left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
       where b.company_id = p_company and b.mes = p_mes and b.estado <> 'tarjeta' and b.via <> 'otra'
    ), tj as (
      select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, 'Tarjeta'::text via, 'tarjeta'::text tipo, (t.pagado_en at time zone 'Europe/Madrid')::date fecha,
             round(t.importe * 100)::bigint cent, array[public._conta_qbo_clave_tpv(t.pagado_en, t.importe)]
               || array(select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) || ':l' || g from generate_series(2, 9) g) claves,
             coalesce((select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = t.company_id and c.party_id = t.party_id), t.cegid_codigo) cliente_ficha, t.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, t.etapa, t.estado, null::text via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = t.company_id and pt.clave = d.clave) dpartes, d.cuenta_id dcuenta, d.titular dtitular
        from public.conta_banco_cobro_tarjeta t left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
       where t.company_id = p_company and t.movement_id is not null
         and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
    ), antes as (
      select p.clave, case when p.clave like 'mov:%' then 'Banco' when p.clave like 'tpv:%' then 'Tarjeta' else 'GoCardless' end via, 'antes'::text tipo, p.mes fecha,
             round(p.importe * 100)::bigint cent, array[p.clave, regexp_replace(p.clave, '^gc:', ''), p.clave || ':recargo'] claves, null::int cliente_ficha, null::uuid party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, p.mes mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular
        from public.conta_factura_pendiente p
       where p.company_id = p_company and p.resuelto_mes = p_mes and p.mes < p_mes and p.resuelto_at is not null
    )
    select * from gc union all select * from bc union all select * from tj union all select * from antes order by fecha, clave
  loop
    v_imp := v_r.cent; v_partes := '[]'::jsonb; v_nueva := 0; v_exist := 0; v_fue := 0; v_supl := 0;
    -- R23k · Sus claves y las de sus partes repartidas a otro cliente («<clave>:reparto»): el mismo cobro.
    v_claves := v_r.claves || array(select x || ':reparto' from unnest(v_r.claves) x);
    v_cli := coalesce(v_r.dcliente,
      (select i.cliente from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves) order by i.gc_cobro_id limit 1),
      v_r.cliente_ficha);

    -- Lo que no es un cobro de un cliente: fuera entero, sin contar en lo cobrado.
    if v_r.decision = 'no_es_cobro' or v_r.estado = 'no_es_cobro' then
      v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_imp,
        'porque', case when v_r.decision = 'no_es_cobro' then 'QBO dijo que no es un cobro de un cliente.' else 'El banco lo da como que no es un cobro.' end));
      continue;
    end if;

    -- 1 · Lo que va en una factura nueva del mes: sus líneas mandadas (vivas), salvo las de «No se factura».
    for v_i in
      select i.gc_cobro_id, i.serie, i.cliente, round(i.total * 100)::bigint cent,
             case when i.numero_factura is not null then coalesce(i.ano_factura::text || '/', '') || coalesce(i.serie_factura, i.serie) || '/' || i.numero_factura end num_cegid,
             (select ci.number_text from public.conta_gc_cobro_factura gf join public.customer_invoice ci on ci.id = gf.invoice_id where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id limit 1) num_sumied,
             (select c.datos from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                 and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null limit 1) no_se_factura
        from public.conta_cegid_incidencia i
       where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves)
       order by i.gc_cobro_id
    loop
      if v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'ya_facturado' then
        v_exist := v_exist + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_i.cent, 'factura', nullif(v_i.no_se_factura->>'factura', ''),
          'porque', 'Ya estaba facturado («No se factura»).'));
      elsif v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'suplido_recibido' then
        -- R23m · Un suplido recibido (regla de QBO del 30/11): no es factura ni pago de factura; va a la 555 a nombre de quien sea.
        v_supl := v_supl + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_i.cent, 'factura', null,
          'cuenta', v_i.no_se_factura->>'cuenta', 'titular', v_i.no_se_factura->>'titular',
          'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_i.no_se_factura->>'cuenta', '555'), coalesce(v_i.no_se_factura->>'titular', 'su titular'))));
      elsif v_i.no_se_factura is not null then
        v_fue := v_fue + v_i.cent;
        v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_i.gc_cobro_id, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_i.cent,
          'porque', coalesce('No es un cliente: ' || nullif(v_i.no_se_factura->>'frase', ''), 'No es un cliente («No se factura»).')));
      else
        v_nueva := v_nueva + v_i.cent;
        v_num := coalesce(v_i.num_sumied, v_i.num_cegid);
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_i.cent, 'factura', v_num, 'cliente', v_i.cliente, 'serie', v_i.serie,
          'porque', case when v_i.num_sumied is not null then 'En su factura de Sumied.' when v_i.num_cegid is not null then 'En su factura de Cegid.'
                         else 'En su factura del mes, por emitir.' end));
      end if;
    end loop;

    -- R23m · Lo que QBO dijo que es un suplido recibido (conta_banco_decision): todo lo que no esté ya en una línea.
    if v_r.decision = 'suplido_recibido' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      v_cta := (select a.code from public.company_account a where a.id = v_r.dcuenta);
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', null,
        'cuenta', v_cta, 'titular', v_r.dtitular, 'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_cta, '555'), coalesce(v_r.dtitular, 'su titular'))));
      v_supl := v_imp - v_nueva - v_exist - v_fue;
    end if;

    -- 2 · Lo que paga una factura que ya existía.
    -- R23l · Con lo que paga de cada factura (conta_banco_decision_parte): una parte por factura, con lo suyo; lo que
    -- quede (de una decisión de facturar, su línea nueva) ya está contado en 1.
    if v_r.dpartes is not null and v_r.decision in ('paga_factura', 'facturar') then
      for v_x in select * from jsonb_array_elements(v_r.dpartes) loop
        v_resto := least((v_x->>'cent')::bigint, greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0));
        continue when v_resto <= 0;
        v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                   where f.company_id = p_company and f.serie || '/' || f.codigo = v_x->>'factura' order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
        v_exist := v_exist + v_resto;
        -- R23m · Lo pagado a cuenta de esa factura este mes (para «Pagos a cuenta de facturas de antes»).
        v_pagos := v_pagos || jsonb_build_array(jsonb_build_object('corto', v_x->>'factura', 'factura', coalesce(v_num, v_x->>'factura'), 'cliente', v_cli, 'cent', v_resto));
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', coalesce(v_num, v_x->>'factura'),
          'porque', case when v_r.decision = 'facturar' then 'QBO dijo que paga a cuenta de esta factura.' else 'QBO dijo qué facturas paga y cuánto de cada una.' end));
      end loop;
    elsif v_r.decision = 'paga_factura' then
      v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                 where f.company_id = p_company and f.serie || '/' || f.codigo = v_r.dfactura order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
      v_x := jsonb_build_object('que', 'existente', 'cent', greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0), 'factura', coalesce(v_num, v_r.dfactura),
        'porque', 'QBO dijo qué factura paga.');
      if (v_x->>'cent')::bigint > 0 then v_exist := v_exist + (v_x->>'cent')::bigint; v_partes := v_partes || jsonb_build_array(v_x); end if;
    elsif v_r.tipo = 'tarjeta' and v_r.etapa = 'factura_final' and v_r.decision is null then
      v_x := v_tpv->v_r.clave;
      v_resto := greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0);
      v_exist := v_exist + v_resto;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', v_x->>'num',
        'porque', case when v_x->>'por' = 'cliente' then 'El CRM la da por facturada: la de Cegid de su cliente y su importe.'
                       when v_x->>'por' = 'importe' then 'El CRM la da por facturada: la única de Cegid de ese importe y ese día.'
                       when v_x->>'posibles' is not null then 'El CRM la da por facturada; falta saber cuál es. Puede ser: ' || (v_x->>'posibles') || '.'
                       else 'El CRM la da por facturada; su número no está en lo leído de Cegid.' end));
    elsif v_r.tipo = 'banco' and v_r.decision is null and cardinality(v_r.claves) > 2 and v_cli is not null then
      -- Sus recibos de meses que ya tienen factura en Cegid (regla 1 de la respuesta 7): pagan esa factura.
      v_todos := true; v_n_rec := 0;
      -- Si nada suyo está mandado y su cliente tiene en Cegid una factura de lo que pagó entero, del mes de un recibo o
      -- del del cobro: paga esa (lo que pagó y la factura dicen lo mismo, recargo incluido).
      v_num := null;
      if v_nueva = 0 then
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_imp
           and date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date in (
             select date_trunc('month', coalesce(g.fecha, v_r.fecha))::date from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
              where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave
             union select date_trunc('month', v_r.fecha)::date)
         order by f.fecha_cegid desc limit 1;
      end if;
      if v_num is not null then
        v_exist := v_imp;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_imp, 'factura', v_num,
          'porque', 'Sus recibos ya están facturados en Cegid, en esta factura de lo mismo que pagó.'));
      end if;
      for v_rec in
        select r.gc_id, round(r.importe * 100)::bigint cent, date_trunc('month', coalesce(g.fecha, v_r.fecha))::date mes_r,
               exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = r.gc_id) mandado
          from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
         where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave order by g.fecha, r.gc_id
      loop
        exit when v_exist = v_imp;
        v_n_rec := v_n_rec + 1;
        if v_rec.mandado then v_todos := false; continue; end if;
        -- La de su cliente en el mes del recibo: la que da lo que pagó, si la hay; si no, la de ese mes.
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_rec.mes_r
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') < (v_rec.mes_r + interval '1 month')::date
         order by (round(f.total * 100) = v_imp) desc, (round(f.total * 100) = v_rec.cent) desc, f.fecha_cegid desc limit 1;
        if v_num is null then v_todos := false; continue; end if;
        v_exist := v_exist + v_rec.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_rec.cent, 'factura', v_num,
          'porque', format('Su recibo de %s ya está facturado en Cegid.', public._conta_gestoria_mes(v_rec.mes_r))));
      end loop;
      -- Sin nada mandado y con todos sus recibos facturados, el recargo va con ellos: paga la factura que ya existe.
      if v_todos and v_n_rec > 0 and v_nueva = 0 and v_imp - v_exist > 0 then
        v_partes := jsonb_set(v_partes, array[(jsonb_array_length(v_partes) - 1)::text, 'cent'], to_jsonb(((v_partes->-1->>'cent')::bigint + v_imp - v_exist)));
        v_exist := v_imp;
      end if;
    end if;

    -- 3 · Lo que queda: falta saber de quién es o qué paga. Con lo que dice Pendientes, si está.
    v_resto := v_imp - v_nueva - v_exist - v_fue - v_supl;
    if v_resto > 0 then
      select p.motivo into v_motivo from public.conta_factura_pendiente p
       where p.company_id = p_company and p.deshecho_at is null and p.resuelto_at is null
         and (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave or (v_r.party is not null and p.clave like 'ficha:%' and p.clave like '%' || v_r.party::text))
       order by (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave) desc limit 1;
      -- Un pago del banco o con tarjeta: si su cliente tiene una sola factura de Cegid de ese importe, este mes o el de
      -- antes, que nadie paga ya por decisión de QBO, se propone (no se da por hecha: la confirma QBO). Un recibo de
      -- GoCardless es la cuota de este mes, no paga la de antes: no se propone.
      v_prop := null;
      if v_cli is not null and v_r.tipo <> 'gc' then
        select min(f.ejercicio || '/' || f.serie || '/' || f.codigo) into v_prop from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_resto
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_mesant and to_date(f.fecha_cegid::text, 'YYYYMMDD') < v_fin
           and f.serie || '/' || f.codigo not in (select d.factura from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
                                                  union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company)
        having count(*) = 1;
      end if;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'pendiente', 'cent', v_resto, 'factura', null, 'propuesta', v_prop,
        'porque', coalesce(v_motivo, case when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
                                          when v_r.decision = 'facturar' then 'QBO dijo que se factura y aún no está en la factura del mes.'
                                          else 'Falta saber de quién es o qué paga.' end)));
    end if;

    v_cobrado := v_cobrado + v_imp - v_fue;
    v_t_nueva := v_t_nueva + v_nueva; v_t_exist := v_t_exist + v_exist; v_t_pend := v_t_pend + greatest(v_resto, 0); v_t_supl := v_t_supl + v_supl;
    v_t_dif := v_t_dif + least(v_resto, 0);
    v_nombre := (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = v_cli limit 1);
    v_cobros := v_cobros || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'cliente', v_cli, 'nombre', v_nombre,
      'importe_cent', v_imp - v_fue, 'nueva_cent', v_nueva, 'existente_cent', v_exist, 'pendiente_cent', greatest(v_resto, 0), 'diferencia_cent', least(v_resto, 0),
      'suplido_recibido_cent', v_supl,
      'donde', case when least(v_resto, 0) < 0 then 'no_cuadra'
                    when (v_nueva > 0)::int + (v_exist > 0)::int + (v_resto > 0)::int + (v_supl > 0)::int > 1 then 'varias'
                    when v_nueva > 0 then 'nueva' when v_exist > 0 then 'existente' when v_supl > 0 then 'suplido_recibido' when v_resto > 0 then 'pendiente' else 'fuera' end,
      'de_antes', v_r.mes_origen, 'partes', v_partes));
  end loop;

  -- Las facturas del mes: las de Sumied (emitidas o por emitir) y las de Cegid de ese mes.
  with emitidas as (
    select ci.number_text numero, ci.issue_date fecha, e.cliente, round(ci.total * 100)::bigint total_cent, 'sumied'::text origen,
           case when e.prueba then 'prueba' else 'emitida' end estado, e.serie
      from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
     where e.company_id = p_company and e.mes = v_m
  ), por_emitir as (
    select null::text numero, null::date fecha, i.cliente, sum(round(i.total * 100))::bigint total_cent, 'sumied'::text origen, 'por_emitir'::text estado, i.serie
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada') and i.numero_factura is null
       and not exists (select 1 from public.conta_gc_cobro_factura gf where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id)
       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)
       and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                         and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
     group by i.serie, i.cliente
  ), cegid as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.cliente, round(coalesce(f.total, 0) * 100)::bigint total_cent,
           'cegid'::text origen, 'emitida'::text estado, f.serie
      from public.conta_cegid_factura f
     where f.company_id = p_company and f.fecha_cegid >= to_char(p_mes, 'YYYYMMDD')::bigint and f.fecha_cegid < to_char(v_fin, 'YYYYMMDD')::bigint
  ), todas as (select * from emitidas union all select * from por_emitir union all select * from cegid)
  select coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'fecha', t.fecha, 'cliente', t.cliente,
           'nombre', (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = t.cliente limit 1),
           'total_cent', t.total_cent, 'origen', t.origen, 'estado', t.estado, 'serie', t.serie)
           order by t.origen desc, t.estado <> 'por_emitir', t.fecha nulls last, t.numero, t.cliente), '[]'::jsonb), coalesce(sum(t.total_cent), 0)
    into v_facturas, v_total_f from todas t;

  -- R23m · Los pagos a cuenta de facturas que ya existían (lo que QBO dijo que paga de cada una): la factura, su total, lo
  -- pagado este mes, lo pagado antes (a cuenta, en meses de antes, de lo apuntado en Sumied) y lo que le queda. Solo las que
  -- este mes no se pagan enteras.
  select coalesce(jsonb_agg(x order by x->>'factura'), '[]'::jsonb) into v_acuenta from (
    select jsonb_build_object('factura', min(p->>'factura'), 'cliente', min((p->>'cliente')::int),
             'nombre', (select pa.name from public.conta_cobro_cliente c join public.party pa on pa.id = c.party_id where c.company_id = p_company and c.codigo_cliente = min((p->>'cliente')::int) limit 1),
             'total_cent', f.cent, 'pagado_mes_cent', sum((p->>'cent')::bigint), 'pagado_antes_cent', coalesce(an.cent, 0),
             'queda_cent', f.cent - sum((p->>'cent')::bigint) - coalesce(an.cent, 0)) x
      from jsonb_array_elements(v_pagos) p
      left join lateral (select round(cf.total * 100)::bigint cent from public.conta_cegid_factura cf where cf.company_id = p_company and cf.serie || '/' || cf.codigo = p->>'corto'
                          order by cf.ejercicio desc limit 1) f on true
      left join lateral (select sum(pt.cent)::bigint cent from public.conta_banco_decision_parte pt
                          where pt.company_id = p_company and pt.factura = p->>'corto'
                            and coalesce((select b.mes from public.conta_banco_cobro b where 'mov:' || b.movement_id = pt.clave and b.company_id = p_company),
                                         (select date_trunc('month', t.pagado_en at time zone 'Europe/Madrid')::date from public.conta_banco_cobro_tarjeta t
                                           where t.company_id = p_company and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = pt.clave)) < p_mes) an on true
     group by p->>'corto', f.cent, an.cent
    having f.cent is null or sum((p->>'cent')::bigint) <> f.cent) y;

  return jsonb_build_object(
    'mes', v_m, 'pagos_a_cuenta', v_acuenta,
    'facturas', v_facturas, 'total_facturas', v_total_f, 'total_cobros', v_cobrado,
    'cobrado_cent', v_cobrado, 'con_factura_nueva_cent', v_t_nueva, 'con_factura_existente_cent', v_t_exist, 'pendiente_cent', v_t_pend,
    'suplido_recibido_cent', v_t_supl,
    'diferencia_cent', v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl, 'cuadra', v_cobrado = v_t_nueva + v_t_exist + v_t_pend + v_t_supl,
    'cobros', v_cobros, 'fuera', v_fuera,
    'leido_at', now(),
    'frase', format('Cobrado %s € · con factura %s € ·%s pendiente de aplicar %s € · diferencia %s €', public._conta_qbo_eur(v_cobrado),
      public._conta_qbo_eur(v_t_nueva + v_t_exist), case when v_t_supl > 0 then format(' suplidos recibidos %s € ·', public._conta_qbo_eur(v_t_supl)) else '' end,
      public._conta_qbo_eur(v_t_pend), public._conta_qbo_eur(v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl)));
end $$;

comment on function public.conta_qbo_relacion_del_mes(uuid, date) is
  'R23f · La relación de cobros y facturas de un mes (acuerdo con el X36): cada cobro, en su factura nueva, en la factura que ya existía que paga o pendiente de aplicar; lo que no es un cobro, fuera. Las facturas del mes (Sumied y Cegid) con número, fecha, cliente y total. R23k: cada cobro cuenta también sus partes repartidas a otro cliente («<clave>:reparto»). R23l: un cobro con partes (conta_banco_decision_parte) va en esas facturas, una parte por factura. R23m: un suplido recibido (decisión o «No se factura») no es factura ni pago de factura: va a la 555 de su titular y cuadra al céntimo. Solo lee.';
