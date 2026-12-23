-- supabase/migrations/20261223T2345_jqgk4a_pago_de_modelo_sin_persona.sql
-- cambia: public.conta_modelo_pagado(uuid,text,text) · prueba: supabase/staging/sql/20261223_jqgk4a_frango_bloque1_prueba.sql
--
-- Validar un asiento que paga (o anula el pago de) un modelo de retenciones mira cuánto se ha pagado ya de él (tg_journal_entry_pago_modelo →
-- conta_modelo_pagado). Esa función exigía una persona con la cuenta abierta: lo que valida el servidor sin nadie delante (una tanda, un proceso de la
-- noche) fallaba con «Esa empresa no está». Ahora, como en _conta_periodo_admite: con una persona, solo su cuenta; sin ella, el servidor.
-- No abre nada: anon no puede ejecutarla, y quien entra con su usuario siempre lleva su uid. Misma firma, por sustitución de texto medido.

select public._respaldar_funcion('public.conta_modelo_pagado(uuid,text,text)', '20261223T2345_jqgk4a_pago_de_modelo_sin_persona');

do $do$
declare
  v_def   text := pg_get_functiondef('public.conta_modelo_pagado(uuid,text,text)'::regprocedure);
  v_viejo constant text := $v$if c.id is null or not public.belongs_to_account(c.account_id) then$v$;
  v_nuevo constant text := $v$if c.id is null or (auth.uid() is not null and not public.belongs_to_account(c.account_id)) then$v$;
begin
  if strpos(v_def, v_nuevo) > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'jqgk4a: conta_modelo_pagado no es la medida (su trozo no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;
