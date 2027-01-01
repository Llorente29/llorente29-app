// src/modules/conta/impuestos/RetencionesFichero.tsx
//
// El 111 y el 115, de revisados a presentados con su fichero oficial: dar por
// bueno un aviso con su motivo, decir cómo se paga y descargar el fichero que
// se sube en la web de Hacienda. Lo prepara conta-hacienda y sale comprobado
// contra el diseño oficial; si no sale, se dice por qué con sus palabras.
// Y «Presentar», que lo manda Sumied con el certificado cuando la conexión con
// Hacienda está abierta para ese modelo; cerrada, el botón dice por qué.

import { useEffect, useState } from 'react'
import { Boton, Campo, Selector } from '@/modules/conta/diseno'
import { diaMesCorto } from '@/modules/conta/lib/formato'
import { aceptarAviso, bajarFicheroOficial, bancosConIban, hacienda, pagoDeDeclaracion, ponerPago } from '@/modules/conta/services/impuestosService'
import type { Resultado } from './calendario'
import { PresentarDirecto } from './PresentarDirecto'
import { avisosSinMirar, domiciliadoEn, formaDePago, type AvisoRetenciones } from './retencionesFichero'

type Hecho = { tono: 'ok' | 'falta'; texto: string }
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Los avisos de «Lo comprobado» sin mirar: cada uno con su «Dar por bueno» y su motivo. */
export function AvisosRetenciones({ avisos, alHacer }: { avisos: AvisoRetenciones[]; alHacer: (h: Hecho) => void }) {
  const faltan = avisosSinMirar(avisos)
  if (faltan.length === 0) return null
  return (
    <ul className="s-impuestos-comprobado" aria-label="Avisos sin mirar" data-prueba="avisos-sin-mirar">
      {faltan.map((c) => <Aviso key={c.id} c={c} alHacer={alHacer} />)}
    </ul>
  )
}

