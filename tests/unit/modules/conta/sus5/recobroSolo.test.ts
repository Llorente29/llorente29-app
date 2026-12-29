// tests/unit/modules/conta/sus5/recobroSolo.test.ts
//
// SUS5 (Julio, 29/12) · El recobro entero, solo: los avisos repartidos por igual entre la devolución y la suspensión del día 19,
// con el plazo de cada correo igual a la fecha del siguiente, y la suspensión en la pasada de las 9:00. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { calendario, textoAjustes, type AjustesRecobro } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { componerAviso } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'
import { situacionDelRecibo, decoradoDeLaEmpresa, type BdAviso } from '../../../../../supabase/functions/_shared/cobros/situacionRecibo'
import { cualAviso } from '../../../../../src/modules/conta/facturacion/recibos/reclamar'
import { recorrer, type Pendiente } from '../../../../../supabase/functions/conta-recobro-auto/pasada'

const ANNY: AjustesRecobro = { avisos: 4, cadaDias: 3, suspensionDia: 19, repartir: true }

/** Las fechas de todo el recobro con el número de cada aviso, mandando cada cosa el día que toca. */
function fechas(devueltoEl: string, ajustes = ANNY): string[] {
  const enviados: string[] = []
  const out: string[] = []
  for (let hechos = 0; ;) {
    const c = calendario({ devueltoEl, hoy: enviados[enviados.length - 1] ?? devueltoEl, ajustes, parada: null, avisosEnviados: enviados, hechos })
    const { paso, el } = c.siguiente!
    out.push(`${el.slice(8, 10)}/${el.slice(5, 7)}:${paso.tipo === 'aviso' ? paso.n : 'S'}`)
    if (paso.tipo !== 'aviso') return out
    enviados.push(el); hechos = paso.n
  }
}

describe('el reparto hasta la suspensión', () => {
  // Las mismas fechas que comprueba la base en 20261229_t8fyjd_suspension_sola_prueba.sql (bloque 7).
  it.each([
    ['2027-01-05', '05/01:1 09/01:2 14/01:3 19/01:S'], ['2027-01-07', '07/01:1 11/01:2 15/01:3 19/01:S'], ['2027-01-08', '08/01:1 11/01:2 15/01:3 19/01:S'],
    ['2027-01-11', '11/01:1 13/01:2 16/01:3 19/01:S'], ['2027-01-12', '12/01:1 14/01:2 16/01:3 19/01:S'], ['2027-01-13', '13/01:1 15/01:2 17/01:3 19/01:S'],
    ['2027-01-14', '14/01:1 16/01:3 19/01:S'], ['2027-01-15', '15/01:1 17/01:3 19/01:S'], ['2027-01-16', '16/01:3 19/01:S'], ['2027-01-17', '17/01:3 19/01:S'], ['2027-01-18', '18/01:3 19/01:S'],
    ['2027-01-19', '19/01:1 29/01:2 08/02:3 19/02:S'], ['2027-01-25', '25/01:1 02/02:2 10/02:3 19/02:S'],
  ])('devuelto el %s: %s', (el, quiere) => { expect(fechas(el).join(' ')).toBe(quiere) })

  it('todos se suspenden el 19 de ese mes («si todos en enero»), y nunca sin el aviso que lo dice', () => {
    for (let d = 1; d <= 18; d++) {
      const f = fechas(`2027-01-${String(d).padStart(2, '0')}`)
      expect(f[f.length - 1]).toBe('19/01:S')
      expect(f[f.length - 2]).toMatch(/:3$/)
    }
  })
  it('a mano, el mismo número: el 16 ya solo cabe el último', () => {
    const e = { devueltoEl: '2027-01-12', ajustes: ANNY, parada: null }
    expect(cualAviso({ ...e, hoy: '2027-01-12', enviados: [] })).toMatchObject({ n: 1, de: 4 })
    expect(cualAviso({ ...e, hoy: '2027-01-16', enviados: [{ n: 1, el: '2027-01-12' }] })).toMatchObject({ n: 3, de: 4, nota: 'Cuenta como el aviso 3 de 4. Si sigue sin pagar, el martes 19/01 toca la suspensión del servicio (sale cuando la confirméis).' })
    expect(cualAviso({ ...e, hoy: '2027-01-17', enviados: [{ n: 3, el: '2027-01-16' }] }).nota).toMatch(/^Ya salieron los avisos: este va aparte/)
  })
  it('saltado el 2, no dice que han salido 3', () => {
    const c = calendario({ devueltoEl: '2027-01-14', hoy: '2027-01-17', ajustes: ANNY, parada: null, avisosEnviados: ['2027-01-14', '2027-01-16'], hechos: 3 })
    expect(c.frase).toBe('Enviado el aviso 3 de 4, el 16/01. El 19/01 toca la suspensión del servicio.')
  })
  it('un aviso que sale tarde corre los siguientes, sin mover la suspensión si caben', () => {
    const c = calendario({ devueltoEl: '2027-01-07', hoy: '2027-01-13', ajustes: ANNY, parada: null, avisosEnviados: ['2027-01-07', '2027-01-13'] })
    expect(c.siguiente).toEqual({ paso: { tipo: 'aviso', n: 3 }, el: '2027-01-16' })
  })
  it('sin repartir, o sin día de suspensión, como siempre: cada cadaDias', () => {
    expect(fechas('2027-01-07', { ...ANNY, repartir: false })).toEqual(['07/01:1', '10/01:2', '13/01:3', '19/01:S'])
    const c = calendario({ devueltoEl: '2027-01-07', hoy: '2027-01-07', ajustes: { avisos: 3, cadaDias: 3, suspensionDia: null, repartir: true }, parada: null, avisosEnviados: ['2027-01-07'] })
    expect(c.siguiente?.el).toBe('2027-01-10')
  })
  it('se dice en palabras', () => {
    expect(textoAjustes(ANNY)).toBe('3 avisos repartidos por igual entre la devolución y la suspensión; si no caben, salen menos. Si sigue sin pagar, la suspensión del servicio sale el día 19 del mes.')
  })
})

