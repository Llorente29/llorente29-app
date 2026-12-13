// src/modules/conta/ventas/LogoForma.tsx
//
// FP2 · El logo de cada forma de pago en Ajustes › Formas de pago y TPV: una baldosa con su dibujo, como las
// páginas de pagos de Stripe, Holded o Attio. Bizum lleva su marca (como en «Cómo te pagan»); las demás, el
// dibujo del juego de iconos de la aplicación (lucide) sobre el color de su familia. Es decorativo: el nombre
// va siempre al lado.

import { ArrowLeftRight, Banknote, CalendarClock, CreditCard, Landmark, Smartphone, Wallet, WalletCards } from 'lucide-react'
import type { FormaPagoId } from '@/modules/conta/lib/formasPago'

const DIBUJO = {
  domiciliacion: Landmark,
  transferencia: ArrowLeftRight,
  tarjeta: CreditCard,
  apple_google: WalletCards,
  bizum_numero: Smartphone,
  efectivo: Banknote,
  paypal: Wallet,
  plazos: CalendarClock,
} as const

export function LogoForma({ forma, pequeno = false }: { forma: FormaPagoId; pequeno?: boolean }) {
  if (forma === 'bizum') {
    return (
      <span className="fp-logo" data-forma="bizum" data-pequeno={pequeno || undefined} aria-hidden="true">
        <svg viewBox="0 0 40 28" width="100%" height="100%" focusable="false">
          <text x="20" y="18.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="11" fontWeight="700" fill="currentColor">bizum</text>
        </svg>
      </span>
    )
  }
  const Dibujo = DIBUJO[forma]
  return (
    <span className="fp-logo" data-forma={forma} data-pequeno={pequeno || undefined} aria-hidden="true">
      <Dibujo size={pequeno ? 16 : 22} strokeWidth={1.75} focusable="false" />
    </span>
  )
}
