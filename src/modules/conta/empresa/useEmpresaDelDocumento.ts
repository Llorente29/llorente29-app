// src/modules/conta/empresa/useEmpresaDelDocumento.ts
//
// 30/12 · Un documento abierto por su id (factura, recibida, asiento) puede ser de otra empresa que la activa: la cabecera
// seguía en la anterior. La empresa activa pasa a la del documento.

import { useEffect, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { tabla } from '@/modules/conta/services/bd'

/** Pasa la empresa activa a `companyId` (si es de la cuenta). Devuelve true mientras la activa aún no es la del documento. */
export function useEmpresaDelDocumento(companyId: string | null | undefined): boolean {
  const { activa, empresas, inactivas, elegir } = useEmpresas()
  const conocida = !!companyId && [...empresas, ...(inactivas ?? [])].some((e) => e.id === companyId)
  const cambiar = !!companyId && conocida && activa?.id !== companyId
  useEffect(() => { if (cambiar && companyId) elegir(companyId) }, [cambiar, companyId, elegir])
  return cambiar
}

/** La empresa de un asiento, leída aparte para fijar la activa antes de cargar el resto. */
export function useEmpresaDelAsiento(entryId: string): boolean {
  const { accountId } = useCuentaConta()
  const [de, setDe] = useState<{ id: string; company: string | null } | null>(null)
  useEffect(() => {
    if (!accountId || !entryId) return
    let vivo = true
    void Promise.resolve(tabla('journal_entry').select('company_id').eq('account_id', accountId).eq('id', entryId).maybeSingle())
      .then(({ data }) => { if (vivo) setDe({ id: entryId, company: ((data as { company_id?: string } | null)?.company_id) ?? null }) },
        () => { if (vivo) setDe({ id: entryId, company: null }) })
    return () => { vivo = false }
  }, [accountId, entryId])
  return useEmpresaDelDocumento(de?.id === entryId ? de.company : null)
}
