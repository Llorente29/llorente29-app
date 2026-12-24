// C4 · El aviso del cambio antes de pausar (supabase/functions/_shared/cobro/avisoDeCambio.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { componerAvisoDeCambio, type DatosCambio } from '../../../../../supabase/functions/_shared/cobro/avisoDeCambio'

const d = (o: Partial<DatosCambio> = {}): DatosCambio => ({
  empresa: 'Asesoría Inventada', firma: 'Asesoría Inventada', actividad: null, telefonos: '600 000 000', correoContacto: 'hola@inventada.test',
  direccion: null, color: '#17324A', logo: 'cid:logo', trato: 'tu', dia: 4, desde: '2027-01', ...o,
})

describe('C4 · aviso del cambio', () => {
  it('de tú: asunto, mismo banco y día, y que GoCardless avisará de la pausa', () => {
    const c = componerAvisoDeCambio(d())
    expect(c.asunto).toBe('Asesoría Inventada: desde enero, el cargo de tu cuota lo hacemos nosotros')
    expect(c.texto).toContain('No tienes que hacer nada')
    expect(c.texto).toContain('El cargo será el 4 de cada mes (o el siguiente día hábil).')
    // EP1 · Quien pagaba otro día leería algo falso: ni «el de siempre» ni «mismo día».
    expect(c.texto).not.toMatch(/día de cargo es el de siempre|mismo día/)
    expect(c.texto).toContain('GoCardless te mandará un correo diciendo que tu suscripción se ha pausado')
    expect(c.texto).toContain('no se ha cancelado nada')
    expect(c.texto).toContain('escríbenos a hola@inventada.test o al 600 000 000')
  })
  it('de vosotros, y sin día conocido', () => {
    const c = componerAvisoDeCambio(d({ trato: 'vosotros', dia: null }))
    expect(c.asunto).toContain('vuestra cuota')
    expect(c.texto).toContain('No tenéis que hacer nada')
    expect(c.texto).toContain('El día de cada cargo va en su aviso.')
  })
  it('el HTML escapa lo que viene de la base', () => {
    const c = componerAvisoDeCambio(d({ empresa: 'A<b>' , firma: 'A<b>' }))
    expect(c.html).not.toContain('<b>')
    expect(c.html).toContain('A&lt;b&gt;')
  })
})
