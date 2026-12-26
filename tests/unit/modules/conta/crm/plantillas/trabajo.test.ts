// tests/unit/modules/conta/crm/plantillas/trabajo.test.ts
// TRR1 · El trabajo que se repite: qué se propone, a quién y con qué frases. Lo de crear y a quién le toca lo prueba la base
// (supabase/staging/sql/20261226_erftwm_trabajo_que_se_repite_prueba.sql).
import { describe, expect, it } from 'vitest'
import { CATALOGO } from '@/modules/conta/crm/plantillas/catalogo'
import {
  HABITUALES, aQuien, cuandoVence, diaLargo, faltaEnRegla, fraseCreadas, fraseDeshecha, habitualesPorPoner, limpia, paraQuienes, porPeriodo, resumenDe,
  type Fila, type Regla,
} from '@/modules/conta/crm/plantillas/trabajo/modelo'

const regla = (x: Partial<Regla> = {}): Regla => ({ plantilla_id: 'p', toca: 'modelo', modelo: '303', cadencia: 'quarterly', servicios: [], cada: null, dia: null, mes_despues: 0, dias_antes: 3, nace_dias: 25, area: 'fiscal', ...x })
const fila = (x: Partial<Fila> = {}): Fila => ({ trabajo_id: 't', party_id: 'c1', cliente: 'Bar de Mentira', clave: '303 4T 2026', periodo: '4T 2026', plazo: '2027-02-01', vence: '2027-01-27', nace: '2026-12-20', situacion: 'toca', parecida: null, para: 'u1', para_nombre: 'Persona', ...x })
const LAB = { id: 's1', nombre: 'Gestión laboral', empresa: null, clientes: 5 }

describe('los habituales', () => {
  it('todos existen en las plantillas de serie', () => {
    const serie = new Set(CATALOGO.map((c) => c.nombre))
    expect(HABITUALES.filter((h) => !serie.has(h.nombre)).map((h) => h.nombre)).toEqual([])
  })
  it('solo salen los que tienen a quién aplicarse y aún no se repiten', () => {
    const d = { reglas: [], servicios: [LAB, { ...LAB, id: 's2', nombre: 'Contabilidad' }], modelos: [{ modelo: '303', cadencia: 'quarterly', clientes: 12 }, { modelo: '111', cadencia: 'monthly', clientes: 1 }, { modelo: '111', cadencia: 'quarterly', clientes: 6 }] }
    const p = habitualesPorPoner(d)
    expect(p.map((x) => [x.nombre.slice(0, 11), x.clientes])).toEqual([['IVA trimest', 12], ['Retenciones', 7], ['Nóminas del', 5], ['Seguros soc', 5]])
    expect(p[2].regla.servicios).toEqual(['s1'])
    expect(habitualesPorPoner({ ...d, reglas: [{ nombre: 'IVA trimestral (303)' }] as never }).map((x) => x.nombre)).not.toContain('IVA trimestral (303)')
    expect(habitualesPorPoner({ reglas: [], servicios: [], modelos: [] })).toEqual([])
  })
  it('todos se pueden guardar', () => {
    for (const h of HABITUALES) expect(faltaEnRegla({ ...h.regla, plantilla_id: 'p', servicios: h.servicio ? ['s1'] : [] })).toBeNull()
  })
})

describe('las frases', () => {
  it('a quién y cuándo', () => {
    expect(aQuien(regla(), [])).toBe('A quien tiene apuntado el 303 trimestral')
    expect(aQuien(regla({ toca: 'servicio', servicios: ['s1'] }), [LAB])).toBe('A quien tiene contratado Gestión laboral')
    expect(cuandoVence(regla())).toBe('vence 3 días hábiles antes del plazo de Hacienda')
    expect(cuandoVence(regla({ dias_antes: 0 }))).toBe('vence el día del plazo de Hacienda')
    expect(cuandoVence(regla({ toca: 'servicio', cada: 'mes', dia: 31 }))).toBe('cada mes, vence el último día hábil del mes')
    expect(cuandoVence(regla({ toca: 'servicio', cada: 'trimestre', dia: 10, mes_despues: 1 }))).toBe('cada trimestre, vence el día 10 del mes siguiente')
    expect(diaLargo('2027-01-07', '2026-12-26')).toBe('7 de enero de 2027'); expect(diaLargo('2026-12-31', '2026-12-26')).toBe('31 de diciembre')
  })
  it('lo creado, lo que falló y lo deshecho', () => {
    expect(fraseCreadas({ creadas: 0, sin_nadie: 0, personas: 0, lote: 'l', fallos: [] })).toBe('No se ha creado ninguna tarea. Ya estaban creadas.')
    expect(fraseCreadas({ creadas: 1200, sin_nadie: 0, personas: 4, lote: 'l', fallos: [{ cliente: 'Bar', periodo: '4T', error: 'x' }] })).toBe('Creadas 1200 tareas para 4 personas. 1 no se ha podido crear: Bar (x).')
    expect(fraseDeshecha({ quitadas: 3, siguen: 1 })).toBe('Quitadas 3 tareas. 1 sigue porque alguien ya la había empezado.')
    expect(paraQuienes([fila(), fila({ party_id: 'c2' }), fila({ party_id: 'c3', para: null })])).toBe('3 tareas para 1 persona, 1 sin nadie que la lleve')
  })
})

describe('lo que toca hoy', () => {
  const filas = [fila(), fila({ party_id: 'c2', situacion: 'ya_tiene' }), fila({ party_id: 'c3', situacion: 'suspendido' }), fila({ party_id: 'c4', situacion: 'luego', nace: '2027-01-10' }),
    fila({ party_id: 'c5', situacion: 'luego', nace: '2027-01-05' }), fila({ party_id: 'c6', trabajo_id: 'otro' })]
  it('separa lo que toca, lo que ya está y la próxima tanda', () => {
    const r = resumenDe({ id: 't', modo: 'propone' }, filas, '2026-12-26')
    expect([r.tocan.length, r.yaTienen.length, r.suspendidos.length, r.proxima]).toEqual([1, 1, 1, { nace: '2027-01-05', n: 1 }])
    expect(resumenDe({ id: 't', modo: 'parada' }, filas, '2026-12-26').tocan).toEqual([])
  })
  it('por periodo, el que antes vence primero', () => {
    expect(porPeriodo([fila({ periodo: 'b', vence: '2027-02-01' }), fila({ periodo: 'a', vence: '2027-01-01' })]).map((x) => x.periodo)).toEqual(['a', 'b'])
  })
})

describe('guardar', () => {
  it('dice lo que falta y no manda restos de la otra forma', () => {
    expect(faltaEnRegla(regla({ plantilla_id: '' }))).toMatch(/plantilla/); expect(faltaEnRegla(regla({ modelo: null }))).toMatch(/modelo/)
    expect(faltaEnRegla(regla({ toca: 'servicio' }))).toMatch(/servicio/); expect(faltaEnRegla(regla({ nace_dias: NaN }))).toMatch(/antelación/); expect(faltaEnRegla(regla({ dias_antes: NaN }))).toMatch(/margen/)
    expect(limpia(regla({ servicios: ['s'], cada: 'mes', dia: 3 }))).toMatchObject({ servicios: [], cada: null, dia: null }); expect(limpia(regla({ toca: 'servicio' }))).toMatchObject({ modelo: null, cadencia: null, cada: 'mes' })
  })
})
