-- supabase/migrations/20261128T2245_r22e_suplidos.sql
--
-- R22e · Los SUPLIDOS en la revisión de las facturas de QBO (Julio, 28/11). Un suplido es dinero que QBO paga en nombre
-- del cliente (notaría, registro, tasas): va SIN IVA y FUERA de la base imponible (art. 78.Tres.3 de la Ley del IVA), en
-- una línea aparte «Suplidos». En «Revisar las N facturas», el revisor marca en cada línea qué parte es suplido (todo o
-- una parte, si va mezclado con honorarios) y qué es, en una frase. Lo cobrado no cambia: el resto de la línea pasa a
-- ser base con su IVA (lo calcula la pantalla, src/modules/conta/gestoria/r22/suplidos.ts). Aquí, solo lo que hace
-- falta guardar y no existía:
--
--   1 · conta_factura_suplido (AÑADE): una fila por suplido marcado (empresa, mes, cliente de Cegid, serie y la clave de
--       la línea, que es el cobro mandado: conta_cegid_incidencia.gc_cobro_id), con el importe, la frase, quién y
--       cuándo. Uno vivo por línea; marcarlo otra vez deshace el anterior, que queda guardado (deshecho_*), y
--       «Quitar el suplido» lo deshace sin borrarlo.
--   2 · conta_factura_suplido_marcar: «Es suplido (sin IVA)». Solo quien puede en la gestoría (_conta_gestoria_puede),
--       y solo sobre una línea mandada viva de ese cliente y esa serie, con un importe de más de 0 y no más que lo
--       cobrado en ella.
--   3 · conta_factura_suplido_deshacer: «Quitar el suplido».
--
-- Solo añade (una tabla y dos funciones nuevas; se puede pasar dos veces). No toca la revisión ni el visto bueno, ni lo
-- mandado a Cegid, ni las facturas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261128T2245_r22e_suplidos.down.sql

-- 1 · Los suplidos de cada línea
create table if not exists public.conta_factura_suplido (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  company_id       uuid not null references public.company(id) on delete cascade,
  mes              date not null check (mes = date_trunc('month', mes)::date),
  cliente          int not null check (cliente > 0),
  serie            text not null check (serie ~ '^[0-9A-Z]{1,5}$'),
  clave            text not null check (length(clave) between 1 and 200),
  importe          numeric(14,2) not null check (importe > 0),
  frase            text not null check (length(trim(frase)) between 1 and 60),
  quien            text,
  quien_id         uuid,
  at               timestamptz not null default now(),
  deshecho_por     text,
  deshecho_por_id  uuid,
  deshecho_at      timestamptz
);
create unique index if not exists conta_factura_suplido_vivo on public.conta_factura_suplido (company_id, mes, serie, cliente, clave) where deshecho_at is null;
create index if not exists conta_factura_suplido_empresa on public.conta_factura_suplido (company_id, mes);
comment on table public.conta_factura_suplido is
  'R22e · Lo marcado como suplido (sin IVA, fuera de la base: art. 78.Tres.3 de la Ley del IVA) en cada línea de las facturas de QBO, en «Revisar las N facturas»: el importe, qué es, quién y cuándo. La línea es el cobro mandado (conta_cegid_incidencia.gc_cobro_id). Uno vivo por línea; el anterior queda deshecho.';
alter table public.conta_factura_suplido enable row level security;
drop policy if exists conta_factura_suplido_leer on public.conta_factura_suplido;
create policy conta_factura_suplido_leer on public.conta_factura_suplido for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_suplido from anon;
grant select on public.conta_factura_suplido to authenticated;
grant all on public.conta_factura_suplido to service_role;

-- 2 · «Es suplido (sin IVA)»
create or replace function public.conta_factura_suplido_marcar(p_company uuid, p_mes date, p_serie text, p_cliente int, p_clave text, p_importe numeric, p_frase text)
returns jsonb language plpgsql security definer set search_path = public as $marcar$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_f text := nullif(regexp_replace(trim(coalesce(p_frase, '')), '\s+', ' ', 'g'), '');
  v_total numeric;
  v_id uuid;
