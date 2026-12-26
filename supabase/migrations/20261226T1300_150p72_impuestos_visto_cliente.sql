-- supabase/migrations/20261226T1300_150p72_impuestos_visto_cliente.sql
--
-- Sumied (Julio, 26/12) · «Impuestos de tus clientes» con Nexo: mandarle a cada cliente el resultado de su trimestre, pedirle
-- el visto bueno y ver quién no ha contestado. Solo AÑADE una tabla y tres funciones; no cambia ninguna.
--
--   · conta_impuesto_visto_cliente: una fila por cliente y trimestre, con lo que se le mandó (las cifras, para saber si han
--     cambiado después), a quién, cuándo y su respuesta. Volver a mandarlo pisa la fila: vale lo último que ha visto.
--   · conta_impuesto_visto_pedir: manda UN correo por el camino de siempre (_conta_crm_mandar_correo, con sus permisos y su
--     buzón) y lo apunta, las dos cosas o ninguna.
--   · conta_impuesto_visto_leer: lo del trimestre, de todos los clientes, con la fecha de su primer correo después de pedírselo.
--     Que haya escrito no es que esté conforme: eso lo apunta una persona después de leerlo.
--   · conta_impuesto_visto_apuntar: «conforme», «no está conforme» o quitarlo.
--
-- La tabla no se lee ni se escribe directamente: solo por las funciones. Regla 9: todo filtra por account_id.

create table if not exists public.conta_impuesto_visto_cliente (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  ejercicio int not null check (ejercicio between 2000 and 2100),
  periodo text not null check (periodo ~ '^[1-4]T$'),
  registro_id uuid,
  mensaje_id uuid,
  para text not null,
  cifras jsonb not null default '[]'::jsonb,
  pedido_at timestamptz not null default now(),
  pedido_por uuid default auth.uid(),
  pedido_nombre text,
  respuesta text check (respuesta in ('conforme', 'no_conforme')),
  respuesta_at timestamptz,
  respuesta_nombre text,
  constraint conta_impuesto_visto_cliente_uno unique (account_id, company_id, ejercicio, periodo)
);
create index if not exists conta_impuesto_visto_cliente_empresa on public.conta_impuesto_visto_cliente (company_id);
comment on table public.conta_impuesto_visto_cliente is
  'Sumied (26/12): el resultado del trimestre que el despacho le ha mandado a cada cliente por Nexo y si está conforme. Solo por conta_impuesto_visto_*.';
alter table public.conta_impuesto_visto_cliente enable row level security;
revoke all on public.conta_impuesto_visto_cliente from public, anon, authenticated;
grant all on public.conta_impuesto_visto_cliente to service_role;

-- Quién puede: alguien de la cuenta, y solo de una empresa que le ha dado sus impuestos (la misma lista que conta_despacho_trimestre).
create or replace function public._conta_impuesto_visto_ok(p_cuenta uuid, p_company uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null or not public.belongs_to_account(p_cuenta) then
    raise exception 'No eres de esta asesoría.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.company_tax_presenter t
                  where t.company_id = p_company and t.advisor_account_id = p_cuenta and t.mode = 'advisor'
                    and t.consented_at is not null and t.revoked_at is null) then
    raise exception 'Este cliente no te ha dado permiso para llevar sus impuestos.' using errcode = '42501';
  end if;
end $$;
revoke all on function public._conta_impuesto_visto_ok(uuid, uuid) from public, anon, authenticated;

