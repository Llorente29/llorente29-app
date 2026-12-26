// tests/unit/modules/conta/crm/modelo.test.ts
//
// CRM03 · El modelo del CRM en el cliente. Los teléfonos, con los mismos casos que la prueba de staging de la base
// (20261210_crm01_nucleo_prueba.sql, punto 5): si el gemelo de aquí y _conta_crm_tel no dicen lo mismo, la pantalla
// buscaría una cosa y la base guardaría otra. Los nombres son inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  columnasDelEmbudo, fraseDeRegla, normalizarCorreo, normalizarTelefono, problemasDeRegla, telefonoBonito, telefonoParaLlamar, type Ficha, type Nombres, type Paso,
} from '@/modules/conta/crm/modelo'

describe('normalizarTelefono (gemelo de _conta_crm_tel)', () => {
  it.each([
    ['600 111 222', '+34600111222'],
    ['0034 600-111-222', '+34600111222'],
    ['+34 (600) 111-222', '+34600111222'],
    ['34600111222', '+34600111222'],
    ['447700900123', '+447700900123'],
    ['+447700900123', '+447700900123'],
    ['912 345 678', '+34912345678'],
  ])('%s → %s', (entra, sale) => expect(normalizarTelefono(entra)).toBe(sale))
  it('vacío o sin cifras → null', () => {
    expect(normalizarTelefono('  ')).toBeNull()
    expect(normalizarTelefono(null)).toBeNull()
  })
  it('lo que no entiende lo devuelve con sus cifras, sin inventar país', () => expect(normalizarTelefono('1234')).toBe('1234'))
})

describe('normalizarCorreo', () => {
  it('minúsculas y sin espacios', () => expect(normalizarCorreo(' UNO@Ejemplo.TEST ')).toBe('uno@ejemplo.test'))
  it('vacío → null', () => expect(normalizarCorreo('   ')).toBeNull())
})

const paso = (id: string, orden: number, extra: Partial<Paso> = {}): Paso =>
  ({ id, embudo_id: 'e', clave: id, nombre: id, orden, color: null, dias_max: null, cierre: null, ...extra })
const ficha = (id: string, paso_id: string | null, paso_desde: string, importe: number | null = null): Ficha =>
  ({ id, objeto_id: 'o', embudo_id: 'e', paso_id, titulo: id, responsable_id: null, telefono: null, correo: null, importe, datos: {},
     paso_desde, ultima_actividad_at: paso_desde })

describe('columnasDelEmbudo', () => {
  const ahora = new Date('2026-12-10T12:00:00Z')
  const cols = columnasDelEmbudo(
    [paso('b', 20, { dias_max: 1 }), paso('a', 10)],
    [ficha('f1', 'b', '2026-12-08T10:00:00Z', 48.4), ficha('f2', 'b', '2026-12-10T10:00:00Z', 60.5), ficha('f3', 'a', '2026-12-01T00:00:00Z'),
     ficha('f4', null, '2026-12-01T00:00:00Z')],
    ahora)
  it('una columna por paso, en su orden', () => expect(cols.map((c) => c.paso.id)).toEqual(['a', 'b']))
  it('la llegada más reciente arriba, y sin paso no sale', () => {
    expect(cols[1].fichas.map((f) => f.id)).toEqual(['f2', 'f1'])
    expect(cols.flatMap((c) => c.fichas).map((f) => f.id)).not.toContain('f4')
  })
  it('suma el importe al céntimo y cuenta las atascadas según los días del paso', () => {
    expect(cols[1].importe).toBe(108.9)
    expect(cols[1].atascadas).toBe(1)
    expect(cols[0].atascadas).toBe(0)
  })
})

const nombres: Nombres = {
  paso: (id) => ({ p1: 'Propuesta enviada', p2: 'En conversación' } as Record<string, string>)[id],
  campo: (c) => ({ 'datos.servicio': 'Servicio', importe: 'Importe' } as Record<string, string>)[c],
  persona: (id) => ({ u7: 'Persona Inventada' } as Record<string, string>)[id],
}