function Aviso({ c, alHacer }: { c: AvisoRetenciones; alHacer: (h: Hecho) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [haciendo, setHaciendo] = useState(false)
  return (
    <li data-marca="!">
      <span className="s-impuestos-marca" aria-hidden="true">!</span>
      <span>
        {c.titulo}
        {!abierto && <> · <Boton variante="enlace" onClick={() => setAbierto(true)}>Dar por bueno</Boton></>}
        {abierto && (
          <form className="s-impuestos-aceptar" onSubmit={async (e) => {
            e.preventDefault()
            if (!motivo.trim()) return
            setHaciendo(true)
            try {
              await aceptarAviso(c.id, motivo.trim())
              alHacer({ tono: 'ok', texto: `Aviso dado por bueno: «${c.titulo}». Queda apuntado con tu nombre y el motivo.` })
            } catch (x) { alHacer({ tono: 'falta', texto: `No se ha dado por bueno: ${msg(x)}` }) } finally { setHaciendo(false) }
          }}>
            <Campo etiqueta="Por qué está bien">{(p) => <input {...p} className="s-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
            <Boton onClick={() => setAbierto(false)}>Cancelar</Boton>
            <Boton type="submit" variante="principal" disabled={haciendo || !motivo.trim()}>Dar por bueno</Boton>
          </form>
        )}
      </span>
    </li>
  )
}

/** «Descargar el fichero oficial» y «Presentar»; si sale a pagar, cómo se paga. */
export function RetencionesFichero({ modelo, declaracion, cuenta, empresa, nombre, ejercicio, periodo, resultado, importe, domiciliacion, presentacion, hoy, avisos, alHacer }: {
  modelo: '111' | '115'; declaracion: string; cuenta: string; empresa: string; nombre: string
  ejercicio: number; periodo: string; resultado: Resultado | null; importe: number | null
  domiciliacion: string | null; presentacion: string | null; hoy: string; avisos: AvisoRetenciones[] | null; alHacer: (h: Hecho) => void
}) {
  const [pago, setPago] = useState<{ domiciliado: boolean; banco: string | null; bancos: { id: string; nombre: string; final: string }[] } | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [elegido, setElegido] = useState('')
  const [vuelta, setVuelta] = useState(0)
  const [haciendo, setHaciendo] = useState(false)
  const aPagar = resultado === 'to_pay'
  useEffect(() => {
    if (!aPagar) return
    let vivo = true
    Promise.all([pagoDeDeclaracion(declaracion, cuenta), bancosConIban(empresa, cuenta)])
      .then(([p, bancos]) => { if (vivo) { setPago({ ...p, bancos }); setFallo(null) } }, (e: unknown) => { if (vivo) setFallo(msg(e)) })
    return () => { vivo = false }
  }, [aPagar, declaracion, cuenta, empresa, vuelta])

  const hacer = async (que: () => Promise<string>, no: string) => {
    setHaciendo(true)
    try { alHacer({ tono: 'ok', texto: await que() }) } catch (e) { alHacer({ tono: 'falta', texto: `${no}: ${msg(e)}` }) } finally { setHaciendo(false); setVuelta((n) => n + 1) }
  }
  const poner = (modo: 'direct_debit' | 'self', banco: string | null) => hacer(async () => (await ponerPago(declaracion, modo, banco)).mensaje, 'No se ha cambiado el pago')
  const bajar = () => hacer(async () => {
    const s = await hacienda(`fichero_${modelo}`, { declaracion })
    if (!s.ok) throw new Error(s.mensaje)
    return `Descargado ${bajarFicheroOficial(s, `fichero.${modelo}`)}: ${s.mensaje}`
  }, 'No se ha descargado')

  const sinMirar = avisosSinMirar(avisos ?? []).length
  const f = pago ? formaDePago(pago, { domiciliacion, presentacion, hoy }, diaMesCorto) : null
  const banco = elegido || pago?.bancos[0]?.id || ''
  return (
    <div className="s-trimestre-listo" data-prueba="fichero-oficial">
      {fallo && <p className="s-impuestos-fallo" role="alert">{fallo}</p>}
      {aPagar && f && (
        <div className="s-impuestos-panel-bloque">
          <span className="s-apoyo">Pago</span>
          <span>{f.texto}</span>
          {f.sePuedeDomiciliar && pago && (
            <span className="s-impuestos-pago">
              <Campo etiqueta="Domiciliar en">{(p) => <Selector {...p} valor={banco} alCambiar={setElegido} opciones={pago.bancos.map((b) => ({ valor: b.id, texto: `${b.nombre} ···· ${b.final}` }))} />}</Campo>
              <Boton disabled={haciendo} onClick={() => void poner('direct_debit', banco)}>Domiciliar</Boton>
            </span>
          )}
          {pago?.domiciliado && <Boton variante="enlace" disabled={haciendo} onClick={() => void poner('self', null)}>Sin domiciliar</Boton>}
        </div>
      )}
      <Boton variante="principal" disabled={haciendo || !avisos || sinMirar > 0} onClick={() => void bajar()}>Descargar el fichero oficial</Boton>
      {sinMirar > 0
        ? <p className="s-impuestos-porque-no" role="note">El fichero sale cuando des por {sinMirar === 1 ? 'bueno el aviso' : `buenos los ${sinMirar} avisos`} de arriba.</p>
        : <p className="s-apoyo">Súbelo en la web de Hacienda: abre la presentación del modelo {modelo} y pulsa «Importar», al pie del formulario. Después trae aquí el justificante.</p>}
      <PresentarDirecto modelo={modelo} declaracion={declaracion} empresa={empresa} nombre={nombre} ejercicio={ejercicio} periodo={periodo} resultado={resultado} importe={importe}
        hoy={hoy} sinMirar={sinMirar} alHacer={alHacer} domiciliado={pago?.domiciliado ?? false}
        pago={!aPagar ? 'No hay que pagar nada.' : pago?.domiciliado ? domiciliadoEn(pago, presentacion, diaMesCorto) : 'Sin domiciliar.'} />
    </div>
  )
}
