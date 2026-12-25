-- supabase/migrations/20261224T2200_vxkh92_csf2_cobrado_sin_factura.sql
--
-- CSF2 · EL CONTROL DIARIO «COBRADO SIN FACTURA» (Julio, 24/12: «no puede faltar nada», QBO y Anny). SOLO AÑADE: dos tablas nuevas (una con
-- las empresas que se vigilan y otra con lo ya avisado), tres funciones y un cron. No cambia ninguna fila ni función que exista, no hace
-- ninguna factura, no escribe en ninguna tabla de cobros y nada va a clientes. Nada en el camino del pedido.
--
-- Por qué: en diciembre los motivos («le falta la dirección», «falta el N.I.F.», «GoCardless aún no lo había cobrado») estaban guardados en
-- conta_cobro_emision desde el día 19 y nadie los miraba; los pagos con tarjeta solo se ven en el total del día del banco; y lo que no
-- pasa por «Facturar el mes» no salía en ningún sitio.
--
--   conta_cobrado_vigilancia_config        · qué empresa se vigila y desde qué día (QBO y Anny, desde el 01/11/2026: antes no se ataba
--                                            cada cobro a su factura).
--   conta_cobrado_vigilancia_visto         · los cobros ya avisados, para mandar correo solo si hay algo nuevo (o los lunes, desde el 04/01/2027).
--                                            Lo cobrado hasta el 20/12 se deja como avisado: Julio tiene esa lista desde el 24/12 y ha pedido esperar.
--   _conta_cobrado_sin_factura(...)        · cada cobro de GoCardless, del banco o con tarjeta que no está en ninguna factura, con su porqué y
--                                            con la factura que PUEDE ser la suya, si hay una sin cobro atado (para no hacerla dos veces).
--   conta_cobrado_sin_factura(p_company)   · lo mismo para la pantalla «Recibos y cobros», con la sesión de quien mira.
--   conta_cobrado_sin_factura_vigilar(...) · UN correo interno por empresa y día si hay cobros nuevos con más de tres días.
-- Regla 9: todo por empresa. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261224T2200_vxkh92_csf2_cobrado_sin_factura.down.sql

create table if not exists public.conta_cobrado_vigilancia_config (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  desde date not null,
  activa boolean not null default true,
  lunes_desde date not null default date '2027-01-04'
);
comment on table public.conta_cobrado_vigilancia_config is
  'CSF2 · Empresas en las que cada día se mira que todo lo cobrado desde «desde» tenga su factura; «lunes_desde», el primer lunes en que se recuerda lo que sigue pendiente. Solo el servicio.';

create table if not exists public.conta_cobrado_vigilancia_visto (
  company_id uuid not null references public.company(id) on delete cascade,
  clave text not null,
  avisado_el date not null,
  primary key (company_id, clave)
);
comment on table public.conta_cobrado_vigilancia_visto is
  'CSF2 · Los cobros sin factura ya avisados por correo. Al tener factura, se quitan. Solo el servicio.';

alter table public.conta_cobrado_vigilancia_config enable row level security;
alter table public.conta_cobrado_vigilancia_visto enable row level security;
revoke all on table public.conta_cobrado_vigilancia_config from public, anon, authenticated;
revoke all on table public.conta_cobrado_vigilancia_visto from public, anon, authenticated;
grant all on table public.conta_cobrado_vigilancia_config to service_role;
grant all on table public.conta_cobrado_vigilancia_visto to service_role;

-- QBO y Anny (si esta base las tiene; en staging y en local no hace nada).
insert into public.conta_cobrado_vigilancia_config (company_id, account_id, desde)
select c.id, c.account_id, date '2026-11-01' from public.company c
 where c.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and c.account_id <> '00000000-0000-0000-0000-000000000001'
on conflict (company_id) do nothing;

