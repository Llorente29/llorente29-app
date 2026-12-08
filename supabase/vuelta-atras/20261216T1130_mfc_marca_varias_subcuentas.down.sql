-- supabase/vuelta-atras/20261216T1130_mfc_marca_varias_subcuentas.down.sql
--
-- MFC · Vuelta atrás de la 1130: _journal_entry_validar y _conta_informe_apuntes vuelven a las de antes (desde su
-- respaldo); fuera las funciones de la pantalla, la de la marca de un apunte, la vista y la tabla. No cierra
-- journal_entry. Lo que se escribió al validar (la marca en apuntes que no la traían) se queda: es un asiento
-- validado y no se toca (se dice en el parte).
-- Lo primero, la empresa (la única tabla madre de la tabla: quitarla la cierra en exclusiva) y después la vista y su
-- tabla. Quien lee el informe cierra company al empezar y la vista después: en este orden nadie se queda con la vista
-- cogida esperando a la empresa (en staging hubo deadlocks quitándolas en otro orden).
lock table public.company in access exclusive mode;
do $$ begin
  if to_regclass('public.conta_subcuenta_marca') is not null then
    lock table public.conta_subcuenta_marca in access exclusive mode;
  end if;
end $$;
select public._restaurar_funcion('public._journal_entry_validar(uuid,text)', '20261216T1130_mfc_marca_varias_subcuentas');
drop function if exists public._conta_marca_al_validar(uuid);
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
