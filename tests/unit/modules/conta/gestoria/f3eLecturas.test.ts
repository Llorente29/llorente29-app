// F3e · Las lecturas de «Facturar el mes», cada una por su lado; el vigía de ERP10 y el caso «sin código de cliente».
import { describe, expect, it } from 'vitest'
import { avisoErp10, fraseLecturas, fraseSinCodigo } from '@/modules/conta/gestoria/f3/lecturas'

const ahora = new Date('2026-12-12T17:40:00Z')

describe('F3e · cada lectura por su lado', () => {
  it('si GoCardless falla, ERP10 sigue y la frase dice las dos (el caso del 12/12)', () => {
    const r = fraseLecturas([
      { que: 'gocardless', bien: false, porque: 'Edge Function returned a non-2xx status' },
      { que: 'erp10', bien: true, nuevos: 3 },
      { que: 'banco', at: '2026-12-12T16:02:00Z' },
    ], ahora)
    expect(r.estado).toBe('mal')
    expect(r.frase).toBe('GoCardless: no se ha podido leer (Edge Function returned a non-2xx status). Pulsa «Volver a leer» para reintentar · ERP10: leído ahora, 3 clientes nuevos · Banco y tarjeta: cruzados hoy a las 17:02 (se leen solos cada hora)')
  })
  it('todo bien: en verde, con el número de clientes nuevos en palabras', () => {
    expect(fraseLecturas([{ que: 'gocardless', bien: true }, { que: 'erp10', bien: true, nuevos: 0 }], ahora))
      .toEqual({ estado: 'bien', frase: 'GoCardless: leído ahora · ERP10: leído ahora, ningún cliente nuevo' })
    expect(fraseLecturas([{ que: 'erp10', bien: true, nuevos: 1 }], ahora).frase).toBe('ERP10: leído ahora, 1 cliente nuevo')
  })
  it('el banco de otro día lleva su fecha', () => {
    expect(fraseLecturas([{ que: 'banco', at: '2026-12-10T03:19:03Z' }], ahora).frase).toBe('Banco y tarjeta: cruzados el 10/12 a las 04:19 (se leen solos cada hora)')
    expect(fraseLecturas([{ que: 'banco', at: null }], ahora).frase).toBe('Banco y tarjeta: aún no se han cruzado')
  })
})

describe('F3e · el vigía de los clientes de ERP10 (36 h)', () => {
  it('la copia de QBO del 03/12 avisa: 9 días', () => {
    expect(avisoErp10('2026-12-03T13:23:39Z', ahora)).toBe('Clientes de ERP10 leídos hace 9 días (el 03/12)')
  })
  it('leída esta noche (04:40) no avisa; a las 36 h justas tampoco; pasadas, sí', () => {
    expect(avisoErp10('2026-12-12T03:40:00Z', ahora)).toBeNull()
    expect(avisoErp10('2026-12-11T05:40:00Z', ahora)).toBeNull()
    expect(avisoErp10('2026-12-11T05:39:00Z', ahora)).toBe('Clientes de ERP10 leídos hace 1 día (el 11/12)')
  })
  it('nunca leída también avisa', () => {
    expect(avisoErp10(null, ahora)).toBe('Los clientes de ERP10 aún no se han leído')
  })
})

describe('F3e · el caso «sin código de cliente», en palabras de calle', () => {
  it('con la fecha de la lista leída y sin «430» ni «NIF»', () => {
    const f = fraseSinCodigo('2026-12-03T13:23:39Z', 'Gestoría Ejemplo, S.L.')
    expect(f).toBe('Este cliente no está en la lista de ERP10 leída el 03/12. Si ya existe en ERP10, pulsa «Volver a leer ERP10» en el paso 1; si no, pide a Gestoría Ejemplo, S.L. que lo cree.')
    // F3b-2 · Sin el nombre del despacho, «la gestoría»: nunca un nombre escrito a mano.
    expect(fraseSinCodigo(null)).toContain('pide a la gestoría que lo cree')
    expect(f).not.toMatch(/430|NIF/)
  })
})

// F3e · La causa del 546: palabras() con memoria da lo mismo que antes y no se puede cambiar lo que devuelve.
import { palabras } from '../../../../../supabase/functions/_shared/cobro/porBanco'
describe('F3e · palabras con memoria', () => {
  it('la segunda vez da las mismas palabras, y lo devuelto no se puede tocar', () => {
    const a = palabras('Peluquería Inventada, S.L. (Nombre Apellido)')
    const b = palabras('Peluquería Inventada, S.L. (Nombre Apellido)')
    expect(b).toEqual(a)
    expect(Object.isFrozen(b)).toBe(true)
  })
})
