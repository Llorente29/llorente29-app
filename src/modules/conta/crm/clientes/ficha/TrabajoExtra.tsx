// TE2 · Botón «Trabajo extra» de la ficha (TE3e: también «Ahora, aparte», por enlace, y sus notas): servicio del catálogo (o «Otro trabajo»), base, lo que paga, detalle y forma de cobro.
// En la cuota o en plazos se elige el mes en que entra: sale puesto el primero cuyo cargo aún está por hacer, y se dice el mes y el día.
// La confirmación dice lo que ha pasado (regla 8). Cada intento lleva su clave: un doble clic no apunta dos veces. La lista de abajo muestra los trabajos del cliente con el estado de cada plazo.
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import NotasExtra from '@/modules/conta/crm/clientes/ficha/NotasExtra'
import { sumarHabiles } from '@/modules/conta/gestoria/g05/cuadreCobro'
import '@/modules/conta/crm/clientes/ficha/trabajoExtra.css'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { apuntarTrabajoExtra, quitarTrabajoExtra, useCalendarioCobro, useMediosExtra, useOpcionesExtra, useTrabajosExtra } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { centimosDe } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import {
  agruparTrabajos, claveNueva, mesesDelTrabajo, mesesElegibles, pideVistoBueno, primerMesLibre, repartoPlazos, TEXTO_ESTADO, textoPlazo, totalConIvaCent, type Trabajo,
} from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

const OTRO = '__otro__'
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const TONO = { pendiente: 'ambar', rechazado: 'rojo', quitado: 'gris', pausado: 'ambar', en_curso: 'verde' } as const

