// tests/unit/modules/conta/gestoria/g04/dondeSeCambia.test.tsx
//
// R25 · Hasta enero, la ficha de Sumied dice dónde se cambia cada cosa (Julio, 29/11). Con «Mandar cobros a GoCardless»
// (Q09) apagado no se puede cambiar la tarifa, ni añadir un servicio, ni cambiar de nivel: la ficha dice que se cambia
// en GoCardless. El alta o baja de trabajador sigue. Con el interruptor encendido, todo como antes. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { enlaceAGocardless, FRASE_BITRIX, FRASE_GOCARDLESS, FRASE_IMPORTE_TRABAJADOR, mandaCobros, seCambiaEnSumied, suscripcionesEnGocardless } from '@/modules/conta/gestoria/g04/dondeSeCambia'
import { Ficha, type PropsFicha } from '@/modules/conta/gestoria/g04/Ficha'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'

const Q = 'empresa-q'
const modelo = {
  fila: { nombre: 'Empresa de Prueba, S.L.', situacionTono: 'bien', situacionTexto: 'Activo', nif: 'B00000000', figura: 'Sociedad', empresa: 'Gestoría de Prueba', empresaId: Q,
    esteMes: { principalCent: 14520, alLado: null }, debeCent: 0, ultimoCargo: null, aviso: null, devueltos: [], telefono: null, correo: null },
  clienteDesde: null, mesRecibo: 'diciembre de 2026', recibo: [], totalRecibo: '145,20 €', cobros: [], mandato: null, devoluciones12: 0,
  servicios: [{ texto: 'Gestoría mensual · Estándar', detalle: 'Precio de tarifa', importe: '60,50 €', lineaId: 'l1', servicioId: 's1', tieneNiveles: true, especial: false }],
  sueltos: [], pendientes: [], sinLinea: [],
} as unknown as ModeloFicha

const nada = async () => 'Hecho.'
const props = (o: Partial<PropsFicha> = {}): PropsFicha => ({
  modelo, crm: 'Bitrix24', datosCrm: { situacion: 'Activo', formaPago: null, servicios: null, leido: null, referencias: [], direccion: 'Calle de Prueba 1' },
  personas: [], rutaVolver: '/clientes', rutaTarifa: '/tarifa', rutaFactura: (id) => `/factura/${id}`, rutaCrm: 'https://portal-de-prueba.bitrix24.es/crm/company/details/8/', hoy: '2026-11-29',
  catalogo: { servicios: [{ id: 's1', nombre: 'Gestoría mensual', clave: 'gestoria_mensual', niveles: [{ id: 'n1', nombre: 'Estándar' }], porTrabajador: false },
    { id: 's2', nombre: 'Gestión laboral', clave: 'gestion_laboral', niveles: [], porTrabajador: true }], paquetes: [] },
  acciones: { cobradoPorOtraVia: nada, altaTrabajador: nada, bajaTrabajador: nada, lineaDesdeGc: nada, noContar: nada, revisada: nada, anadir: nada, cambiarNivel: nada },
  rutaGocardless: enlaceAGocardless('CU0000TEST', false), ...o,
})
const pintar = (o: Partial<PropsFicha> = {}) => renderToStaticMarkup(<MemoryRouter><Ficha {...props(o)} /></MemoryRouter>)

