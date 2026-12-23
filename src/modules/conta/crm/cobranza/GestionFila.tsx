// src/modules/conta/crm/cobranza/GestionFila.tsx
//
// CBV2 · Cobranza viva · El menú «⋯» de cada fila y los cuatro formularios de gestión: promesa de pago, llamada o gestión,
// justificante (imagen o PDF) y confirmar cobro. Todo es una MARCA DE GESTIÓN del CRM: «confirmar» no apunta ningún cobro
// ni toca Recibos y cobros (regla 8: cada botón confirma o falla en pantalla, con contenido).
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ExternalLink, FileUp, Loader2, Mail, MoreHorizontal, PhoneCall, X } from 'lucide-react'
import { rutaClienteGestoria } from '@/config/navegacion'
import { leerCaminoMotivo } from '@/modules/conta/services/cobrosService'
import { apuntarGestion, subirJustificante } from '@/modules/conta/crm/cobranza/api'
import { centDeTexto, diaDeMadrid, euros, textoDeCent, type FilaCobranza } from '@/modules/conta/crm/cobranza/modelo'
import { frasePromesa } from '@/modules/conta/crm/cobranza/reclamar'

export type Accion = 'promesa' | 'llamada' | 'justificante' | 'confirmar'
/** CBV3 · «Reclamar» abre su propio diálogo (ReclamarFila): manda el aviso con el sistema de Recibos y cobros. */
export type AccionMenu = Accion | 'reclamar' | 'llamada_guiada'

const MAX_BYTES = 10 * 1024 * 1024
const TIPOS_ARCHIVO = 'image/*,application/pdf'

/** Quien lleva la tarea pulsa «⋯»: las cuatro gestiones y el enlace a la ficha de cobros del cliente. */
export function MenuGestion({ fila, alElegir }: { fila: FilaCobranza; alElegir: (a: AccionMenu) => void }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  // RS2 · La llamada guiada va con el interruptor «Según el motivo de la devolución» (RS1, apagado de serie, lo enciende un administrador por empresa).
  const caminoQ = useQuery({ queryKey: ['crm', 'cobranza', 'camino-motivo', fila.empresaId], queryFn: () => leerCaminoMotivo(fila.empresaId!), enabled: !!fila.empresaId, staleTime: 60_000 })
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])
  const elegir = (a: AccionMenu) => { setAbierto(false); alElegir(a) }
  return (
    <div className="cbz-menu" ref={caja}>
      <button className="cbz-mas" aria-label={`Gestiones de ${fila.nombre}`} aria-haspopup="menu" aria-expanded={abierto}
        data-testid="cobranza-menu" onClick={() => setAbierto((v) => !v)}>
        <MoreHorizontal size={16} />
      </button>
      {abierto && (
        <div className="cbz-opciones" role="menu">
          <button role="menuitem" onClick={() => elegir('reclamar')} data-testid="cobranza-menu-reclamar"><Mail size={14} />Reclamar (aviso de impagado)</button>
          {caminoQ.data === true && (
            <button role="menuitem" onClick={() => elegir('llamada_guiada')} data-testid="cobranza-menu-llamada-guiada"><PhoneCall size={14} />Llamada guiada (con guion)</button>
          )}
          <button role="menuitem" onClick={() => elegir('promesa')}><CalendarClock size={14} />Promesa de pago</button>
          <button role="menuitem" onClick={() => elegir('llamada')}><PhoneCall size={14} />Registrar llamada o gestión</button>
          <button role="menuitem" onClick={() => elegir('justificante')}><FileUp size={14} />Subir justificante</button>
          <button role="menuitem" onClick={() => elegir('confirmar')}><CheckCircle2 size={14} />Confirmar cobro</button>
          <hr />
          {/* Recibos y cobros no abre un cliente por la URL: se abre la ficha del cliente, que es adonde esa pantalla lleva con Intro. */}
          <Link role="menuitem" className="cbz-enlace-menu" to={rutaClienteGestoria(fila.partyId, fila.empresaId)} onClick={() => setAbierto(false)}>
            <ExternalLink size={14} />Abrir en Recibos y cobros
          </Link>
        </div>
      )}
    </div>
  )
}

interface DialogoProps {
  accion: Accion
  fila: FilaCobranza
  cuenta: string
  tareaId: string
  alCerrar: () => void
  /** Se apuntó: la frase que confirma qué quedó apuntado (regla 8). Con `aRecibos`, lleva el enlace a Recibos y cobros. */
  alHecho: (frase: string, aRecibos?: boolean) => void
}

