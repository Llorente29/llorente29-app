// Capturas de EMB1 (Embudos): la pantalla REAL con una base inventada en memoria. Las hace capturar.mjs.
import { PruebaDocumentos } from './PruebaDocumentos'
import { PruebaEscribir } from './PruebaEscribir'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import EmbudosPage from '@/modules/conta/crm/embudos/EmbudosPage'
import ClientesPage from '@/modules/conta/crm/clientes/ClientesPage'
import CrmPruebaPage from '@/modules/conta/crm/CrmPruebaPage'
import PlantillasPage from '@/modules/conta/crm/plantillas/PlantillasPage'
import IrAlEmbudo from '@/modules/conta/crm/embudos/IrAlEmbudo'
import DocumentosPedidosPage from '@/modules/conta/crm/documentosPedidos/DocumentosPedidosPage'

createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrowserRouter><div className="cx"><Routes>
    <Route path="/conta/crm/cobros" element={<IrAlEmbudo embudo="cobros" />} />
    <Route path="/conta/crm/embudos" element={<EmbudosPage />} />
    <Route path="/conta/crm" element={<CrmPruebaPage />} />
    <Route path="/conta/crm/clientes" element={<ClientesPage />} />
    <Route path="/conta/crm/escribir" element={<PruebaEscribir />} />
    <Route path="/conta/crm/plantillas" element={<PlantillasPage />} />
    <Route path="/conta/crm/documentos" element={<DocumentosPedidosPage />} />
    <Route path="/conta/crm/ficha-documentos" element={<PruebaDocumentos />} />
    <Route path="*" element={<p>otra pantalla</p>} />
  </Routes></div></BrowserRouter></QueryClientProvider>,
)
