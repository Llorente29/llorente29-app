// src/modules/conta/crm/cobranza/LlamadaGuiada.tsx
//
// RS2 · Llamada guiada de recobro: guion según el motivo de la devolución y cinco botones de resultado que apuntan la gestión.
// Solo apunta marcas del CRM con las gestiones de siempre (llamada, promesa, confirmado). No envía nada al cliente (regla 8: dice qué
// quedó apuntado; si falla, el error se queda dentro con lo escrito).
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, PhoneCall, X } from 'lucide-react'
import { apuntarGestion, leerParaReclamar } from '@/modules/conta/crm/cobranza/api'
import { centDeTexto, diaDeMadrid, euros, textoDeCent, type FilaCobranza } from '@/modules/conta/crm/cobranza/modelo'
import { falta, frasePromesaLlamada, guionDeLlamada, notaDeLlamada, RESULTADOS, type Resultado } from '@/modules/conta/crm/cobranza/llamada'
import { FRASE_DE_CAMINO } from '../../../../../supabase/functions/_shared/cobros/camino.ts'

interface Props { fila: FilaCobranza; tareaId: string; hoy: string; alCerrar: () => void; alHecho: (frase: string, aRecibos?: boolean) => void }

export function DialogoLlamada({ fila, tareaId, hoy, alCerrar, alHecho }: Props) {
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [texto, setTexto] = useState('')
  const [fecha, setFecha] = useState('')
  const [importe, setImporte] = useState(() => textoDeCent(fila.debeCent))
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const hoyMadrid = diaDeMadrid(new Date().toISOString())

  // El motivo y el camino salen de la misma fila de Recibos y cobros que usa «Reclamar». Si no se puede leer, el guion es el general.
  const leerQ = useQuery({
    queryKey: ['crm', 'cobranza', 'llamada', fila.empresaId, fila.partyId],
    queryFn: () => leerParaReclamar(fila.empresaId!, fila.partyId, hoy, fila.dias),
    enabled: !!fila.empresaId, staleTime: 0, gcTime: 0,
  })
  const camino = leerQ.data?.motivo?.camino ?? null
  const motivo = leerQ.data?.motivo?.texto ?? null

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) alCerrar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [alCerrar, ocupado])

  const apuntar = async () => {
    const mal = falta(resultado, texto, fecha, hoyMadrid)
    if (mal) { setError(mal); return }
    if (resultado === 'promesa' && importe.trim() && centDeTexto(importe) === null) { setError('El importe prometido es un número mayor que cero, por ejemplo 120,50.'); return }
    setError(null); setOcupado(true)
    try {
      const base = { tareaId, partyId: fila.partyId }
      if (resultado === 'pagado') {
        await apuntarGestion({ ...base, tipo: 'confirmado', nota: notaDeLlamada('pagado', texto) })
        alHecho(`Llamada a ${fila.nombre}: dice que ya ha pagado. Cobro marcado como confirmado (es una marca: no se ha apuntado ningún cobro).`)
      } else if (resultado === 'promesa') {
        const importeCent = centDeTexto(importe) ?? fila.debeCent
        await apuntarGestion({ ...base, tipo: 'promesa', fecha, importeCent, nota: notaDeLlamada('promesa', texto) })
        alHecho(`Llamada a ${fila.nombre}: ${frasePromesaLlamada(fecha, importeCent)}`, true)
      } else {
        await apuntarGestion({ ...base, tipo: 'llamada', nota: notaDeLlamada(resultado!, texto) })
        alHecho(`Llamada a ${fila.nombre} apuntada: ${RESULTADOS.find((r) => r.id === resultado)!.texto.toLowerCase()}. Sale en el historial y en su ficha.`)
      }
      alCerrar()
    } catch (e) { setError((e as Error).message) } finally { setOcupado(false) }
  }

  return (
    <div className="cbz-velo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) alCerrar() }}>
      <div className="cbz-dialogo" role="dialog" aria-modal="true" aria-label="Llamada guiada" data-testid="cobranza-dialogo-llamada-guiada">
        <header>
          <h4><PhoneCall size={15} aria-hidden /> Llamada guiada</h4>
          <button className="cbz-cerrar" aria-label="Cerrar" onClick={alCerrar} disabled={ocupado}><X size={16} /></button>
        </header>
        <p className="cbz-dialogo-sub">{fila.nombre} · debe {euros(fila.debeCent)} · {fila.cuotas} {fila.cuotas === 1 ? 'cuota' : 'cuotas'}</p>
        {leerQ.isError && <p className="cbz-error" role="alert">No se ha podido leer el motivo de la devolución: el guion es el general. {(leerQ.error as Error).message}</p>}
        {leerQ.isLoading && <p className="cbz-gris"><Loader2 size={13} className="cbz-gira" /> Leyendo el motivo de la devolución…</p>}
        {camino && <p className="cbz-aviso" data-testid="llamada-camino">{FRASE_DE_CAMINO[camino]}</p>}
        {motivo && <p className="cbz-dialogo-texto">Motivo de la devolución: <b>{motivo}</b></p>}
        <blockquote className="cbz-dialogo-texto" data-testid="llamada-guion">«{guionDeLlamada(camino, fila.nombre, fila.debeCent, motivo)}»</blockquote>

        <div className="cbz-campos">
          <div className="cbz-resultados" role="radiogroup" aria-label="Cómo ha terminado la llamada" data-testid="llamada-resultados">
            {RESULTADOS.map((r) => (
              <label key={r.id} className="cbz-resultado">
                <input type="radio" name="resultado" checked={resultado === r.id} onChange={() => setResultado(r.id)} data-testid={`llamada-${r.id}`} />
                {' '}{r.texto} <small>{r.ayuda}</small>
              </label>
            ))}
          </div>
          {resultado === 'promesa' && (
            <>
              <label>Día prometido
                <input type="date" min={hoyMadrid} value={fecha} onChange={(e) => setFecha(e.target.value)} data-testid="llamada-fecha" />
              </label>
              <label>Importe prometido (€)
                <input type="text" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} data-testid="llamada-importe" />
              </label>
            </>
          )}
          {resultado && (
            <label>{resultado === 'duda' ? 'Cuál es su duda o queja' : 'Nota (opcional)'}
              <textarea rows={3} maxLength={1800} value={texto} onChange={(e) => setTexto(e.target.value)} data-testid="llamada-nota" />
            </label>
          )}
        </div>
        {error && <p className="cbz-error" role="alert">{error}</p>}
        <footer>
          <button className="cbz-boton" onClick={alCerrar} disabled={ocupado}>Cancelar</button>
          <button className="cbz-boton cbz-primario" onClick={() => void apuntar()} disabled={ocupado} data-testid="llamada-apuntar">
            {ocupado && <Loader2 size={14} className="cbz-gira" />}Apuntar la llamada
          </button>
        </footer>
      </div>
    </div>
  )
}