create or replace function public.conta_impuesto_visto_pedir(p_cuenta uuid, p_company uuid, p_ejercicio int, p_periodo text,
  p_registro uuid, p_asunto text, p_texto text, p_cifras jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_msg uuid; v_para text;
begin
  perform public._conta_impuesto_visto_ok(p_cuenta, p_company);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  -- La ficha de Nexo tiene que ser la de esta empresa: el resultado de uno no puede salir hacia otro.
  if not exists (select 1 from public.conta_despacho_empresa d
                   join public.conta_crm_registro g on g.account_id = d.account_id and g.party_id = d.party_id
                  where d.account_id = p_cuenta and d.company_id = p_company and g.id = p_registro) then
    raise exception 'Esa ficha de Nexo no es la de este cliente.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_asunto, '')), '') is null then raise exception 'Falta el asunto del correo.' using errcode = '22023'; end if;
  v_msg := public._conta_crm_mandar_correo(p_registro, p_asunto, p_texto);
  select c.contacto into v_para from public.conta_crm_canal_mensaje m
    join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = v_msg;
  insert into public.conta_impuesto_visto_cliente as v (account_id, company_id, ejercicio, periodo, registro_id, mensaje_id, para, cifras, pedido_nombre)
  values (p_cuenta, p_company, p_ejercicio, p_periodo, p_registro, v_msg, v_para, coalesce(p_cifras, '[]'::jsonb), public.conta_nombre_actor())
  on conflict (account_id, company_id, ejercicio, periodo) do update set
    registro_id = excluded.registro_id, mensaje_id = excluded.mensaje_id, para = excluded.para, cifras = excluded.cifras,
    pedido_at = now(), pedido_por = auth.uid(), pedido_nombre = excluded.pedido_nombre,
    respuesta = null, respuesta_at = null, respuesta_nombre = null;
  return jsonb_build_object('mensaje_id', v_msg, 'para', v_para);
end $$;
comment on function public.conta_impuesto_visto_pedir(uuid, uuid, int, text, uuid, text, text, jsonb) is
  'Sumied (26/12): manda al cliente, por su ficha de Nexo, el resultado del trimestre pidiéndole el visto bueno, y lo apunta. Un correo por llamada; lo pulsa una persona.';
revoke all on function public.conta_impuesto_visto_pedir(uuid, uuid, int, text, uuid, text, text, jsonb) from public, anon;
grant execute on function public.conta_impuesto_visto_pedir(uuid, uuid, int, text, uuid, text, text, jsonb) to authenticated;

create or replace function public.conta_impuesto_visto_leer(p_cuenta uuid, p_ejercicio int, p_periodo text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null or not public.belongs_to_account(p_cuenta) then
    raise exception 'No eres de esta asesoría.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_object_agg(v.company_id, jsonb_build_object(
             'para', v.para, 'cifras', v.cifras, 'pedido_at', v.pedido_at, 'pedido_nombre', v.pedido_nombre,
             'respuesta', v.respuesta, 'respuesta_at', v.respuesta_at, 'respuesta_nombre', v.respuesta_nombre,
             'fallo', m.estado = 'fallido',
             'escribio_at', (select min(e.momento_at) from public.conta_crm_canal_mensaje e
                              where e.conversacion_id = m.conversacion_id and e.direccion = 'entrada' and e.momento_at > v.pedido_at))), '{}'::jsonb)
      from public.conta_impuesto_visto_cliente v
      left join public.conta_crm_canal_mensaje m on m.id = v.mensaje_id and m.account_id = p_cuenta
     where v.account_id = p_cuenta and v.ejercicio = p_ejercicio and v.periodo = p_periodo);
end $$;
comment on function public.conta_impuesto_visto_leer(uuid, int, text) is
  'Sumied (26/12): {empresa: lo que se le mandó del trimestre, su respuesta y cuándo escribió después}. Solo lee.';
revoke all on function public.conta_impuesto_visto_leer(uuid, int, text) from public, anon;
grant execute on function public.conta_impuesto_visto_leer(uuid, int, text) to authenticated;

create or replace function public.conta_impuesto_visto_apuntar(p_cuenta uuid, p_company uuid, p_ejercicio int, p_periodo text, p_respuesta text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_impuesto_visto_ok(p_cuenta, p_company);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  update public.conta_impuesto_visto_cliente set
      respuesta = p_respuesta, respuesta_at = case when p_respuesta is not null then now() end,
      respuesta_nombre = case when p_respuesta is not null then public.conta_nombre_actor() end
   where account_id = p_cuenta and company_id = p_company and ejercicio = p_ejercicio and periodo = p_periodo;
  if not found then raise exception 'A este cliente aún no se le ha mandado este trimestre.' using errcode = 'P0002'; end if;
end $$;
comment on function public.conta_impuesto_visto_apuntar(uuid, uuid, int, text, text) is
  'Sumied (26/12): apunta lo que ha contestado el cliente (conforme, no_conforme) o lo quita (null).';
revoke all on function public.conta_impuesto_visto_apuntar(uuid, uuid, int, text, text) from public, anon;
grant execute on function public.conta_impuesto_visto_apuntar(uuid, uuid, int, text, text) to authenticated;
