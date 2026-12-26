// Capturas del alta del cliente ganado: las piezas REALES AltaCliente (con Revisar) y CuotaEnEspera, con datos inventados y sin red.
// ?caso=enviado | esperando | caducado | nif | sinpermiso | apagada · ?tema=claro | oscuro. Lo usa y lo fotografía capturar.mjs.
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
import '@/modules/conta/crm/clientes/ficha/v4/fichaV4.css'
import { ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import AltaCliente from '@/modules/conta/crm/clientes/ficha/alta/AltaCliente'
import CuotaEnEspera from '@/modules/conta/crm/clientes/ficha/alta/CuotaEnEspera'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const ctx = { cuenta: 'c', partyId: 'p1', yo: 'u', nombre: 'Panadería Inventada, S.L.', ahora: new Date('2026-12-26T18:00:00Z'), recargar: async () => undefined } as unknown as ContextoFicha
createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={new URLSearchParams(location.search).get('tema') ?? 'claro'} data-densidad="comodo" style={{ padding: 0 }}><div className="crm-principal">
      <ProveedorAvisos><div className="fc" style={{ maxWidth: 860, margin: '0 auto', padding: 16 }}><AltaCliente ctx={ctx} siempre /><div id="cobros"><CuotaEnEspera ctx={ctx} /></div></div></ProveedorAvisos>
    </div></div></div>
  </MemoryRouter></QueryClientProvider>,
)
