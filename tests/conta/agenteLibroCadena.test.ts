// 31/12 · El agente «Libro diario» comprueba la cadena de hashes de TODO el libro (261.000 asientos). Llamar a
// journal_entry_canonico(id) por cada asiento costaba ~175 µs cada vez y era casi todo el coste del agente (18 s de media,
// que cargaban la base en cada ensayo y cada real de «Aplicar en producción»). Ahora el texto se arma por conjuntos en el
// propio agente. Esto lo ata a la función: si alguien cambia el texto canónico en una y no en la otra, este test salta.
// Que un asiento antiguo alterado sigue saltando lo prueba, con el MISMO fichero del agente, la comprobación «cadena» de
// supabase/staging/sql/20261011_c04_prueba_agente.sql (un apunte de la nómina cambia de importe).
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const MIG = 'supabase/migrations'
const plano = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim()
const ultimaCanonico = () => readdirSync(MIG).filter((f) => /^\d{8}T\d{4}_.*\.sql$/.test(f)).sort()
  .filter((f) => /create\s+(or\s+replace\s+)?function\s+("?public"?\.)?"?journal_entry_canonico"?\s*\(/i.test(readFileSync(`${MIG}/${f}`, 'utf8'))).at(-1)!

// Las dos partes del texto: el encabezado (concat_ws con '|') y cada apunte (concat_ws con ':').
const encabezado = (sql: string, alias: string) => {
  const m = plano(sql).match(/concat_ws\('\|', (.*?)\) \|\| '#'/)
  return m ? m[1].replace(new RegExp(`\\b${alias}\\.`, 'g'), 'e.') : null
}
const apunte = (sql: string) => plano(sql).match(/concat_ws\(':', (.*?)\), ';' order by l\.position\)/)?.[1] ?? null

describe('agente «Libro diario»: el texto canónico es el de journal_entry_canonico', () => {
  const funcion = readFileSync(`${MIG}/${ultimaCanonico()}`, 'utf8')
  const agente = readFileSync('scripts/conta/agente-libro.sql', 'utf8')
  it('el encabezado del asiento es idéntico', () => {
    expect(encabezado(funcion, 'e')).not.toBeNull()
    expect(encabezado(agente, 'e')).toBe(encabezado(funcion, 'e'))
  })
  it('cada apunte lleva los mismos campos, en el mismo orden', () => {
    expect(apunte(funcion)).not.toBeNull()
    expect(apunte(agente)).toBe(apunte(funcion))
  })
  it('la cobertura no baja: la huella de CADA asiento con cadena se recalcula, sin filtrar por fecha ni por muestra', () => {
    const t = plano(agente)
    expect(t).toContain('public.journal_huella(e.prev_hash, concat_ws')
    expect(t).toContain('from libro e left join lineas_canonicas lc on lc.entry_id = e.id where e.chain_seq is not null')
    expect(t).toContain("where l.entry_id in (select id from libro where chain_seq is not null)")
    expect(t).not.toMatch(/journal_entry_canonico\(e\.id\)/)
    expect(t).toContain('from cadena c where c.prev_hash is distinct from c.anterior or c.hash is distinct from c.esperada')
  })
  it('los tres bloques del cálculo están fijados tal cual: libro (sin filtros), apuntes agrupados y cadena', () => {
    // Si alguien toca uno, este test salta y obliga a revisar a conciencia que la cobertura no baja (p. ej. un filtro por fecha o por importe).
    const t = plano(agente)
    const bloque = (a: string, b: string) => { const i = t.indexOf(a); return t.slice(i, t.indexOf(b, i)).trim() }
    expect(bloque('with libro as (', 'sumas as (')).toBe("with libro as ( select e.* from public.journal_entry e where e.status in ('validado', 'anulado') ),")
    expect(bloque('lineas_canonicas as (', 'cadena as (')).toBe("lineas_canonicas as ( select l.entry_id, string_agg(concat_ws(':', l.position, a.code, l.debit, l.credit, coalesce(l.location_id::text, ''), l.is_common, coalesce(l.brand_id::text, ''), coalesce(l.party_id::text, ''), coalesce(l.document_ref, ''), coalesce(l.tax_rate_id::text, ''), coalesce(l.tax_base::text, ''), coalesce(l.vat_book, ''), coalesce(l.vat_deductible, ''), l.tax_documents, coalesce(l.withholding_rate_id::text, ''), coalesce(l.withholding_base::text, ''), coalesce(l.withholding_model, '')), ';' order by l.position) as t from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id in (select id from libro where chain_seq is not null) group by l.entry_id ),")
    expect(bloque('cadena as (', 'select json_build_object(')).toBe("cadena as ( select e.account_id, e.company_id, e.id, e.series, e.number, e.chain_seq, e.prev_hash, e.hash, lag(e.hash) over (partition by e.company_id order by e.chain_seq) as anterior, public.journal_huella(e.prev_hash, concat_ws('|', e.id, e.company_id, e.fiscal_year_id, e.series, e.number, e.entry_date, e.concept, e.source_type, coalesce(e.source_id::text, ''), coalesce(e.party_id::text, ''), coalesce(e.document_ref, ''), coalesce(e.document_date::text, ''), coalesce(e.external_program, ''), coalesce(e.external_series, ''), coalesce(e.external_number, ''), coalesce(e.reverses_entry_id::text, '')) || '#' || coalesce(lc.t, '')) as esperada from libro e left join lineas_canonicas lc on lc.entry_id = e.id where e.chain_seq is not null )")
  })
})