/** El formulario de una gestión. Si falla, el error se queda dentro con lo escrito; si sale, dice qué quedó apuntado. */
export function DialogoGestion({ accion, fila, cuenta, tareaId, alCerrar, alHecho }: DialogoProps) {
  const [fecha, setFecha] = useState('')
  // CBV4 · Lo prometido, de serie lo que debe (se puede bajar si negocia pagar en parte).
  const [importe, setImporte] = useState(() => textoDeCent(fila.debeCent))
  const [nota, setNota] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const hoy = diaDeMadrid(new Date().toISOString())

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) alCerrar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [alCerrar, ocupado])

  const titulo = {
    promesa: 'Promesa de pago', llamada: 'Registrar llamada o gestión', justificante: 'Subir justificante', confirmar: 'Confirmar cobro',
  }[accion]

  const motivoNoValido = (): string | null => {
    if (accion === 'promesa' && !fecha) return 'Elige el día en que ha prometido pagar.'
    if (accion === 'promesa' && fecha < hoy) return 'La promesa lleva una fecha de hoy en adelante.'
    if (accion === 'promesa' && importe.trim() && centDeTexto(importe) === null) return 'El importe prometido es un número mayor que cero, por ejemplo 120,50.'
    if (accion === 'llamada' && !nota.trim()) return 'Cuenta en una línea qué se habló.'
    if (accion === 'justificante' && !archivo) return 'Elige la imagen o el PDF del justificante.'
    if (accion === 'justificante' && archivo && archivo.size > MAX_BYTES) return 'El archivo pesa más de 10 MB.'
    if (accion === 'justificante' && archivo && !/^(image\/|application\/pdf)/.test(archivo.type)) return 'Solo imágenes o PDF.'
    return null
  }

  const guardar = async () => {
    const mal = motivoNoValido()
    if (mal) { setError(mal); return }
    setError(null)
    setOcupado(true)
    try {
      const base = { tareaId, partyId: fila.partyId, nota: nota.trim() || undefined }
      if (accion === 'promesa') {
        const importeCent = centDeTexto(importe) ?? fila.debeCent
        await apuntarGestion({ ...base, tipo: 'promesa', fecha, importeCent })
        alHecho(frasePromesa(fecha, importeCent), true)
      } else if (accion === 'llamada') {
        await apuntarGestion({ ...base, tipo: 'llamada' })
        alHecho(`Llamada apuntada en la tarea y en la ficha de ${fila.nombre} (sale en su Actividad).`)
      } else if (accion === 'justificante') {
        await subirJustificante(cuenta, { tareaId, partyId: fila.partyId, archivo: archivo!, nota: base.nota })
        alHecho(`Justificante de ${fila.nombre} subido («${archivo!.name}»): queda pendiente de banco hasta que entre el cobro.`)
      } else {
        await apuntarGestion({ ...base, tipo: 'confirmado' })
        alHecho(`Cobro de ${fila.nombre} marcado como confirmado. Es una marca de gestión: no se ha apuntado ningún cobro.`)
      }
      alCerrar()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="cbz-velo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) alCerrar() }}>
      <div className="cbz-dialogo" role="dialog" aria-modal="true" aria-label={titulo} data-testid={`cobranza-dialogo-${accion}`}>
        <header>
          <h4>{titulo}</h4>
          <button className="cbz-cerrar" aria-label="Cerrar" onClick={alCerrar} disabled={ocupado}><X size={16} /></button>
        </header>
        <p className="cbz-dialogo-sub">{fila.nombre} · debe {euros(fila.debeCent)}</p>

        {accion === 'confirmar' ? (
          <p className="cbz-dialogo-texto">
            ¿Confirmas que <b>{fila.nombre}</b> ha pagado los <b>{euros(fila.debeCent)}</b>? Es solo una marca de gestión en el CRM:
            <b> no apunta ningún cobro ni toca Recibos y cobros</b>. La fila se tacha sola cuando el cobro entra en el banco.
          </p>
        ) : (
          <div className="cbz-campos">
            {accion === 'promesa' && (
              <label>Día prometido
                <input type="date" min={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} data-testid="cobranza-fecha" />
              </label>
            )}
            {accion === 'promesa' && (
              <label>Importe prometido (€)
                <input type="text" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} data-testid="cobranza-importe"
                  aria-describedby="cbz-importe-ayuda" />
                <small id="cbz-importe-ayuda">De serie, lo que debe ({euros(fila.debeCent)}). Bájalo si ha negociado pagar solo una parte.</small>
              </label>
            )}
            {accion === 'justificante' && (
              <label>Imagen o PDF del justificante
                <input type="file" accept={TIPOS_ARCHIVO} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} data-testid="cobranza-archivo" />
              </label>
            )}
            <label>{accion === 'llamada' ? 'Qué se habló' : 'Nota (opcional)'}
              <textarea rows={3} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)}
                placeholder={accion === 'llamada' ? 'Contesta su gerente; paga el viernes' : 'Algo que convenga recordar'} data-testid="cobranza-nota" />
            </label>
          </div>
        )}

        {error && <p className="cbz-error" role="alert">{error}</p>}
        <footer>
          <button className="cbz-boton" onClick={alCerrar} disabled={ocupado}>Cancelar</button>
          <button className="cbz-boton cbz-primario" onClick={() => void guardar()} disabled={ocupado} data-testid="cobranza-guardar">
            {ocupado && <Loader2 size={14} className="cbz-gira" />}
            {accion === 'confirmar' ? 'Sí, confirmar' : accion === 'justificante' ? 'Subir' : 'Apuntar'}
          </button>
        </footer>
      </div>
    </div>
  )
}
