-- supabase/vuelta-atras/20261130T0025_x14n_asiento_a_cero.down.sql
-- X14n · La vuelta atrás: las cuatro funciones de sus respaldos, sin la guarda de la línea a cero, y journal_line como en
-- el X14 · 2. Si ya hay líneas a cero dentro (lo traído las necesita), para: la regla de antes no cabe.
do $$ begin
  if exists (select 1 from public.journal_line where external_zero is true) then
    raise exception 'X14n: hay líneas a cero traídas tal cual de otro programa: con ellas no cabe la regla de antes. No se deshace.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_motivos_para_validar(uuid)', '20261130T0025_x14n_asiento_a_cero');
select public._restaurar_funcion('public._journal_entry_proponer(uuid,jsonb,jsonb,jsonb,text,uuid)', '20261130T0025_x14n_asiento_a_cero');
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261130T0025_x14n_asiento_a_cero');
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261130T0025_x14n_asiento_a_cero');
drop trigger if exists trg_journal_line_cero_de_fuera on public.journal_line;
drop function if exists public._tg_journal_line_cero_de_fuera();
alter table public.journal_line drop constraint if exists journal_line_cero_de_fuera;
alter table public.journal_line drop constraint if exists journal_line_debe_o_haber;
alter table public.journal_line add constraint journal_line_debe_o_haber check ((debit <> 0) <> (credit <> 0));
comment on constraint journal_line_debe_o_haber on public.journal_line is
  'X14 · 2: un importe en un solo lado, distinto de 0 y con cualquier signo (como ERP10). Antes, (debit > 0) <> (credit > 0) y los dos >= 0.';
alter table public.journal_line drop column if exists external_zero;