create or replace function public._conta_cobrado_sin_factura(p_company uuid, p_desde date)
returns table (clave text, via text, fecha date, cent bigint, party_id uuid, nombre text, concepto text, motivo text, puede_ser text)
language sql stable security definer set search_path = public as $$
  with buena as materialized (
    -- La factura que vale: emitida, no anulada y sin una rectificativa que la anule entera.
    select i.id, round(i.total * 100)::bigint cent from public.customer_invoice i
     where i.company_id = p_company and i.status = 'emitida' and i.doc_type = 'factura'
       and not exists (select 1 from public.customer_invoice z where z.company_id = p_company and z.corrects_id = i.id and z.status = 'emitida' and z.correction_kind = 'anular')
  ), atada as materialized (
    -- Cada clave atada a su factura. Una clave puede ir por partes («<cobro>:recargo», «:l2», «:reparto»): k es la del cobro entero.
    select f.gc_id parte, regexp_replace(f.gc_id, ':(recargo|reparto|suplido|simplificada|l[0-9]+)(:reparto)?$', '') k, b.id, b.cent
      from public.conta_gc_cobro_factura f join buena b on b.id = f.invoice_id where f.company_id = p_company
    union
    select e.clave, e.clave, b.id, b.cent from public.conta_qbo_simplificada_emitida e join buena b on b.id = e.invoice_id where e.company_id = p_company
  ), linea as materialized (
    -- Las líneas preparadas de cada cobro. Una cuota devuelta que luego paga el banco va con su clave de GoCardless y, en origen_clave, la del banco.
    select i.gc_cobro_id parte, coalesce(i.origen_clave, regexp_replace(i.gc_cobro_id, ':(recargo|reparto|suplido|simplificada|l[0-9]+)(:reparto)?$', '')) k, round(i.total * 100)::bigint cent
      from public.conta_cegid_incidencia i where i.company_id = p_company and i.estado in ('mandando', 'mandada', 'facturada')
  ), quitada as materialized (
    -- «No se factura» (ya facturado de otra forma, un suplido…): lo decidió una persona.
    select distinct c.clave parte from public.conta_factura_correccion c where c.company_id = p_company and c.tipo = 'no_se_factura' and c.deshecho_at is null
  ), facturado as materialized (
    select z.k, sum(z.cent)::bigint cent from (
      select a.k, a.id, a.cent from atada a
      union select l.k, a.id, a.cent from linea l join atada a on a.parte = l.parte
      union select 'mov:' || r.movement_id, a.id, a.cent from public.conta_banco_cobro_recibo r join atada a on a.k = r.gc_id where r.company_id = p_company) z
     group by z.k
  ), quitado as materialized (
    -- Lo que no se factura y lo que paga una factura que ya existía, a cuenta («351,61 € de la 1/2515»).
    select y.k, sum(y.cent)::bigint cent from (
      select l.k, l.cent from linea l join quitada q on q.parte = l.parte
      union all select d.clave, d.cent from public.conta_banco_decision_parte d where d.company_id = p_company) y
     group by y.k
  ), suelta as materialized (
    select l.k, sum(l.cent)::bigint cent from linea l
     where not exists (select 1 from atada a where a.parte = l.parte) and not exists (select 1 from quitada q where q.parte = l.parte) group by l.k
  ), gc as (
    select g.gc_id clave, g.gc_id k, 'GoCardless'::text via, g.fecha, round(g.importe * 100)::bigint cent, g.descripcion concepto, null::text estado, null::text decision,
           (select k.party_id from public.conta_gc_mandato m join public.conta_gc_cliente k on k.company_id = m.company_id and k.gc_id = m.gc_cliente_id
             where m.company_id = g.company_id and m.gc_id = g.mandato_gc_id limit 1) party
      from public.conta_gc_cobro g where g.company_id = p_company and g.fecha >= p_desde and g.estado in ('confirmed', 'paid_out')
  ), banco as (
    select 'mov:' || b.movement_id clave, 'mov:' || b.movement_id k, 'Banco'::text via, b.fecha, round(b.importe * 100)::bigint cent, m.bank_concept concepto, b.estado, d.decision,
           case when d.clave is not null and d.cliente is not null then (select c.party_id from public.conta_cobro_cliente c where c.company_id = b.company_id and c.codigo_cliente = d.cliente limit 1)
                else coalesce(b.decidido_party, b.party_id) end party
      from public.conta_banco_cobro b
      join public.bank_movement m on m.id = b.movement_id and m.company_id = b.company_id
      left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
     where b.company_id = p_company and b.fecha >= p_desde and b.estado not in ('tarjeta', 'no_es_cobro') and not coalesce(b.decidido_ninguno, false)
       -- «otra» es lo que no paga un cliente (una compra devuelta, unos intereses), salvo que una persona haya dicho que se factura.
       and (b.via <> 'otra' or d.decision in ('facturar', 'simplificada'))
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido') and coalesce(cardinality(b.paga_facturas), 0) = 0
    union all
    -- Una entrada del banco que el cruce no ha mirado: tampoco se calla. Lo de GoCardless es la suma de sus cobros, que ya están arriba.
    select 'mov:' || m.id, 'mov:' || m.id, 'Banco', m.op_date, round(m.amount * 100)::bigint, m.bank_concept, 'sin_cruzar', d.decision, null::uuid
      from public.bank_movement m left join public.conta_banco_decision d on d.company_id = m.company_id and d.clave = 'mov:' || m.id
     where m.company_id = p_company and m.op_date >= p_desde and m.amount > 0 and m.status not in ('ignorado', 'posible_repetido') and m.bank_concept !~* 'gocardless'
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
       and not exists (select 1 from public.conta_banco_cobro b where b.movement_id = m.id)
  ), tarjeta as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, public._conta_qbo_clave_tpv(t.pagado_en, t.importe) k, 'Tarjeta'::text via,
           (t.pagado_en at time zone 'Europe/Madrid')::date fecha, round(t.importe * 100)::bigint cent, null::text concepto, t.estado, d.decision,
           coalesce((select c.party_id from public.conta_cobro_cliente c where c.company_id = t.company_id and c.codigo_cliente = d.cliente limit 1), t.party_id) party
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
     where t.company_id = p_company and t.movement_id is not null and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_desde
       -- Ya facturada en el CRM, salvo que una persona haya decidido otra cosa: manda la decisión.
       and (t.etapa is distinct from 'factura_final' or d.decision is not null) and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
  ), dia_tpv as (
    -- El banco solo da el total del día del TPV: lo que falta por saber de quién es.
    select 'tpvdia:' || b.movement_id clave, 'mov:' || b.movement_id k, 'Tarjeta'::text via, b.fecha,
           round(b.importe * 100)::bigint - coalesce((select sum(round(t.importe * 100)) from public.conta_banco_cobro_tarjeta t where t.company_id = b.company_id and t.movement_id = b.movement_id), 0)::bigint cent,
           m.bank_concept concepto, 'dia'::text estado, d.decision, null::uuid party
      from public.conta_banco_cobro b
      join public.bank_movement m on m.id = b.movement_id and m.company_id = b.company_id
      left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
     where b.company_id = p_company and b.fecha >= p_desde and b.estado = 'tarjeta' and not coalesce(b.decidido_ninguno, false)
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
  ), todo as (
    select * from gc union all select * from banco union all select * from tarjeta union all select * from dia_tpv where cent > 0
  ), falta as (
    -- Lo que le falta: el cobro menos sus facturas (la factura del mes puede llevar más cosas y valer más) y menos lo que no se factura o paga otra que ya existía; y, si una
    -- de sus líneas no está en ninguna factura, al menos esa línea. Sin nada, el cobro entero.
    select t.*, t.cent entero, case
             when coalesce(f.cent, 0) = 0 and q.cent is null then case when exists (select 1 from quitada x where x.parte = t.k) then 0 else t.cent end
             else least(t.cent, greatest(t.cent - coalesce(f.cent, 0) - coalesce(q.cent, 0), coalesce(s.cent, 0), 0)) end queda
      from todo t left join facturado f on f.k = t.k left join quitado q on q.k = t.k left join suelta s on s.k = t.k
  )
  select t.clave, t.via, t.fecha, t.queda, t.party, p.name, t.concepto,
         case when t.queda < t.entero then format('Falta por facturar una parte: %s € de %s €.', public._conta_qbo_eur(t.queda), public._conta_qbo_eur(t.entero))
              when em.entra is false and em.motivo ilike 'GoCardless no lo ha cobrado%' then 'Se cobró después de preparar las facturas de su mes.'
              when em.entra is false then em.motivo
              when em.entra or t.decision in ('facturar', 'simplificada') then 'Decidido: falta emitir su factura.'
              when t.estado = 'dia' then 'Pago con tarjeta: el banco no dice quién pagó.'
              when t.estado = 'sin_cruzar' then 'El cruce del banco aún no la ha mirado.'
              when t.estado = 'sin_cliente' then 'No se sabe quién paga.'
              when t.estado = 'por_confirmar' then 'Falta confirmar el cliente.'
              when t.party is null then 'No está atado a la ficha de un cliente.'
              else 'Aún no se ha preparado su factura.' end motivo,
         f.numero puede_ser
    from falta t
    left join public.party p on p.id = t.party
    left join public.conta_cobro_emision em on em.company_id = p_company and em.clave = t.k
    left join lateral (
      -- Una factura suya, de esas fechas y sin ningún cobro atado, puede ser la de este cobro: se dice, para no hacerla dos veces.
      select i.number_text numero from public.customer_invoice i join buena b on b.id = i.id
       where i.company_id = p_company and i.party_id = t.party and i.issue_date between t.fecha - 35 and t.fecha + 45 and b.cent >= t.queda
         and not exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = p_company and x.invoice_id = i.id)
         and not exists (select 1 from public.conta_qbo_simplificada_emitida x where x.company_id = p_company and x.invoice_id = i.id)
       order by (b.cent = t.queda) desc, abs(i.issue_date - t.fecha), i.number_text limit 1) f on true
   where t.queda > 0
