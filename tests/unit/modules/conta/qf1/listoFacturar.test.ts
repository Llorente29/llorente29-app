// QF1 · El control «listo para facturar» usa la regla de siempre: lo que entra aquí es EXACTAMENTE lo que apuntaría apuntesGc (misma vara a
// los dos lados, regla 31), y cada bloqueo lleva su motivo y su arreglo. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { TABLA_QBO, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { apuntesGc } from '../../../../../supabase/functions/_shared/f3/apuntar'
import { categoriaDeFicha, listoParaFacturar, resumenListo } from '../../../../../supabase/functions/_shared/f3/listoFacturar'

const MES = '2027-01'
const gc = (x: Partial<CobroParaMandar> & { gcId: string; importe: number }): CobroParaMandar => ({ estado: 'confirmed', fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL',
  suscripcionId: 'SB1', descripcion: null, elegido: null, partyId: 'p1', nombre: 'Cliente Inventado', codigoCegid: 1275, ...x })

const cobros = [
  gc({ gcId: 'A', importe: 36.3 }),
  gc({ gcId: 'B', importe: 48.4, partyId: 'p2', nombre: 'Otro Inventado', codigoCegid: 1276 }),
  gc({ gcId: 'C', importe: 60.5, partyId: 'p3', codigoCegid: 1277, nombre: 'Sin Dirección' }),
  gc({ gcId: 'D', importe: 24.2, partyId: 'p4', codigoCegid: 1278, nombre: 'Sin Correo' }),
  // SBE1 · 10,00 € sin base exacta entra (8,2645); dos juntos del mismo cliente no dan 20,00 € al céntimo: no cuadran.
  gc({ gcId: 'E', importe: 10, partyId: 'p5', codigoCegid: 1279, nombre: 'No Cuadra' }),
  gc({ gcId: 'E2', importe: 10, partyId: 'p5', codigoCegid: 1279, nombre: 'No Cuadra' }),
  gc({ gcId: 'F', importe: 36.3, partyId: null, codigoCegid: null, nombre: null, suscripcionId: 'SB9' }),
  gc({ gcId: 'prev:G', importe: 24.2, partyId: 'p6', codigoCegid: 1280, nombre: 'Sin NIF' }),
  gc({ gcId: 'H', importe: 12.1, partyId: 'p7', codigoCegid: 1281, nombre: 'Sin Concepto', concepto: 'ALGO RARO XYZ' }),
]
const entrada = {
  mes: MES, cobros, tabla: TABLA_QBO, retencionAntes: new Map(), aceptadas: new Map(),
  fichaMotivo: new Map<string, string | null>([['p1', null], ['p2', null], ['p3', 'Le falta la dirección en la ficha.'], ['p4', null], ['p5', null], ['p6', 'Le falta el NIF en la ficha.'], ['p7', null]]),
  conCorreo: new Set(['p1', 'p2', 'p3', 'p5', 'p6', 'p7']),
  enDosFichas: new Set(['F']),
}

describe('QF1 · listo para facturar', () => {
  const r = listoParaFacturar(entrada)
  const porClave = new Map(r.map((i) => [i.clave, i]))

  it('lo que la regla de apuntes deja pasar (menos lo que la ficha o el correo frenan) es lo que el control da por listo', () => {
    const apuntes = apuntesGc(MES, cobros, TABLA_QBO, new Map(), new Map())
    const entranApuntes = apuntes.filter((a) => a.entra).map((a) => a.clave)
    const entranControl = r.filter((i) => i.entra).map((i) => i.clave)
    // El control solo quita (ficha y correo), nunca añade.
    for (const c of entranControl) expect(entranApuntes).toContain(c)
    expect(entranControl.sort()).toEqual(['A', 'B'])
    const quitados = entranApuntes.filter((c) => !entranControl.includes(c)).sort()
    expect(quitados).toEqual(['C', 'D', 'prev:G'])
    // Y lo que apuntesGc no deja pasar, el control tampoco.
    for (const a of apuntes.filter((x) => !x.entra)) expect(porClave.get(a.clave)?.entra).toBe(false)
  })
  it('cada bloqueo trae su categoría, su motivo y su arreglo', () => {
    expect(porClave.get('C')?.categoria).toBe('sin_direccion')
    expect(porClave.get('prev:G')?.categoria).toBe('sin_nif')
    expect(porClave.get('prev:G')?.origen).toBe('prevista')
    expect(porClave.get('D')?.categoria).toBe('sin_correo')
    expect(porClave.get('E')?.categoria).toBe('no_cuadra')
    expect(porClave.get('F')?.categoria).toBe('dos_fichas')
    expect(porClave.get('H')?.categoria).toBe('sin_concepto')
    for (const i of r.filter((x) => !x.entra)) { expect(i.motivo).toBeTruthy(); expect(i.arreglo).toBeTruthy() }
  })
  it('el resumen suma al céntimo', () => {
    const s = resumenListo(r)
    expect(s.total).toBe(9)
    expect(s.entran).toBe(2)
    expect(s.totalCentEntran).toBe(3630 + 4840)
    expect(s.totalCentEntran + s.totalCentBloqueados).toBe(cobros.reduce((t, c) => t + Math.round(c.importe * 100), 0))
  })
  it('categoriaDeFicha reconoce los motivos de la base', () => {
    expect(categoriaDeFicha('Le falta el NIF en la ficha.')).toBe('sin_nif')
    expect(categoriaDeFicha('Le falta la dirección en la ficha.')).toBe('sin_direccion')
  })
})
