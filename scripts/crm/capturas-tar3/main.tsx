// Capturas de TAR3 (Tareas): la pantalla REAL con una base inventada en memoria. Las hace capturar.mjs.
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@/index.css'
import '@/modules/conta/diseno/tokens.css'
import TareasPage from '@/modules/conta/crm/tareas/TareasPage'

createRoot(document.getElementById('raiz')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrowserRouter><div className="cx"><TareasPage /></div></BrowserRouter></QueryClientProvider>,
)
