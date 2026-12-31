// src/modules/conta/notificaciones/servicio/ServicioPage.tsx
//
// NOT5 · Servicio (/conta/despacho/servicio): lo que se le enseña al cliente. El informe del año de quien ya lo es y, con ?ver=radiografia, la hoja
// para la primera reunión con quien todavía no. Todo se baja; nada se manda.
import { useSearchParams } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { BarraModulo } from '../modulo/BarraModulo'
import { Informe } from './Informe'
import { Radiografia } from './Radiografia'

export default function ServicioPage() {
  const { accountId: cuenta } = useCuentaConta()
  const [params, setParams] = useSearchParams()
  if (!cuenta) return <p className="s-lista-vacia">Cargando la cuenta…</p>
  const radio = params.get('ver') === 'radiografia', de = params.get('de') ?? ''
  const elegir = (id: string) => setParams((p) => { const x = new URLSearchParams(p); if (id) x.set('de', id); else x.delete('de'); return x }, { replace: true })
  return (
    <div className="nts-pagina">
      <BarraModulo />
      <EncabezadoPagina titulo={radio ? 'Radiografía de un cliente' : 'Informe del cliente'}
        frase={radio ? 'Enséñale cómo está antes de que firme. Sale del simulacro de inspección y no se manda a nadie.' : 'Lo que habéis hecho por él en el año, en una hoja. La revisas, la bajas y se la das tú.'} />
      {radio ? <Radiografia key={cuenta} cuenta={cuenta} de={de} elegir={elegir} /> : <Informe key={cuenta} cuenta={cuenta} de={de} elegir={elegir} />}
    </div>
  )
}
