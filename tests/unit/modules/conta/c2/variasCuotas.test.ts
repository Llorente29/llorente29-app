// PAU3 (29/12) · El párrafo de quien paga varias cuotas (conta-cobro-aviso/variasCuotas.ts). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { componerAvisoDeCargo, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'
import { conVariasCuotas, cuotasDelRecibo, nombreLegible, renglonesDeVariasCuotas } from '../../../../../supabase/functions/conta-cobro-aviso/variasCuotas'

const lineas = [
  { texto: 'Gestoría mensual', importeCent: 5300, trabajadores: null },
  { texto: 'Gestión laboral · 1 trabajador', importeCent: 2120, trabajadores: [{ altaEl: null, nombre: '(ANA PRUEBA)' }] },
]
const d = { trato: 'tu' as const, mes: '2027-01', cuotas: cuotasDelRecibo(lineas), totalCent: 7420, pausas: 2 }
const base: DatosAviso = {
  empresa: 'Despacho Demo', firma: 'Ana Demo', actividad: null, telefonos: null, correoContacto: null, direccion: null, color: '#17324A', logo: null,
  lugar: 'Madrid', hoy: '2026-12-29', numero: 'NC-2027-00041', mes: '2027-01', cliente: { nombre: 'Cliente Prueba', nif: null, atencion: null, primerNombre: null },
  trato: 'tu', lineas: [{ texto: 'Todo', cantidad: 1, precioCent: 7420, importeCent: 7420 }], fiscal: null, totalCent: 7420, cargoEl: '2027-01-04',
  cuentaFinal: '00', pendientes: [], recargo: null, sePausa: true,
  pago: { domiciliacion: true, transferencia: false, iban: null, titular: 'Despacho Demo', tarjeta: false, bizum: false, enlace: null },
}

describe('PAU3 · varias cuotas', () => {
  it('una a una, sumando el recibo, y cuántos correos de GoCardless le llegan', () => {
    const r = renglonesDeVariasCuotas(d)!
    expect(r.slice(0, 4)).toEqual(['Desde enero juntamos todas tus cuotas en un solo recibo de 74,20 €. Es la suma de estas, con el IVA incluido:', '· Gestoría mensual: 53,00 €', '· Gestión laboral de Ana Prueba: 21,20 €', 'Total: 74,20 €'])
    expect(r.at(-1)).toContain('unos 3 correos automáticos: 2 diciendo que una suscripción se ha puesto en pausa (uno por cada suscripción que tenías allí)')
    const conRet = cuotasDelRecibo([lineas[0], { ...lineas[1], fiscal: { retencionCent: 300 } }])
    expect(renglonesDeVariasCuotas({ ...d, cuotas: conRet })![0]).toContain('con el IVA incluido y la retención ya descontada:')
    expect(renglonesDeVariasCuotas({ ...d, trato: 'vosotros' })!.join(' ')).toMatch(/vuestras cuotas.*No tenéis que hacer nada.*os va a mandar.*vuestros servicios/)
  })
  it('sustituye al párrafo corto, de tú y de vosotros, y deja lo demás igual', () => {
    for (const trato of ['tu', 'vosotros'] as const) {
      const antes = componerAvisoDeCargo({ ...base, trato }), c = conVariasCuotas(antes, { ...d, trato })
      expect(c.asunto).toBe(antes.asunto)
      for (const parte of [c.texto, c.html]) { expect(parte).not.toContain('lo hacemos directamente nosotros'); expect(parte.split('Desde enero juntamos')).toHaveLength(2) }
      expect(c.html).toContain('<br>· Gestión laboral de Ana Prueba: 21,20 €<br>')
      expect(c.texto.split('SERVICIOS DE DICIEMBRE')[1]).toBe(antes.texto.split('SERVICIOS DE DICIEMBRE')[1])
    }
  })
  it('con una sola suscripción, el correo de siempre, byte a byte', () => {
    const antes = componerAvisoDeCargo(base)
    expect(conVariasCuotas(antes, { ...d, pausas: 1 })).toBe(antes)
  })
  it('si no son varias cuotas o no suman el recibo, sin la lista, pero con los correos que le van a llegar', () => {
    for (const x of [{ ...d, cuotas: d.cuotas.slice(0, 1) }, { ...d, totalCent: 7421 }]) {
      const r = renglonesDeVariasCuotas(x)!
      expect(r).toHaveLength(3)
      expect(r[0]).toMatch(/en un solo recibo de 74,2[01] €\.$/)
      expect(r[2]).toContain('unos 3 correos automáticos')
    }
  })
  it('si no está el párrafo corto, falla: no sale un correo a medias', () => {
    expect(() => conVariasCuotas(componerAvisoDeCargo({ ...base, sePausa: false }), d)).toThrow(/no se ha encontrado/)
  })
  it('los nombres, legibles; y lo raro, escapado', () => {
    expect([nombreLegible('(2) ANA PRUEBA - LUIS DEMO'), nombreLegible('DEMO SL (4 EMPLEADOS)'), nombreLegible('Óscar de Prueba'), nombreLegible('ÑAKI PIÑA P.')]).toEqual(['Ana Prueba - Luis Demo', '4 empleados', 'Óscar de Prueba', 'Ñaki Piña P.'])
    expect(conVariasCuotas(componerAvisoDeCargo(base), { ...d, cuotas: [{ texto: 'A <b> $&', trabajador: null, importeCent: 5300 }, d.cuotas[1]] }).html).toContain('A &lt;b&gt; $&amp;')
  })
})
