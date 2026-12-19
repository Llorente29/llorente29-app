// RS1 · El camino del recobro según el motivo de la devolución (camino.ts) y el texto de serie del aviso 1 por camino.
import { describe, expect, it } from 'vitest'
import { caminoDeCausa, caminoDeCausas, CAUSAS_POR_CAMINO } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { componerAviso, type EmpezadoRecobro, type Vias } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo.ts'
import { textoDelAviso, TEXTOS_POR_CAMINO, errorDeTexto } from '../../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import { motivoEnPalabras } from '../../../../../supabase/functions/conta-gocardless-leer/motivo.ts'
import { readFileSync } from 'node:fs'

const SOLO_TRANSF: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
const e = (x: Partial<EmpezadoRecobro> = {}): EmpezadoRecobro => ({
  envio: 'e1', tabla: 'aviso', tipo: 'aviso', prueba: false, para: 'cliente@ejemplo.invalid', para_cliente: null, recibo: 'r1', n: 1, de: 3,
  cliente: 'Cliente de Ejemplo, S.L.', empresa: 'Gestoría de Ejemplo', mes: '2027-01', importe_cent: 5300, referencia: 'REC 2027-01/0001', iban: 'ES00 0000 0000 0000 0000 0000',
  suspension_dia: null, textos: null, gmail_desde: 'a@ejemplo.invalid', gmail_nombre: null, account_id: 'a', company_id: 'c', ...x,
})

describe('RS1 · camino por causa', () => {
  it('cada causa de la especificación cae en su camino', () => {
    for (const c of ['insufficient_funds', 'refer_to_payer', 'reason_not_specified']) expect(caminoDeCausa(c)).toBe('despiste')
    for (const c of ['bank_account_closed', 'bank_account_disabled', 'invalid_bank_details', 'mandate_expired', 'direct_debit_not_enabled']) expect(caminoDeCausa(c)).toBe('cuenta')
    for (const c of ['authorisation_disputed', 'refund_requested', 'mandate_cancelled']) expect(caminoDeCausa(c)).toBe('reclamado')
  })
  it('lo desconocido o vacío no tiene camino', () => {
    expect(caminoDeCausa('payment_cancelled')).toBeNull()
    expect(caminoDeCausa(null)).toBeNull()
    expect(caminoDeCausa(undefined)).toBeNull()
    expect(caminoDeCausa('')).toBeNull()
  })
  it('con varias cuotas manda la más grave', () => {
    expect(caminoDeCausas(['insufficient_funds', 'bank_account_closed'])).toBe('cuenta')
    expect(caminoDeCausas(['insufficient_funds', 'authorisation_disputed', 'bank_account_closed'])).toBe('reclamado')
    expect(caminoDeCausas([null, 'insufficient_funds'])).toBe('despiste')
    expect(caminoDeCausas([null, undefined])).toBeNull()
  })
  it('ninguna causa está en dos caminos y todas tienen frase de motivo (motivo.ts)', () => {
    const todas = Object.values(CAUSAS_POR_CAMINO).flat()
    expect(new Set(todas).size).toBe(todas.length)
    for (const c of todas) expect(motivoEnPalabras(c, null)).not.toBe('El banco lo ha devuelto')
  })
  it('la regla de recibo es la misma en SQL y en pantalla: cuentan también las arrastradas', () => {
    const sql = readFileSync('supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql', 'utf8')
    const f = sql.slice(sql.indexOf('function public._conta_recobro_camino_de(p_recibo uuid)'), sql.indexOf('function public.conta_recobro_camino(p_recibo uuid)'))
    expect(f).toContain("x->>'clase' = 'devuelto'")
    expect(f).not.toContain('arrastrado')
    const modelo = readFileSync('src/modules/conta/facturacion/recibos/modelo.ts', 'utf8')
    expect(modelo).toMatch(/camino: debe > 0 \? caminoDeCausas\(devueltas\.filter/)
  })
  it('la lista de SQL (conta_recobro_camino_de_causa) es la misma que la de TypeScript', () => {
    const sql = readFileSync('supabase/migrations/20261219T1130_rs1_camino_por_motivo.sql', 'utf8')
    for (const [camino, causas] of Object.entries(CAUSAS_POR_CAMINO)) for (const c of causas) {
      const linea = sql.split('\n').find((l) => l.includes(`then '${camino}'`) && l.includes(`'${c}'`))
      expect(linea, `${c} → ${camino}`).toBeTruthy()
    }
  })
})

describe('RS1 · texto del aviso 1 por camino', () => {
  it('los textos por camino son válidos (huecos y {formas})', () => {
    expect(errorDeTexto(TEXTOS_POR_CAMINO.despiste, false)).toBeNull()
    expect(errorDeTexto(TEXTOS_POR_CAMINO.cuenta, false)).toBeNull()
  })
  it('sin camino, el aviso 1 es el de siempre; con camino y texto propio, manda el propio', () => {
    const serie = textoDelAviso(null, 1, 3)
    expect(textoDelAviso(null, 1, 3, false, null)).toEqual(serie)
    expect(textoDelAviso(null, 1, 3, false, 'reclamado')).toEqual(serie)
    expect(textoDelAviso(null, 1, 3, false, 'despiste')).toEqual(TEXTOS_POR_CAMINO.despiste)
    const propio = { asunto: 'Mío', cuerpo: 'Paga {formas}' }
    expect(textoDelAviso({ 1: propio }, 1, 3, false, 'cuenta')).toEqual(propio)
  })
  it('solo cambia el aviso 1: el 2.º y el de suspensión no', () => {
    expect(textoDelAviso(null, 2, 3, false, 'cuenta')).toEqual(textoDelAviso(null, 2, 3))
    expect(textoDelAviso(null, 'suspension', 3, false, 'cuenta')).toEqual(textoDelAviso(null, 'suspension', 3))
  })
  it('componerAviso: cuenta pide la cuenta nueva; apagado (sin camino) sale igual que antes', () => {
    const cuenta = componerAviso(e(), SOLO_TRANSF, null, { camino: 'cuenta' })
    expect(cuenta.asunto).toContain('cuenta nueva')
    expect(cuenta.texto).toContain('ya no admite el cargo')
    expect(cuenta.texto).not.toMatch(/\{[a-z_]+\}/)
    const antes = componerAviso(e(), SOLO_TRANSF, null)
    expect(componerAviso(e(), SOLO_TRANSF, null, { camino: null })).toEqual(antes)
    expect(antes.texto).not.toContain('ya no admite el cargo')
    expect(componerAviso(e({ n: 2 }), SOLO_TRANSF, null, { camino: 'cuenta' })).toEqual(componerAviso(e({ n: 2 }), SOLO_TRANSF, null))
    expect(componerAviso(e({ tipo: 'suspension', n: 3 }), SOLO_TRANSF, null, { camino: 'cuenta' })).toEqual(componerAviso(e({ tipo: 'suspension', n: 3 }), SOLO_TRANSF, null))
  })
})
