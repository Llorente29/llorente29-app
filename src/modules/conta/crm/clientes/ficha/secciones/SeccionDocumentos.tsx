// CRM27 · F1 · Sección «Documentos»: la tabla, vacía por ahora. Subir documentos llega con la firma electrónica.
import { FileText } from 'lucide-react'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionDocumentos({ ctx }: { ctx: ContextoFicha }) {
  void ctx
  return (
    <section className="crm-tarjeta fc-panel" aria-label="Documentos">
      <header className="fc-panel-cab"><b>Documentos</b>
        <button className="eq-boton eq-boton-chico fc-der" disabled title="Subir documentos llega en un próximo paso">Subir</button></header>
      <Vacio icono={FileText} titulo="Aún no hay documentos de este cliente">Subir documentos, y la hoja de encargo firmada, llega en un próximo paso.</Vacio>
    </section>
  )
}
