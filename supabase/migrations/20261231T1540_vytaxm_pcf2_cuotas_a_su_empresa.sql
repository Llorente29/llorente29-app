-- supabase/migrations/20261231T1540_vytaxm_pcf2_cuotas_a_su_empresa.sql
--
-- QBO · PCF2: cinco cuotas que están apuntadas en la ficha de otra empresa pasan a la ficha de la empresa a la que GoCardless se las cobra.
-- Son dos grupos de empresas: cuatro cuotas de la primera ficha (dos a cada una de sus dos hermanas) y una cuota de la cuarta a la quinta.
-- La domiciliación (conta_cobro_cliente), la suscripción de GoCardless y las facturas ya están en la empresa buena: solo la cuota está mal puesta.
--
-- Pasan, por su id: 5 cuotas (conta_linea), los 5 precios propios con los que se calculan (conta_tarifa: sin ellos la cuota se quedaría a cero o
-- cogería otro precio) y las 5 anotaciones de qué cuota salió de qué suscripción (conta_gc_importacion).
-- Nada más cambia: ni importes, ni fechas, ni GoCardless, ni cargos, ni notas, ni facturas, ni aprobaciones. Nada va a clientes.
-- Sin nombres aquí: el repositorio es público (T11). Lo de antes, entero, en conta_pcf2_respaldo para la vuelta atrás.
--
-- LA GUARDA: cada fila se busca por su id Y su empresa, su ficha y su suscripción tal como se midieron el 31/12; si alguna no está así, para
-- sin cambiar nada. Al final comprueba que ninguna cuota cambia de importe en noviembre, diciembre, enero ni diciembre de 2027, que cada una de las
-- cinco empresas suma en enero lo que GoCardless le cobra, y que ninguna tiene ya una cuota que GoCardless cobre a otra.
--
-- cambia: public.conta_linea · prueba: supabase/staging/sql/20261231_vytaxm_pcf2_cuotas_a_su_empresa_prueba.sql
-- cambia: public.conta_tarifa · prueba: supabase/staging/sql/20261231_vytaxm_pcf2_cuotas_a_su_empresa_prueba.sql
-- cambia: public.conta_gc_importacion · prueba: supabase/staging/sql/20261231_vytaxm_pcf2_cuotas_a_su_empresa_prueba.sql
create table if not exists public.conta_pcf2_respaldo (tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(), primary key (tabla, clave));
alter table public.conta_pcf2_respaldo enable row level security;
revoke all on table public.conta_pcf2_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'pcf2: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_pcf2_respaldo) then raise notice 'pcf2: ya aplicada; no se repite.'; return; end if;
  perform set_config('conta.cuota_tanda', 'PCF2 · cada cuota en su empresa', true);

  -- Las cinco empresas, su cliente de GoCardless y lo que sus cuotas de GoCardless suman en enero de 2027.
  create temporary table pcf2_empresa (party uuid primary key, gc text not null unique, enero numeric not null) on commit drop;
  insert into pcf2_empresa values
    ('07cc7a86-a84e-4f7e-b7fc-144388ee3bda', 'CU01MJ0H0ND1DSWM043Q99FTV1VK', 363.00),
    ('9b4521be-0bfa-4145-8d45-0b6d9310aac2', 'CU01MJ0GT1D0GGKCZEYG04ZK8NGY', 387.20),
    ('4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 'CU01MJ0GXMMY41SNZT9GRAV1BRA0', 266.20),
    ('d710f449-0b81-4689-a953-afd05ee63003', 'CU01KEW704JA8M', 308.89),
    ('1c2c01f9-1cc3-4662-859a-252b8329b026', 'CU01K62ET51V8R', 60.50);
  select count(*) into v_n from pcf2_empresa e
    join public.conta_cobro_cliente cc on cc.company_id = v_qbo and cc.party_id = e.party and cc.gc_cliente_id = e.gc and cc.forma_cobro = 'gocardless'
    join public.conta_gc_cliente g on g.company_id = v_qbo and g.gc_id = e.gc and g.party_id = e.party
    join public.conta_gc_enlace n on n.company_id = v_qbo and n.gc_cliente_id = e.gc and n.party_id = e.party and n.estado = 'atado';
  if v_n <> 5 then raise exception 'pcf2: solo % de las 5 empresas tienen su domiciliación como se midió; no se cambia nada.', v_n; end if;

  -- Con enero aprobado o con notas de enero, cambiar la cuota obligaría a volver a aprobar y podría frenar su factura: entonces no se hace.
  if exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = v_qbo and a.estado = 'vigente' and a.mes >= '2027-01')
     or exists (select 1 from public.conta_recibo r join pcf2_empresa e on e.party = r.party_id where r.company_id = v_qbo and r.mes >= '2027-01') then
    raise exception 'pcf2: hay cobros de 2027 aprobados o con nota; no se cambia nada.';
  end if;
  -- Y ningún otro precio que pudiera mandar sobre el suyo.
  if exists (select 1 from public.conta_precio r join pcf2_empresa e on e.party = r.party_id where r.company_id = v_qbo)
     or exists (select 1 from public.conta_linea_precio_mes r join pcf2_empresa e on e.party = r.party_id) then
    raise exception 'pcf2: hay precios especiales en esas empresas que no se midieron; no se cambia nada.';
  end if;

  -- Las cinco cuotas, con el precio propio que se va con cada una.
  create temporary table pcf2_linea (id uuid primary key, sub text not null unique, de uuid not null, a uuid not null, importe numeric not null, desde date not null, periodo text not null, tarifa uuid not null unique) on commit drop;
  insert into pcf2_linea values
    ('fb08f541-bd15-4f28-871f-5e9220e71cbb', 'SB01M7MNYHNWZ43ARDMJBKZ62FTN', '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '9b4521be-0bfa-4145-8d45-0b6d9310aac2', 242.00, '2026-12-01', 'mes', 'acf926b8-9a1d-4cda-9350-d3e5ec01459c'),
    ('22521f2e-e896-4308-8e54-2ed19a5b9d53', 'SB01M7WD9WT2XCHVYGDVDET4ZM9X', '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '9b4521be-0bfa-4145-8d45-0b6d9310aac2', 40.00, '2026-12-01', 'anio', '564642d6-41b6-4046-88bb-d6ef036a7cf7'),
    ('b4312f31-7ac7-4991-9986-004a7e669a3b', 'SB01M7MP63PZND3M7V8643FZJWW9', '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 217.80, '2026-11-01', 'mes', 'ba4cf84a-3f2e-473d-bc14-c4b8151e156a'),
    ('550ca681-bc37-4f15-a211-935c1473407b', 'SB01M7WD9WMW492WPJMY5K0N8H80', '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 40.00, '2026-12-01', 'anio', '44d63ff5-2ca2-4a78-9358-b6d90ba1b568'),
    ('e6c295de-261a-4bca-a678-10868c2c7196', 'SB01K436JBG92Y', 'd710f449-0b81-4689-a953-afd05ee63003', '1c2c01f9-1cc3-4662-859a-252b8329b026', 60.50, '2025-11-01', 'mes', '72ef4c3b-aa0c-46d5-8a8b-1eca054f15f5');
  select count(*) into v_n
    from pcf2_linea c
    join pcf2_empresa e on e.party = c.a
    join public.conta_linea x on x.id = c.id and x.company_id = v_qbo and x.party_id = c.de and x.suscripcion_gc_id = c.sub
                              and x.desde = c.desde and x.hasta is null and x.baja_el is null and x.tipo = 'cuota' and x.periodo = c.periodo
    join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = c.sub and su.gc_cliente_id = e.gc and su.estado = 'active' and su.importe = c.importe
    join public.conta_gc_importacion i on i.company_id = v_qbo and i.suscripcion_gc_id = c.sub and i.party_id = c.de and i.linea_id = c.id
    join public.conta_tarifa t on t.id = c.tarifa and t.company_id = v_qbo and t.party_id = c.de and t.servicio_id = x.servicio_id
                              and t.importe = c.importe and t.desde = c.desde and t.hasta is null;
  if v_n <> 5 then raise exception 'pcf2: solo % de las 5 cuotas están como se midieron; no se cambia nada.', v_n; end if;

  select count(*) into v_n from pcf2_linea c join public.conta_linea x on x.id = c.id
    join public.conta_tarifa t on t.company_id = v_qbo and t.party_id = c.a and t.servicio_id = x.servicio_id;
  if v_n > 0 then raise exception 'pcf2: la empresa buena ya tiene % precios de esos servicios; no se cambia nada.', v_n; end if;

  -- Lo que vale cada cuota de las cinco empresas, antes: noviembre, diciembre, enero y diciembre de 2027 (cuando vuelve la anual).
  create temporary table pcf2_antes on commit drop as
    select x.id, m.mes, public.conta_linea_al_mes(x.id, m.mes) importe
      from public.conta_linea x join pcf2_empresa e on e.party = x.party_id
      cross join (values (date '2026-11-01'), (date '2026-12-01'), (date '2027-01-01'), (date '2027-12-01')) m (mes)
     where x.company_id = v_qbo;

  -- Lo de antes, entero.
  insert into public.conta_pcf2_respaldo (tabla, clave, fila)
    select 'conta_linea', x.id::text, to_jsonb(x) from public.conta_linea x join pcf2_linea c on c.id = x.id
    union all select 'conta_tarifa', t.id::text, to_jsonb(t) from public.conta_tarifa t join pcf2_linea c on c.tarifa = t.id
    union all select 'conta_gc_importacion', i.suscripcion_gc_id, to_jsonb(i) from public.conta_gc_importacion i join pcf2_linea c on c.sub = i.suscripcion_gc_id where i.company_id = v_qbo;

  -- El cambio: el precio, la cuota y su anotación, a la empresa buena.
  update public.conta_tarifa t set party_id = c.a from pcf2_linea c where c.tarifa = t.id;
  update public.conta_linea x set party_id = c.a, updated_at = now(), updated_by_name = 'Cada cuota en su empresa (PCF2)' from pcf2_linea c where c.id = x.id;
  update public.conta_gc_importacion i set party_id = c.a from pcf2_linea c where i.company_id = v_qbo and i.suscripcion_gc_id = c.sub;

  -- La comprobación, con el precio que lee el cobro (conta_linea_al_mes).
  select count(*) into v_n from pcf2_antes p where public.conta_linea_al_mes(p.id, p.mes) is distinct from p.importe;
  if v_n > 0 then raise exception 'pcf2: % cuotas cambiarían de importe; no se cambia nada.', v_n; end if;
  select count(*) into v_n from pcf2_empresa e
   where e.enero is distinct from (select sum(public.conta_linea_al_mes(x.id, date '2027-01-01')) from public.conta_linea x where x.company_id = v_qbo and x.party_id = e.party)
      or e.enero is distinct from (select sum(su.importe) from public.conta_gc_suscripcion su where su.company_id = v_qbo and su.gc_cliente_id = e.gc and su.estado = 'active' and su.intervalo = 'monthly');
  if v_n > 0 then raise exception 'pcf2: % empresas no suman en enero lo de GoCardless; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_linea x join pcf2_empresa e on e.party = x.party_id
    join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = x.suscripcion_gc_id
   where x.company_id = v_qbo and su.gc_cliente_id <> e.gc;
  if v_n > 0 then raise exception 'pcf2: quedan % cuotas en una empresa que no es la que las paga; no se cambia nada.', v_n; end if;
end $$;
