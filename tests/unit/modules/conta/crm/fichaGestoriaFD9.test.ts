// tests/unit/modules/conta/crm/fichaGestoriaFD9.test.ts
//
// FD9 · Los avisos de la ficha: textos con consecuencia y origen, orden (rojo > ámbar > azul > gris, luego el más
// antiguo), 3 a la vista y el resto tras «Ver N más», descartados aparte y a la vista (regla 7), los apagados no salen,
// el motivo y los momentos de Actividad. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  AVISOS_DE_SERIE, cuandoMadrid, momentosDeDescartes, motivoValido, ordenar, pintarAviso, repartir, type FilaAviso,
} from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'

const fila = (x: Partial<FilaAviso>): FilaAviso => ({
  aviso_id: 'certificado', clave: 'c1', huella: 'a'.repeat(32), tono: 'ambar', fecha: '2026-12-20', datos: {}, descarte: null, ...x,
})

describe('FD9 · avisos de serie', () => {
  it('seis encendidos; la cuota, apagada por el umbral del 20 %, y la hoja de encargo, «sin fuente todavía»', () => {
    expect(AVISOS_DE_SERIE.filter((a) => a.encendido)).toHaveLength(6)
    expect(AVISOS_DE_SERIE.find((a) => a.id === 'cuota_distinta')).toMatchObject({ encendido: false, nota: 'salta al 29 % de los clientes' })
    expect(pintarAviso(fila({ aviso_id: 'cuota_distinta', datos: { cuota_cent: 1, cobrado_cent: 2 } }))).toBeNull()
    const enc = AVISOS_DE_SERIE.find((a) => a.id === 'hoja_encargo')
    expect(enc).toMatchObject({ encendido: false, nota: 'sin fuente todavía' })
    expect(pintarAviso(fila({ aviso_id: 'hoja_encargo' }))).toBeNull()
  })

  it('un aviso desconocido no se pinta', () => {
    expect(pintarAviso(fila({ aviso_id: 'otro' }))).toBeNull()
  })

  it('certificado caducado: título, consecuencia, origen y botón a Documentos', () => {
    const a = pintarAviso(fila({ tono: 'rojo', datos: { tipo: 'sello', titular: 'Titular Inventado', caduca_el: '2026-12-13', dias: -5 } }))!
    expect(a.titulo).toBe('Certificado de sello caducado')
    expect(a.texto).toContain('caducó el 13/12/2026')
    expect(a.texto).toContain('no se puede presentar')
    expect(a.origen).toBe('Certificados del despacho')
    expect(a.principal).toEqual({ etiqueta: 'Ver documentos', ir: 'documentos' })
    expect(a.descartable).toBe(true)
  })

  it('certificado a 10 días y trámite parado, con sus cifras', () => {
    expect(pintarAviso(fila({ datos: { tipo: 'persona_fisica', dias: 10, caduca_el: '2026-12-28' } }))!.titulo).toBe('Certificado de persona física caduca en 10 días')
    const t = pintarAviso(fila({ aviso_id: 'tramite_parado', datos: { titulo: 'Alta inventada', paso: 'Documentación', dias: 20, dias_max: 7 } }))!
    // Revisión 3 · Como la maqueta: qué trámite y cuánto lleva en el título; el plazo de su paso, en el detalle.
    expect(t.titulo).toBe('«Alta inventada» lleva 20 días en «Documentación»')
    expect(t.texto).toBe('Plazo vencido: su paso da 7 días')
    expect(t.principal?.ir).toBe('tramites')
  })

  it('cuota (si se enciende), devueltos, retención y mandato, con importes en euros', () => {
    const encendida = AVISOS_DE_SERIE.map((a) => (a.id === 'cuota_distinta' ? { ...a, encendido: true } : a))
    expect(pintarAviso(fila({ aviso_id: 'cuota_distinta', datos: { cuota_cent: 12000, cobrado_cent: 9680, mes: '2026-11' } }), encendida)!.texto)
      .toContain('120,00 € al mes y en 2026-11 se cobraron 96,80 €')
    const d = pintarAviso(fila({ aviso_id: 'devuelto', tono: 'rojo', datos: { recibos: 2, total_cent: 24200, meses: ['2026-10', '2026-11'] } }))!
    expect(d.titulo).toBe('2 recibos devueltos sin resolver')
    expect(d.texto).toContain('242,00 €')
    expect(pintarAviso(fila({ aviso_id: 'retencion', datos: { cegid_con: true, factura: 'A/12', base_cent: 10000, cobro_cent: 12100, cobro_el: '2026-12-01' } }))!.titulo)
      .toBe('Cegid factura con retención y se cobra sin ella')
    expect(pintarAviso(fila({ aviso_id: 'sin_mandato', datos: { empresa: 'Empresa Inventada SL' } }))!.texto).toContain('con Empresa Inventada SL')
  })

  it('una fuente que no se pudo leer sale gris, sin botón y sin «Ya está»', () => {
    const g = pintarAviso(fila({ aviso_id: 'retencion', clave: 'error', tono: 'gris', datos: { fuente: 'la retención de Cegid' } }))!
    expect(g.titulo).toBe('No se ha podido comprobar la retención de Cegid')
    expect(g.descartable).toBe(false)
    expect(g.principal).toBeNull()
  })
})

