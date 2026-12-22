-- supabase/migrations/20261222T0330_ian2_correo_cobro.sql
--
-- IAN2 · EL CORREO DE COBRO PENDIENTE Y LAS ENTREGAS A CUENTA (Julio, 22/12, en tarjeta: «Sí, y apunto pagos en la ficha»). Solo AÑADE:
--   1. La tabla conta_cobro_entrega_cuenta: lo que un cliente ha adelantado y que todavía no está en ninguna factura ni recibo.
--      Se lee con RLS; se escribe solo con sus dos funciones (administrador o encargado con permiso en la empresa). Cerrar una
--      entrega es apuntar quién y cómo («descontada» en una factura, o «error»), nunca borrarla: cerrada ya no resta.
--   2. conta_cobro_conector_correo: los datos del correo (trámites, facturas sin cobrar con sus suplidos y sus líneas, recibos
--      devueltos, entregas a cuenta e IBAN de la empresa). SOLO LEE y SECURITY INVOKER: cada persona, con su RLS. Las cuentas las
--      hace el servidor (_shared/conector/correoCobro.ts).
-- No es facturación ni mueve recibos: una entrega a cuenta solo la resta el correo. No toca ninguna fila, tabla ni función que exista.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0330_ian2_correo_cobro.down.sql

-- ── 1 · Las entregas a cuenta ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_cobro_entrega_cuenta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  concepto text not null check (length(btrim(concepto)) between 1 and 200),
  fecha date not null check (fecha >= date '2015-01-01'),
  cent integer not null check (cent > 0 and cent <= 100000000),
  via text not null check (via in ('transferencia', 'tarjeta', 'bizum', 'efectivo')),
  -- La clave del intento, de la pantalla: un doble clic no apunta dos veces.
  clave text not null check (length(clave) between 8 and 80),
  creado_por uuid,
  creado_por_nombre text,
  creado_at timestamptz not null default now(),
  cerrada_at timestamptz,
  cerrada_como text check (cerrada_como in ('descontada', 'error')),
  cerrada_por_nombre text,
  check ((cerrada_at is null) = (cerrada_como is null)),
  unique (company_id, party_id, clave)
);
create index if not exists conta_cobro_entrega_cuenta_viva on public.conta_cobro_entrega_cuenta (account_id, party_id) where cerrada_at is null;
alter table public.conta_cobro_entrega_cuenta enable row level security;
drop policy if exists conta_cobro_entrega_cuenta_leer on public.conta_cobro_entrega_cuenta;
create policy conta_cobro_entrega_cuenta_leer on public.conta_cobro_entrega_cuenta for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) and public._acc_empresa_ok(company_id));
revoke all on public.conta_cobro_entrega_cuenta from anon, authenticated;
grant select on public.conta_cobro_entrega_cuenta to authenticated;
comment on table public.conta_cobro_entrega_cuenta is 'IAN2 (22/12): lo que un cliente ha adelantado y aún no está en una factura ni en un recibo. Abierta, la resta el correo de cobro pendiente; cerrada, no.';

create or replace function public.conta_cobro_entrega_cuenta_guardar(p_company uuid, p_party uuid, p_concepto text, p_fecha date, p_cent integer, p_via text, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_nombre text; v_id uuid;
begin
  select coalesce(nullif(btrim(name), ''), 'Cliente sin nombre') into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  if nullif(btrim(coalesce(p_concepto, '')), '') is null or length(btrim(p_concepto)) > 200 then raise exception 'Di a cuenta de qué lo ha pagado, en 200 letras como mucho.' using errcode = '22023'; end if;
  if p_fecha is null or p_fecha > public.conta_hoy() or p_fecha < date '2015-01-01' then raise exception 'Di qué día lo pagó: no puede ser de después de hoy.' using errcode = '22023'; end if;
  if coalesce(p_cent, 0) <= 0 or p_cent > 100000000 then raise exception 'El importe tiene que ser mayor que cero.' using errcode = '22023'; end if;
  if p_via is null or p_via not in ('transferencia', 'tarjeta', 'bizum', 'efectivo') then raise exception 'Di cómo lo pagó.' using errcode = '22023'; end if;
  if p_clave is null or length(p_clave) not between 8 and 80 then raise exception 'Falta la clave del intento.' using errcode = '22023'; end if;
  insert into public.conta_cobro_entrega_cuenta (account_id, company_id, party_id, concepto, fecha, cent, via, clave, creado_por, creado_por_nombre)
  values (v_cuenta, p_company, p_party, btrim(p_concepto), p_fecha, p_cent, p_via, p_clave, auth.uid(), public.conta_nombre_actor())
  on conflict (company_id, party_id, clave) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conta_cobro_entrega_cuenta where company_id = p_company and party_id = p_party and clave = p_clave;
    return jsonb_build_object('id', v_id, 'repetido', true, 'frase', 'Esa entrega ya estaba apuntada. No se ha creado otra.');
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'frase', format('Apuntado: %s entregó %s a cuenta el %s. El correo de cobro pendiente ya lo resta.',
    v_nombre, public._conta_gestoria_euros(p_cent / 100.0), to_char(p_fecha, 'DD/MM/YYYY')));
