-- supabase/migrations/20261225T1100_o5r0qs_txc1_textos_de_las_cuotas.sql
--
-- QBO y Anny · TXC1: un solo nombre para cada servicio (Julio 25/12: «no quiero correos a los clientes, pero necesito tener orden. Se puede
-- empezar a fusionar los textos de todo menos gocardless»). El nombre del servicio es lo que lee el cliente en la nota, el aviso y la factura.
-- Al traer las suscripciones de GoCardless, cada texto distinto creó su propio servicio («SERVICIOS MENSUALES», «SERVICIOS GESTORIA»…).
--
--   1. 36 cuotas (19 de Anny, 17 de QBO) pasan del servicio suelto al de la lista: Gestoría mensual, Contasimple, Vigilancia de
--      notificaciones o Gestión laboral. Con ellas pasan los 33 precios propios con que se calculan (conta_tarifa). Tres precios no se
--      mueven: dos clientes ya tenían en el servicio de la lista uno del mismo importe (no se dejan dos a la vez) y el tercero es de una ficha sin
--      cuota en ese servicio (la cuota lleva su importe propio).
--   2. Los servicios de la lista que venían con el texto de GoCardless se escriben bien (5): cambia el nombre, NUNCA la clave, que la leen la
--      lectura de GoCardless y las facturas.
--   3. El nombre de la persona que iba dentro del texto no se pierde: pasa al detalle de la cuota; en Gestión laboral, además, al trabajador,
--      como todas las demás de ese servicio.
-- Ningún importe cambia, en ningún mes. No se toca GoCardless, ni recibos, ni facturas, ni avisos. Nada va a clientes.
-- Los textos dudosos se quedan como están. Sin nombres ni identificadores de clientes aquí: el repositorio es público (T11).
-- Lo de antes, entero, en conta_txc1_respaldo para la vuelta atrás.
--
-- Enero de 2027 de Anny está aprobado: el candado apunta estos cambios (conta_cuota_cambio_tras_aprobar) y los clientes a los que les cambia el
-- texto, los de las 19 cuotas que pasan y los de las 5 de Contasimple y Vigilancia que solo cambian de nombre, esperan a que Julio vuelva a
-- aprobar, que ya hacía falta por otros dos. Por eso va ANTES de emitir notas de enero: una nota ya numerada se quedaría con el texto viejo.
--
-- LA GUARDA: cada servicio suelto tiene que tener las cuotas y el importe medidos el 25/12, sin notas de cargo de 2027 emitidas ni precios en
-- conta_precio (el otro sitio donde puede estar un precio); si no, para sin cambiar nada. Al final comprueba
-- que TODAS las cuotas de las dos empresas valen lo mismo que antes en cada mes de 12/2026 a 12/2027, y que cuota a cuota y CLIENTE A CLIENTE lo
-- que se cobra esos meses, con su IVA y su retención, es idéntico al céntimo (Julio 25/12: «a ningún cliente se le modifica el importe»).
--
-- cambia: public.conta_linea, public.conta_tarifa, public.conta_servicio · prueba: supabase/staging/sql/20261225_txc1_textos_prueba.sql
create table if not exists public.conta_txc1_respaldo (tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(), primary key (tabla, clave));
alter table public.conta_txc1_respaldo enable row level security;
revoke all on table public.conta_txc1_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Textos de las cuotas (TXC1, Julio 25/12)';
  v_n int;
