-- supabase/migrations/20261225T2300_c47bxi_ren20_presentar_con_motivo.sql
--
-- REN20 · DAR UNA RENTA POR PRESENTADA CON SU MOTIVO, si va sin el visto bueno del cliente. Quién lo exige es la siguiente (T2305).
-- Va detrás de 20261225T1800_c47bxi_ren16_visto_bueno.sql. Solo añade: una columna vacía y una función. No mira ni toca ningún cobro.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2300_c47bxi_ren20_presentar_con_motivo.down.sql

alter table public.conta_renta_declaracion add column if not exists presentada_sin_visto text;
comment on column public.conta_renta_declaracion.presentada_sin_visto is 'REN20 · Por qué se dio por presentada sin que el cliente la aprobara en su enlace.';

-- Darla por presentada, con el motivo si va sin el visto bueno. El motivo solo entra por aquí.
create or replace function public.conta_renta_presentar(p_declaracion uuid, p_paso uuid, p_dia date, p_resultado_cents bigint, p_justificante text, p_sin_visto text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; v_sin text := nullif(btrim(p_sin_visto), '');
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  if length(v_sin) > 300 then raise exception 'RENTA · el motivo es demasiado largo.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_crm_paso s where s.id = p_paso and s.clave = 'presentada') then raise exception 'RENTA · ese paso no es «Presentada».' using errcode = '22023'; end if;
  update public.conta_renta_declaracion set presentada_sin_visto = v_sin where id = d.id;
  perform public.conta_renta_mover(p_declaracion, p_paso, p_dia, p_resultado_cents, p_justificante);
end $$;

revoke all on function public.conta_renta_presentar(uuid, uuid, date, bigint, text, text) from public, anon;
grant execute on function public.conta_renta_presentar(uuid, uuid, date, bigint, text, text) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
