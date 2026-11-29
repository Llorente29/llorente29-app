-- supabase/migrations/20261130T0025_x14n_asiento_a_cero.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
-- cambia: public.conta_traer_cargar · prueba: supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
-- cambia: public._conta_traer_seguir · prueba: supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
-- cambia: public._journal_entry_proponer · prueba: supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
-- cambia: public.conta_motivos_para_validar · prueba: supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
--
-- X14n (Julio, 30/11): «Hasta el 31/10/2026 la única verdad invariable es ERP10. Foto fiel y exacta, sin variaciones: si
-- algo difiere, gana ERP10.» El 2026 de QBO Integrity no entraba en prueba: conta_traer_cargar paraba en el asiento 2662
-- del 01/07/2026, que en ERP10 lleva 0,00 al debe y 0,00 al haber, y pedía corregirlo en ERP10. Lo de ERP10 no se
-- corrige: entra tal cual, como se hizo con los negativos (X14d · #811).
--
-- Lo que lo impedía, y lo que cambia (SOLO para lo traído de otro programa; lo que se apunta a mano en Sumied, igual):
--   1. journal_line: una línea a 0 en el debe y en el haber no cabía (journal_line_debe_o_haber). Columna nueva
--      external_zero («a cero, tal cual venía de fuera»): con ella, y solo a 0 en los dos lados, cabe. Su guarda
--      (_tg_journal_line_cero_de_fuera) la deja solo en un asiento traído (source_type 'migrated').
--   2. conta_traer_cargar: «el diario cuadra» pedía al menos 2 líneas por asiento. Ahora para solo si el debe y el haber
--      no son iguales, o si una sola línea lleva importe (no puede cuadrar). Un asiento sin líneas, o con todas a 0, entra.
--   3. _conta_traer_seguir: la línea a 0 ya no se queda fuera («no ha entrado», X14d): entra, marcada external_zero. Se
--      siguen contando en la carga (lineas_a_cero).
--   4. _journal_entry_proponer: escribe external_zero en la línea de un asiento traído que la trae marcada («cero»).
--   5. conta_motivos_para_validar: «un asiento lleva al menos dos apuntes» no vale para un asiento traído a cero (debe y
--      haber 0): al darlo por bueno se valida, con su número y su huella, como los demás.
-- Lo que lee el diario (sumas y saldos, mayor, libros de IVA, comparar con ERP10) suma ceros: no cambia nada.
-- Las cuatro funciones, cambiadas en su sitio (los trozos medidos, una sola vez cada uno, como K11a), con respaldo antes.
-- No cambia ninguna fila. Las cargas ya dadas por buenas (2024 y 2025 de QBO, con sus 2 líneas a cero fuera) no se tocan.
-- Vuelta atrás: supabase/vuelta-atras/20261130T0025_x14n_asiento_a_cero.down.sql (para si ya hay líneas a cero dentro).

-- 1 · journal_line: la línea a cero de lo traído ---------------------------------------------------------------------------
alter table public.journal_line add column if not exists external_zero boolean;
comment on column public.journal_line.external_zero is
  'X14n: true = la línea vino así del programa de antes, con 0 en el debe y 0 en el haber, y entra tal cual (foto fiel). Solo en un asiento traído (source_type migrated). Null en todo lo demás.';
alter table public.journal_line drop constraint if exists journal_line_debe_o_haber;
alter table public.journal_line add constraint journal_line_debe_o_haber
  check (((debit <> 0) <> (credit <> 0)) or (debit = 0 and credit = 0 and external_zero is true));
comment on constraint journal_line_debe_o_haber on public.journal_line is
  'X14 · 2 y X14n: un importe en un solo lado, distinto de 0 y con cualquier signo (como ERP10); o, solo lo traído tal cual (external_zero), 0 en los dos.';
alter table public.journal_line drop constraint if exists journal_line_cero_de_fuera;
alter table public.journal_line add constraint journal_line_cero_de_fuera check (external_zero is not true or (debit = 0 and credit = 0));

create or replace function public._tg_journal_line_cero_de_fuera()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.external_zero is true and not exists (select 1 from public.journal_entry e where e.id = new.entry_id and e.source_type = 'migrated') then
    raise exception 'Una línea con 0 en el debe y 0 en el haber solo entra con lo traído de otro programa, tal cual venía.' using errcode = '23514';
  end if;
  return new;
end $$;
comment on function public._tg_journal_line_cero_de_fuera() is
  'X14n: la línea a cero (external_zero) solo en un asiento traído de otro programa (source_type migrated).';
revoke all on function public._tg_journal_line_cero_de_fuera() from public, anon, authenticated;
drop trigger if exists trg_journal_line_cero_de_fuera on public.journal_line;
create trigger trg_journal_line_cero_de_fuera before insert or update of external_zero, entry_id on public.journal_line
  for each row when (new.external_zero is true) execute function public._tg_journal_line_cero_de_fuera();

-- 2 a 5 · Las cuatro funciones, cambiadas en su sitio -----------------------------------------------------------------------
select public._respaldar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261130T0025_x14n_asiento_a_cero');
select public._respaldar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261130T0025_x14n_asiento_a_cero');
select public._respaldar_funcion('public._journal_entry_proponer(uuid,jsonb,jsonb,jsonb,text,uuid)', '20261130T0025_x14n_asiento_a_cero');
select public._respaldar_funcion('public.conta_motivos_para_validar(uuid)', '20261130T0025_x14n_asiento_a_cero');

do $do$
declare
  v_def text; v_viejo text[]; v_nuevo text[]; i int; v_n int;
  v_que text;
begin
  for v_que in select unnest(array['public.conta_traer_cargar(uuid,text,jsonb,text)', 'public._conta_traer_seguir(uuid,timestamp with time zone)',
                                   'public._journal_entry_proponer(uuid,jsonb,jsonb,jsonb,text,uuid)', 'public.conta_motivos_para_validar(uuid)']) loop
    v_def := pg_get_functiondef(v_que::regprocedure);
    continue when strpos(v_def, 'X14n') > 0;   -- ya pasada
    if v_que like 'public.conta_traer_cargar%' then
      v_viejo := array[$v$    if v_debe <> v_haber or v_n < 2 then$v$];
      v_nuevo := array[$n$    -- X14n · Un asiento de ERP10 a cero (sin líneas, o con todas a 0) entra tal cual; para solo lo que no puede cuadrar.
    if v_debe <> v_haber or (v_n < 2 and v_debe <> 0) then$n$];
    elsif v_que like 'public._conta_traer_seguir%' then
      v_viejo := array[
$v$        -- X14 · 2 · Una línea a 0 en el debe y en el haber no suma nada y journal_line no la admite: no entra, y queda en
        -- «lo que no ha entrado» con su porqué. Las negativas entran tal cual, como en el programa de antes.
        if coalesce(nullif(l->>'debe', '')::numeric, 0) = 0 and coalesce(nullif(l->>'haber', '')::numeric, 0) = 0 then
          v_mirar := v_mirar || jsonb_build_object('que', 'no_ha_entrado', 'frase',
            format('No ha entrado una línea del asiento %s del %s (cuenta %s): está a 0 en el debe y en el haber, no suma nada.',
                   coalesce(nullif(a->>'documento', ''), a->>'clave'), to_char((a->>'fecha')::date, 'DD/MM/YYYY'), l->>'cuenta'));
          st := jsonb_set(st, '{lineas_a_cero}', to_jsonb(coalesce((st->>'lineas_a_cero')::int, 0) + 1));
          continue;
        end if;$v$,
$v$'comun', true, 'tercero_id', v_tercero->(l->>'cuenta')->>'party');$v$];
      v_nuevo := array[
$n$        -- X14n · Una línea a 0 en el debe y en el haber entra tal cual, como en ERP10 (foto fiel), marcada external_zero.
        -- Las negativas, también tal cual (X14 · 2). Se cuentan en la carga (lineas_a_cero).
        if coalesce(nullif(l->>'debe', '')::numeric, 0) = 0 and coalesce(nullif(l->>'haber', '')::numeric, 0) = 0 then
          st := jsonb_set(st, '{lineas_a_cero}', to_jsonb(coalesce((st->>'lineas_a_cero')::int, 0) + 1));
        end if;$n$,
$n$'comun', true, 'tercero_id', v_tercero->(l->>'cuenta')->>'party',
                                'cero', coalesce(nullif(l->>'debe', '')::numeric, 0) = 0 and coalesce(nullif(l->>'haber', '')::numeric, 0) = 0);   -- X14n$n$];
    elsif v_que like 'public._journal_entry_proponer%' then
      v_viejo := array[$v$withholding_rate_id, withholding_base, withholding_model, withholding_period, channel_id)$v$,
                       $v$nullif(v_l->'retencion'->>'periodo', ''), nullif(v_l->>'canal_id', '')::uuid);$v$];
      v_nuevo := array[$n$withholding_rate_id, withholding_base, withholding_model, withholding_period, channel_id, external_zero)   -- X14n: la línea a cero de lo traído$n$,
                       $n$nullif(v_l->'retencion'->>'periodo', ''), nullif(v_l->>'canal_id', '')::uuid,
            case when v_tipo = 'migrated' and coalesce((v_l->>'cero')::boolean, false) then true end);$n$];
    else
      v_viejo := array[$v$  if v_n < 2 then$v$];
      v_nuevo := array[$n$  -- X14n · Un asiento traído a cero (debe y haber 0, sin líneas o con todas a 0) es como venía de fuera: vale.
  if v_n < 2 and not (v_e.source_type = 'migrated' and v_debe = 0 and v_haber = 0) then$n$];
    end if;
    for i in 1 .. array_length(v_viejo, 1) loop
      v_n := (length(v_def) - length(replace(v_def, v_viejo[i], ''))) / length(v_viejo[i]);
      if v_n <> 1 then
        raise exception 'X14n: % no es la medida (el trozo % está % veces, no una): no se toca.', v_que, i, v_n;
      end if;
      v_def := replace(v_def, v_viejo[i], v_nuevo[i]);
    end loop;
    execute v_def;
  end loop;
end $do$;
