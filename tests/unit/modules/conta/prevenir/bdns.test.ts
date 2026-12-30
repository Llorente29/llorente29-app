// SUB1 · Lo que contesta el portal de subvenciones se lee sin inventar nada: lo que no se entiende queda vacío y no deja fuera a nadie. Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import { dia, enlace, leerDetalle, leerLista, municipio, paraQuien, seccion, tramos, urlDetalle, urlLista } from '../../../../../supabase/functions/conta-bdns/leer'

const detalle = (mas: object = {}) => ({
  organo: { nivel1: 'AUTONOMICA', nivel2: 'COMUNIDAD INVENTADA', nivel3: 'CONSEJERÍA INVENTADA' }, tipoConvocatoria: 'Concurrencia competitiva - canónica', descripcion: ' Ayudas inventadas ', presupuestoTotal: 1000,
  tiposBeneficiarios: [{ descripcion: 'PYME Y PERSONAS FÍSICAS QUE DESARROLLAN ACTIVIDAD ECONÓMICA' }], sectores: [{ descripcion: 'HOSTELERÍA', codigo: 'I' }], regiones: [{ descripcion: 'ES613 - Córdoba' }],
  fechaInicioSolicitud: '2026-12-18', fechaFinSolicitud: null, textInicio: null, textFin: '20 días hábiles', abierto: true, instrumentos: [{ descripcion: 'SUBVENCIÓN ' }], urlBasesReguladoras: 'javascript:alert(1)', sedeElectronica: 'sede.inventada.example/ayudas', ...mas })

describe('las fechas y los enlaces', () => {
  it('solo días que existen', () => {
    expect([dia('2026-12-30T00:00:00'), dia('30/12/2026'), dia('2026-02-30'), dia('pronto'), dia(null)]).toEqual(['2026-12-30', '2026-12-30', null, null, null])
  })
  it('un enlace es de web o no es', () => {
    expect(enlace('sede.inventada.example/a')).toBe('https://sede.inventada.example/a')
    for (const mal of ['javascript:alert(1)', 'data:text/html,x', 'ftp://a.example', 'no hay', '', null]) expect(enlace(mal)).toBeNull()
  })
  it('pide por tramos de tres días sin dejar hueco, y no manda nada de un cliente', () => {
    expect(tramos('2026-12-24', '2026-12-30')).toEqual([['2026-12-24', '2026-12-26'], ['2026-12-27', '2026-12-29'], ['2026-12-30', '2026-12-30']])
    expect(urlLista('2026-12-24', '2026-12-26', 0)).toContain('fechaDesde=24%2F12%2F2026&fechaHasta=26%2F12%2F2026')
    expect(urlDetalle('950129')).toBe('https://www.infosubvenciones.es/bdnstrans/api/convocatorias?vpd=GE&numConv=950129')
  })
})

describe('la lista', () => {
  it('coge las que se entienden y sabe si es la última página', () => {
    const r = leerLista({ content: [{ numeroConvocatoria: '1', descripcion: 'A', fechaRecepcion: '2026-12-21', nivel1: 'LOCAL' }, { numeroConvocatoria: 'x' }, null], last: false })
    expect(r.filas).toEqual([{ numero: '1', titulo: 'A', nivel1: 'LOCAL', nivel2: null, nivel3: null, recibida_el: '2026-12-21' }]); expect(r.ultima).toBe(true)
  })
  it('si cambia de forma, falla: no se da por vacía', () => { expect(() => leerLista({ error: 'x' })).toThrow(); expect(() => leerDetalle({})).toThrow() })
})

describe('el detalle', () => {
  it('lo que encaja', () => {
    expect(leerDetalle(detalle())).toMatchObject({ titulo: 'Ayudas inventadas', para: ['pyme'], secciones: ['I'], regiones: ['ES613'], regiones_nombre: ['Córdoba'], municipio: null, inicio: '2026-12-18', fin: null,
      texto_fin: '20 días hábiles', abierta: true, instrumentos: ['SUBVENCIÓN'], bases_url: null, sede_url: 'https://sede.inventada.example/ayudas' })
  })
  it('fuera: la que ya tiene dueño y la que no es para empresas', () => {
    expect(leerDetalle(detalle({ tipoConvocatoria: 'Concesión directa - instrumental' }))).toHaveProperty('fuera_por')
    expect(leerDetalle(detalle({ tiposBeneficiarios: [{ descripcion: 'PERSONAS FÍSICAS QUE NO DESARROLLAN ACTIVIDAD ECONÓMICA' }] }))).toHaveProperty('fuera_por')
    expect(leerDetalle(detalle({ tiposBeneficiarios: [] }))).not.toHaveProperty('fuera_por')
  })
  it('un sector que no se entiende no deja fuera a nadie', () => {
    expect(leerDetalle(detalle({ sectores: [{ descripcion: 'HOSTELERÍA', codigo: 'I' }, { descripcion: 'Algo nuevo', codigo: 'Z9' }] })).secciones).toEqual([])
  })
  it('la letra la decide el nombre: la Q era sanidad y ahora es educación', () => {
    expect([seccion('Q', 'EDUCACIÓN'), seccion('Q', 'ACTIVIDADES SANITARIAS Y DE SERVICIOS SOCIALES'), seccion('56.10'), seccion('I.56'), seccion('I'), seccion('')]).toEqual(['Q', 'R', 'I', 'I', null, null])
  })
  it('el municipio, solo si la convoca un ayuntamiento', () => {
    expect(municipio('LOCAL', 'PUEBLO INVENTADO')).toBe('PUEBLO INVENTADO')
    expect([municipio('LOCAL', 'DIPUTACIÓN PROV. INVENTADA'), municipio('AUTONOMICA', 'PUEBLO INVENTADO'), municipio(null, null)]).toEqual([null, null, null])
  })
  it('para quién es', () => { expect(paraQuien([{ descripcion: 'GRAN EMPRESA' }, { descripcion: 'PERSONAS JURÍDICAS QUE NO DESARROLLAN ACTIVIDAD ECONÓMICA' }])).toEqual(['gran_empresa', 'entidad']) })
})
