-- scripts/conta/produccion/cuentas/e5b2-valores-despacho.sql
--
-- E5b2 · Valores del despacho (1610) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Por cuenta (regla 9): cuántos perfiles fiscales hay, cuántos heredan algo (NULL en criterio de caja, SII o prorrata),
-- y si es despacho. Antes (medido el 08/12): 9 perfiles, ninguno hereda. Después: lo mismo (la 1610 no mueve ninguna fila;
-- lo que había se queda propio). Y en todas: el valor efectivo de cada perfil es el mismo que tenía guardado.
select clave, valor from (
  select 1 o, 'cuenta ' || tp.account_id || ' · perfiles fiscales' clave, count(*)::text valor
    from public.company_tax_profile tp group by tp.account_id
    -- quieta: un perfil fiscal solo lo crea el alta de una empresa o una persona en Parámetros, y nadie lo hace mientras se ensaya la tanda; si alguien lo hace a mitad, el ensayo para y se repite
  union all
  select 2, 'cuenta ' || tp.account_id || ' · perfiles que heredan algo del despacho', count(*)::text
    from public.company_tax_profile tp where tp.vat_cash_basis is null or tp.sii is null or tp.vat_prorata is null group by tp.account_id
    -- quieta: solo una persona en Parámetros deja un valor heredado, y nadie lo toca mientras se ensaya la tanda; si alguien lo hace a mitad, el ensayo para y se repite
  union all
  select 3, 'todas las cuentas · cuentas despacho', count(*)::text from public.accounts a where a.tax_advisor_since is not null
    -- quieta: «Soy una asesoría» solo lo marca el administrador de la cuenta; si alguien lo hace a mitad, el ensayo para y se repite
  union all
  select 4, 'todas las cuentas · criterio de caja / SII / prorrata (sí)', 
         count(*) filter (where tp.vat_cash_basis)::text || ' / ' || count(*) filter (where tp.sii)::text || ' / ' || count(*) filter (where tp.vat_prorata)::text
    from public.company_tax_profile tp
    -- quieta: estos valores solo los cambia una persona en Parámetros; si alguien los cambia a mitad, el ensayo para y se repite
) t order by o, clave;