describe('el plazo que pone cada correo', () => {
  const correo = (n: number, hoy: string, repartir = true) => componerAviso({
    tipo: 'aviso', n, de: 4, cliente: 'Cliente de Ejemplo', empresa: 'Empresa de Ejemplo', mes: '2027-01', importe_cent: 5500, referencia: null, suspension_dia: 19, textos: null, iban: null,
  }, { tarjeta: false, bizum: false, transferencia: false, domiciliacion: false }, null, { hoy, repartir })
  it('es el día del siguiente comunicado, y en el último, el de la suspensión', () => {
    expect(correo(1, '2027-01-07').texto).toContain('antes del 11/01/2027')
    expect(correo(2, '2027-01-11').texto).toContain('antes del 15/01/2027')
    const urgente = correo(3, '2027-01-15')
    expect(urgente.asunto).toContain('URGENTE')
    expect(urgente.texto).toContain('antes del 19/01/2027')
    expect(urgente.texto).toContain('suspender temporalmente')
  })
  it('sin repartir, los días de la plantilla, como hasta ahora', () => {
    expect(correo(1, '2027-01-07', false).texto).toContain('antes del 10/01/2027')
  })
})

describe('la pasada de las 9:00', () => {
  const p = (x: Partial<Pendiente>): Pendiente => ({ recibo_id: 'r-1', company_id: 'e-1', account_id: 'a-1', cliente: 'Cliente de Ejemplo', n: 4, motivo: null, ...x })
  it('manda también la suspensión y la apunta como tal; un aviso queda como aviso', async () => {
    const r = await recorrer([p({ recibo_id: 'r-1', n: 2 }), p({ recibo_id: 'r-2', tipo: 'suspension' })], async () => ({ enviado: true, texto: 'Enviado.' }))
    expect(r[0].detalle.map((l) => [l.recibo, l.tipo])).toEqual([['r-1', 'aviso'], ['r-2', 'suspension']])
  })
  it('lo ya pagado, lo ya suspendido y lo que va por otro recibo no piden nada a nadie', async () => {
    const r = await recorrer([
      p({ motivo: 'Lo de este recibo ya está pagado.' }), p({ motivo: 'Ya no debe nada.' }), p({ motivo: 'El cliente ya tiene el servicio suspendido.' }),
      p({ motivo: 'Ya se le está reclamando por otro recibo, con lo que debe en total: sus avisos siguen por ahí.' }),
    ], async () => { throw new Error('no debe mandar') })
    expect(r).toEqual([])
  })
})

/** Una base de mentira: por tabla, sus filas (con el eq puesto o no, da igual) y conta_impagados. */
function bd(tablas: Record<string, Record<string, unknown>[]>, impagados: unknown): BdAviso {
  const filtro = (t: string) => {
    const f: Record<string, unknown> = { maybeSingle: async () => ({ data: tablas[t]?.[0] ?? null, error: null }) }
    for (const k of ['eq', 'gte', 'in']) f[k] = () => f
    f.then = (ok: (x: unknown) => unknown) => Promise.resolve({ data: tablas[t] ?? [], error: null }).then(ok)
    return f
  }
  return { from: (t: string) => ({ select: () => filtro(t) }), rpc: async () => ({ data: impagados, error: null }), storage: { from: () => ({ download: async () => ({ data: null, error: { message: 'sin logo' } }) }) } } as unknown as BdAviso
}

describe('lo que lleva el correo automático, igual que el de a mano', () => {
  const cuota = (x: Record<string, unknown>) => ({ gc_id: 'PM0000X1', recibo_id: 'r-1', party_id: 'p-1', cliente: 'Cliente de Ejemplo', mes: '2027-01', estado_gc: 'failed', fecha: '2027-01-04', devuelto_el: '2027-01-07', cent: 5300, ...x })
  it('la cuenta del cliente, recibo a recibo, suma lo que se le pide', async () => {
    const d = await situacionDelRecibo(bd({ conta_recibo_control: [{ party_id: 'p-1' }] }, { hoy: '2027-01-07', cuotas: [cuota({}), cuota({ gc_id: 'PM0000X2', party_id: 'p-2', cent: 9900 })], ajustes: { recargo_cent: 200 } }), { recibo: 'r-1', company_id: 'e-1' })
    expect(d?.lineas).toHaveLength(1)
    expect(d?.totalCent).toBe(5500)
  })
  it('dice si la empresa reparte los avisos y usa el logo de la firma', async () => {
    const d = await decoradoDeLaEmpresa(bd({ company: [{ color: '#112233', logo_path: 'x.png' }], conta_recobro_ajuste: [{ plantilla: {}, repartir: true }], conta_envio_firma: [{ activa: true, logo_tipo: 'image/png', logo_b64: 'AAEC' }] }, null), 'e-1')
    expect(d).toMatchObject({ colorEmpresa: '#112233', repartir: true, logo: { tipo: 'image/png' } })
  })
  it('sin poder leer el logo, falla y se dice: nunca un correo a medias', async () => {
    await expect(decoradoDeLaEmpresa(bd({ company: [{ logo_path: 'x.png' }] }, null), 'e-1')).rejects.toThrow('no se ha podido bajar el logo')
  })
})
