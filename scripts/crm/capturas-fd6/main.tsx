/* eslint-disable react-refresh/only-export-components */
// Capturas de FD6 (columna derecha): el componente REAL LadoFicha con datos inventados (T11), sin red ni sesión (equipo y
// «último cambio» sembrados en la caché). ?caso=lleno | vacio · ?tema=claro | oscuro. Lo fotografía capturar.mjs.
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
import { ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { LadoFicha } from '@/modules/conta/crm/clientes/ficha/LadoFicha'
import { resumenCobros, type DatosCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const q = new URLSearchParams(location.search)
const tema = q.get('tema') ?? 'claro'
const lleno = (q.get('caso') ?? 'lleno') === 'lleno'
const ahora = new Date('2026-12-16T10:00:00Z')

const cobros: DatosCobros = lleno
  ? { suscripciones: [{ gc_id: 'SB1', nombre: 'Laboral', estado: 'active', al_mes: 200, inicio: '2024-02-04', proximo_cobro_fecha: '2026-12-20', proximo_cobro_importe: 200 }], lineas: [], servicios: new Map() }
  : { suscripciones: [], lineas: [], servicios: new Map() }
const datos = {
  party: { id: 'p1', name: 'Panadería Ejemplo, S.L.' },
  estado: lleno ? { revisar: true, porque: 'Dos fichas de Bitrix24 con el mismo NIF' } : null,
  fuentes: lleno ? [{ tipo: 'company', externo_id: '412', borrado_externo_at: null }, ...['t1032', 't1032', 't170', 't170', 't170', 't170'].map((t, i) => ({ tipo: t, externo_id: String(i + 1), borrado_externo_at: null })), { tipo: 'deal', externo_id: '9', borrado_externo_at: null }] : [],
  duplicados: lleno ? [{ id: 'd1', clase: 'confirmar' }] : [],
  tareas: lleno ? [
    { id: 't1', titulo: 'Pedir el certificado de retenciones', vence_at: '2026-12-10T10:00:00Z', estado: 'pendiente', hecha_at: null, registro_id: null, responsable_id: 'u2' },
    { id: 't2', titulo: 'Preparar la declaración trimestral', vence_at: '2027-01-15T10:00:00Z', estado: 'en_curso', hecha_at: null, registro_id: null, responsable_id: 'u' },
    { id: 't3', titulo: 'Llamar para confirmar el domicilio fiscal', vence_at: null, estado: 'pendiente', hecha_at: null, registro_id: null, responsable_id: null },
  ] : [],
}
const ctx = {
  cuenta: 'c', partyId: 'p1', yo: 'u', nombre: 'Panadería Ejemplo, S.L.', datos, fiscal: null, cobros, resumen: resumenCobros(cobros),
  paga: { data: { fila: { devueltos: lleno ? [{ id: 'd1' }] : [] } }, isLoading: false, isError: false }, tareasAbiertas: 0, ultimoContacto: null, ahora,
  recargar: () => undefined, qc: null,
} as unknown as ContextoFicha

const qc = new QueryClient()
qc.setQueryData(['crm', 'c', 'equipo'], [{ user_id: 'u', nombre: 'Ana Prueba', foto: null }, { user_id: 'u2', nombre: 'Luis Ejemplo', foto: null }])
qc.setQueryData(['crm', 'c', 'ficha-bitrix-cambio', 'p1', datos.fuentes.length], lleno ? '2026-09-03T22:30:00Z' : null)

const relleno = Array.from({ length: 6 }, (_, i) => <section key={i} className="crm-tarjeta" style={{ minHeight: 420 }}>Sección {i + 1} (relleno para ver la columna pegajosa)</section>)
createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/']}>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={tema} data-densidad="comodo" style={{ padding: 0 }}><div className="crm-principal">
      <ProveedorAvisos><div className="fc"><div className="fc-cuerpo">
        <div className="fc-columna">{relleno}</div>
        <LadoFicha ctx={ctx} responsable={lleno ? 'Luis Ejemplo' : null} enlaceCrm={lleno ? 'https://ejemplo.invalid/crm/company/412/' : null} />
      </div></div></ProveedorAvisos>
    </div></div></div>
  </MemoryRouter></QueryClientProvider>,
)