describe('FD9 · orden y reparto (regla 7: ordena, no esconde)', () => {
  const filas: FilaAviso[] = [
    fila({ clave: 'a', tono: 'azul', aviso_id: 'duplicado', fecha: '2026-01-01' }),
    fila({ clave: 'b', tono: 'ambar', fecha: '2026-12-10' }),
    fila({ clave: 'c', tono: 'rojo', fecha: '2026-12-15' }),
    fila({ clave: 'd', tono: 'ambar', fecha: '2026-11-01' }),
    fila({ clave: 'e', tono: 'rojo', fecha: '2026-12-01', descarte: { id: 'x', por_nombre: 'Persona Inventada', at: '2026-12-18T16:00:00Z', motivo: 'Ya renovado' } }),
    fila({ clave: 'f', aviso_id: 'hoja_encargo' }),
  ]

  it('rojo > ámbar > azul y, dentro, el más antiguo primero', () => {
    const r = repartir(filas)
    expect([...r.arriba, ...r.mas].map((a) => a.clave)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('3 a la vista; el resto tras «Ver N más»; el descartado aparte, no perdido; el apagado no cuenta', () => {
    const r = repartir(filas)
    expect(r.arriba).toHaveLength(3)
    expect(r.mas.map((a) => a.clave)).toEqual(['a'])
    expect(r.descartados.map((a) => a.clave)).toEqual(['e'])
    expect(r.total).toBe(5)
  })

  it('ordenar es estable por llave cuando empatan tono y fecha', () => {
    const xs = [fila({ clave: 'z' }), fila({ clave: 'y' })].map((f) => pintarAviso(f)!)
    expect(ordenar(xs).map((a) => a.clave)).toEqual(['y', 'z'])
  })
})

describe('FD9 · descartar', () => {
  it('el motivo va de 3 a 200 letras', () => {
    expect(motivoValido(' no ')).toMatch(/al menos 3/)
    expect(motivoValido('x'.repeat(201))).toMatch(/200/)
    expect(motivoValido('Ya está renovado')).toBeNull()
  })

  it('la fecha del descarte, en hora de Madrid (regla 4)', () => {
    expect(cuandoMadrid('2026-12-18T23:30:00Z')).toBe('19/12 a las 00:30')
  })

  it('cada descarte y su «Volver a mostrar» salen en Actividad', () => {
    const m = momentosDeDescartes([
      { id: '1', aviso_id: 'certificado', motivo: 'Ya renovado', resumen: { titulo: 'Certificado de sello caducado' }, por_nombre: 'Persona Inventada',
        at: '2026-12-18T10:00:00Z', deshecho_at: '2026-12-18T11:00:00Z', deshecho_por_nombre: 'Otra Inventada' },
      { id: '2', aviso_id: 'devuelto', motivo: 'Pagado en mano', resumen: null, por_nombre: null, at: '2026-12-17T10:00:00Z', deshecho_at: null, deshecho_por_nombre: null },
    ])
    expect(m.map((x) => x.titulo)).toEqual([
      'Aviso descartado: Certificado de sello caducado', 'Aviso vuelto a mostrar: Certificado de sello caducado', 'Aviso descartado: Recibo devuelto sin resolver',
    ])
    expect(m[0]).toMatchObject({ clase: 'cambio', texto: 'Motivo: Ya renovado', de: 'Persona Inventada' })
  })
})