export default function TrabajoExtra({ cuenta, partyId, empresa }: { cuenta: string; partyId: string; empresa: string | null }) {
  const qc = useQueryClient()
  const avisar = useAviso()
  const opciones = useOpcionesExtra(cuenta, empresa)
  const medios = useMediosExtra(empresa, partyId)
  const lista = useTrabajosExtra(cuenta, partyId)
  const clave = useRef(claveNueva())
  const [abierto, setAbierto] = useState(false)
  const [servicio, setServicio] = useState('')
  const [concepto, setConcepto] = useState('')
  const [base, setBase] = useState('')
  const [pedido, setPedido] = useState('')
  const [forma, setForma] = useState<'cuota' | 'plazos' | 'aparte'>('cuota')
  const [medioElegido, setMedio] = useState<'domiciliacion' | 'enlace' | null>(null)
  const [recien, setRecien] = useState<string | null>(null)
  const [plazos, setPlazos] = useState(3)
  const [mesElegido, setMes] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const hoy = hoyEnMadrid() // el de ahora, no el de cuando se abrió la ficha: decide en qué mes puede entrar
  const baseCent = centimosDe(base)
  const ivaPct = opciones.data?.ivaPct ?? 21
  const n = forma === 'plazos' ? plazos : 1
  const hay = (x: 'domiciliacion' | 'enlace') => !!medios.data?.disponibles.some((m) => m.medio === x && m.ofrecido)
  const medio = medioElegido ?? (medios.data?.por_defecto === 'enlace' ? 'enlace' : 'domiciliacion')
  const reparto = baseCent != null ? repartoPlazos(baseCent, n) : null
  const calendario = useCalendarioCobro(cuenta, empresa, partyId, hoy.slice(0, 7), abierto)
  const conMes = forma !== 'aparte'
  const meses = calendario.data ? mesesElegibles(hoy, calendario.data, medio) : []
  const primerMes = mesElegido ?? primerMesLibre(meses, n)
  const suyos = mesesDelTrabajo(meses, primerMes ?? '', n)
  const mesVale = !conMes || (suyos.meses.length === n && !suyos.mal)
  const reaprobar = conMes && medio === 'domiciliacion' ? suyos.meses.filter((m) => calendario.data?.aprobados.includes(m.mes)) : []
  const totalIva = baseCent != null ? totalConIvaCent(baseCent, ivaPct) : null
  const visto = totalIva != null && medios.data ? pideVistoBueno(servicio === OTRO ? null : (servicio || null), totalIva, medios.data.umbral_visto_bueno_cent, medios.data.hay_aprobadores) : false
  const puede = !!empresa && servicio !== '' && concepto.trim() !== '' && baseCent != null && mesVale && !ocupado

  const elegir = (id: string) => {
    setServicio(id)
    const s = opciones.data?.servicios.find((x) => x.id === id)
    if (s) { setConcepto(s.nombre); if (s.precioCent != null) setBase(eur2(s.precioCent).replace(/[^\d,]/g, '')) }
    if (id === OTRO) setConcepto('')
  }
  const refrescar = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['ficha-trabajos-extra', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['ficha-cargos-extra', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['ficha-notas-cargo', cuenta, partyId] }),
    qc.invalidateQueries({ queryKey: ['trabajos-extra-por-aprobar'] }),
    qc.invalidateQueries({ queryKey: ['ficha-notas-extra', empresa, partyId] }),
    qc.invalidateQueries({ queryKey: ['ficha-calendario-cobro', cuenta, empresa, partyId] }),
  ])
  const guardar = async () => {
    if (!puede || !empresa || baseCent == null) return
    if (conMes && calendario.data) { // la ficha pudo quedarse abierta de un día para otro
      const x = mesesDelTrabajo(mesesElegibles(hoyEnMadrid(), calendario.data, medio), primerMes ?? '', n)
      if (x.meses.length !== n || x.mal) { setFallo(`No se ha apuntado: en ${mesLargo(x.mal?.mes ?? primerMes ?? hoy.slice(0, 7))} ya no puede entrar${x.mal ? ` (${x.mal.porque})` : ''}. Elige otro mes.`); return }
    }
    setOcupado(true); setFallo(null)
    try {
      const r = await apuntarTrabajoExtra({ empresa, partyId, servicioId: servicio === OTRO ? null : servicio, concepto: concepto.trim(), baseCent, forma, plazos, primerMes, pedidoPor: pedido, medio, clave: clave.current })
      setRecien(r.plazos?.find((p) => p.nota)?.nota ?? null)
      const suMes = r.plazos?.[0]?.mes // el que ha guardado la base: en un intento repetido puede no ser el de la pantalla
      avisar(conMes && r.estado_aprobacion === 'pendiente' && suMes ? `${r.frase} Cuando se apruebe, ${(r.plazos?.length ?? 1) > 1 ? 'empieza' : 'entra'} en ${mesLargo(suMes)}.` : r.frase)
      clave.current = claveNueva()
      setServicio(''); setConcepto(''); setBase(''); setPedido(''); setForma('cuota'); setMedio(null); setMes(null); setAbierto(false)
      await refrescar()
    } catch (e) {
      setFallo(`No se ha apuntado el trabajo: ${(e as Error).message}`)
    } finally { setOcupado(false) }
  }
  const quitar = async (t: Trabajo) => {
    if (!t.trabajoId || !window.confirm(`¿Quitar el trabajo «${t.concepto}» y sus plazos que aún no están en una nota emitida?`)) return
    try { avisar((await quitarTrabajoExtra(t.trabajoId, null)).frase); await refrescar() } catch (e) { avisar(`No se ha podido quitar: ${(e as Error).message}`, { mal: true }) }
  }

  const trabajos = agruparTrabajos(lista.data ?? [])
  const sinMandato = !!medios.data && medio === 'domiciliacion' && !hay('domiciliacion')
  return (
    <section className="fc-trabajo-extra" aria-label="Trabajos extra">
      <div className="fc-serv-cab">
        <button type="button" className="eq-boton eq-boton-chico" aria-expanded={abierto} disabled={!empresa} onClick={() => setAbierto((a) => !a)}
          title={empresa ? undefined : 'Este cliente aún no tiene una empresa de cobro: no hay contra qué cargar.'}>
          <Plus size={13} aria-hidden /> Trabajo extra
        </button>
      </div>
      {abierto && (
        <form className="crm-tarjeta fc-esc" aria-label="Trabajo extra" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          {opciones.isLoading ? <Esqueleto filas={3} etiqueta="Cargando los servicios…" /> : (
            <>
              <label>Servicio{' '}
                <select className="fc-esc-caja" value={servicio} onChange={(e) => elegir(e.target.value)} aria-label="Servicio del trabajo">
                  <option value="">Elige…</option>
                  {(opciones.data?.servicios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.precioCent != null ? ` · ${eur2(s.precioCent)}` : ''}</option>)}
                  <option value={OTRO}>Otro trabajo</option>
                </select>
              </label>
              <input className="fc-esc-caja fc-esc-linea" value={concepto} maxLength={200} onChange={(e) => setConcepto(e.target.value)} aria-label="Detalle del trabajo" placeholder="Detalle (sale en la factura)" />
              <label>Base (€) <input className="fc-esc-caja" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} aria-label="Base del trabajo en euros" placeholder="50,00" /></label>{' '}
              <label>Lo pidió <input className="fc-esc-caja" value={pedido} maxLength={80} onChange={(e) => setPedido(e.target.value)} aria-label="Quién lo pidió" placeholder="Cliente por teléfono…" /></label>
              <fieldset className="fc-esc-forma">
                <legend>Cómo se cobra</legend>
                <label><input type="radio" name="te-forma" checked={forma === 'cuota'} onChange={() => setForma('cuota')} /> Con la cuota</label>{' '}
                <label><input type="radio" name="te-forma" checked={forma === 'plazos'} onChange={() => setForma('plazos')} /> En plazos{' '}
                  <select value={plazos} disabled={forma !== 'plazos'} onChange={(e) => setPlazos(Number(e.target.value))} aria-label="Número de plazos">{[2, 3, 4, 5, 6].map((k) => <option key={k} value={k}>{k}</option>)}</select></label>{' '}
                <label><input type="radio" name="te-forma" checked={forma === 'aparte'} onChange={() => setForma('aparte')} /> Ahora, aparte</label>
              </fieldset>
              {conMes && (calendario.isError ? <p className="eq-error" role="alert">{(calendario.error as Error).message}</p>
                : !calendario.data ? <p className="fc-tenue">Mirando en qué meses se puede cobrar…</p> : (
                  <label>{n > 1 ? 'Primer mes' : 'Mes en que entra'}{' '}
                    <select className="fc-esc-caja" value={primerMes ?? ''} onChange={(e) => setMes(e.target.value)} aria-label="Mes en que entra">
                      {primerMes === null && <option value="">Elige…</option>}
                      {meses.map((m) => <option key={m.mes} value={m.mes} disabled={m.porque !== null}>{mesLargo(m.mes)}{m.porque ? ` · ${m.porque}` : ''}</option>)}
                    </select>
                  </label>
                ))}
              {conMes && calendario.data && !mesVale && (
                <p className="eq-error" role="alert">{suyos.mal ? `En ${mesLargo(suyos.mal.mes)} no puede entrar: ${suyos.mal.porque}. Elige otro mes.` : 'No hay meses libres para cobrarlo así. Elige otro mes o menos plazos.'}</p>
              )}
              {hay('enlace') ? (
                <fieldset className="fc-esc-forma">
                  <legend>Con qué paga</legend>
                  <label><input type="radio" name="te-medio" checked={medio === 'domiciliacion'} disabled={!hay('domiciliacion')} onChange={() => setMedio('domiciliacion')} /> Domiciliación</label>{' '}
                  <label><input type="radio" name="te-medio" checked={medio === 'enlace'} onChange={() => setMedio('enlace')} /> Enlace de pago (tarjeta o Bizum)</label>
                </fieldset>
              ) : <p className="fc-tenue">Medio: domiciliación con su mandato.</p>}
              {sinMandato && <p className="eq-error" role="alert">Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar.</p>}
              {reparto && totalIva != null && mesVale && (
                <p className="fc-tenue" role="status">
                  Paga {eur2(totalIva)} con IVA ({ivaPct} %), antes de la retención de su ficha si la tiene.{' '}
                  {conMes && n > 1 ? `En ${n} plazos de base ${reparto.map(eur2).join(' + ')}: ${suyos.meses.map((m) => (medio === 'enlace' ? mesLargo(m.mes) : `${mesLargo(m.mes)} (cargo el ${diaMes(m.cargoEl)})`)).join(', ')}.${medio === 'enlace' ? ' Cada mes se prepara su nota y el enlace se envía desde aquí.' : ''}`
                    : conMes ? (medio === 'enlace' ? `En ${mesLargo(suyos.meses[0].mes)} se prepara su nota y el enlace se envía desde aquí.` : `Entra en la nota de ${mesLargo(suyos.meses[0].mes)}, que se carga el ${diaMes(suyos.meses[0].cargoEl)}.`)
                    : medio === 'enlace' ? 'Lleva su propia nota y se le manda ahora con el enlace de pago.'
                    : `Lleva su propia nota: se le avisa y se carga a la cuenta de su mandato el ${diaMes(sumarHabiles(hoy, 3))}.`}
                  {visto ? ' Pedirá el visto bueno de un autorizado.' : ''}
                  {reaprobar.length > 0 ? ` El cobro de ${reaprobar.map((m) => mesLargo(m.mes)).join(' y ')} ya está aprobado: al apuntarlo, hay que volver a aprobarlo.` : ''}
                </p>
              )}
              {fallo && <p className="eq-error" role="alert">{fallo}</p>}
              <button type="submit" className="eq-boton" disabled={!puede || sinMandato}>{ocupado ? 'Apuntando…' : 'Apuntar trabajo'}</button>
              {(forma === 'aparte' || medio === 'enlace') && <span className="fc-tenue"> Apuntar no cobra ni manda nada: después se pulsa «{medio === 'enlace' ? 'Enviar el enlace de pago' : 'Cobrar ahora'}».</span>}
            </>
          )}
        </form>
      )}
      {empresa && <NotasExtra empresa={empresa} partyId={partyId} recien={recien} alCambiar={refrescar} />}
      {lista.isError && <p className="eq-error" role="alert">{(lista.error as Error).message}</p>}
      {trabajos.length > 0 && (
        <ul className="fc-serv-detalle" aria-label="Trabajos extra del cliente">
          {trabajos.map((t) => (
            <li key={t.clave}>
              {t.concepto} · {eur2(t.totalCent)}{t.plazos.length > 1 ? ` en ${t.plazos.length} plazos` : ''}{t.pedidoPor ? ` · lo pidió ${t.pedidoPor}` : ''}{' '}
              <Chip tono={TONO[t.estado]}>{TEXTO_ESTADO[t.estado]}</Chip>
              {(t.estado === 'pendiente' || t.estado === 'en_curso' || t.estado === 'pausado') && t.trabajoId && <>{' '}<button type="button" className="eq-boton eq-boton-chico" onClick={() => void quitar(t)}>Quitar</button></>}
              <ul>{t.plazos.map((p) => <li key={p.id}>{t.plazos.length > 1 ? `Plazo ${p.plazo}/${p.plazos} · ` : ''}{mesLargo(p.mes)} · {eur2(p.totalCent)} · {textoPlazo(p)}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
