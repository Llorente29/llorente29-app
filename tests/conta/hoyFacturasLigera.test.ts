// 31/12 · _conta_hoy_facturas_estado (la ligera de «Hoy») repite la regla de estado de las facturas de conta_documentos_recibidos. Esto ata el ORDEN y las
// CONDICIONES de las dos: si alguien toca el `case` de una y no el de la otra, salta. La comparación con datos la hace
// supabase/staging/sql/20261231_hoy_facturas_ligera_prueba.sql (empresa por empresa).
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const plano = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim()
// conta_documentos_recibidos de producción (md5 55143b64d304800c32b737d29fc37122, leída el 31/12) se arma con parches de migraciones (N06b, AUT2…):
// no hay un texto completo en el repo. Se fija aquí el `case` de estado de sus facturas, tal cual está en producción, y se compara con la ligera.
const original = plano(`
  'estado', case when f.status = 'descartada' then 'descartada'
                 when public._conta_traida_en_prueba(f.source, f.import_run_id, f.import_mark) then 'traida_en_prueba'
                 when f.asiento is null and f.before_start_answer = 'ya_estaba' then 'ya_contabilizada'
                 when f.asiento is null and f.diez is not null then 'en_diez'
                 when f.asiento->>'estado' = 'validado' then 'apuntada'
                 when v_libros and exists (select 1 from public.conta_estimacion_grupo lg where lg.documento = 'recibida' and lg.documento_id = f.id and lg.company_id = p_company) then 'apuntada'
                 when f.supplier_id is null or f.reading_confidence = 'duda' or f.status = 'con_discrepancias' then 'por_aclarar'
                 when coalesce((dq.q->>'pregunta')::boolean, false) then 'por_aclarar'
                 else 'para_mirar' end,
  from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
  where i.account_id = v_acc and (i.company_id = p_company or i.company_id is null) and i.status <> 'anulada'
    and coalesce(i.invoice_date, (i.created_at at time zone 'Europe/Madrid')::date) between p_desde and p_hasta
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no es tuya.'
`)
const ligera = plano(readFileSync('supabase/migrations/20261231T0100_ewktuk_hoy_facturas_ligera.sql', 'utf8'))

/** Los estados que salen, en orden, de un `case` de estado: cada «then 'x'» más el «else». */
const estados = (t: string, desde: string) => {
  const i = t.indexOf(desde)
  const j = t.indexOf("else 'para_mirar' end", i)
  return [...t.slice(i, j + 30).matchAll(/then '([a-z_]+)'/g)].map((m) => m[1]).concat('para_mirar')
}

/** El `case` entero, con los alias de cada lado igualados (f./g. → x., asiento→asiento_estado, diez→hay_diez, dq.q → _conta_de_quien). */
const caso = (t: string, desde: string) => {
  const i = t.indexOf(desde)
  const j = t.indexOf("else 'para_mirar' end", i)
  return t.slice(i, j + 21)
    .replace(/\b[fg]\./g, 'x.')
    .replace(/x\.asiento->>'estado'/g, 'x.asiento_estado')
    .replace(/x\.asiento is null/g, 'x.asiento_estado is null')
    .replace(/x\.diez is not null/g, 'x.hay_diez')
    .replace(/\(dq\.q->>'pregunta'\)/g, "(public._conta_de_quien(x.id)->>'pregunta')")
    .replace(/public\._conta_de_quien\(x\.id\)->>'pregunta'/g, "public._conta_de_quien(x.id)->>'pregunta'")
}

describe('«Hoy» ligera: la misma regla de estado que conta_documentos_recibidos', () => {
  const a = estados(original, "case when f.status = 'descartada'")
  const b = estados(ligera, "case when g.status = 'descartada'")
  it('los mismos estados, en el mismo orden', () => {
    expect(a).toEqual(['descartada', 'traida_en_prueba', 'ya_contabilizada', 'en_diez', 'apuntada', 'apuntada', 'por_aclarar', 'por_aclarar', 'para_mirar'])
    expect(b).toEqual(a)
  })
  it('el `case` entero es el mismo, condición por condición', () => {
    expect(caso(ligera, "case when g.status = 'descartada'")).toBe(caso(original, "case when f.status = 'descartada'"))
  })
  it('conta_documentos_recibidos de producción sigue siendo la que se copió', () => {
    // Si una migración posterior toca una de las dos reglas, hay que actualizar la otra y este pin a la vez.
    const otras = readdirSync('supabase/migrations').filter((f) => f > '20261231T0100_ewktuk_hoy_facturas_ligera.sql')
    for (const f of otras) {
      const t = readFileSync(`supabase/migrations/${f}`, 'utf8')
      expect(/conta_documentos_recibidos|_conta_hoy_facturas_estado/.test(plano(t)), `${f} toca una de las dos reglas de estado de facturas: actualiza las dos y este test`).toBe(false)
    }
  })
  it('lo de «¿de quién es?» sigue decidiendo por_aclarar, con la misma función', () => {
    expect(ligera).toContain("coalesce((public._conta_de_quien(g.id)->>'pregunta')::boolean, false) then 'por_aclarar'")
  })
  it('la guarda de cuenta y la ventana de filas son las mismas', () => {
    for (const t of [original, ligera]) {
      expect(t).toContain('belongs_to_account(v_acc)')
      expect(t).toContain("(i.company_id = p_company or i.company_id is null)")
      expect(t).toContain("i.status <> 'anulada'")
      expect(t).toContain("coalesce(i.invoice_date, (i.created_at at time zone 'Europe/Madrid')::date) between p_desde and p_hasta")
    }
  })
  it('_conta_hoy_facturas llama a la ligera y ya no a conta_documentos_recibidos', () => {
    const cuerpo = ligera.slice(ligera.indexOf('create or replace function public._conta_hoy_facturas('))
    expect(cuerpo).toContain('public._conta_hoy_facturas_estado(p_account, con.id, v_ini, v_fin)')
    expect(cuerpo).not.toContain('conta_documentos_recibidos(')
  })
})