$$;
comment on function public._conta_cobrado_sin_factura(uuid, date) is
  'CSF2 · Los cobros de una empresa sin factura (GoCardless, banco y tarjeta), con su porqué y la factura que puede ser la suya. Solo lee.';
revoke all on function public._conta_cobrado_sin_factura(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_cobrado_sin_factura(uuid, date) to service_role;

create or replace function public.conta_cobrado_sin_factura(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_desde date; v_filas jsonb; v_n int; v_cent bigint;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta ve lo cobrado sin factura.' using errcode = '42501';
  end if;
  -- Permisos (A): «solo estas empresas».
  if not public._acc_empresa_ok(p_company) then
    raise exception 'No tienes permiso para esta empresa. Pídeselo al administrador de tu despacho.' using errcode = '42501';
  end if;
  select c.desde into v_desde from public.conta_cobrado_vigilancia_config c where c.company_id = p_company and c.account_id = v_cuenta and c.activa;
  if v_desde is null then return jsonb_build_object('aplica', false); end if;
  select coalesce(jsonb_agg(to_jsonb(f) order by f.fecha, f.nombre nulls last, f.clave), '[]'::jsonb), count(*), coalesce(sum(f.cent), 0)
    into v_filas, v_n, v_cent from public._conta_cobrado_sin_factura(p_company, v_desde) f;
  return jsonb_build_object('aplica', true, 'desde', v_desde, 'cobros', v_n, 'cent', v_cent, 'filas', v_filas);
end $$;
comment on function public.conta_cobrado_sin_factura(uuid) is
  'CSF2 · Lo cobrado sin factura de una empresa vigilada, para «Recibos y cobros». Administrador o encargado. Solo lee.';
revoke all on function public.conta_cobrado_sin_factura(uuid) from public, anon;
grant execute on function public.conta_cobrado_sin_factura(uuid) to authenticated, service_role;

create or replace function public.conta_cobrado_sin_factura_vigilar(p_dia date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_dia date := coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date);
  k record; v_n int; v_cent bigint; v_nuevos int; v_nuevos_cent bigint; v_lista int; v_todos boolean; v_fallos int := 0; v_txt text; v_id bigint;
  v_vigiladas int := 0; v_correos int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('cobrado_sin_factura-' || v_dia::text));
  for k in
    select c.*, coalesce(nullif(btrim(co.trade_name), ''), co.legal_name) empresa
      from public.conta_cobrado_vigilancia_config c join public.company co on co.id = c.company_id and co.account_id = c.account_id
     where c.activa order by c.company_id
  loop
    v_vigiladas := v_vigiladas + 1;
    begin
      drop table if exists _csf2_hoy;
      create temp table _csf2_hoy on commit drop as select * from public._conta_cobrado_sin_factura(k.company_id, k.desde);
      -- Lo que ya tiene factura deja de estar avisado: si volviera a quedarse sin ella, avisa otra vez.
      delete from public.conta_cobrado_vigilancia_visto v where v.company_id = k.company_id and not exists (select 1 from _csf2_hoy h where h.clave = v.clave);
      -- Lo de los tres últimos días aún puede estar entrando en «Facturar el mes»: no se avisa todavía.
      delete from _csf2_hoy where fecha >= v_dia - 3;
      select count(*), coalesce(sum(h.cent), 0), count(*) filter (where v.clave is null), coalesce(sum(h.cent) filter (where v.clave is null), 0)
        into v_n, v_cent, v_nuevos, v_nuevos_cent
        from _csf2_hoy h left join public.conta_cobrado_vigilancia_visto v on v.company_id = k.company_id and v.clave = h.clave;
      -- Un correo solo si hay algo nuevo, o los lunes si algo sigue pendiente.
      if v_n = 0 or (v_nuevos = 0 and (extract(isodow from v_dia) <> 1 or v_dia < k.lunes_desde)) then continue; end if;
      -- La lista es la de los nuevos; el lunes (o sin nuevos), la de todos.
      v_todos := v_nuevos = 0 or (extract(isodow from v_dia) = 1 and v_dia >= k.lunes_desde);
      select string_agg(x.t, E'\n' order by x.o) into v_txt from (
        select row_number() over (order by h.fecha, h.nombre nulls last, h.clave) o,
               format('- %s · %s · %s € · %s · %s%s', to_char(h.fecha, 'DD/MM'), coalesce(h.nombre, left(h.concepto, 60), 'sin cliente'), public._conta_qbo_eur(h.cent), h.via, h.motivo,
                 case when h.puede_ser is not null then format(' Puede ser la factura %s.', h.puede_ser) else '' end) t
          from _csf2_hoy h
         where v_todos or not exists (select 1 from public.conta_cobrado_vigilancia_visto v where v.company_id = k.company_id and v.clave = h.clave)
         order by h.fecha, h.nombre nulls last, h.clave limit 80) x;
      v_lista := case when v_todos then v_n else v_nuevos end;
      v_id := public.encolar_alerta('cobrado_sin_factura',
        case when v_nuevos > 0 then format('%s: %s sin factura (%s €)', k.empresa, case when v_nuevos = 1 then '1 cobro nuevo' else v_nuevos || ' cobros nuevos' end, public._conta_qbo_eur(v_nuevos_cent))
             else format('%s: %s sin factura (%s €)', k.empresa, case when v_n = 1 then 'sigue 1 cobro' else 'siguen ' || v_n || ' cobros' end, public._conta_qbo_eur(v_cent)) end,
        format(E'Control diario de %s (%s). Cobros de hace más de tres días sin factura: %s, %s € (nuevos: %s, %s €; ya avisados: %s, %s €).\n\n', k.empresa, to_char(v_dia, 'DD/MM/YYYY'),
               v_n, public._conta_qbo_eur(v_cent), v_nuevos, public._conta_qbo_eur(v_nuevos_cent), v_n - v_nuevos, public._conta_qbo_eur(v_cent - v_nuevos_cent))
          || case when v_todos then E'Todos:\n' else E'Los nuevos:\n' end || v_txt || case when v_lista > 80 then format(E'\n… y %s más.', v_lista - 80) else '' end
          || E'\n\nSe ven en Facturación › Recibos y cobros › «Cobrado sin factura». Este correo es interno: no ha salido nada a clientes ni se ha hecho ninguna factura.',
        'cobrado_sin_factura-' || k.company_id::text || '-' || to_char(v_dia, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
      if v_id is not null then
        v_correos := v_correos + 1;
        insert into public.conta_cobrado_vigilancia_visto (company_id, clave, avisado_el)
        select k.company_id, h.clave, v_dia from _csf2_hoy h on conflict (company_id, clave) do nothing;
      end if;
    exception when others then
      -- El silencio no es «bien»: si el control falla, se dice (solo el código del error).
      v_fallos := v_fallos + 1;
      begin
        v_id := public.encolar_alerta('cobrado_sin_factura', format('No se pudo mirar lo cobrado sin factura de %s', k.empresa),
          format('El control diario de %s no ha podido pasar hoy (%s): error %s. Míralo en Recibos y cobros › «Cobrado sin factura».', k.empresa, to_char(v_dia, 'DD/MM/YYYY'), sqlstate),
          'cobrado_sin_factura-' || k.company_id::text || '-' || to_char(v_dia, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
        if v_id is not null then v_correos := v_correos + 1; end if;
      exception when others then
        -- Ni siquiera se pudo avisar: que no tumbe a las demás empresas; queda en el registro y en lo que devuelve.
        raise warning 'CSF2 · no se pudo avisar del fallo de %: %', k.company_id, sqlstate;
      end;
    end;
  end loop;
  return jsonb_build_object('dia', v_dia, 'empresas', v_vigiladas, 'correos', v_correos, 'fallos', v_fallos);
end $$;
comment on function public.conta_cobrado_sin_factura_vigilar(date) is
  'CSF2 · Cron diario: un correo interno por empresa vigilada si hay cobros nuevos sin factura de hace más de tres días (o los lunes si siguen). Solo el servicio.';
revoke all on function public.conta_cobrado_sin_factura_vigilar(date) from public, anon, authenticated;
grant execute on function public.conta_cobrado_sin_factura_vigilar(date) to service_role;

-- Lo cobrado hasta el 20/12 sin factura, ya avisado: está en la lista que tiene Julio desde el 24/12. Solo la primera vez (con la tabla vacía).
insert into public.conta_cobrado_vigilancia_visto (company_id, clave, avisado_el)
select c.company_id, f.clave, date '2026-12-24' from public.conta_cobrado_vigilancia_config c cross join lateral public._conta_cobrado_sin_factura(c.company_id, c.desde) f
 where f.fecha <= date '2026-12-20' and not exists (select 1 from public.conta_cobrado_vigilancia_visto v where v.company_id = c.company_id)
on conflict (company_id, clave) do nothing;

-- Cada día a las 05:40 UTC, después de la lectura nocturna de GoCardless y del cruce del banco.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cobrado-sin-factura') then perform cron.unschedule('conta-cobrado-sin-factura'); end if;
    perform cron.schedule('conta-cobrado-sin-factura', '40 5 * * *', $cron$select public.conta_cobrado_sin_factura_vigilar()$cron$);
  end if;
end $$;
