-- supabase/migrations/20261214T1310_m130b_llegada_recibidas.sql
-- cambia: public.conta_estimacion_grupo · prueba: supabase/staging/sql/20261214_m130b_llegada_prueba.sql
--
-- M130b (14/12) · EL DÍA EN QUE UNA RECIBIDA ENTRÓ EN LOS LIBROS, FIJO. Decisión de Julio (14/12, 12:56; dudas 2 y 3 del
-- PR #1170): para el 130 cuenta el PRIMER día en que se guardó la recibida (el día en que llegó a los libros), no el último
-- guardado. Si ese día su trimestre ya tenía el 130 presentado, cuenta el primer día del trimestre siguiente (regla del
-- M130). Volver a guardarla después NO la mueve de trimestre. Hasta hoy el 130 leía conta_estimacion_grupo.cambiado_en,
-- que se reescribe en cada guardado.
--
--   1. La tabla nueva public.conta_estimacion_llegada: una fila por recibida guardada (su supplier_invoice.id), con el
--      momento de su primer guardado (llegada_en) y cómo se midió (medida). Se escribe una vez y no se toca: ni al volver
--      a guardar, ni al cambiar de grupo, ni al quitarla y guardarla otra vez. Solo se lee (RLS por cuenta).
--   2. Un disparador en conta_estimacion_grupo (CAMBIA cómo se escribe en una tabla que existe, declarado arriba con su
--      prueba de staging): al insertar la guardada de una recibida, por cualquier camino (Guardar, Guardar las marcadas,
--      Revisar el banco, Traer de ERP10), apunta su llegada si aún no la tiene (on conflict do nothing). No escribe nada
--      en conta_estimacion_grupo ni cambia lo que se guarda.
--   3. Las recibidas ya guardadas: su llegada es la fecha más antigua que se puede medir, la creación de la recibida
--      (supplier_invoice.created_at, «creacion_de_la_recibida»); si no se puede (la recibida no existe o se creó después
--      del guardado), su último guardado («ultimo_guardado»). Es un insert en la tabla nueva: no cambia ninguna fila que
--      exista. En producción, medido en solo lectura el 14/12 a las 13:02: conta_estimacion_grupo tiene 0 filas (0
--      recibidas guardadas) y supplier_invoice.created_at es obligatoria (default now()): ninguna sin fecha medible.
--
-- Las recibidas traídas de ERP10 no usan esta fecha: cuentan con la de su factura (decisión 1 de Julio, en el front).
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace, drop trigger if
-- exists, on conflict do nothing).
-- Vuelta atrás: supabase/vuelta-atras/20261214T1310_m130b_llegada_recibidas.down.sql

-- ── 1. La llegada de cada recibida guardada ────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_llegada (
  -- supplier_invoice.id (la recibida); sin clave ajena, como conta_estimacion_grupo.documento_id.
  documento_id uuid primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- El momento de su primer guardado en los libros. No se cambia nunca.
  llegada_en timestamptz not null,
  -- al_guardar (lo apuntó el disparador), creacion_de_la_recibida o ultimo_guardado (las ya guardadas el día de la M130b).
  medida text not null check (medida in ('al_guardar', 'creacion_de_la_recibida', 'ultimo_guardado'))
);
create index if not exists conta_estimacion_llegada_empresa on public.conta_estimacion_llegada (company_id);
comment on table public.conta_estimacion_llegada is
  'M130b · El primer día en que se guardó cada recibida en los libros de un autónomo en estimación (el día que cuenta para el 130). Se escribe una vez (disparador de conta_estimacion_grupo) y no se toca al volver a guardar.';
alter table public.conta_estimacion_llegada enable row level security;
drop policy if exists conta_estimacion_llegada_leer on public.conta_estimacion_llegada;
create policy conta_estimacion_llegada_leer on public.conta_estimacion_llegada for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_llegada from anon, authenticated;
grant select on public.conta_estimacion_llegada to authenticated;
grant all on public.conta_estimacion_llegada to service_role;

-- ── 2. El disparador: al guardar una recibida, su llegada (solo la primera vez) ────────────────────────────────────────
create or replace function public._conta_estimacion_llegada_poner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.documento = 'recibida' then
    insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
    values (new.documento_id, new.account_id, new.company_id, now(), 'al_guardar')
    on conflict (documento_id) do nothing;
  end if;
  return null;
end $$;
revoke all on function public._conta_estimacion_llegada_poner() from public, anon, authenticated;
comment on function public._conta_estimacion_llegada_poner() is
  'M130b · Disparador: al insertar la guardada de una recibida (conta_estimacion_grupo), apunta en conta_estimacion_llegada el momento de su primer guardado, si aún no lo tiene. Volver a guardar no lo cambia.';

drop trigger if exists conta_estimacion_grupo_llegada on public.conta_estimacion_grupo;
create trigger conta_estimacion_grupo_llegada after insert on public.conta_estimacion_grupo
  for each row execute function public._conta_estimacion_llegada_poner();

-- ── 3. Las ya guardadas: la fecha más antigua que se puede medir ───────────────────────────────────────────────────────
insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
select g.documento_id, g.account_id, g.company_id,
       case when si.created_at is not null and si.created_at <= g.cambiado_en then si.created_at else g.cambiado_en end,
       case when si.created_at is not null and si.created_at <= g.cambiado_en then 'creacion_de_la_recibida' else 'ultimo_guardado' end
  from public.conta_estimacion_grupo g
  left join public.supplier_invoice si on si.id = g.documento_id and si.account_id = g.account_id
 where g.documento = 'recibida'
on conflict (documento_id) do nothing;
