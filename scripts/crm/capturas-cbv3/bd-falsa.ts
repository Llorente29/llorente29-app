// Capturas CBV3 · Las RPC del CRM, inventadas (sin red).
export async function rpc<T>(nombre: string, _args: Record<string, unknown>): Promise<T> {
  if (nombre === 'conta_crm_cobranza_ajuste_leer') return { encendida: true, dias_vence: 10, cambiado_at: null, puede_cambiar: true } as T
  if (nombre === 'conta_crm_cobranza_generar') return { mes: '2027-01', responsables: 5, creadas: 4, ya_estaban: 0, sin_deuda: 1 } as T
  // La lista y las gestiones: las que siembra main.tsx (al recargar tras enviar, se leen otra vez).
  const w = window as unknown as { __lista?: unknown; __gestiones?: unknown[] }
  if (nombre === 'conta_crm_cobranza_lista') return w.__lista as T
  if (nombre === 'conta_crm_cobranza_gestiones') return (w.__gestiones ?? []) as T
  if (nombre === 'conta_crm_cobranza_gestion_guardar') w.__gestiones = [{ id: 'g1', party_id: 'p2', tipo: 'carta', fecha_promesa: null, nota: 'Enviado el aviso 2 de 3 a taller@ejemplo.test por el Gmail de la empresa.', at: '2027-01-08T10:00:00Z', autor: 'Ana Prueba', archivo: null }]
  return { id: 'g1', tipo: 'carta', cliente: 'x' } as T
}
export const tabla = () => { throw new Error('sin red en las capturas') }
export const hayBase = () => {}
export const mensaje = (p: string) => p
