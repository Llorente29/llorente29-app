-- supabase/vuelta-atras/20261212T2345_f3b1n_numerar_fichas.down.sql
--
-- F3b-1n · Vuelta atrás de la 2345: a las fichas de los dos lotes de la tanda (QBO y la autónoma) que aún tienen su número y no lo
-- han usado desde que se numeraron (sin subcuenta abierta ni líneas por facturar con él después de su fila) se les quita, y se borran
-- sus filas del registro (conta_cliente_numeracion). Las que ya lo usan se quedan con él y se dice cuántas. Sin usuario conectado.
-- Después, fuera las tres funciones que añadió. No toca otros lotes (los de la pantalla ni los del apunte del mes).
do $$
declare e record; v jsonb;
begin
  if to_regprocedure('public._conta_clientes_lote_quitar(uuid,uuid,text)') is null then
    raise notice 'F3b-1n · vuelta atrás: no está _conta_clientes_lote_quitar; nada que quitar.';
    return;
  end if;
  for e in select x.empresa, x.nombre, x.lote from (values
             ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO', '7dc63e91-4ef6-44c0-bdb0-c3b01a89b286'::uuid),
             ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'autónoma', '2772921a-2743-43cf-b611-a4b26f2b3681'::uuid)) x(empresa, nombre, lote) loop
    v := public._conta_clientes_lote_quitar(e.empresa, e.lote, 'Vuelta atrás de la tanda f3b1n');
    raise notice 'F3b-1n · vuelta atrás · % (lote %): quitado el número a %, % ya lo usan y se quedan con él, % ya estaban deshechas.',
      e.nombre, e.lote, v->>'quitados', v->>'usados', v->>'ya_deshechos';
  end loop;
end $$;
drop function if exists public._conta_clientes_lote_quitar(uuid, uuid, text);
drop function if exists public._conta_clientes_numeros_sanos(uuid);
drop function if exists public._conta_clientes_numerar_lote(uuid, uuid, text);
