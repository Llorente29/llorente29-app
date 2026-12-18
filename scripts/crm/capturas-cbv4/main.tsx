// Capturas de CBV4 (cobranza viva, seguimiento de promesas): el componente REAL CobranzaTarea, con datos inventados (T11) y sin
// red (bd-falsa.ts). ?tema=claro | oscuro. El historial y el formulario de promesa los abre capturar.mjs pulsando.
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/tareas/tareas.css'
import CobranzaTarea from '@/modules/conta/crm/cobranza/CobranzaTarea'
import type { GestionBase, ListaBase } from '@/modules/conta/crm/cobranza/modelo'

const q = new URLSearchParams(location.search)
const tema = q.get('tema') ?? 'claro'
let n = 0
const cuota = (party: string, cent: number, devuelto: string, o: Record<string, unknown> = {}) => ({
  gc_id: `PM${++n}`, recibo_id: null, party_id: party, cliente: '', codigo: null, mes: devuelto.slice(0, 7), estado_gc: 'failed',
  fecha: devuelto, devuelto_el: devuelto, cent, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo: null, ...o,
})
const cli = (id: string, nombre: string, o: Partial<ListaBase['clientes'][number]> = {}) => ({ party_id: id, nombre, aviso: null, suspendido_desde: null, gestion: null, ...o })

const lista: ListaBase = {
  tarea_id: 't1', mes: '2026-12', responsable: 'Ana Prueba', abierta_el: '2026-12-31', hoy: '2027-01-08', cartera: 64,
  empresas: [{ company_id: 'e1', empresa: 'Gestoría Ejemplo', hoy: '2027-01-08', cobros_sin_cuota: [], cuotas: [
    cuota('p1', 48400, '2026-11-10'), cuota('p1', 24200, '2026-12-09'),
    cuota('p2', 36300, '2026-12-09'),
    cuota('p3', 15900, '2026-11-10', { pagado_por: 'banco', pagado_el: '2027-01-05' }), cuota('p3', 9000, '2026-12-09'),
    cuota('p4', 12100, '2026-12-22'),
    cuota('p5', 30000, '2026-09-30', { gc_id: 'deuda:x', estado_gc: 'deuda_anterior', devuelto_el: null, mes: '2026-11' }),
    cuota('p6', 9680, '2026-12-09', { pagado_por: 'banco', pagado_el: '2027-01-05' }),
  ], },],
  clientes: [
    cli('p1', 'Panadería Ejemplo, S.L.', { aviso: { n: 1, de: 3, at: '2026-12-29T09:00:00Z' } }),
    cli('p2', 'Taller Prueba Hermanos, S.C.', { aviso: { n: 1, de: 3, at: '2026-12-12T09:00:00Z' } }),
    cli('p3', 'Floristería Inventada', { aviso: { n: 2, de: 3, at: '2026-12-15T09:00:00Z' } }),
    cli('p4', 'Academia de Muestra, S.L.'),
    cli('p5', 'Bar de Ejemplo Esquina'),
    cli('p6', 'Clínica Prueba Sol, S.L.'),
  ],
}

const promesa = (id: string, party: string, para: string, importe: number | null, at: string): GestionBase => ({
  id, party_id: party, tipo: 'promesa', fecha_promesa: para, importe_prometido_cent: importe, tarea_incumplida_id: null, nota: null, at,
  autor: 'Ana Prueba', archivo: null,
})
const gestiones: GestionBase[] = [
  promesa('g1', 'p1', '2027-01-15', 48400, '2027-01-07T10:00:00Z'),   // pendiente: paga 484,00 € el 15/01
  promesa('g2', 'p2', '2027-01-05', 36300, '2026-12-30T10:00:00Z'),   // incumplida: no ha pagado nada
  promesa('g3', 'p3', '2027-01-05', 24900, '2026-12-30T10:00:00Z'),   // cumplida en parte: prometió 249,00 € y pagó 159,00; faltan 90,00
  promesa('g4', 'p4', '2027-01-12', null, '2027-01-08T08:00:00Z'),    // pendiente, sin importe (lo que debe)
  promesa('g6', 'p6', '2027-01-06', 9680, '2026-12-30T10:00:00Z'),    // cumplida
]

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
qc.setQueryData(['crm', 'cobranza', 'mes', 't1'], { id: 'm1', mes: '2026-12', responsable_id: 'u' })
qc.setQueryData(['crm', 'cobranza', 'lista', 't1'], lista)
qc.setQueryData(['crm', 'cobranza', 'gestiones', 't1'], gestiones)
;(window as unknown as { __lista: unknown; __gestiones: unknown[] }).__lista = lista
;(window as unknown as { __gestiones: unknown[] }).__gestiones = gestiones

createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/']}>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={tema} data-densidad="comodo" style={{ padding: 0, minHeight: '100vh' }}>
      <div className="tar"><div className="tar-panel-datos" style={{ maxWidth: 640 }}>
        <CobranzaTarea tareaId="t1" cuenta="c1" />
      </div></div>
    </div></div>
  </MemoryRouter></QueryClientProvider>,
)