end $$;

create or replace function public.conta_cobro_entrega_cuenta_cerrar(p_company uuid, p_id uuid, p_como text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.conta_cobro_entrega_cuenta;
begin
  perform public._conta_gestoria_puede(p_company);
  if p_como is null or p_como not in ('descontada', 'error') then raise exception 'Di si ya está descontada o si fue un error.' using errcode = '22023'; end if;
  update public.conta_cobro_entrega_cuenta set cerrada_at = now(), cerrada_como = p_como, cerrada_por_nombre = public.conta_nombre_actor()
   where id = p_id and company_id = p_company and cerrada_at is null
  returning * into v_e;
  if v_e.id is null then raise exception 'Esa entrega no está o ya estaba cerrada.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', format('%s los %s de «%s». El correo de cobro pendiente ya no los resta.',
    case p_como when 'descontada' then 'Marcados como descontados' else 'Quitados' end, public._conta_gestoria_euros(v_e.cent / 100.0), v_e.concepto));
end $$;

-- ── 2 · Los datos del correo ────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_cobro_conector_correo(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_nombre text; v_correo text; v_tramites jsonb; v_e record; v_i jsonb; v_empresas jsonb := '[]';
        v_hoy date := public.conta_hoy();
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN2: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  select btrim(p.name) into v_nombre from public.party p where p.id = p_party and p.account_id = p_cuenta;
  if v_nombre is null then raise exception 'IAN2: ese cliente no está en este despacho.' using errcode = 'P0002'; end if;
  select nullif(btrim(f.email), '') into v_correo from public.customer_fiscal f where f.account_id = p_cuenta and f.party_id = p_party limit 1;

  -- Los trámites: los abiertos y los acabados en los últimos 90 días, con los puntos de sus tareas que se pueden contar al cliente.
  select coalesce(jsonb_agg(jsonb_build_object('titulo', t.titulo, 'paso', t.paso, 'hecho', t.hecho, 'puntos', t.puntos) order by t.hecho desc, t.creado_at, t.id), '[]')
    into v_tramites
    from (
      select r.id, r.creado_at, coalesce(nullif(btrim(r.titulo), ''), 'Trámite') titulo, s.nombre paso, coalesce(s.cierre = 'ganado', false) hecho,
             coalesce((select jsonb_agg(jsonb_build_object('texto', x.texto, 'hecho', x.hecho_at is not null) order by k.creado_at, x.orden, x.id)
                         from public.conta_crm_tarea k join public.conta_crm_tarea_punto x on x.tarea_id = k.id and x.account_id = p_cuenta
                        where k.account_id = p_cuenta and k.registro_id = r.id and k.archivado_at is null and x.a_clientes), '[]') puntos
        from public.conta_crm_registro r
        left join public.conta_crm_objeto o on o.id = r.objeto_id and o.account_id = p_cuenta
        left join public.conta_crm_paso s on s.id = r.paso_id and s.account_id = p_cuenta
       where r.account_id = p_cuenta and r.archivado_at is null and (r.externo_id ~ '^t[0-9]+:' or o.clave = 'tramite')
         and (r.party_id = p_party or r.externo_id in (select f.tipo || ':' || f.externo_id from public.conta_crm_fuente f where f.account_id = p_cuenta and f.party_id = p_party))
         and s.cierre is distinct from 'perdido' and (s.cierre is null or r.paso_desde >= now() - interval '90 days')
       order by (s.cierre is null) desc, r.creado_at desc, r.id limit 20) t;

  for v_e in
    select c.id from public.company c
     where c.account_id = p_cuenta and public._acc_empresa_ok(c.id)
       and (exists (select 1 from public.conta_recibo_control r where r.company_id = c.id and r.party_id = p_party)
            or exists (select 1 from public.conta_deuda_anterior d where d.company_id = c.id and d.party_id = p_party)
            or exists (select 1 from public.customer_invoice i where i.account_id = p_cuenta and i.company_id = c.id and i.party_id = p_party and i.status <> 'anulada')
            or exists (select 1 from public.conta_cobro_entrega_cuenta n where n.account_id = p_cuenta and n.company_id = c.id and n.party_id = p_party and n.cerrada_at is null))
     order by c.id
  loop
    v_i := public.conta_impagados(v_e.id, null);
    v_empresas := v_empresas || jsonb_build_array(jsonb_build_object('company_id', v_e.id, 'empresa', v_i -> 'empresa', 'hoy', v_i -> 'hoy', 'desde', v_i -> 'desde', 'ajustes', v_i -> 'ajustes', 'iban', v_i -> 'iban',
      'cuotas', coalesce((select jsonb_agg(q) from jsonb_array_elements(v_i -> 'cuotas') q where (q ->> 'party_id')::uuid = p_party), '[]'),
      'cobros_sin_cuota', coalesce((select jsonb_agg(s) from jsonb_array_elements(v_i -> 'cobros_sin_cuota') s where (s ->> 'party_id')::uuid = p_party), '[]'),
      -- Las facturas sin cobrar del todo. «por»: ya se cobran por otro camino (el recibo del mes, su cargo de GoCardless o una remesa en
      -- marcha) y no se piden aquí, para no pedirlas dos veces. De los borradores, solo los hechos a mano o desde un presupuesto.
      'facturas', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'numero', f.number_text, 'fecha', f.fecha, 'borrador', f.status = 'borrador',
                 'total_cent', round(f.total * 100)::bigint, 'pendiente_cent', round((f.pendiente + f.rectificado) * 100)::bigint,
                 'retencion_cent', round(coalesce(f.withholding_amount, 0) * 100)::bigint, 'recargo_cent', round(coalesce(f.surcharge_amount, 0) * 100)::bigint,
                 'lineas', coalesce((select jsonb_agg(jsonb_build_object('concepto', l.concept, 'con_iva', l.tax_pct > 0, 'cent', round((l.amount + coalesce(l.tax_amount, 0)) * 100)::bigint) order by l.position, l.id)
                                       from public.customer_invoice_line l where l.account_id = p_cuenta and l.invoice_id = f.id), '[]'),
                 'suplidos', coalesce((select jsonb_agg(jsonb_build_object('concepto', u.concept, 'cent', round(u.amount * 100)::bigint) order by u.position, u.id)
                                         from public.customer_invoice_suplido u where u.account_id = p_cuenta and u.invoice_id = f.id), '[]'),
                 'por', case when exists (select 1 from public.conta_recibo r where r.company_id = v_e.id and r.invoice_id = f.id)
                               or exists (select 1 from public.conta_gc_cobro_factura g where g.company_id = v_e.id and g.invoice_id = f.id)
                               or exists (select 1 from public.conta_extra_nota n where n.company_id = v_e.id and n.invoice_id = f.id) then 'recibo'
                             when exists (select 1 from public.conta_cobro_remesa_linea_estado m where m.company_id = v_e.id and m.invoice_id = f.id and m.estado = 'pendiente') then 'remesa' end)
               order by f.fecha, f.id)
          from (select i.*, coalesce(i.issue_date, (i.created_at at time zone 'Europe/Madrid')::date) fecha, c.pendiente, c.de_plataforma,
                       coalesce((select sum(cr.pendiente) from public.customer_invoice r join public.conta_factura_cobro cr on cr.invoice_id = r.id
                                  where r.account_id = p_cuenta and r.corrects_id = i.id and r.status = 'emitida'), 0) rectificado
                  from public.customer_invoice i join public.conta_factura_cobro c on c.invoice_id = i.id
                 where i.account_id = p_cuenta and i.company_id = v_e.id and i.party_id = p_party and i.doc_type = 'factura' and i.total > 0
                   and (i.status = 'emitida' or (i.status = 'borrador' and i.origin in ('a_mano', 'presupuesto')))
                   and not i.import_repeated and i.import_mark is distinct from 'fuera') f
         where not f.de_plataforma and f.pendiente + f.rectificado >= 0.005), '[]'),
      -- Los trabajos extra que entrarán solos en la nota de este mes o de los siguientes: se dicen, no se piden.
      'extras', coalesce((select jsonb_agg(jsonb_build_object('concepto', x.concepto, 'mes', x.mes, 'cent', x.total_cent) order by x.mes, x.creado_at, x.id)
                            from public.conta_cargo_extra x
                           where x.account_id = p_cuenta and x.company_id = v_e.id and x.party_id = p_party and x.anulado_at is null and x.pausado_at is null
                             and x.estado_aprobacion in ('no_hace_falta', 'aprobado') and x.mes >= to_char(v_hoy, 'YYYY-MM')), '[]'),
      'entregas', coalesce((select jsonb_agg(jsonb_build_object('concepto', n.concepto, 'fecha', n.fecha, 'cent', n.cent, 'via', n.via) order by n.fecha, n.creado_at, n.id)
                              from public.conta_cobro_entrega_cuenta n
                             where n.account_id = p_cuenta and n.company_id = v_e.id and n.party_id = p_party and n.cerrada_at is null), '[]')));
  end loop;
  return jsonb_build_object('cliente', v_nombre, 'correo', v_correo, 'tramites', v_tramites, 'empresas', v_empresas);
end $$;

revoke all on function public.conta_cobro_entrega_cuenta_guardar(uuid, uuid, text, date, integer, text, text), public.conta_cobro_entrega_cuenta_cerrar(uuid, uuid, text), public.conta_cobro_conector_correo(uuid, uuid) from public, anon;
grant execute on function public.conta_cobro_entrega_cuenta_guardar(uuid, uuid, text, date, integer, text, text), public.conta_cobro_entrega_cuenta_cerrar(uuid, uuid, text), public.conta_cobro_conector_correo(uuid, uuid) to authenticated;

-- ── 3 · Encaje con los permisos (la puerta de la API), como las demás tandas ────────────────────────────────────────
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is null or to_regprocedure('public._acc_politica_poner(text)') is null then return; end if;
  perform public._acc_clasificar();
  if exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_cobro_entrega_cuenta') then
    perform public._acc_politica_poner('conta_cobro_entrega_cuenta');
  end if;
end $$;
