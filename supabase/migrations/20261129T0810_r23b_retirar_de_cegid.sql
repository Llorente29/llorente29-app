-- supabase/migrations/20261129T0810_r23b_retirar_de_cegid.sql
-- cambia: public.conta_cegid_incidencia · prueba: supabase/staging/sql/20261129_r23b_retirar_de_cegid_prueba.sql
--
-- R23 · respuesta 2 (Julio, 29/11): noviembre lo emite Sumied, con vuelta atrás. Antes de emitir, Sumied retira de Cegid las
-- líneas del mes que le mandó; si la emisión no sale bien, «Volver a mandar a Cegid» las manda otra vez, exactamente las
-- mismas, mientras Sumied no haya emitido ninguna factura de ese mes.
--   1. conta_cegid_incidencia (AÑADE): retirada_at, retirada_por y retirada_incidencia (el número que tenía en Cegid). Una
--      línea retirada SIGUE «mandada»: es la misma línea, con el mismo cobro, cliente, concepto, texto y base, y la revisión
--      de QBO del R22 (sus 187 facturas, sus correcciones, sus suplidos y su visto bueno) se construye con ella igual que
--      antes. Sin copias y sin una segunda verdad: lo único que cambia es que ya no está en Cegid, y eso lo dice
--      retirada_at. Lo que habla con Cegid (deshacer, corregir y leer el mes) se salta las retiradas.
--   2. conta_factura_sumied_mes (NUEVA): el mes de una empresa que factura Sumied: cuándo se retiró de Cegid (cuántas líneas
--      y cuánto) y cuándo emitió Sumied la primera factura del mes. Con emitida_at puesto, ya no se puede volver a Cegid.
--      La escribe solo conta-cegid-mandar (retirar y volver a mandar) y la emisión (PR 3 del R23).
--   3. conta_factura_sumied_puede_volver (AÑADE, solo lee): si se puede volver a mandar el mes a Cegid y, si no, por qué.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261129T0810_r23b_retirar_de_cegid.down.sql

-- 1 · La línea retirada de Cegid ----------------------------------------------------------------------------------------------
alter table public.conta_cegid_incidencia add column if not exists retirada_at timestamptz;
alter table public.conta_cegid_incidencia add column if not exists retirada_por text;
alter table public.conta_cegid_incidencia add column if not exists retirada_incidencia int;
comment on column public.conta_cegid_incidencia.retirada_at is
  'R23 · Cuándo se retiró de Cegid esta línea porque el mes lo emite Sumied. Sigue «mandada» (la misma línea, para la revisión de QBO); vacío: está en Cegid. «Volver a mandar a Cegid» lo vacía y le pone su número nuevo.';
comment on column public.conta_cegid_incidencia.retirada_incidencia is 'R23 · El número que tenía la línea en Cegid antes de retirarla.';

-- 2 · El mes que factura Sumied ------------------------------------------------------------------------------------------------
create table if not exists public.conta_factura_sumied_mes (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  retirada_at timestamptz,
  retirada_por text,
  -- Lo que se retiró de Cegid: cuántas líneas y cuánto (en céntimos), para que «Volver a mandar» mande exactamente eso.
  retiradas int,
  retirado_cent bigint,
  -- Cuántas de las retiradas seguían en Cegid al comprobarlo después de retirar (tiene que ser 0 para emitir).
  quedan_en_cegid int,
  vuelta_at timestamptz,
  vuelta_por text,
  -- La primera factura que emitió Sumied de este mes: desde aquí ya no se vuelve a Cegid.
  emitida_at timestamptz,
  emitida_por text,
  primary key (company_id, mes)
);
comment on table public.conta_factura_sumied_mes is
  'R23 · El mes de una empresa que factura Sumied: cuándo se retiró de Cegid lo mandado (líneas y céntimos), cuándo se volvió a mandar y cuándo emitió Sumied la primera factura. Con emitida_at, ya no se vuelve a Cegid. Solo lo escriben conta-cegid-mandar y la emisión.';
alter table public.conta_factura_sumied_mes enable row level security;
drop policy if exists conta_factura_sumied_mes_leer on public.conta_factura_sumied_mes;
create policy conta_factura_sumied_mes_leer on public.conta_factura_sumied_mes for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_sumied_mes from anon;
grant select on public.conta_factura_sumied_mes to authenticated;
grant all on public.conta_factura_sumied_mes to service_role;

-- 3 · ¿Se puede volver a Cegid? -------------------------------------------------------------------------------------------------
create or replace function public.conta_factura_sumied_puede_volver(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; m public.conta_factura_sumied_mes; v_ret int; v_cent bigint;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
  select count(*), coalesce(sum(round(total * 100)), 0) into v_ret, v_cent from public.conta_cegid_incidencia
   where company_id = p_company and mes = p_mes and estado = 'mandada' and retirada_at is not null;
  if m.emitida_at is not null then
    return jsonb_build_object('puede', false, 'retiradas', v_ret, 'retirado_cent', v_cent,
      'porque', format('Sumied ya ha emitido facturas de %s: ya no se puede volver a mandar a Cegid.', p_mes));
  end if;
  if v_ret = 0 then
    return jsonb_build_object('puede', false, 'retiradas', 0, 'retirado_cent', 0, 'porque', format('No hay nada de %s retirado de Cegid.', p_mes));
  end if;
  return jsonb_build_object('puede', true, 'retiradas', v_ret, 'retirado_cent', v_cent, 'porque', null);
end $$;
revoke all on function public.conta_factura_sumied_puede_volver(uuid, text) from public, anon;
grant execute on function public.conta_factura_sumied_puede_volver(uuid, text) to authenticated, service_role;