begin
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_s !~ '^[0-9A-Z]{1,5}$' then raise exception 'Falta la serie.' using errcode = '22023'; end if;
  if coalesce(p_cliente, 0) <= 0 then raise exception 'Falta el cliente de la factura.' using errcode = '22023'; end if;
  if v_k is null then raise exception 'Falta la línea de la factura.' using errcode = '22023'; end if;
  if v_f is null then raise exception 'Escribe en una frase qué es el suplido (por ejemplo: Notaría y registro constitución).' using errcode = '22023'; end if;
  if length(v_f) > 60 then raise exception 'La frase es demasiado larga: como mucho 60 letras.' using errcode = '22023'; end if;
  if p_importe is null or p_importe <= 0 then raise exception 'El suplido tiene que ser de más de 0 €.' using errcode = '22023'; end if;
  if p_importe <> round(p_importe, 2) then raise exception 'El suplido va en euros con dos decimales.' using errcode = '22023'; end if;
  -- La línea: el cobro mandado vivo de ese cliente y esa serie, del mes de la factura.
  select i.total into v_total from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.gc_cobro_id = v_k and i.cliente = p_cliente and upper(trim(i.serie)) = v_s
     and i.mes = to_char(p_mes, 'YYYY-MM') and i.estado in ('mandando', 'mandada', 'facturada');
  if v_total is null then raise exception 'Esa línea no está entre lo mandado del cliente % en la serie % de este mes.', p_cliente, v_s using errcode = 'P0002'; end if;
  if p_importe > v_total then
    raise exception 'El suplido (%) es más que lo cobrado en la línea (%).', public._conta_gestoria_euros(p_importe), public._conta_gestoria_euros(v_total) using errcode = '22023';
  end if;
  update public.conta_factura_suplido set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and deshecho_at is null;
  insert into public.conta_factura_suplido (account_id, company_id, mes, cliente, serie, clave, importe, frase, quien, quien_id)
  values (v_cuenta, p_company, p_mes, p_cliente, v_s, v_k, p_importe, v_f, public.conta_nombre_actor(), auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'frase', format('Apuntado: %s de suplido (sin IVA), «%s», en la factura del cliente %s.',
    public._conta_gestoria_euros(p_importe), v_f, p_cliente));
end $marcar$;
comment on function public.conta_factura_suplido_marcar(uuid, date, text, int, text, numeric, text) is
  'R22e · «Es suplido (sin IVA)» en una línea de una factura de QBO: el importe (no más que lo cobrado en ella) y qué es. Uno vivo por línea; el anterior queda deshecho. Solo quien puede en la gestoría.';

-- 3 · «Quitar el suplido»
create or replace function public.conta_factura_suplido_deshacer(p_company uuid, p_mes date, p_serie text, p_cliente int, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $deshacer$
declare
  v_s text := nullif(upper(trim(coalesce(p_serie, ''))), '');
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_n int;
begin
  perform public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  if v_s is null or v_k is null or coalesce(p_cliente, 0) <= 0 then raise exception 'Faltan la serie, el cliente o la línea.' using errcode = '22023'; end if;
  update public.conta_factura_suplido set deshecho_por = public.conta_nombre_actor(), deshecho_por_id = auth.uid(), deshecho_at = now()
   where company_id = p_company and mes = p_mes and serie = v_s and cliente = p_cliente and clave = v_k and deshecho_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Esa línea no tiene ningún suplido marcado.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', format('Quitado el suplido de la factura del cliente %s: la línea vuelve a ir entera con IVA.', p_cliente));
end $deshacer$;
comment on function public.conta_factura_suplido_deshacer(uuid, date, text, int, text) is
  'R22e · «Quitar el suplido» de una línea de una factura de QBO: queda deshecho (no se borra). Solo quien puede en la gestoría.';

revoke all on function public.conta_factura_suplido_marcar(uuid, date, text, int, text, numeric, text) from public, anon;
revoke all on function public.conta_factura_suplido_deshacer(uuid, date, text, int, text) from public, anon;
grant execute on function public.conta_factura_suplido_marcar(uuid, date, text, int, text, numeric, text) to authenticated;
grant execute on function public.conta_factura_suplido_deshacer(uuid, date, text, int, text) to authenticated;
