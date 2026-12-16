-- supabase/migrations/20261216T2000_5peqy7_c3b_dia_cargo_anny.sql
-- sin prueba con datos: la empresa de Anny solo está en producción; el ensayo de producción la pasa en ROLLBACK.
--
-- C3b · TODOS LOS CLIENTES DE ANNY, EL DÍA 4 (Julio, 16/12 19:51: «no sé por qué esos días de pago, pero salvo que haya un
-- motivo habría que unificarlo»). No lo hay: cada día era el del alta de su suscripción en GoCardless (tres el 5, uno el 9,
-- que en enero de 2027 cae en sábado y GoCardless pasó al 11). La 1830 guardó en conta_cobro_dia_cargo 56 clientes el 4, 3 el
-- 5 y 1 el 11; esto pone los 4 que no son el 4 en el 4, con su respaldo (conta_c3b_respaldo) para la vuelta atrás.
-- Solo la empresa de Anny (dc43e21d-2992-4eb3-a378-c867f86d6644), por su id (regla 9). AUTORIZO: cambia 4 filas.
-- Vuelta atrás: supabase/vuelta-atras/20261216T2000_5peqy7_c3b_dia_cargo_anny.down.sql

create table if not exists public.conta_c3b_respaldo (
  company_id uuid not null, party_id uuid not null, dia smallint not null, origen text not null,
  respaldado_at timestamptz not null default now(), primary key (company_id, party_id)
);
comment on table public.conta_c3b_respaldo is 'C3b · El día de cargo de antes de unificar a Anny en el día 4 (para la vuelta atrás).';
alter table public.conta_c3b_respaldo enable row level security;
revoke all on public.conta_c3b_respaldo from anon, authenticated;

insert into public.conta_c3b_respaldo (company_id, party_id, dia, origen)
select company_id, party_id, dia, origen from public.conta_cobro_dia_cargo
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and dia <> 4
on conflict (company_id, party_id) do nothing;

update public.conta_cobro_dia_cargo d
   set dia = 4, origen = 'Unificado al día 4 (Julio, 16/12/2026); antes el ' || d.dia, fijado_at = now()
 where d.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and d.dia <> 4;

do $$ begin
  if exists (select 1 from public.conta_cobro_dia_cargo where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and dia <> 4) then
    raise exception 'C3b: queda algún cliente de Anny fuera del día 4.';
  end if;
end $$;
