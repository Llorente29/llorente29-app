// tests/unit/modules/conta/sus5/recobroSolo.test.ts
//
// SUS5 (Julio, 29/12) · El recobro entero, solo: los avisos repartidos por igual entre la devolución y la suspensión del día 19,
// con el plazo de cada correo igual a la fecha del siguiente, y la suspensión en la pasada de las 9:00. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { calendario, repartoDe, textoAjustes, type AjustesRecobro } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { componerAviso } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'
import { situacionDelRecibo, decoradoDeLaEmpresa, type BdAviso } from '../../../../../supabase/functions/_shared/cobros/situacionRecibo'
import { recorrer, type Pendiente } from '../../../../../supabase/functions/conta-recobro-auto/pasada'

const ANNY: AjustesRecobro = { avisos: 4, cadaDias: 3, suspensionDia: 19, repartir: true }

/** Las fechas de todo el recobro, mandando cada cosa el día que toca. */
function fechas(devueltoEl: string, ajustes = ANNY): string[] {
  const enviados: string[] = []
  for (let i = 0; i < 4; i++) {
    const c = calendario({ devueltoEl, hoy: devueltoEl, ajustes, parada: null, avisosEnviados: enviados })
    enviados.push(c.siguiente!.el)
    expect(c.siguiente!.paso.tipo).toBe(i < 3 ? 'aviso' : 'suspension')
  }
  return enviados.map((f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`)
}

describe('el reparto hasta la suspensión', () => {
  // Las mismas fechas que comprueba la base en 20261229_t8fyjd_suspension_sola_prueba.sql (bloque 7).
  it.each([
    ['2027-01-07', '07/01 11/01 15/01 19/01'], ['2027-01-08', '08/01 11/01 15/01 19/01'], ['2027-01-12', '12/01 14/01 16/01 19/01'],
    ['2027-01-13', '13/01 15/01 17/01 19/01'], ['2027-01-14', '14/01 26/01 07/02 19/02'], ['2027-01-19', '19/01 29/01 08/02 19/02'],
    ['2026-12-14', '14/12 26/12 07/01 19/01'],
  ])('devuelto el %s: %s', (el, quiere) => { expect(fechas(el).join(' ')).toBe(quiere) })

  it('lo devuelto del 4 al 13 se suspende siempre el 19 del mismo mes, con dos días como mínimo entre correos', () => {
    for (let d = 4; d <= 13; d++) {
      let ultimo = `2027-01-${String(d).padStart(2, '0')}`
      for (const quedan of [3, 2, 1]) {
        const r = repartoDe(ultimo, quedan, 19)
        expect(r.suspension).toBe('2027-01-19')
        expect((Date.parse(r.siguiente) - Date.parse(ultimo)) / 86_400_000).toBeGreaterThanOrEqual(2)
        ultimo = r.siguiente
      }
      expect(ultimo).toBe('2027-01-19')
    }
  })
  it('un aviso que sale tarde corre los siguientes, sin mover la suspensión si caben', () => {
    const c = calendario({ devueltoEl: '2027-01-07', hoy: '2027-01-13', ajustes: ANNY, parada: null, avisosEnviados: ['2027-01-07', '2027-01-13'] })
    expect(c.siguiente).toEqual({ paso: { tipo: 'aviso', n: 3 }, el: '2027-01-16' })
  })
  it('sin repartir, o sin día de suspensión, como siempre: cada cadaDias', () => {
    expect(fechas('2027-01-07', { ...ANNY, repartir: false })).toEqual(['07/01', '10/01', '13/01', '19/01'])
    const c = calendario({ devueltoEl: '2027-01-07', hoy: '2027-01-07', ajustes: { avisos: 3, cadaDias: 3, suspensionDia: null, repartir: true }, parada: null, avisosEnviados: ['2027-01-07'] })
    expect(c.siguiente?.el).toBe('2027-01-10')
  })
  it('se dice en palabras', () => {
    expect(textoAjustes(ANNY)).toBe('3 avisos repartidos por igual entre la devolución y la suspensión. Si sigue sin pagar, la suspensión del servicio sale el día 19 del mes.')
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