describe('fraseDeRegla', () => {
  it('cuando, si y entonces, con los nombres de la cuenta', () => {
    expect(fraseDeRegla({
      disparador: { tipo: 'entra_paso', paso_id: 'p1' },
      condiciones: [{ campo: 'datos.servicio', op: 'igual', valor: 'alta_autonomo' }],
      acciones: [{ tipo: 'crear_tarea', titulo: 'Recordar el pago', dias_vence: 1 }, { tipo: 'esperar', dias: 2 },
                 { tipo: 'avisar', texto: 'Sin pagar' }],
    }, nombres)).toBe('Cuando entra en «Propuesta enviada», si Servicio es «alta_autonomo», entonces: crear la tarea «Recordar el pago» para dentro de 1 día · esperar 2 días · avisar a su responsable.')
  })
  it('los demás disparadores y acciones', () => {
    expect(fraseDeRegla({ disparador: { tipo: 'se_crea' }, condiciones: [],
      acciones: [{ tipo: 'asignar', user_id: 'u7' }, { tipo: 'mover', paso_id: 'p2' }] }, nombres))
      .toBe('Cuando se crea una ficha, entonces: asignar a Persona Inventada · mover a «En conversación».')
    expect(fraseDeRegla({ disparador: { tipo: 'dias_sin_actividad', dias: 3 }, condiciones: [{ campo: 'importe', op: 'no_vacio' }],
      acciones: [{ tipo: 'mandar_mensaje', canal: 'whatsapp', texto: 'Hola' }] }, nombres))
      .toBe('Cuando lleva 3 días sin actividad, si Importe no está vacío, entonces: mandar un WhatsApp.')
    expect(fraseDeRegla({ disparador: { tipo: 'llega_fecha', campo: 'datos.cita', dias_antes: 1 }, condiciones: [],
      acciones: [{ tipo: 'avisar', texto: 'Mañana', user_id: 'u7' }] }, nombres))
      .toBe('Cuando faltan 1 día para cita, entonces: avisar a Persona Inventada.')
  })
})

describe('problemasDeRegla (lo que la base rechazaría)', () => {
  it('una regla bien formada no tiene ninguno', () =>
    expect(problemasDeRegla({ nombre: 'Uno', disparador: { tipo: 'se_crea' }, condiciones: [], acciones: [{ tipo: 'esperar', dias: 1 }] })).toEqual([]))
  it('sin nombre, sin acciones y con días fuera de rango', () =>
    expect(problemasDeRegla({ nombre: ' ', disparador: { tipo: 'dias_sin_actividad', dias: 0 }, condiciones: [], acciones: [] }))
      .toEqual(['Ponle un nombre.', 'Los días sin actividad van de 1 a 365.', 'Añade al menos una acción.']))
  it('acciones a medias', () =>
    expect(problemasDeRegla({ nombre: 'x', disparador: { tipo: 'se_crea' }, condiciones: [],
      acciones: [{ tipo: 'crear_tarea', titulo: '' }, { tipo: 'avisar', texto: '' }, { tipo: 'mandar_mensaje', canal: 'correo' }] }))
      .toEqual(['La tarea necesita un título.', 'El aviso necesita un texto.', 'El mensaje necesita un texto o una plantilla.']))
})

describe('teléfonos: para leer y para llamar', () => {
  it('siempre con su país, y lo que no es un teléfono se queda como está', () => {
    expect(telefonoBonito('600 00 00 00')).toBe('+34 600 000 000')
    expect(telefonoBonito('0033100000000')).toBe('+33100000000')
    expect(telefonoBonito('ext. 12')).toBe('ext. 12')
    expect(telefonoParaLlamar('600-00-00-00')).toBe('tel:+34600000000')
  })
})