describe('R25 · dónde se cambia cada cosa', () => {
  it('con el interruptor apagado no se cambia en Sumied la tarifa, ni un servicio, ni el nivel; el trabajador sí; los datos, nunca', () => {
    for (const c of ['tarifa', 'servicio', 'nivel'] as const) {
      expect(seCambiaEnSumied(c, false)).toBe(false)
      expect(seCambiaEnSumied(c, true)).toBe(true)
    }
    expect(seCambiaEnSumied('trabajador', false)).toBe(true)
    expect(seCambiaEnSumied('trabajador', true)).toBe(true)
    expect(seCambiaEnSumied('datos', false)).toBe(false)
    expect(seCambiaEnSumied('datos', true)).toBe(false)
  })

  it('el interruptor es el ajuste de la empresa; sin él (hoy, en todas), apagado', () => {
    expect(mandaCobros([], Q)).toBe(false)
    expect(mandaCobros([{ company_id: Q, mitad_de_mes: 'mes_entero', cambios_de_tarifa: false }], Q)).toBe(false)
    expect(mandaCobros([{ company_id: Q, mandar_cobros_gocardless: false }], Q)).toBe(false)
    expect(mandaCobros([{ company_id: 'otra', mandar_cobros_gocardless: true }], Q)).toBe(false)
    expect(mandaCobros([{ company_id: Q, mandar_cobros_gocardless: true }], null)).toBe(false)
    expect(mandaCobros([{ company_id: Q, mandar_cobros_gocardless: true }], Q)).toBe(true)
  })

  it('el enlace a GoCardless: la ficha del cliente, la de pruebas para la empresa de pruebas, y nada sin código', () => {
    expect(enlaceAGocardless('CU0000TEST', false)).toBe('https://manage.gocardless.com/customers/CU0000TEST')
    expect(enlaceAGocardless('CU0000TEST', true)).toBe('https://manage-sandbox.gocardless.com/customers/CU0000TEST')
    expect(enlaceAGocardless(null, false)).toBeNull()
    expect(enlaceAGocardless('CU8', false)).toBe('https://manage.gocardless.com/customers/CU8')
    expect(enlaceAGocardless('CU/../x', false)).toBeNull()
    expect(suscripcionesEnGocardless(false)).toBe('https://manage.gocardless.com/subscriptions')
  })

  it('la ficha con el interruptor apagado: ni «Cambiar tarifa», ni «+ Añadir», ni «Cambiar de nivel»; dice dónde se cambia', () => {
    const html = pintar()
    expect(html).not.toContain('Cambiar tarifa')
    expect(html).not.toContain('+ Añadir')
    expect(html).not.toContain('Cambiar de nivel')
    expect(html.split(`${FRASE_GOCARDLESS}.`)).toHaveLength(3)
    expect(html).toContain('href="https://manage.gocardless.com/customers/CU0000TEST"')
    expect(html).toContain('Abrir en GoCardless')
    expect(html).toContain('Alta o baja de trabajador')
    expect(html).toContain(`${FRASE_IMPORTE_TRABAJADOR}.`)
  })

  it('con el interruptor encendido, todo como antes', () => {
    const html = pintar({ mandaCobros: true })
    expect(html).toContain('Cambiar tarifa')
    expect(html).toContain('+ Añadir')
    expect(html).toContain('Cambiar de nivel')
    expect(html).toContain('Alta o baja de trabajador')
    expect(html).not.toContain(FRASE_GOCARDLESS)
    expect(html).not.toContain(FRASE_IMPORTE_TRABAJADOR)
    expect(html).not.toContain('data-prueba="donde-se-cambia"')
  })

  it('«+ Añadir» abierto al entrar (desde «Ponerle la cuota») no se abre con el interruptor apagado', () => {
    expect(pintar({ anadirAbierto: true })).not.toContain('Ver qué hará')
    expect(pintar({ anadirAbierto: true, mandaCobros: true })).toContain('Ver qué hará')
  })

  it('los datos fiscales y el contacto se ven, sin editarse, y se cambian en Bitrix24', () => {
    const html = pintar({ pestanaInicial: 'Contacto' })
    expect(html).toContain('Calle de Prueba 1')
    expect(html).toContain(`${FRASE_BITRIX}.`)
    expect(html).toContain('href="https://portal-de-prueba.bitrix24.es/crm/company/details/8/"')
    expect(html).not.toContain('<input')
    expect(pintar({ pestanaInicial: 'Contacto', mandaCobros: true })).not.toContain(`${FRASE_BITRIX}.`)
  })
})
