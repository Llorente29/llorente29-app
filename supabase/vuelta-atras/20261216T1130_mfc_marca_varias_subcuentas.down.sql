-- supabase/vuelta-atras/20261216T1130_mfc_marca_varias_subcuentas.down.sql
--
-- MFC · Vuelta atrás de la 1130: _conta_informe_apuntes vuelve a la del E6d (desde su respaldo: la marca, solo la del
-- apunte); fuera las funciones de la pantalla, la de la marca de un apunte, la vista, la tabla y, al final, el
-- disparador al validar. Lo que el disparador escribió al validar (la marca en apuntes que no la traían) se queda: es un asiento
-- validado y no se toca (se dice en el parte).
-- Primero, de una vez y en este orden, la vista y su tabla (LOCK sobre la vista cierra también sus tablas): así nadie que
-- lea la vista se queda a medias entre las dos mientras se quitan (en staging, dos deadlocks: runs 48064362014 y
-- 48065182746).
do $$ begin
  if to_regclass('public.conta_subcuenta_marca') is not null then
    lock table public.conta_subcuenta_marca in access exclusive mode;
  end if;
end $$;
select public._restaurar_funcion('public._conta_informe_apuntes(uuid,date,date)', '20261216T1130_mfc_marca_varias_subcuentas');
comment on function public._conta_informe_apuntes(uuid, date, date) is
  'E6d. Lo validado (y lo anulado, que su contraasiento compensa) de una empresa entre dos fechas, sumado por cuenta, mes, local, marca, canal y común, con la clase del asiento: apertura, regularización, cierre o normal (también la regularización y el cierre traídos de ERP10). Con la RLS de quien lee.';
drop function if exists public.conta_marca_subcuenta_quitar(uuid, uuid);
drop function if exists public.conta_marca_subcuenta_poner(uuid, uuid, uuid, text, text);
drop function if exists public.conta_marcas_subcuentas(uuid);
drop function if exists public.conta_marca_de_apunte(uuid, uuid, uuid);
drop view if exists public.conta_subcuenta_marca;
drop table if exists public.conta_marca_subcuenta;
drop function if exists public._tg_conta_marca_subcuenta_valida();
drop function if exists public._conta_marca_subcuenta_valida(uuid, uuid, uuid, text);
-- El disparador, lo último: quitarlo cierra journal_entry entera (AccessExclusive) hasta el final de la transacción.
-- Antes iba al principio y, con lo de después (la tabla, que cierra sus tablas madre), chocó en staging con quien leía
-- journal_entry (deadlock, run 48064362014).
drop trigger if exists trg_journal_entry_marca_al_validar on public.journal_entry;
drop function if exists public._tg_conta_marca_al_validar();
