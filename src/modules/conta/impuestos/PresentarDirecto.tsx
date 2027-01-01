// src/modules/conta/impuestos/PresentarDirecto.tsx
//
// «Presentar el 111» (y el 115, el 130, el 131 y el 390): lo manda Sumied, con la confirmación de la persona y un permiso de un solo uso
// para el certificado. Un solo botón para todos: cambia el modelo y lo que le falta a cada uno. Con la conexión cerrada, dice por qué.

import { useEffect, useState } from 'react'
import { Boton } from '@/modules/conta/diseno'
import { confirmarCertificado, hacienda, leerCertificados, leerPuerta } from '@/modules/conta/services/impuestosService'
import type { Resultado } from './calendario'
import type { CertificadosVer } from './certificados'
import { ConfirmarEnvio } from './ConfirmarEnvio'
import type { Puerta } from './declaracion'
import { certificadoParaPresentar, porQueNoEnvia } from './envio'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PresentarDirecto({ modelo, declaracion, empresa, nombre, ejercicio, periodo, resultado, importe, textoImporte, hoy, sinMirar = 0, domiciliado, falta = null, pago, alHacer }: {
  modelo: string
  /** La declaración, o cómo dejarla lista al confirmar (el 130 y el 131 se revisan en su pantalla y la crean entonces). */
  declaracion: string | (() => Promise<string>)
  empresa: string; nombre: string; ejercicio: number; periodo: string; resultado: Resultado | null; importe: number | null
  /** El importe ya escrito, si `resultado` no lo cuenta entero. */
  textoImporte?: string
  hoy: string; sinMirar?: number; domiciliado: boolean | null
  /** Lo que le falta a este modelo para poder mandarlo. */
  falta?: string | null
  pago: string; alHacer: (h: { tono: 'ok' | 'falta'; texto: string }) => void
}) {
  const [puerta, setPuerta] = useState<Puerta | null>(null)
  const [certificados, setCertificados] = useState<CertificadosVer | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { let vivo = true; void leerPuerta().then((p) => { if (vivo) setPuerta(p) }); return () => { vivo = false } }, [])
  // El certificado solo se mira si la conexión está abierta: cerrada, no cambia nada.
  const abierta = puerta?.abierta === true
  useEffect(() => {
    if (!abierta) return
    let vivo = true
    leerCertificados(empresa).then((c) => { if (vivo) setCertificados(c) }, (e: unknown) => { if (vivo) setFallo(`No se ha podido mirar el certificado: ${msg(e)}`) })
    return () => { vivo = false }
  }, [abierta, empresa])

  const certificado = certificadoParaPresentar(certificados, hoy)
  const no = porQueNoEnvia({ modelo, puerta, aPagar: resultado === 'to_pay' && domiciliado !== null, domiciliado, certificado, sinMirar, falta })
  const enviar = async () => {
    if (typeof certificado === 'string') return
    setEnviando(true)
    try {
      const id = typeof declaracion === 'string' ? declaracion : await declaracion()
      const token = await confirmarCertificado(certificado.id, 'file', id, empresa)
      const s = await hacienda('presentar', { declaracion: id, confirmacion: token })
      alHacer({ tono: s.ok ? 'ok' : 'falta', texto: s.mensaje })
    } catch (e) { alHacer({ tono: 'falta', texto: `No se ha presentado: ${msg(e)}` }) } finally { setEnviando(false); setConfirmar(false) }
  }
  return (
    <>
      <Boton disabled={no !== null || enviando} onClick={() => setConfirmar(true)}>{puerta?.entorno === 'pruebas' ? `Mandar una prueba del ${modelo}` : `Presentar el ${modelo}`}</Boton>
      <p className={no ? 's-impuestos-porque-no' : 's-apoyo'} role="note" data-prueba="por-que-no-envia">{fallo ?? no ?? (puerta?.mensaje || 'Sumied lo manda a Hacienda con el certificado y guarda el justificante.')}</p>
      {confirmar && typeof certificado !== 'string' && (
        <ConfirmarEnvio envio={{ empresa: nombre, modelo, ejercicio, periodo, resultado, importe, textoImporte, pago, certificado: certificado.nombre }} puerta={puerta} enviando={enviando}
          alCerrar={() => setConfirmar(false)} alConfirmar={() => void enviar()} />
      )}
    </>
  )
}
