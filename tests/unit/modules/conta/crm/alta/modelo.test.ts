// Alta del cliente ganado · Cómo se cuenta en su ficha: los pasos, cuándo sale arriba y qué falta para darlo por identificado.
import { describe, expect, it } from 'vitest'
import { faltaPara, mensajeDe, pasosDe, pendiente, resumenDe, type Alta, type LineaCuota } from '@/modules/conta/crm/clientes/ficha/alta/modelo'
import { VACIA } from '../../../../../../supabase/functions/_shared/identificacion/datos'

const linea: LineaCuota = { nombre: 'Asesoría', periodo: 'mes', importe: 60.5, con_iva: true, desde: '2027-01-01', modo: 'cuota', porque: null }
const base: Alta = {
  id: 'a', estado: 'esperando', puedo: true, cliente_nuevo: true, empresa: 'Asesoría Inventada', presupuesto: { referencia: 'P-ABCDEF', concepto: 'Asesoría', importe_cent: 6050, pagado_cent: null, metodo: null, aceptado_at: '2026-12-26T10:00:00Z' },
  pagado_at: null, enviado_at: null, abierto_at: null, caduca_at: '2027-02-24T10:00:00Z', decidido_at: null, decidido_por: null, se_le_pide: null, vale_la_de: false, revisar_el: null,
  cuota: [linea], cuota_at: null, cuota_fallo: null, tareas: { id: 't', titulo: 'Alta', total: 9, hechas: 0 },
}
const pagado = { pagado_at: '2026-12-26T10:00:00Z', presupuesto: { ...base.presupuesto, pagado_cent: 6050, metodo: 'bizum' } }
const bien = { ...pagado, estado: 'identificado' as const, decidido_at: '2026-12-27T10:00:00Z', decidido_por: 'Alguien', revisar_el: '2029-12-27' }
const paso = (a: Alta, id: string) => pasosDe(a).find((p) => p.id === id)

describe('el alta en la ficha', () => {
  it('aceptado y sin pagar: la cuota y las tareas esperan', () => {
    expect(pasosDe(base).map((p) => p.marca)).toEqual(['hecho', 'ahora', 'ahora', 'espera', 'espera']); expect(resumenDe(base)).toEqual({ texto: 'En alta, 1 de 5', tono: 'azul' })
  })
  it('pagado: dice cuánto, cómo y cuándo', () => expect(paso({ ...base, ...pagado }, 'paga')?.dice).toBe('60,50 € con Bizum el 26 de diciembre'))
  it('mandada la identificación, está por revisar', () => expect(resumenDe({ ...base, ...pagado, estado: 'enviado', enviado_at: '2026-12-26T11:00:00Z' }).texto).toBe('Por revisar'))
  it('identificado con la cuota puesta: deja de salir arriba aunque queden tareas', () => {
    const a = { ...base, ...bien, cuota_at: '2026-12-27T10:00:00Z' }
    expect(pendiente(a)).toBe(false); expect(paso(a, 'cuota')?.dice).toBe('Empieza en enero de 2027.'); expect(paso(a, 'tareas')?.marca).toBe('ahora')
  })
  it('lo que hay que poner a mano, y un fallo al ponerla, la retienen', () => {
    const a = { ...base, ...bien, cuota_at: '2026-12-27T10:00:00Z', cuota: [linea, { ...linea, modo: 'a_mano' as const, porque: 'No está en la tarifa.' }] }
    expect(pendiente(a)).toBe(true); expect(paso(a, 'cuota')?.dice).toBe('Empieza en enero de 2027. Una línea hay que ponerla a mano.')
    const puesta = { ...a, cuota: [linea, { ...linea, modo: 'puesta' as const }] }
    expect(pendiente(puesta)).toBe(false); expect(paso(puesta, 'cuota')?.dice).toBe('Empieza en enero de 2027. El resto la pusisteis a mano.')
    expect(paso({ ...base, ...bien, cuota_fallo: 'Apagado.' }, 'cuota')).toMatchObject({ marca: 'ahora', dice: 'Apagado.' })
  })
  it('un trabajo de una vez no enseña cuota ni tareas; si no se sigue, no hay nada pendiente', () => {
    expect(pasosDe({ ...base, cuota: [], tareas: null }).map((p) => p.id)).toEqual(['acepta', 'paga', 'identifica'])
    expect(pendiente({ ...base, estado: 'rechazado', decidido_at: '2026-12-27T10:00:00Z' })).toBe(false)
  })
  it('qué falta para darlo por identificado', () => {
    const c = { resultado: 'No aparece', at: '', quien: null }, a = { ...base, estado: 'enviado' as const, datos: { ...VACIA, tipo: 'empresa' as const } }
    expect(faltaPara(a, 'normal', 'x')).toMatch('titularidades'); expect(faltaPara({ ...a, comprobaciones: { titulares: c } }, 'normal', 'x')).toMatch('sanciones')
    expect(faltaPara({ ...a, comprobaciones: { titulares: c, sanciones: c } }, 'normal', ' ')).toMatch('por qué'); expect(faltaPara({ ...a, comprobaciones: { titulares: c, sanciones: c } }, 'normal', 'x')).toBeNull()
    expect(faltaPara({ ...base, datos: { ...VACIA, nif_de_otro: true } }, 'normal', 'x')).toMatch('otro cliente')
  })
  it('el mensaje lleva el enlace, y lo que se le pide si es la segunda vez', () => {
    expect(mensajeDe(base, 'https://x')).toContain('https://x'); expect(mensajeDe({ ...base, se_le_pide: 'La otra cara del DNI' }, 'https://x')).toContain('La otra cara del DNI')
  })
})