begin
  select count(*) into v_n from public.company where id in (v_qbo, v_anny);
  if v_n <> 2 then raise notice 'txc1: esta base no tiene a QBO y a Anny; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_txc1_respaldo) then raise notice 'txc1: ya aplicada; no se repite.'; return; end if;
  perform set_config('conta.cuota_tanda', 'TXC1 · un solo nombre por servicio (Julio 25/12)', true);

  -- Cada servicio suelto, el de la lista, y lo medido: cuotas, lo que suman en enero, precios que pasan y, si lleva una persona, lo que va delante.
  create temporary table txc1_mapa (empresa uuid not null, origen uuid primary key, destino uuid not null, cuotas int not null, enero numeric not null, precios int not null, delante text) on commit drop;
  insert into txc1_mapa values
    (v_anny, 'c822528b-b281-4e11-9bbc-b1a915c5a256', '78231145-10b0-44c0-9f83-c7d458345880', 9, 660.00, 9, null),
    (v_anny, 'e0a35963-9abf-40de-997f-a50ca1ab4479', '78231145-10b0-44c0-9f83-c7d458345880', 6, 460.00, 6, null),
    (v_anny, '3da27712-1e74-4435-a4c6-684a12985a37', '78231145-10b0-44c0-9f83-c7d458345880', 2, 120.00, 2, null),
    (v_anny, 'd77c7738-1c8e-49a6-abf1-584bb67b5070', '78231145-10b0-44c0-9f83-c7d458345880', 1, 100.00, 0, null),
    (v_anny, 'd552c2a4-4e06-4701-bf4a-1f7215efd0e1', '4ec1bc00-9dd6-46cc-a7bf-7556f170f34a', 1, 10.00, 0, 'vigilancia de notificaciones '),
    (v_qbo, 'b6a95506-7664-4894-b4b5-2a29ebb799e5', '243632f8-abb3-4c64-9a3a-f9f267069198', 2, 193.60, 2, null),
    (v_qbo, 'cae1c9ef-1581-4ddb-9b03-63a6de983573', '243632f8-abb3-4c64-9a3a-f9f267069198', 1, 60.50, 1, null),
    (v_qbo, 'dade0b86-3a7a-40d1-9bde-795c421b296c', '243632f8-abb3-4c64-9a3a-f9f267069198', 1, 363.00, 1, null),
    (v_qbo, 'de63654e-e63c-4f50-a724-98847a4571cc', '243632f8-abb3-4c64-9a3a-f9f267069198', 1, 242.00, 1, null),
    (v_qbo, '8c741267-0bb1-4283-9039-aee0c66c9685', '243632f8-abb3-4c64-9a3a-f9f267069198', 2, 121.00, 2, null),
    (v_qbo, '369c104a-8a0b-450e-91bd-2f11a37161a8', '243632f8-abb3-4c64-9a3a-f9f267069198', 1, 60.50, 1, null),
    (v_qbo, 'ac52b0a7-0810-4d24-b391-8dad6e273e3d', '243632f8-abb3-4c64-9a3a-f9f267069198', 3, 677.60, 3, null),
    (v_qbo, '9ed0742a-9645-4988-bb42-dc26d36a8ea3', 'ff04138d-a959-41f8-a6c4-8402b5a1d3b5', 1, 36.30, 1, null),
    (v_qbo, '17fea4e4-8afc-43a9-b6c7-b8cc203febbf', 'ff04138d-a959-41f8-a6c4-8402b5a1d3b5', 1, 157.30, 1, null),
    (v_qbo, 'f8003364-4815-435b-8f48-126c693177eb', 'f3ef0531-316a-48d3-8eca-c2e712a588ab', 1, 12.10, 1, null),
    (v_qbo, '856b2fa0-5c19-438e-9c74-d40828140c59', 'f3ef0531-316a-48d3-8eca-c2e712a588ab', 1, 12.10, 1, null),
    (v_qbo, '22ca478a-7dbe-4dd0-b464-cf53fde80bf8', 'ec570974-35f4-4601-9e0c-dce4b988c28a', 1, 24.20, 0, 'geston laboral '),
    (v_qbo, 'e4a61c5a-3bd3-41dc-a2a4-50f8f16d2267', 'ec570974-35f4-4601-9e0c-dce4b988c28a', 1, 24.20, 1, 'gestoria laboral ');
  create temporary table txc1_nombre (empresa uuid not null, servicio uuid primary key, clave text not null, nombre text not null) on commit drop;
  insert into txc1_nombre values
    (v_anny, '4ec1bc00-9dd6-46cc-a7bf-7556f170f34a', 'vigilancia de notificaciones', 'Vigilancia de notificaciones'),
    (v_anny, 'd1f3f847-94a4-4eb8-8dc6-77b1c7303fb5', 'gestion software contasimple', 'Contasimple'),
    (v_qbo, 'f3ef0531-316a-48d3-8eca-c2e712a588ab', 'vigilancia de notificaciones', 'Vigilancia de notificaciones'),
    (v_qbo, 'ff04138d-a959-41f8-a6c4-8402b5a1d3b5', 'contasimple software', 'Contasimple'),
    (v_qbo, '2987cea2-e3ee-4c76-88f1-1305ef0b0c10', 'oficina virtual mensual', 'Oficina virtual');

  -- Lo que vale cada cuota antes de tocar nada.
  create temporary table txc1_antes on commit drop as
    select x.id, m.mes::date as mes, public.conta_linea_al_mes(x.id, m.mes::date) as vale
      from public.conta_linea x cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes)
     where x.company_id in (v_qbo, v_anny);
  create temporary table txc1_esperado on commit drop as
    select x.id, x.company_id, x.party_id, m.mes::date as mes, public._conta_gc_cargo_esperado(x.id, m.mes::date) as cargo
      from public.conta_linea x cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes)
     where x.company_id in (v_qbo, v_anny);

  -- La guarda.
  select count(*) into v_n from txc1_mapa m
    join public.conta_servicio o on o.id = m.origen and o.company_id = m.empresa and o.forma = 'fijo_mes'
    join public.conta_servicio d on d.id = m.destino and d.company_id = m.empresa and d.sin_retencion is not distinct from o.sin_retencion
                                and d.actividad_id is not distinct from o.actividad_id;
  if v_n <> 18 then raise exception 'txc1: solo % de los 18 servicios están como se midieron; no se cambia nada.', v_n; end if;
  select count(*) into v_n from txc1_nombre r join public.conta_servicio s on s.id = r.servicio and s.company_id = r.empresa and s.clave = r.clave;
  if v_n <> 5 then raise exception 'txc1: solo % de los 5 servicios de la lista están como se midieron; no se cambia nada.', v_n; end if;
  select count(*) into v_n
    from txc1_mapa m
    cross join lateral (
      select count(*) as todas, sum(a.vale) as enero,
             count(*) filter (where x.company_id = m.empresa and x.tipo = 'cuota' and x.periodo = 'mes' and x.hasta is null and x.baja_el is null
                                and x.empleado_nombre is null and x.detalle is null and x.nivel_id is null) as buenas
        from public.conta_linea x join txc1_antes a on a.id = x.id and a.mes = date '2027-01-01' where x.servicio_id = m.origen) h
   where h.todas <> m.cuotas or h.buenas <> m.cuotas or h.enero is distinct from m.enero;
  if v_n > 0 then raise exception 'txc1: % servicios sueltos no tienen las cuotas o el importe medidos; no se cambia nada.', v_n; end if;

  -- El cobro también lee conta_precio y conta_linea_al_mes no: si hubiera alguno en estos servicios, la comprobación del final no lo vería.
  select count(*) into v_n from public.conta_precio p where p.company_id in (v_qbo, v_anny)
     and (p.servicio_id is null or p.servicio_id in (select origen from txc1_mapa union select destino from txc1_mapa));
  if v_n > 0 then raise exception 'txc1: hay % precios en conta_precio y se midieron 0; no se cambia nada.', v_n; end if;
  -- Una nota ya numerada no se rehace: con el texto viejo no casaría con lo que se apruebe.
  select count(*) into v_n from public.conta_recibo n where n.company_id in (v_qbo, v_anny) and n.mes >= '2027-01' and n.numero is not null;
  if v_n > 0 then raise exception 'txc1: hay % notas de cargo de 2027 emitidas; no se cambia nada.', v_n; end if;

  -- Los precios que pasan: los del cliente de cada cuota, salvo que ya tenga uno en el servicio de la lista.
  create temporary table txc1_precio on commit drop as
    select t.id, m.origen, m.destino from txc1_mapa m join public.conta_tarifa t on t.servicio_id = m.origen and t.company_id = m.empresa
     where exists (select 1 from public.conta_linea x where x.servicio_id = m.origen and x.party_id = t.party_id)
       and not exists (select 1 from public.conta_tarifa d where d.servicio_id = m.destino and d.party_id = t.party_id);
  select count(*) into v_n from txc1_mapa m where m.precios <> (select count(*) from txc1_precio p where p.origen = m.origen);
  if v_n > 0 then raise exception 'txc1: % servicios sueltos no tienen los precios medidos; no se cambia nada.', v_n; end if;

  create temporary table txc1_cuota on commit drop as
    select x.id, m.destino, (d.forma = 'por_empleado') as laboral,
           case when m.delante is not null and left(o.clave, length(m.delante)) = m.delante and length(o.clave) > length(m.delante)
                then right(regexp_replace(trim(o.nombre), '\s+', ' ', 'g'), length(o.clave) - length(m.delante)) end as persona, m.delante
      from txc1_mapa m join public.conta_servicio o on o.id = m.origen join public.conta_servicio d on d.id = m.destino join public.conta_linea x on x.servicio_id = m.origen;
  select count(*) into v_n from txc1_cuota where (delante is not null) <> (coalesce(trim(persona), '') <> '') or (laboral and persona is null);
  if v_n > 0 then raise exception 'txc1: % cuotas no tienen dentro del texto la persona que se midió; no se cambia nada.', v_n; end if;

  -- Lo de antes, entero.
  insert into public.conta_txc1_respaldo (tabla, clave, fila)
    select 'conta_linea', x.id::text, to_jsonb(x) from public.conta_linea x join txc1_cuota c on c.id = x.id
    union all select 'conta_tarifa', t.id::text, to_jsonb(t) from public.conta_tarifa t join txc1_precio p on p.id = t.id
    union all select 'conta_servicio', s.id::text, to_jsonb(s) from public.conta_servicio s join txc1_nombre r on r.servicio = s.id;

  -- El cambio: los precios, las cuotas y los nombres de la lista.
  update public.conta_tarifa t set servicio_id = p.destino from txc1_precio p where p.id = t.id;
  update public.conta_linea x
     set servicio_id = c.destino, detalle = coalesce(c.persona, x.detalle), empleado_nombre = case when c.laboral then c.persona else x.empleado_nombre end,
         updated_at = now(), updated_by_name = v_quien
    from txc1_cuota c where c.id = x.id;
  update public.conta_servicio s set nombre = r.nombre from txc1_nombre r where r.servicio = s.id;

  -- La comprobación: ninguna cuota cambia de importe en ningún mes, ni lo que se espera cobrar por ella en enero.
  select count(*) into v_n from txc1_antes a where public.conta_linea_al_mes(a.id, a.mes) is distinct from a.vale;
  if v_n > 0 then raise exception 'txc1: % importes de cuotas cambiarían; no se cambia nada.', v_n; end if;
  select count(*) into v_n from txc1_esperado e where public._conta_gc_cargo_esperado(e.id, e.mes) is distinct from e.cargo;
  if v_n > 0 then raise exception 'txc1: lo que se cobra (con IVA y retención) cambiaría en % cuotas; no se cambia nada.', v_n; end if;
  -- Y cliente a cliente, con las cuotas que tiene ahora: lo mismo al céntimo, cada mes, y ningún cliente de más ni de menos.
  select count(*) into v_n
    from (select company_id, party_id, mes, sum((cargo ->> 'cent')::bigint) as cent, count(*) as cuotas from txc1_esperado group by 1, 2, 3) a
    full join (select x.company_id, x.party_id, m.mes::date as mes, sum((public._conta_gc_cargo_esperado(x.id, m.mes::date) ->> 'cent')::bigint) as cent, count(*) as cuotas
                 from public.conta_linea x cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes)
                where x.company_id in (v_qbo, v_anny) group by 1, 2, 3) d using (company_id, party_id, mes)
   where (a.cent, a.cuotas) is distinct from (d.cent, d.cuotas);
  if v_n > 0 then raise exception 'txc1: a % clientes y meses les cambiaría lo que pagan; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_linea x join txc1_mapa m on m.origen = x.servicio_id;
  if v_n > 0 then raise exception 'txc1: quedan % cuotas en los servicios sueltos; no se cambia nada.', v_n; end if;
end $$;
