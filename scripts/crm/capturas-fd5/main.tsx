/* eslint-disable react-refresh/only-export-components */
// Capturas de FD5 («Contratado» y «Cobros y facturas»): las secciones REALES (SeccionContratado, SeccionCobros dentro de su
// MarcoSeccion) con datos inventados (T11), sin red ni sesión: la lectura extra (useCobrosFicha) se siembra en la caché de React Query
// con la misma forma que devuelve leerCobrosFicha. Lo fotografía capturar.mjs. ?caso=lleno | vacio · ?tema=claro | oscuro.
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import { MarcoSeccion, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { Cifras } from '@/modules/conta/crm/clientes/ficha/Cifras'
import SeccionContratado from '@/modules/conta/crm/clientes/ficha/secciones/SeccionContratado'
import SeccionCobros from '@/modules/conta/crm/clientes/ficha/secciones/SeccionCobros'
import { resumenCobros, type DatosCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { claveCobrosFicha, type DatosCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { seccionesDe, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/secciones/fichaNucleo'

const q = new URLSearchParams(location.search)
const tema = q.get('tema') ?? 'claro'
const caso = q.get('caso') ?? 'lleno'
const ahora = new Date('2026-12-16T10:00:00Z')

const lleno = caso === 'lleno'
const datos: DatosCobros = lleno ? {
  suscripciones: [
    { gc_id: 'SB1', nombre: 'Laboral', estado: 'active', al_mes: 200, inicio: '2024-02-04', proximo_cobro_fecha: '2027-01-04', proximo_cobro_importe: 200 },
    { gc_id: 'SB2', nombre: 'Contabilidad', estado: 'active', al_mes: 120, inicio: '2022-03-10', proximo_cobro_fecha: '2027-01-04', proximo_cobro_importe: 120 },
    { gc_id: 'SB3', nombre: 'Fiscal', estado: 'active', al_mes: 95.5, inicio: '2023-05-01', proximo_cobro_fecha: '2027-01-15', proximo_cobro_importe: 95.5 },
    { gc_id: 'SB4', nombre: 'Gestión de nóminas', estado: 'active', al_mes: 64.5, inicio: '2025-09-01', proximo_cobro_fecha: '2027-01-15', proximo_cobro_importe: 64.5 },
  ],
  lineas: [
    { servicio_id: 's1', suscripcion_gc_id: 'SB1', baja_el: null }, { servicio_id: 's2', suscripcion_gc_id: 'SB2', baja_el: null },
    { servicio_id: 's3', suscripcion_gc_id: 'SB3', baja_el: null }, { servicio_id: 's4', suscripcion_gc_id: 'SB4', baja_el: null },
  ],
  servicios: new Map([['s1', 'Laboral'], ['s2', 'Contabilidad mensual'], ['s3', 'Fiscal'], ['s4', 'Gestión de nóminas']]),
} : { suscripciones: [], lineas: [], servicios: new Map() }

const cobro = (fecha: string, importe: string, tono: 'bien' | 'mal', estado: string, f: string) => ({ fecha, importe, estado, tono, factura: { texto: f, facturaId: null } })
const cobros = lleno ? [
  cobro('4 dic 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/118'), cobro('4 nov 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/102'), cobro('4 oct 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/91'),
  cobro('4 sep 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/80'), cobro('4 ago 2026', '360,00 €', 'bien', 'Cobrado', '2026/A/66'), cobro('4 jul 2026', '120,00 €', 'mal', 'Devuelto', 'Sin factura: devuelto'),
  cobro('4 jul 2026', '360,00 €', 'bien', 'Cobrado', '2026/A/55'), cobro('4 jun 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/47'), cobro('4 may 2026', '480,00 €', 'bien', 'Cobrado', '2026/A/38'),
  cobro('4 abr 2026', '415,50 €', 'bien', 'Cobrado', '2026/A/29'), cobro('4 mar 2026', '415,50 €', 'bien', 'Cobrado', '2026/A/21'), cobro('4 feb 2026', '415,50 €', 'bien', 'Cobrado', '2026/A/12'),
] : []
const modelo = {
  fila: { debeCent: lleno ? 12000 : 0, devueltos: lleno ? [{ id: 'd1', fecha: '4 jul 2026', importeCent: 12000 }] : [], empresa: lleno ? 'Gestoría Ejemplo, S.L.' : null, empresaId: 'e1' },
  cobros, servicios: lleno ? [
    { texto: 'Laboral', detalle: 'Precio de tarifa · 10 trabajadores × 20,00 €', importe: '200,00 €', lineaId: 'l1', servicioId: 's1', tieneNiveles: false, especial: false },
    { texto: 'Contabilidad mensual', detalle: 'Precio de este cliente · Nivel Plus', importe: '120,00 €', lineaId: 'l2', servicioId: 's2', tieneNiveles: false, especial: false },
    { texto: 'Fiscal', detalle: 'Precio de tarifa · Modelos trimestrales', importe: '95,50 €', lineaId: 'l3', servicioId: 's3', tieneNiveles: false, especial: false },
    { texto: 'Gestión de nóminas', detalle: 'Sin precio', importe: '64,50 €', lineaId: 'l4', servicioId: 's4', tieneNiveles: false, especial: false },
  ] : [],
  mandato: lleno ? { texto: 'firmado', tono: 'bien' } : null, devoluciones12: lleno ? 1 : 0, sueltos: [], recibo: [], pendientes: [], sinLinea: [], clienteDesde: null, mesRecibo: 'enero de 2027', totalRecibo: '480,00 €',
}
const ctx = {
  cuenta: 'c', partyId: 'p-ejemplo-1', yo: 'u', nombre: 'Panadería Ejemplo, S.L.', datos: {}, fiscal: null, cobros: datos, resumen: resumenCobros(datos),
  paga: { data: modelo, isLoading: false, isError: false }, tareasAbiertas: 0, ultimoContacto: null, ahora, recargar: () => undefined, qc: null,
} as unknown as ContextoFicha

const f = (c: number, fecha: number, total: number, conceptos: string[]) => ({ company_id: 'e1', ejercicio: 2026, serie: 'A', codigo: c, fecha_cegid: fecha, total, lineas: conceptos.map((t) => ({ tituloConcepto: t })), leido_at: '2026-12-13T09:10:00Z' })
const extra: DatosCobrosFicha = lleno ? {
  cobroCliente: [{ company_id: 'e1', forma_cobro: 'gocardless', gc_cliente_id: 'CU1', codigo_cliente: 77 }],
  mandatos: [{ company_id: 'e1', gc_id: 'MD1', gc_cliente_id: 'CU1', estado: 'active', referencia: 'REF-0001', banco: 'Banco de Ejemplo', cuenta_pais: 'ES', cuenta_final: '4821' }],
  periodos: [{ gcId: 'SB1', intervalo: 'monthly', cada: 1 }, { gcId: 'SB2', intervalo: 'monthly', cada: 1 }, { gcId: 'SB3', intervalo: 'monthly', cada: 1 }, { gcId: 'SB4', intervalo: 'monthly', cada: 1 }],
  facturasCegid: [
    f(118, 20261204, 480, ['Cuota laboral', 'Cuota contable', 'Cuota fiscal']), f(102, 20261104, 480, ['Cuota laboral', 'Cuota contable']), f(91, 20261004, 480, ['Cuota mensual']), f(80, 20260904, 480, ['Cuota mensual']),
    f(66, 20260804, 360, ['Cuota mensual']), f(55, 20260704, 360, ['Cuota mensual']), f(47, 20260604, 480, ['Cuota mensual']), f(38, 20260504, 480, ['Cuota mensual']), f(29, 20260404, 415.5, ['Cuota mensual']),
    f(21, 20260304, 415.5, ['Cuota mensual']), f(12, 20260204, 415.5, ['Cuota mensual']), f(5, 20260104, 415.5, ['Cuota mensual']), f(131, 20261124, 60.5, ['Alta de autónomo']),
  ],
  facturasSumied: [{ id: 'x1', number_text: 'F-2026-14', issue_date: '2026-11-20', total: 36.3, doc_type: 'factura' }],
  sueltas: [{ id: 'l9', servicio_id: 's9', detalle: 'Alta de autónomo', importe_propio: 60.5, desde: '2026-11-01' }, { id: 'l8', servicio_id: 's9', detalle: 'Cambio de domicilio fiscal', importe_propio: 90, desde: '2026-04-01' }],
  servicios: new Map([['s9', 'Trámites']]),
} : { cobroCliente: [], mandatos: [], periodos: [], facturasCegid: [], facturasSumied: [], sueltas: [], servicios: new Map() }

const qc = new QueryClient()
qc.setQueryData(claveCobrosFicha('c', 'p-ejemplo-1'), extra)

const por = new Map(seccionesDe(ctx).map((s) => [s.id, s]))
function Ficha() {
  return (
    <ProveedorAvisos>
      <div className="fc">
        <Cifras ctx={ctx} ir={() => undefined} />
        <div className="fc-cuerpo"><div className="fc-columna">
          <MarcoSeccion id="contratado" titulo="Contratado" modulo="cobros" resumen={por.get('contratado')?.resumen?.(ctx)}><SeccionContratado ctx={ctx} /></MarcoSeccion>
          <MarcoSeccion id="cobros" titulo="Cobros y facturas" modulo="cobros" resumen={por.get('cobros')?.resumen?.(ctx)}><SeccionCobros ctx={ctx} /></MarcoSeccion>
        </div></div>
      </div>
    </ProveedorAvisos>
  )
}

createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/']}>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={tema} data-densidad="comodo" style={{ padding: 0 }}><div className="crm-principal"><Ficha /></div></div></div>
  </MemoryRouter></QueryClientProvider>,
)
