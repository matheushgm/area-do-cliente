import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { useOutletContext } from 'react-router-dom'
import Modal from '../components/UI/Modal'
import Toast from '../components/UI/Toast'
import { useToast } from '../hooks/useToast'
import { fmtCurrency, corToken } from '../lib/utils'
import { useI18n, t as tSolto } from '../i18n'
import {
  GitFork, Zap, Menu, Plus, Trash2, Copy,
  AlertCircle, ChevronDown, ChevronUp,
  BarChart3, TrendingUp, DollarSign, Users,
  ArrowRight, Settings, X, Check, ChevronLeft, Pencil, Layers,
  ZoomIn, ZoomOut, Maximize2,
} from 'lucide-react'

// ─── Constants ────────────────────────────────────────────────────────────────
const NODE_W        = 200
const NODE_H        = 168
const PORT_R        = 7
const LS_KEY        = 'rl_funil_canvas'
const MAX_SCENARIOS = 3
const CANVAS_W      = 3000
const CANVAS_H      = 2000

const NODE_TYPES = [
  // ── Traffic sources ──────────────────────────────────────────────────────────
  { type: 'meta',        label: 'funil.nos.meta',             accent: 'border-rl-blue/30 bg-rl-blue/10',        text: 'text-rl-blue'     },
  { type: 'google',      label: 'funil.nos.google',            accent: 'border-rl-red/30 bg-rl-red/10',          text: 'text-rl-red'      },
  { type: 'remarketing', label: 'funil.nos.remarketing',      accent: 'border-rl-cyan/30 bg-rl-cyan/10',          text: 'text-rl-cyan'      },
  // ── Pages ────────────────────────────────────────────────────────────────────
  { type: 'optinpage',   label: 'funil.nos.optinpage',    accent: 'border-rl-purple/30 bg-rl-purple/10',    text: 'text-rl-purple'   },
  { type: 'thankyou',    label: 'funil.nos.thankyou',              accent: 'border-rl-green/30 bg-rl-green/10',      text: 'text-rl-green'    },
  { type: 'salespage',   label: 'funil.nos.salespage',      accent: 'border-rl-gold/30 bg-rl-gold/10',    text: 'text-rl-gold'   },
  { type: 'apppage',     label: 'funil.nos.apppage',     accent: 'border-rl-gold/30 bg-rl-gold/10',      text: 'text-rl-gold'    },
  { type: 'custompage',  label: 'funil.nos.custompage',  accent: 'border-rl-purple/30 bg-rl-purple/10',  text: 'text-rl-purple'  },
  // ── Sales & checkout ─────────────────────────────────────────────────────────
  { type: 'orderform',   label: 'funil.nos.orderform',   accent: 'border-rl-green/30 bg-rl-green/10',  text: 'text-rl-green'  },
  // ── Communication ────────────────────────────────────────────────────────────
  { type: 'email',       label: 'funil.nos.email',                accent: 'border-rl-cyan/30 bg-rl-cyan/10',        text: 'text-rl-cyan'     },
  { type: 'whatsapp',    label: 'funil.nos.whatsapp',              accent: 'border-rl-green bg-rl-green/10',      text: 'text-rl-green'    },
  { type: 'call',        label: 'funil.nos.call',               accent: 'border-rl-green/30 bg-rl-green/10',        text: 'text-rl-green'     },
  { type: 'webinar',     label: 'funil.nos.webinar',               accent: 'border-rl-purple/30 bg-rl-purple/10',    text: 'text-rl-purple'   },
  { type: 'meeting',     label: 'funil.nos.meeting',      accent: 'border-rl-purple/30 bg-rl-purple/10',    text: 'text-rl-purple'   },
  // ── Utilities ────────────────────────────────────────────────────────────────
  { type: 'wait',        label: 'funil.nos.wait',              accent: 'border-rl-border bg-rl-surface',        text: 'text-rl-muted'     },
  { type: 'upsell',      label: 'funil.nos.upsell',                accent: 'border-rl-gold/30 bg-rl-gold/10',    text: 'text-rl-gold'   },
  { type: 'downsell',    label: 'funil.nos.downsell',              accent: 'border-rl-green/30 bg-rl-green/10',        text: 'text-rl-green'     },
  { type: 'textlabel',   label: 'funil.nos.textlabel',   accent: 'border-rl-border bg-rl-surface',      text: 'text-rl-muted'    },
]

// Traffic source types (no input port, appear at the top of the funnel)
const TRAFFIC_TYPES = ['meta', 'google']

const DEFAULT_CONV = {
  // Traffic
  meta: 100, google: 100, remarketing: 25,
  // Pages
  optinpage: 30, thankyou: 100, salespage: 5, apppage: 10, custompage: 50,
  // Sales
  orderform: 80,
  // Communication
  email: 100, whatsapp: 60, call: 40, webinar: 30, meeting: 50,
  // Utilities
  wait: 100, upsell: 20, downsell: 30, textlabel: 100,
}

const NO_INPUT_TYPES  = TRAFFIC_TYPES
// Nodes where a purchase/sale conversion occurs (used to identify final_sales)
const SALE_TYPES      = ['orderform', 'salespage']
const OPTIN_TYPES     = ['optinpage']

function getNodeDef(type) {
  return NODE_TYPES.find(n => n.type === type) || NODE_TYPES[0]
}

// ─── NodeIcon — wireframe SVG icons (Geru-style) ──────────────────────────────
function NodeIcon({ type, size = 36 }) {
  const { t } = useI18n()
  const W = 40, H = 52   // page-type viewBox

  // ── Browser frame shared elements ──
  const frame = (
    <>
      <rect x="0.75" y="0.75" width="38.5" height="50.5" rx="3.5"
        fill={corToken('card')} stroke={corToken('muted')} strokeWidth="1.5"/>
      <rect x="0.75" y="0.75" width="38.5" height="8.5" rx="3.5" fill={corToken('border')}/>
      <rect x="0.75" y="5" width="38.5" height="4.5" fill={corToken('border')}/>
      <line x1="0.75" y1="9.25" x2="39.25" y2="9.25" stroke={corToken('border')} strokeWidth="0.75"/>
      <circle cx="6"    cy="5" r="1.3" fill={corToken('muted')}/>
      <circle cx="10.5" cy="5" r="1.3" fill={corToken('muted')}/>
      <circle cx="15"   cy="5" r="1.3" fill={corToken('muted')}/>
    </>
  )

  // ── Meta Ads ──
  if (type === 'meta') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('blue', 0.4)} strokeWidth="1.5"/>
      {/* Simplified Meta "M" / infinity-like mark */}
      <path d="M8 25 C8 25 8 14 14 14 C18 14 19 20 20 22 C21 20 22 14 26 14 C32 14 32 25 32 25"
        fill="none" stroke={corToken('blue')} strokeWidth="2.5" strokeLinecap="round"/>
      <ellipse cx="14" cy="20.5" rx="3.5" ry="5.5" fill="none" stroke={corToken('blue')} strokeWidth="2" opacity="0.4"/>
      <ellipse cx="26" cy="20.5" rx="3.5" ry="5.5" fill="none" stroke={corToken('blue')} strokeWidth="2" opacity="0.4"/>
    </svg>
  )

  // ── Google Ads ──
  if (type === 'google') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('red', 0.4)} strokeWidth="1.5"/>
      {/* Magnifying glass */}
      <circle cx="17" cy="17" r="8.5" fill="none" stroke={corToken('red')} strokeWidth="2.5"/>
      <line x1="23.5" y1="23.5" x2="31" y2="31" stroke={corToken('red')} strokeWidth="2.5" strokeLinecap="round"/>
      {/* "G" hint inside circle */}
      <path d="M20 17 L17.5 17 A4.5 4.5 0 1 1 20.5 20" fill="none" stroke={corToken('red')} strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  )

  // ── Wait ──
  if (type === 'wait') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <circle cx="20" cy="20" r="18.25" fill={corToken('border')} stroke={corToken('muted')} strokeWidth="1.5"/>
      <text x="20" y="19" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="sans-serif" fill={corToken('subtle')}>X</text>
      <text x="20" y="29" textAnchor="middle" fontSize="7.5" fontWeight="600" fontFamily="sans-serif" fill={corToken('muted')}>{t('funil.iconeDias')}</text>
    </svg>
  )

  // ── Email ──
  if (type === 'email') return (
    <svg viewBox="0 0 40 30" width={size} height={size * 30 / 40}>
      <rect x="0.75" y="0.75" width="38.5" height="28.5" rx="3" fill={corToken('card')} stroke={corToken('muted')} strokeWidth="1.5"/>
      <path d="M1.5 3.5 L20 16 L38.5 3.5" fill="none" stroke={corToken('muted')} strokeWidth="1.5" strokeLinejoin="round"/>
      <line x1="1.5" y1="28.5" x2="11" y2="17"  stroke={corToken('muted')} strokeWidth="1"/>
      <line x1="38.5" y1="28.5" x2="29" y2="17" stroke={corToken('muted')} strokeWidth="1"/>
    </svg>
  )

  // ── Opt-in Page ──
  if (type === 'optinpage') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="5"  y="12.5" width="22" height="2" rx="1" fill={corToken('muted')}/>
      <rect x="5"  y="16.5" width="15" height="1.5" rx="0.75" fill={corToken('border')}/>
      <rect x="5"  y="21"   width="30" height="4"   rx="1.5" fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      <rect x="5"  y="27"   width="30" height="4"   rx="1.5" fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      <rect x="5"  y="33.5" width="30" height="5.5" rx="2"   fill={corToken('muted')}/>
      <rect x="8"  y="41"   width="24" height="1.5" rx="0.75" fill={corToken('border')}/>
      <rect x="12" y="44"   width="16" height="1.5" rx="0.75" fill={corToken('border')}/>
    </svg>
  )

  // ── Thank You ──
  if (type === 'thankyou') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="8"  y="12.5" width="24" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="12" y="16.5" width="16" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <circle cx="20" cy="32" r="10.5" fill="none" stroke={corToken('muted')} strokeWidth="1.5"/>
      <path d="M14.5 32 L18.5 36 L25.5 27" fill="none" stroke={corToken('muted')} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="8"  y="45"  width="24" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <rect x="12" y="48"  width="16" height="1.5"  rx="0.75" fill={corToken('border')}/>
    </svg>
  )

  // ── Sales Page ──
  if (type === 'salespage') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="4"  y="11.5" width="32" height="17" rx="2" fill={corToken('surface')} stroke={corToken('border')} strokeWidth="1"/>
      <polygon points="17,17 17,24 25,20.5" fill={corToken('muted')}/>
      <rect x="5"  y="31"   width="30" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="5"  y="35"   width="24" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <rect x="5"  y="38.5" width="18" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <rect x="5"  y="43"   width="30" height="5.5"  rx="2"    fill={corToken('muted')}/>
    </svg>
  )

  // ── Order Form ──
  if (type === 'orderform') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="5"  y="12"  width="20" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="5"  y="16"  width="30" height="3.5"  rx="1.5"  fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      <rect x="5"  y="21.5" width="30" height="3.5" rx="1.5"  fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      {/* Card 1 (Visa-style) */}
      <rect x="5"  y="27.5" width="13.5" height="8.5" rx="1.5" fill={corToken('surface')} stroke={corToken('border')} strokeWidth="1"/>
      <rect x="5"  y="29.5" width="13.5" height="2.5" fill={corToken('border')}/>
      <rect x="6.5" y="33.5" width="6" height="1"  rx="0.5" fill={corToken('muted')}/>
      {/* Card 2 (MC-style circles) */}
      <rect x="21" y="27.5" width="14" height="8.5" rx="1.5" fill={corToken('surface')} stroke={corToken('border')} strokeWidth="1"/>
      <circle cx="26" cy="31.75" r="3.2" fill="none" stroke={corToken('border')} strokeWidth="1.2"/>
      <circle cx="30" cy="31.75" r="3.2" fill="none" stroke={corToken('border')} strokeWidth="1.2"/>
      <rect x="5"  y="38.5" width="30" height="5.5" rx="2" fill={corToken('muted')}/>
      <rect x="5"  y="46"   width="30" height="1.5" rx="0.75" fill={corToken('border')}/>
    </svg>
  )

  // ── Upsell ──
  if (type === 'upsell') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="5"  y="12.5" width="25" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="5"  y="16.5" width="30" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <rect x="5"  y="20"   width="20" height="1.5"  rx="0.75" fill={corToken('border')}/>
      {/* Up arrow */}
      <polygon points="20,24 13.5,31 17,31 17,37 23,37 23,31 26.5,31" fill={corToken('muted')}/>
      <rect x="5"  y="42"   width="30" height="5.5"  rx="2"    fill={corToken('muted')}/>
    </svg>
  )

  // ── Downsell ──
  if (type === 'downsell') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="5"  y="12.5" width="25" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="5"  y="16.5" width="30" height="1.5"  rx="0.75" fill={corToken('border')}/>
      <rect x="5"  y="20"   width="20" height="1.5"  rx="0.75" fill={corToken('border')}/>
      {/* Down arrow */}
      <polygon points="20,37 13.5,30 17,30 17,24 23,24 23,30 26.5,30" fill={corToken('muted')}/>
      <rect x="5"  y="42"   width="30" height="5.5"  rx="2"    fill={corToken('muted')}/>
    </svg>
  )

  // ── Remarketing Meta ──
  if (type === 'remarketing') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('cyan', 0.4)} strokeWidth="1.5"/>
      {/* Circular refresh arc */}
      <path d="M28 10 A12 12 0 1 1 8.5 22" fill="none" stroke={corToken('cyan')} strokeWidth="2.2" strokeLinecap="round"/>
      {/* Arrowhead at arc start (top-right area) */}
      <polygon points="28,7 24,12 32,12" fill={corToken('cyan')}/>
      {/* Meta M-like mark */}
      <path d="M14 25 C14 25 14 20 16.5 20 C18 20 18.8 22 19.8 23.5 C20.8 22 21.5 20 23 20 C25.5 20 25.5 25 25.5 25"
        fill="none" stroke={corToken('cyan')} strokeWidth="1.8" strokeLinecap="round"/>
      <ellipse cx="16.5" cy="22.5" rx="2" ry="3" fill="none" stroke={corToken('cyan')} strokeWidth="1.2" opacity="0.4"/>
      <ellipse cx="23"   cy="22.5" rx="2" ry="3" fill="none" stroke={corToken('cyan')} strokeWidth="1.2" opacity="0.4"/>
    </svg>
  )

  // ── Webinar ──
  if (type === 'webinar') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('purple', 0.4)} strokeWidth="1.5"/>
      {/* Monitor */}
      <rect x="4" y="8" width="25" height="17" rx="2" fill="none" stroke={corToken('purple')} strokeWidth="1.8"/>
      {/* Play button */}
      <polygon points="12,13 12,21 21,17" fill="none" stroke={corToken('purple')} strokeWidth="1.5" strokeLinejoin="round"/>
      {/* Camera (right side) */}
      <rect x="30" y="12.5" width="6" height="8" rx="1.5" fill="none" stroke={corToken('purple')} strokeWidth="1.5"/>
      <polygon points="30,14 27,16.5 30,19" fill={corToken('purple')}/>
      {/* Monitor stand */}
      <line x1="16.5" y1="25" x2="16.5" y2="29" stroke={corToken('purple')} strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="11"   y1="29" x2="22"   y2="29" stroke={corToken('purple')} strokeWidth="1.5" strokeLinecap="round"/>
      {/* Audience dots */}
      <circle cx="9"  cy="35" r="2.5" fill="none" stroke={corToken('purple')} strokeWidth="1.2"/>
      <circle cx="20" cy="35" r="2.5" fill="none" stroke={corToken('purple')} strokeWidth="1.2"/>
      <circle cx="31" cy="35" r="2.5" fill="none" stroke={corToken('purple')} strokeWidth="1.2"/>
    </svg>
  )

  // ── Página de Aplicação ──
  if (type === 'apppage') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      <rect x="5"  y="11.5" width="20" height="2"   rx="1"    fill={corToken('muted')}/>
      <rect x="5"  y="15.5" width="30" height="3.5"  rx="1.5"  fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      <rect x="5"  y="20.5" width="30" height="3.5"  rx="1.5"  fill={corToken('card')} stroke={corToken('border')} strokeWidth="1"/>
      {/* Checkbox row 1 */}
      <rect x="5"  y="26.5" width="3.5" height="3.5" rx="0.75" fill="none" stroke={corToken('gold')} strokeWidth="1.2"/>
      <path d="M5.8 28.5 L7 30 L8.7 27" fill="none" stroke={corToken('gold')} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="11" y="27"   width="20" height="1.5"  rx="0.75" fill={corToken('border')}/>
      {/* Checkbox row 2 */}
      <rect x="5"  y="32"   width="3.5" height="3.5" rx="0.75" fill="none" stroke={corToken('gold')} strokeWidth="1.2"/>
      <rect x="11" y="32.5" width="16" height="1.5"  rx="0.75" fill={corToken('border')}/>
      {/* CTA button */}
      <rect x="5"  y="38"   width="30" height="5.5"  rx="2"    fill={corToken('gold')}/>
    </svg>
  )

  // ── Página Personalizada ──
  if (type === 'custompage') return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>
      {frame}
      {/* Dashed content border */}
      <rect x="5" y="11" width="30" height="37" rx="2" fill="none" stroke={corToken('purple', 0.5)} strokeWidth="1" strokeDasharray="3 2"/>
      {/* 5-point star in center */}
      <polygon
        points="20,14 21.9,19.5 27.6,19.5 23,23 24.8,28.5 20,25 15.2,28.5 17,23 12.4,19.5 18.1,19.5"
        fill="none" stroke={corToken('purple')} strokeWidth="1.5" strokeLinejoin="round"
      />
      {/* Pencil icon (bottom-right) */}
      <path d="M27 34 L24 37 L23 36 L26 33 Z" fill={corToken('purple', 0.5)} stroke={corToken('purple')} strokeWidth="0.75"/>
      <path d="M26 33 L28.5 30.5 C29 30 29 29.5 28.5 29 C28 28.5 27.5 28.5 27 29 L24.5 31.5 Z" fill={corToken('purple', 0.3)} stroke={corToken('purple')} strokeWidth="0.75"/>
      {/* Text lines */}
      <rect x="8"  y="41" width="18" height="1.2" rx="0.6" fill={corToken('purple', 0.3)}/>
      <rect x="8"  y="44" width="12" height="1.2" rx="0.6" fill={corToken('purple', 0.3)}/>
    </svg>
  )

  // ── Ligação ──
  if (type === 'call') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('green', 0.4)} strokeWidth="1.5"/>
      {/* Phone receiver: earpiece (top-left) + mouthpiece (bottom-right) + handle */}
      <rect x="9"  y="7"  width="9" height="13" rx="4.5" fill="none" stroke={corToken('green')} strokeWidth="2"/>
      <rect x="22" y="20" width="9" height="13" rx="4.5" fill="none" stroke={corToken('green')} strokeWidth="2"/>
      <path d="M13.5 20 C13.5 25 17 28 20 28 C23 28 26.5 25 26.5 20"
        fill="none" stroke={corToken('green')} strokeWidth="2" strokeLinecap="round"/>
      {/* Sound waves */}
      <path d="M31 13 A5 5 0 0 1 31 20" fill="none" stroke={corToken('green', 0.6)} strokeWidth="1.4" strokeLinecap="round"/>
      <path d="M34 10.5 A9 9 0 0 1 34 22.5" fill="none" stroke={corToken('green', 0.4)} strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  )

  // ── WhatsApp ──
  if (type === 'whatsapp') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('green', 0.4)} strokeWidth="1.5"/>
      {/* Speech bubble with tail */}
      <path d="M20 5.5 A14.5 14.5 0 0 1 34.5 20 A14.5 14.5 0 0 1 20 34.5 L12.5 37 L14.5 29.5 A14.5 14.5 0 0 1 5.5 20 A14.5 14.5 0 0 1 20 5.5 Z"
        fill={corToken('green', 0.12)} stroke={corToken('green')} strokeWidth="1.5" strokeLinejoin="round"/>
      {/* Phone handset inside */}
      <path d="M14 15 C13.5 16 13.5 18 14.5 19.5 C15.5 21 17 22 18.5 22.5 L20 21 C20.5 20.5 21.5 20.5 22 21 L23.5 22.5 C24 23 24 24 23.5 24.5 L22.5 25 C20.5 26 17.5 24.5 15 22 C12.5 19.5 11.5 16.5 13 14.5 L14 14 C14.5 13.5 15.5 13.5 16 14 Z"
        fill="none" stroke={corToken('green')} strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  )

  // ── Reunião de Venda ──
  if (type === 'meeting') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('purple', 0.4)} strokeWidth="1.5"/>
      {/* Meeting table */}
      <ellipse cx="20" cy="25" rx="14" ry="5" fill="none" stroke={corToken('purple')} strokeWidth="1.8"/>
      {/* Person left */}
      <circle cx="11" cy="14" r="4" fill="none" stroke={corToken('purple')} strokeWidth="1.5"/>
      <path d="M5 24 C5 20 7.5 18 11 18 C12.5 18 14 18.8 15 20" fill="none" stroke={corToken('purple')} strokeWidth="1.5" strokeLinecap="round"/>
      {/* Person right */}
      <circle cx="29" cy="14" r="4" fill="none" stroke={corToken('purple')} strokeWidth="1.5"/>
      <path d="M35 24 C35 20 32.5 18 29 18 C27.5 18 26 18.8 25 20" fill="none" stroke={corToken('purple')} strokeWidth="1.5" strokeLinecap="round"/>
      {/* Handshake at table center */}
      <path d="M16 26 C17.5 24.5 19 24 20 24.5 C21 24 22.5 24.5 24 26"
        fill="none" stroke={corToken('purple')} strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  )

  // ── Texto Personalizado ──
  if (type === 'textlabel') return (
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="8" fill={corToken('card')} stroke={corToken('border')} strokeWidth="1.5"/>
      {/* Large "T" */}
      <line x1="20" y1="11" x2="20" y2="28" stroke={corToken('muted')} strokeWidth="3"   strokeLinecap="round"/>
      <line x1="11" y1="11" x2="29" y2="11" stroke={corToken('muted')} strokeWidth="3"   strokeLinecap="round"/>
      {/* Text lines */}
      <rect x="8"  y="31" width="24" height="1.5" rx="0.75" fill={corToken('muted')}/>
      <rect x="8"  y="34.5" width="18" height="1.5" rx="0.75" fill={corToken('border')}/>
    </svg>
  )

  // Fallback (browser frame, empty)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={size} height={size * H / W}>{frame}</svg>
  )
}

// ─── Persistence ──────────────────────────────────────────────────────────────
function initFunnels() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return []
    const data = JSON.parse(raw)
    if (Array.isArray(data.funnels)) return data.funnels
    // ── Migrate old format { scenarios, activeScenarioId } ──
    if (Array.isArray(data.scenarios) && data.scenarios.length) {
      return [{
        id: crypto.randomUUID(),
        name: tSolto('funil.lista.meuFunil'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        scenarios: data.scenarios,
      }]
    }
    return []
  } catch { return [] }
}

function saveFunnelsToLS(funnels) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ funnels }))
  } catch { /* quota exceeded */ }
}

function makeScenario(name = tSolto('funil.cenarios.nomePadrao', { n: 1 })) {
  return {
    id: crypto.randomUUID(),
    name,
    nodes: [],
    connections: [],
    calc: {
      // Meta Ads
      metaInvestido: 5000, metaCPM: 25, metaCTR: 2,
      // Google Ads
      googleInvestido: 3000, googleCPC: 5,
      // Common
      ticketMedio: 997, margemBruta: 70,
      // Legacy fallback (kept for old saved data)
      trafficVolume: 10000, adBudget: 5000,
    },
  }
}

// ─── Metrics computation (pure, supports multiple traffic sources) ────────────
function computeMetrics(scenario) {
  if (!scenario) return { stages: [], summary: null }
  const { nodes, connections, calc } = scenario
  const { ticketMedio, margemBruta } = calc

  if (!nodes.length) return { stages: [], summary: null }

  // ── Kahn's topological sort so nodes are processed after all predecessors ──
  const inDegreeMap = new Map(nodes.map(n => [n.id, 0]))
  connections.forEach(c => {
    if (inDegreeMap.has(c.toId)) inDegreeMap.set(c.toId, inDegreeMap.get(c.toId) + 1)
  })
  // Traffic source nodes always start first (in-degree treated as 0)
  const topoQueue = nodes.filter(n =>
    TRAFFIC_TYPES.includes(n.type) || (inDegreeMap.get(n.id) || 0) === 0
  )
  const ordered  = []
  const inTopo   = new Set(topoQueue.map(n => n.id))
  const queueSet = [...topoQueue]

  while (queueSet.length) {
    const node = queueSet.shift()
    ordered.push(node)
    connections
      .filter(c => c.fromId === node.id)
      .forEach(c => {
        const deg = (inDegreeMap.get(c.toId) || 0) - 1
        inDegreeMap.set(c.toId, deg)
        if (deg <= 0 && !inTopo.has(c.toId)) {
          const next = nodes.find(n => n.id === c.toId)
          if (next) { queueSet.push(next); inTopo.add(next.id) }
        }
      })
  }

  // ── Forward pass: yesMap = converted (YES port), noMap = non-converted (NO port) ──
  const yesMap      = new Map()
  const noMap       = new Map()
  let   totalBudget = 0

  for (const node of ordered) {
    let entering = 0

    if (node.type === 'meta') {
      const impr = calc.metaCPM > 0 ? (calc.metaInvestido / calc.metaCPM) * 1000 : 0
      entering      = Math.round(impr * ((calc.metaCTR ?? 0) / 100))
      totalBudget  += calc.metaInvestido ?? 0
    } else if (node.type === 'google') {
      entering      = (calc.googleCPC ?? 0) > 0 ? Math.round((calc.googleInvestido ?? 0) / calc.googleCPC) : 0
      totalBudget  += calc.googleInvestido ?? 0
    } else {
      // fromPort 'no' carries non-converted leads; 'yes' (or legacy/missing) carries converted
      const inConns = connections.filter(c => c.toId === node.id)
      entering = inConns.reduce((sum, c) => {
        if (c.fromPort === 'no') return sum + (noMap.get(c.fromId) ?? 0)
        return sum + (yesMap.get(c.fromId) ?? 0)
      }, 0)
    }

    const isTraffic = TRAFFIC_TYPES.includes(node.type)
    const convRate  = isTraffic ? 100 : (node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100)
    const converted = Math.round(entering * convRate / 100)
    yesMap.set(node.id, converted)
    noMap.set(node.id, Math.max(0, entering - converted))
  }

  // Legacy fallback when no traffic source nodes exist
  if (totalBudget === 0 && !nodes.some(n => TRAFFIC_TYPES.includes(n.type))) {
    totalBudget = calc.adBudget ?? 0
  }

  // ── Build stages array ──
  const stages = ordered.map(node => {
    const isTraffic = TRAFFIC_TYPES.includes(node.type)
    const inConns   = connections.filter(c => c.toId === node.id)
    const visitors  = isTraffic
      ? (yesMap.get(node.id) ?? 0)   // traffic nodes: visitors = their own output (clicks)
      : inConns.reduce((s, c) => s + (c.fromPort === 'no' ? (noMap.get(c.fromId) ?? 0) : (yesMap.get(c.fromId) ?? 0)), 0)
    const converted = yesMap.get(node.id) ?? 0
    const convRate  = isTraffic ? 100 : (node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100)
    return { node, visitors, converted, convRate }
  })

  // ── Summary metrics ──
  const lastSaleStage   = [...stages].reverse().find(s => SALE_TYPES.includes(s.node.type))
  const firstOptinStage = stages.find(s => OPTIN_TYPES.includes(s.node.type))
  const finalSales  = lastSaleStage?.converted ?? 0
  const leads       = firstOptinStage?.converted ?? 0

  const revenue     = finalSales * ticketMedio
  const grossProfit = revenue * (margemBruta / 100)
  const netProfit   = grossProfit - totalBudget
  const roas        = totalBudget > 0 ? revenue / totalBudget : 0
  const cac         = finalSales > 0 ? totalBudget / finalSales : 0
  const cpl         = leads > 0 ? totalBudget / leads : 0

  return {
    stages,
    summary: { revenue, grossProfit, netProfit, roas, cac, cpl, finalSales, leads, totalBudget },
    disconnectedCount: nodes.length - ordered.length,
  }
}

// ─── Cycle detection ──────────────────────────────────────────────────────────
function canReach(startId, targetId, connections) {
  const visited = new Set()
  const stack   = [startId]
  while (stack.length) {
    const cur = stack.pop()
    if (cur === targetId) return true
    if (visited.has(cur)) continue
    visited.add(cur)
    connections.filter(c => c.fromId === cur).forEach(c => stack.push(c.toId))
  }
  return false
}

// ─── NumInput ─────────────────────────────────────────────────────────────────
function NumInput({ label, value, onChange, prefix, suffix, min = 0, step = 1 }) {
  return (
    <div>
      <label className="label-field text-xs">{label}</label>
      <div className="relative">
        {prefix && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rl-muted text-xs pointer-events-none">{prefix}</span>
        )}
        <input
          type="number"
          min={min}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className={`input-field text-sm py-2 ${prefix ? 'pl-8' : ''} ${suffix ? 'pr-10' : ''}`}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-rl-muted text-xs pointer-events-none">{suffix}</span>
        )}
      </div>
    </div>
  )
}

// ─── PalettePanel ─────────────────────────────────────────────────────────────
const PALETTE_GROUPS = [
  { label: 'funil.grupos.trafego',        types: ['meta', 'google', 'remarketing'] },
  { label: 'funil.grupos.paginas',        types: ['optinpage', 'thankyou', 'salespage', 'apppage', 'custompage'] },
  { label: 'funil.grupos.vendas',         types: ['orderform', 'meeting'] },
  { label: 'funil.grupos.comunicacao',    types: ['email', 'whatsapp', 'call', 'webinar'] },
  { label: 'funil.grupos.utilidades',     types: ['wait', 'upsell', 'downsell', 'textlabel'] },
]

function PalettePanel({ onAddNode }) {
  const { t } = useI18n()
  return (
    <div className="w-44 shrink-0 flex flex-col border-r border-rl-border bg-rl-surface overflow-y-auto scroll-hide">
      <div className="px-3 py-2.5 border-b border-rl-border">
        <p className="text-2xs font-bold text-rl-muted uppercase tracking-wider">{t('funil.paleta.titulo')}</p>
      </div>
      <div className="p-2 space-y-3">
        {PALETTE_GROUPS.map(group => (
          <div key={group.label}>
            <p className="text-2xs font-bold text-rl-muted/60 uppercase tracking-widest px-1 pb-1">
              {t(group.label)}
            </p>
            <div className="space-y-0.5">
              {group.types.map(type => {
                const nt = NODE_TYPES.find(n => n.type === type)
                if (!nt) return null
                return (
                  <div
                    key={nt.type}
                    draggable
                    onDragStart={e => e.dataTransfer.setData('nodeType', nt.type)}
                    onClick={() => onAddNode(nt.type, 300, 200)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-grab active:cursor-grabbing select-none transition-all hover:shadow-sm ${nt.accent}`}
                    title={t('funil.paleta.dica')}
                  >
                    <NodeIcon type={nt.type} size={28} />
                    <span className={`text-2xs font-semibold leading-tight ${nt.text}`}>{t(nt.label)}</span>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── FunnelNode ───────────────────────────────────────────────────────────────
function FunnelNode({
  node, isSelected, isConnecting, connectingFrom,
  visitorCount, convertedCount, cpl,
  onMouseDown, onOutputPortClick, onInputPortClick,
  onDoubleClick, onDelete,
}) {
  const def        = getNodeDef(node.type)
  const { t, locale } = useI18n()
  const hasInput   = !NO_INPUT_TYPES.includes(node.type)
  const showZeroWarn = node.conversionRate === 0 && !TRAFFIC_TYPES.includes(node.type)

  const borderCls = isSelected
    ? 'border-2 border-rl-blue shadow-lg'
    : connectingFrom
      ? 'border-2 border-rl-cyan shadow-md cursor-crosshair'
      : `border ${def.accent.split(' ')[0]}`

  return (
    <div
      style={{ position: 'absolute', left: node.x, top: node.y, width: NODE_W, zIndex: isSelected ? 10 : 1 }}
      className={`rounded-xl bg-rl-card select-none transition-shadow group ${borderCls}`}
      onMouseDown={e => { if (e.target.closest('[data-port]')) return; onMouseDown(e) }}
      onDoubleClick={onDoubleClick}
      onClick={e => {
        if (e.target.closest('[data-port]')) return
        if (connectingFrom && connectingFrom.nodeId !== node.id) {
          onInputPortClick()
        }
      }}
    >
      {/* Input port (left) */}
      {hasInput && (
        <div
          data-port="input"
          onClick={e => { e.stopPropagation(); if (connectingFrom) onInputPortClick() }}
          style={{ position: 'absolute', left: -PORT_R - 1, top: '50%', transform: 'translateY(-50%)', width: PORT_R * 2, height: PORT_R * 2 }}
          className="rounded-full bg-rl-card border-2 border-rl-border hover:border-rl-blue cursor-pointer transition-colors z-10"
        />
      )}

      {/* Icon area — big centered icon + label */}
      <div className={`relative flex flex-col items-center justify-center pt-4 pb-3 ${def.accent} rounded-t-xl`}>
        <button
          data-port="delete"
          onClick={e => { e.stopPropagation(); onDelete() }}
          className="absolute top-1.5 right-1.5 p-0.5 rounded text-rl-muted hover:text-rl-red transition-colors opacity-0 group-hover:opacity-100"
          title={t('funil.no.excluir')}
        >
          <X className="w-3 h-3" />
        </button>
        <NodeIcon type={node.type} size={54} />
        <span className={`text-2xs font-bold mt-2 text-center leading-tight px-2 ${def.text}`}>
          {node.label || t(def.label)}
        </span>
      </div>

      {/* Info area — conversion rate + visitor counts */}
      <div className="px-3 pt-2 pb-2.5 space-y-1.5 border-t border-rl-border">
        {!TRAFFIC_TYPES.includes(node.type) && (
          <div className="flex items-center gap-1.5">
            <span className="text-2xs text-rl-muted whitespace-nowrap">{t('funil.no.taxaConv')}</span>
            <input
              type="number"
              min={0}
              max={100}
              value={node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100}
              onClick={e => e.stopPropagation()}
              onMouseDown={e => e.stopPropagation()}
              onChange={e => {
                const v = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                const evt = new CustomEvent('nodeUpdate', { detail: { id: node.id, conversionRate: v }, bubbles: true })
                e.target.dispatchEvent(evt)
              }}
              className="w-14 text-xs border border-rl-border rounded-lg px-1.5 py-0.5 text-center focus:border-rl-blue outline-none bg-rl-card"
            />
            <span className="text-2xs text-rl-muted">%</span>
          </div>
        )}

        {visitorCount != null && (
          <div className="text-2xs text-rl-muted space-y-0.5">
            <div className="flex justify-between">
              <span>{t('funil.no.entram')}</span>
              <span className="font-semibold text-rl-text">{visitorCount.toLocaleString(locale)}</span>
            </div>
            {!TRAFFIC_TYPES.includes(node.type) && (
              <div className="flex justify-between">
                <span>{t('funil.no.convertem')}</span>
                <span className={`font-semibold ${convertedCount === 0 ? 'text-rl-red' : 'text-rl-green'}`}>
                  {convertedCount?.toLocaleString(locale)}
                </span>
              </div>
            )}
            {cpl != null && cpl > 0 && (
              <div className="flex justify-between pt-0.5 mt-0.5 border-t border-dashed border-rl-gold/30">
                <span className="text-rl-gold font-medium">{t('funil.no.custoLead')}</span>
                <span className="font-bold text-rl-gold">{fmtCurrency(cpl)}</span>
              </div>
            )}
          </div>
        )}

        {showZeroWarn && (
          <div className="flex items-center gap-1 text-rl-gold">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span className="text-2xs">{t('funil.no.taxaZero')}</span>
          </div>
        )}
      </div>

      {/* SIM port — right side (converted leads) */}
      <button
        data-port="output-yes"
        onClick={e => { e.stopPropagation(); onOutputPortClick('yes') }}
        style={{ position: 'absolute', right: -20, top: '50%', transform: 'translateY(-50%)', width: 40, height: 20, zIndex: 10 }}
        className={`flex items-center justify-center rounded text-2xs font-bold border cursor-pointer transition-all select-none ${
          connectingFrom?.nodeId === node.id && connectingFrom?.port === 'yes'
            ? 'bg-rl-green-fill border-rl-green text-white scale-110 shadow-sm'
            : 'bg-rl-card border-rl-green text-rl-green hover:bg-rl-green/10 hover:border-rl-green hover:shadow-sm'
        }`}
        title={!TRAFFIC_TYPES.includes(node.type)
          ? t('funil.no.simTituloTaxa', { taxa: node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100 })
          : t('funil.no.simTitulo')}
      >
        {t('funil.no.sim')}
      </button>

      {/* NÃO port — bottom center (non-converted leads) */}
      {!TRAFFIC_TYPES.includes(node.type) && (
        <button
          data-port="output-no"
          onClick={e => { e.stopPropagation(); onOutputPortClick('no') }}
          style={{ position: 'absolute', bottom: -20, left: '50%', transform: 'translateX(-50%)', width: 40, height: 20, zIndex: 10 }}
          className={`flex items-center justify-center rounded text-2xs font-bold border cursor-pointer transition-all select-none ${
            connectingFrom?.nodeId === node.id && connectingFrom?.port === 'no'
              ? 'bg-rl-red-fill border-rl-red text-white scale-110 shadow-sm'
              : 'bg-rl-card border-rl-red text-rl-red hover:bg-rl-red/10 hover:border-rl-red hover:shadow-sm'
          }`}
          title={t('funil.no.naoTitulo', { taxa: 100 - (node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100) })}
        >
          {t('funil.no.nao')}
        </button>
      )}
    </div>
  )
}

// ─── SVGConnections ───────────────────────────────────────────────────────────
function SVGConnections({ connections, nodes, selectedConnId, onSelectConn }) {
  // port: 'yes' → right-center, 'no' → bottom-center, 'input' → left-center
  function getPortPos(nodeId, port) {
    const node = nodes.find(n => n.id === nodeId)
    if (!node) return null
    if (port === 'no')    return { x: node.x + NODE_W / 2, y: node.y + NODE_H }
    if (port === 'input') return { x: node.x,              y: node.y + NODE_H / 2 }
    return                       { x: node.x + NODE_W,     y: node.y + NODE_H / 2 } // 'yes' / default
  }

  return (
    <svg
      style={{ position: 'absolute', inset: 0, width: CANVAS_W, height: CANVAS_H, pointerEvents: 'none', overflow: 'visible' }}
    >
      <defs>
        {/* YES (green) arrowheads */}
        <marker id="arr-yes"     markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill={corToken('green')} />
        </marker>
        <marker id="arr-yes-sel" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill={corToken('green')} />
        </marker>
        {/* NO (red/orange) arrowheads */}
        <marker id="arr-no"      markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill={corToken('gold')} />
        </marker>
        <marker id="arr-no-sel"  markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill={corToken('red')} />
        </marker>
      </defs>

      {connections.map(conn => {
        const fromPort = conn.fromPort || 'yes'
        const from = getPortPos(conn.fromId, fromPort)
        const to   = getPortPos(conn.toId, 'input')
        if (!from || !to) return null

        let d
        if (fromPort === 'no') {
          // From bottom-center: curve downward then to the left/right
          const cpY = Math.max(50, Math.abs(to.y - from.y) * 0.5)
          const cpX = Math.max(50, Math.abs(to.x - from.x) * 0.5)
          d = `M ${from.x} ${from.y} C ${from.x} ${from.y + cpY} ${to.x - cpX} ${to.y} ${to.x} ${to.y}`
        } else {
          // From right-center: horizontal bezier
          const cp = Math.max(40, (to.x - from.x) * 0.5)
          d = `M ${from.x} ${from.y} C ${from.x + cp} ${from.y} ${to.x - cp} ${to.y} ${to.x} ${to.y}`
        }

        const isSel  = conn.id === selectedConnId
        const isNo   = fromPort === 'no'
        const stroke = isNo
          ? (isSel ? corToken('red') : corToken('gold'))
          : corToken('green')
        const marker = isNo
          ? (isSel ? 'url(#arr-no-sel)' : 'url(#arr-no)')
          : (isSel ? 'url(#arr-yes-sel)' : 'url(#arr-yes)')

        return (
          <g key={conn.id}>
            {/* Wide transparent hitbox */}
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth={14}
              style={{ pointerEvents: 'visibleStroke', cursor: 'pointer' }}
              onClick={() => onSelectConn(conn.id)}
            />
            {/* Visible path */}
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={isSel ? 2.5 : 2}
              strokeDasharray={isSel ? '0' : '6 3'}
              markerEnd={marker}
              style={{ pointerEvents: 'none' }}
            />
          </g>
        )
      })}
    </svg>
  )
}

// ─── CalcSidebar ──────────────────────────────────────────────────────────────
function CalcSidebar({ scenario, metrics, onUpdateCalc }) {
  const { t, locale } = useI18n()
  const { calc, nodes } = scenario
  const { stages, summary, disconnectedCount } = metrics

  // Detect which traffic sources are on the canvas (can be both simultaneously)
  const hasMeta   = nodes?.some(n => n.type === 'meta')
  const hasGoogle = nodes?.some(n => n.type === 'google')
  const hasAnyTraffic = hasMeta || hasGoogle

  // Derived read-only values
  const metaImpressoes = (calc.metaCPM > 0)
    ? Math.round((calc.metaInvestido / calc.metaCPM) * 1000)
    : 0
  const metaCliques    = Math.round(metaImpressoes * ((calc.metaCTR ?? 0) / 100))
  const googleCliques  = (calc.googleCPC > 0)
    ? Math.round((calc.googleInvestido ?? 0) / calc.googleCPC)
    : 0

  return (
    <div className="w-64 shrink-0 flex flex-col border-l border-rl-border bg-rl-surface overflow-y-auto scroll-hide">
      {/* Header */}
      <div className="px-3 py-3 border-b border-rl-border">
        <p className="text-2xs font-bold text-rl-muted uppercase tracking-wider flex items-center gap-1.5">
          <BarChart3 className="w-3 h-3" />
          {t('funil.calc.titulo')}
        </p>
      </div>

      {/* ── Resultado (topo) ── */}
      <div className="px-3 pt-3 pb-3 border-b border-rl-border space-y-1.5">
        <p className="text-2xs font-bold text-rl-muted uppercase tracking-wider mb-2">{t('funil.calc.resultado')}</p>
        {summary ? (
          <>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">{t('funil.metricas.faturamento')}</span>
              <span className="font-semibold text-rl-text">{fmtCurrency(summary.revenue)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">{t('funil.metricas.lucroLiquido')}</span>
              <span className={`font-bold ${summary.netProfit >= 0 ? 'text-rl-green' : 'text-rl-red'}`}>
                {fmtCurrency(summary.netProfit)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">ROAS</span>
              <span className="font-semibold text-rl-text">{summary.roas.toFixed(2)}×</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">CAC</span>
              <span className="font-semibold text-rl-text">{summary.finalSales > 0 ? fmtCurrency(summary.cac) : '—'}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">CPL</span>
              <span className="font-semibold text-rl-text">{summary.leads > 0 ? fmtCurrency(summary.cpl) : '—'}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rl-muted">{t('funil.metricas.vendas')}</span>
              <span className="font-semibold text-rl-text">{summary.finalSales.toLocaleString(locale)}</span>
            </div>
          </>
        ) : (
          <p className="text-xs text-rl-muted">{t('funil.calc.semResultado')}</p>
        )}
      </div>

      {/* Traffic source inputs */}
      <div className="p-3 border-b border-rl-border space-y-2.5">

        {/* ── Meta Ads ── */}
        {hasMeta && (
          <>
            <p className="text-2xs font-bold text-rl-blue uppercase tracking-wider flex items-center gap-1.5">
              <NodeIcon type="meta" size={14} />
              Meta Ads
            </p>
            <NumInput
              label={t('funil.calc.investido')}
              value={calc.metaInvestido ?? 5000}
              onChange={v => onUpdateCalc('metaInvestido', v)}
              prefix="R$" min={0} step={100}
            />
            <NumInput
              label="CPM"
              value={calc.metaCPM ?? 25}
              onChange={v => onUpdateCalc('metaCPM', Math.max(0.01, v))}
              prefix="R$" min={0.01} step={0.5}
            />
            <div className="flex justify-between items-center bg-rl-blue/10 border border-rl-blue/20 rounded-xl px-3 py-2">
              <span className="text-xs text-rl-muted">{t('funil.calc.impressoes')}</span>
              <span className="text-xs font-bold text-rl-blue">{metaImpressoes.toLocaleString(locale)}</span>
            </div>
            <NumInput
              label={t('funil.calc.ctrLink')}
              value={calc.metaCTR ?? 2}
              onChange={v => onUpdateCalc('metaCTR', Math.min(100, Math.max(0, v)))}
              suffix="%" min={0} max={100} step={0.1}
            />
            <div className="flex justify-between items-center bg-rl-blue/10 border border-rl-blue/20 rounded-xl px-3 py-2">
              <span className="text-xs text-rl-muted">{t('funil.calc.cliques')}</span>
              <span className="text-xs font-bold text-rl-blue">{metaCliques.toLocaleString(locale)}</span>
            </div>
          </>
        )}

        {/* Divider between two sources */}
        {hasMeta && hasGoogle && (
          <div className="border-t border-rl-border/60" />
        )}

        {/* ── Google Ads ── */}
        {hasGoogle && (
          <>
            <p className="text-2xs font-bold text-rl-red uppercase tracking-wider flex items-center gap-1.5">
              <NodeIcon type="google" size={14} />
              Google Ads
            </p>
            <NumInput
              label={t('funil.calc.investido')}
              value={calc.googleInvestido ?? 3000}
              onChange={v => onUpdateCalc('googleInvestido', v)}
              prefix="R$" min={0} step={100}
            />
            <NumInput
              label="CPC"
              value={calc.googleCPC ?? 5}
              onChange={v => onUpdateCalc('googleCPC', Math.max(0.01, v))}
              prefix="R$" min={0.01} step={0.5}
            />
            <div className="flex justify-between items-center bg-rl-red/10 border border-rl-red/20 rounded-xl px-3 py-2">
              <span className="text-xs text-rl-muted">{t('funil.calc.cliques')}</span>
              <span className="text-xs font-bold text-rl-red">{googleCliques.toLocaleString(locale)}</span>
            </div>
          </>
        )}

        {/* ── No traffic source ── */}
        {!hasAnyTraffic && (
          <div className="flex flex-col items-center text-center py-3 gap-1">
            <BarChart3 className="w-5 h-5 text-rl-muted/40" />
            <p className="text-2xs text-rl-muted leading-snug">
              {t('funil.calc.semTrafegoAntes')} <strong>Meta Ads</strong> {t('comum.ou')} <strong>Google Ads</strong> {t('funil.calc.semTrafegoDepois')}
            </p>
          </div>
        )}

        {/* ── Common fields ── */}
        <div className={`space-y-2.5 ${hasAnyTraffic ? 'pt-2 border-t border-rl-border/60' : ''}`}>
          <NumInput
            label={t('funil.calc.ticketMedio')}
            value={calc.ticketMedio}
            onChange={v => onUpdateCalc('ticketMedio', v)}
            prefix="R$" min={0}
          />
          <NumInput
            label={t('funil.calc.margemBruta')}
            value={calc.margemBruta}
            onChange={v => onUpdateCalc('margemBruta', Math.min(100, Math.max(0, v)))}
            suffix="%" min={0} max={100}
          />
        </div>
      </div>

      {/* Funnel cascade */}
      <div className="flex-1 p-3">
        {stages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <GitFork className="w-8 h-8 text-rl-muted/40 mb-2" />
            <p className="text-xs text-rl-muted">{t('funil.calc.semNos')}</p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-2xs font-bold text-rl-muted uppercase tracking-wider mb-2">{t('funil.calc.funil')}</p>
            {stages.map((s, i) => {
              const def = getNodeDef(s.node.type)
              return (
                <div key={s.node.id} className={`rounded-lg px-2.5 py-2 border ${def.accent}`}>
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <NodeIcon type={s.node.type} size={24} />
                    <span className={`text-2xs font-semibold truncate flex-1 ${def.text}`}>
                      {s.node.label || t(def.label)}
                    </span>
                    {!TRAFFIC_TYPES.includes(s.node.type) && (
                      <span className="text-2xs font-bold text-rl-muted">{s.convRate}%</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-2xs text-rl-muted">
                    <span>{t('funil.calc.entram', { n: s.visitors.toLocaleString(locale) })}</span>
                    {!TRAFFIC_TYPES.includes(s.node.type) && (
                      <span className="font-semibold text-rl-text">→ {s.converted.toLocaleString(locale)}</span>
                    )}
                  </div>
                </div>
              )
            })}

            {disconnectedCount > 0 && (
              <div className="flex items-center gap-1.5 text-rl-gold bg-rl-gold/10 border border-rl-gold/30 rounded-lg px-2.5 py-2 mt-2">
                <AlertCircle className="w-3 h-3 shrink-0" />
                <span className="text-2xs">{t(disconnectedCount === 1 ? 'funil.calc.desconectados.um' : 'funil.calc.desconectados.outros', { n: disconnectedCount })}</span>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  )
}

// ─── MetricsView ──────────────────────────────────────────────────────────────
function MetricsView({ metrics, scenarioName }) {
  const { t, locale } = useI18n()
  const { stages, summary, disconnectedCount } = metrics

  if (!stages.length) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
        <GitFork className="w-12 h-12 text-rl-muted/30 mb-3" />
        <h3 className="text-base font-semibold text-rl-text mb-1">{t('funil.visao.vazio')}</h3>
        <p className="text-sm text-rl-muted">{t('funil.visao.vazioDica')}</p>
      </div>
    )
  }

  const maxVisitors = stages[0]?.visitors || 1

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-rl-text">{scenarioName}</h2>
        <p className="text-sm text-rl-muted">{t('funil.visao.cascata')}</p>
      </div>

      {disconnectedCount > 0 && (
        <div className="flex items-center gap-2 bg-rl-gold/10 border border-rl-gold/30 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 text-rl-gold shrink-0" />
          <p className="text-sm text-rl-gold">{t(disconnectedCount === 1 ? 'funil.visao.desconectados.um' : 'funil.visao.desconectados.outros', { n: disconnectedCount })}</p>
        </div>
      )}

      {/* Funnel visualization */}
      <div className="space-y-2">
        {stages.map((s, i) => {
          const def = getNodeDef(s.node.type)
          const widthPct = Math.max(15, Math.round(s.converted / maxVisitors * 100))
          const isLast   = i === stages.length - 1

          return (
            <div key={s.node.id}>
              <div
                className={`rounded-xl border px-4 py-3 transition-all ${def.accent}`}
                style={{ width: `${widthPct}%`, minWidth: 240 }}
              >
                <div className="flex items-center gap-2 mb-1">
                  <NodeIcon type={s.node.type} size={28} />
                  <span className={`font-semibold text-sm ${def.text}`}>{s.node.label || t(def.label)}</span>
                  {!TRAFFIC_TYPES.includes(s.node.type) && (
                    <span className="ml-auto text-xs font-bold text-rl-muted bg-white/60 px-2 py-0.5 rounded-full border border-white">
                      {s.convRate}%
                    </span>
                  )}
                </div>
                <div className="flex gap-4 text-xs text-rl-muted">
                  <span><strong className="text-rl-text">{s.visitors.toLocaleString(locale)}</strong> {t('funil.visao.entram')}</span>
                  {!TRAFFIC_TYPES.includes(s.node.type) && (
                    <span><strong className={s.converted === 0 ? 'text-rl-red' : 'text-rl-green'}>{s.converted.toLocaleString(locale)}</strong> {t('funil.visao.convertem')}</span>
                  )}
                </div>
              </div>
              {!isLast && (
                <div className="flex items-center pl-6 my-0.5 text-rl-muted">
                  <ArrowRight className="w-3.5 h-3.5 rotate-90" />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Summary cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
          {[
            { label: t('funil.metricas.faturamento'), value: fmtCurrency(summary.revenue), color: 'text-rl-blue' },
            { label: t('funil.metricas.lucroLiquido'), value: fmtCurrency(summary.netProfit), color: summary.netProfit >= 0 ? 'text-rl-green' : 'text-rl-red' },
            { label: 'ROAS', value: `${summary.roas.toFixed(2)}×`, color: 'text-rl-purple' },
            { label: 'CAC', value: summary.finalSales > 0 ? fmtCurrency(summary.cac) : '—', color: 'text-rl-gold' },
            { label: 'CPL', value: summary.leads > 0 ? fmtCurrency(summary.cpl) : '—', color: 'text-rl-cyan' },
            { label: t('funil.metricas.vendas'), value: summary.finalSales.toLocaleString(locale), color: 'text-rl-green' },
          ].map(c => (
            <div key={c.label} className="glass-card p-3 text-center">
              <p className={`text-base font-bold ${c.color}`}>{c.value}</p>
              <p className="text-2xs text-rl-muted mt-0.5">{c.label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── ScenariosView ────────────────────────────────────────────────────────────
function ScenariosView({ scenarios, activeId, onSwitch, onDuplicate, onDelete, onRename }) {
  const { t, locale } = useI18n()
  const [editingId, setEditingId] = useState(null)
  const [draftName, setDraftName] = useState('')

  const allMetrics = scenarios.map(s => ({ id: s.id, name: s.name, metrics: computeMetrics(s) }))

  const ROWS = [
    { label: t('funil.metricas.faturamento'), key: s => s.summary ? fmtCurrency(s.summary.revenue)    : '—' },
    { label: t('funil.metricas.lucroLiquido'), key: s => s.summary ? fmtCurrency(s.summary.netProfit)  : '—', colorFn: s => s.summary?.netProfit >= 0 ? 'text-rl-green' : 'text-rl-red' },
    { label: 'ROAS',           key: s => s.summary ? `${s.summary.roas.toFixed(2)}×`   : '—' },
    { label: 'CAC',            key: s => s.summary?.finalSales > 0 ? fmtCurrency(s.summary.cac) : '—' },
    { label: 'CPL',            key: s => s.summary?.leads > 0 ? fmtCurrency(s.summary.cpl) : '—' },
    { label: t('funil.metricas.vendas'), key: s => s.summary ? s.summary.finalSales.toLocaleString(locale) : '—' },
    { label: t('funil.cenarios.nosNoFunil'), key: (_, sc) => sc.nodes.length.toString() },
  ]

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-rl-text">{t('funil.cenarios.titulo')}</h2>
          <p className="text-sm text-rl-muted">{t('funil.cenarios.subtitulo', { max: MAX_SCENARIOS })}</p>
        </div>
        <button
          onClick={onDuplicate}
          disabled={scenarios.length >= MAX_SCENARIOS}
          className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold bg-rl-surface border border-rl-border text-rl-muted hover:text-rl-text hover:border-rl-purple/40 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Copy className="w-3.5 h-3.5" />
          {t('funil.cenarios.duplicar')}
        </button>
      </div>

      {/* Comparison table */}
      <div className="glass-card overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-rl-border bg-rl-surface/60">
              <th className="px-4 py-3 text-left text-2xs font-bold text-rl-muted uppercase tracking-wider w-36">{t('funil.cenarios.metrica')}</th>
              {scenarios.map(s => (
                <th key={s.id} className="px-4 py-3 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    {editingId === s.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={draftName}
                          onChange={e => setDraftName(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') { onRename(s.id, draftName); setEditingId(null) }
                            if (e.key === 'Escape') setEditingId(null)
                          }}
                          autoFocus
                          className="text-xs border border-rl-border rounded px-2 py-0.5 w-24 text-center"
                        />
                        <button onClick={() => { onRename(s.id, draftName); setEditingId(null) }} className="text-rl-green hover:text-rl-green"><Check className="w-3 h-3" /></button>
                      </div>
                    ) : (
                      <button
                        onClick={() => onSwitch(s.id)}
                        className={`text-xs font-bold px-3 py-1 rounded-full transition-all ${
                          s.id === activeId
                            ? 'bg-rl-purple/10 text-rl-purple border border-rl-purple/30'
                            : 'text-rl-muted hover:text-rl-text'
                        }`}
                      >
                        {s.name}
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => { setEditingId(s.id); setDraftName(s.name) }}
                        className="text-2xs text-rl-muted hover:text-rl-text transition-colors"
                      >
                        {t('funil.cenarios.renomear')}
                      </button>
                      {scenarios.length > 1 && (
                        <button
                          onClick={() => onDelete(s.id)}
                          className="text-2xs text-rl-muted hover:text-rl-red transition-colors"
                        >
                          {t('funil.cenarios.excluir')}
                        </button>
                      )}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row, ri) => (
              <tr key={ri} className={`border-b border-rl-border/50 ${ri % 2 === 0 ? '' : 'bg-rl-surface/30'}`}>
                <td className="px-4 py-3 text-xs font-medium text-rl-muted">{row.label}</td>
                {allMetrics.map(am => {
                  const sc   = scenarios.find(s => s.id === am.id)
                  const val  = row.key(am.metrics, sc)
                  const col  = row.colorFn ? row.colorFn(am.metrics) : 'text-rl-text'
                  return (
                    <td key={am.id} className={`px-4 py-3 text-center text-sm font-semibold ${col}`}>
                      {val}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── NodeEditModal ─────────────────────────────────────────────────────────────
function NodeEditModal({ node, onSave, onClose }) {
  const def = getNodeDef(node.type)
  const { t } = useI18n()
  const [label, setLabel]   = useState(node.label || t(def.label))
  const [conv,  setConv]    = useState(node.conversionRate ?? DEFAULT_CONV[node.type] ?? 100)
  const [notes, setNotes]   = useState(node.notes || '')

  return (
    <Modal onClose={onClose} maxWidth="sm">
      <div className="flex items-center gap-3 mb-5">
        <NodeIcon type={node.type} size={40} />
        <div>
          <h2 className="text-base font-bold text-rl-text">{t('funil.editar.titulo')}</h2>
          <p className="text-xs text-rl-muted">{t(def.label)}</p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="label-field">{t('funil.editar.rotulo')}</label>
          <input
            value={label}
            onChange={e => setLabel(e.target.value)}
            placeholder={t(def.label)}
            className="input-field w-full"
            autoFocus
          />
        </div>

        {!TRAFFIC_TYPES.includes(node.type) && (
          <NumInput
            label={t('funil.editar.taxa')}
            value={conv}
            onChange={v => setConv(Math.min(100, Math.max(0, v)))}
            suffix="%"
            min={0}
            max={100}
          />
        )}

        <div>
          <label className="label-field">{t('funil.editar.observacoes')}</label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={2}
            placeholder={t('funil.editar.observacoesPh')}
            className="input-field w-full resize-none"
          />
        </div>
      </div>

      <div className="flex gap-3 mt-6">
        <button onClick={onClose} className="flex-1 btn-ghost">{t('comum.cancelar')}</button>
        <button
          onClick={() => { onSave({ label: label.trim() || t(def.label), conversionRate: conv, notes }); onClose() }}
          className="flex-1 btn-primary"
        >
          {t('comum.salvar')}
        </button>
      </div>
    </Modal>
  )
}

// ─── FunnelList — library / home view ────────────────────────────────────────
function FunnelList({ funnels, onOpen, onCreate, onDuplicate, onRename, onDelete }) {
  const { t, locale } = useI18n()
  const [renamingId, setRenamingId] = useState(null)
  const [renameVal,  setRenameVal]  = useState('')

  function startRename(f) { setRenamingId(f.id); setRenameVal(f.name) }
  function commitRename()  {
    if (renameVal.trim()) onRename(renamingId, renameVal.trim())
    setRenamingId(null)
  }

  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })
    } catch { return '—' }
  }

  return (
    <div className="flex-1 overflow-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-rl-text flex items-center gap-2">
            <Layers className="w-5 h-5 text-rl-purple" /> {t('funil.lista.titulo')}
          </h1>
          <p className="text-sm text-rl-muted mt-0.5">
            {t(funnels.length === 1 ? 'funil.lista.salvos.um' : 'funil.lista.salvos.outros', { n: funnels.length })}
          </p>
        </div>
        <button onClick={onCreate} className="btn-primary flex items-center gap-2 text-sm py-2.5 px-4">
          <Plus className="w-4 h-4" /> {t('funil.lista.novo')}
        </button>
      </div>

      {funnels.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-2xl bg-rl-purple/10 flex items-center justify-center mb-4">
            <GitFork className="w-8 h-8 text-rl-purple/50" />
          </div>
          <h3 className="font-semibold text-rl-text mb-1">{t('funil.lista.nenhum')}</h3>
          <p className="text-sm text-rl-muted mb-6 max-w-xs">
            {t('funil.lista.nenhumDica')}
          </p>
          <button onClick={onCreate} className="btn-primary flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4" /> {t('funil.lista.criarPrimeiro')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {funnels.map(f => {
            const totalNodes = f.scenarios?.reduce((sum, s) => sum + (s.nodes?.length ?? 0), 0) ?? 0
            const scenCount  = f.scenarios?.length ?? 0
            const isRenaming = renamingId === f.id

            return (
              <div
                key={f.id}
                className="glass-card p-4 flex flex-col gap-3 hover:border-rl-purple/30 hover:shadow-md transition-all group"
              >
                {/* Name row */}
                {isRenaming ? (
                  <input
                    value={renameVal}
                    onChange={e => setRenameVal(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingId(null) }}
                    className="input-field text-sm font-bold py-1.5"
                    autoFocus
                  />
                ) : (
                  <div className="flex items-start gap-1.5">
                    <h3
                      className="font-bold text-rl-text text-sm flex-1 leading-tight cursor-pointer hover:text-rl-purple transition-colors"
                      onClick={() => onOpen(f.id)}
                    >
                      {f.name}
                    </h3>
                    <button
                      onClick={() => startRename(f)}
                      className="p-1 rounded text-rl-muted hover:text-rl-text opacity-0 group-hover:opacity-100 transition-all shrink-0 mt-0.5"
                      title={t('funil.lista.renomear')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Stats */}
                <div className="flex gap-3 text-2xs text-rl-muted">
                  <span className="flex items-center gap-1">
                    <GitFork className="w-3 h-3" />
                    {t(scenCount === 1 ? 'funil.lista.cenarios.um' : 'funil.lista.cenarios.outros', { n: scenCount })}
                  </span>
                  <span className="flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    {t(totalNodes === 1 ? 'funil.lista.nos.um' : 'funil.lista.nos.outros', { n: totalNodes })}
                  </span>
                </div>

                <p className="text-2xs text-rl-muted/70">
                  {t('funil.lista.editadoEm', { data: fmtDate(f.updatedAt) })}
                </p>

                {/* Actions */}
                <div className="flex items-center gap-1.5 pt-1 border-t border-rl-border mt-auto">
                  <button
                    onClick={() => onOpen(f.id)}
                    className="flex-1 btn-primary text-xs py-1.5 px-3"
                  >
                    {t('comum.abrir')}
                  </button>
                  <button
                    onClick={() => onDuplicate(f.id)}
                    title={t('funil.lista.duplicar')}
                    className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all border border-transparent hover:border-rl-border"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onDelete(f.id)}
                    title={t('funil.lista.excluir')}
                    className="p-1.5 rounded-lg text-rl-muted hover:text-rl-red hover:bg-rl-red/10 transition-all border border-transparent hover:border-rl-red/20"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Main FunilCanvas ─────────────────────────────────────────────────────────
export default function FunilCanvas() {
  const { openSidebar } = useOutletContext()
  const { toast, showToast } = useToast()
  const { t } = useI18n()

  // ── Funnel library state ─────────────────────────────────────────────────────
  const [funnels,         setFunnels]         = useState(() => initFunnels())
  const [activeFunnelId,  setActiveFunnelId]  = useState(null)
  const [activeScenId,    setActiveScenId]    = useState(null)
  const [renamingFunnel,  setRenamingFunnel]  = useState(false)
  const [funnelNameDraft, setFunnelNameDraft] = useState('')

  // ── View ────────────────────────────────────────────────────────────────────
  const [view, setView] = useState('canvas')

  // ── Canvas interaction ──────────────────────────────────────────────────────
  const [dragState,      setDragState]      = useState(null)
  const [connectingFrom, setConnectingFrom] = useState(null)
  const [selectedConnId, setSelectedConnId] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [editNode,       setEditNode]       = useState(null)
  // Zoom do canvas: 0.4x até 2x. Default 1x. Influencia o transform do
  // .canvas-inner e a divisão dos cursores nos handlers de mouse.
  const [zoom,           setZoom]           = useState(1)
  const ZOOM_MIN = 0.4
  const ZOOM_MAX = 2
  const ZOOM_STEP = 0.1
  function zoomIn()    { setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2))) }
  function zoomOut()   { setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2))) }
  function zoomReset() { setZoom(1) }

  const canvasRef = useRef(null)
  const saveTimer = useRef(null)

  // ── Derived ──────────────────────────────────────────────────────────────────
  const activeFunnel   = funnels.find(f => f.id === activeFunnelId) ?? null
  const scenarios      = activeFunnel?.scenarios ?? []
  const activeId       = activeScenId
  const activeScenario = scenarios.find(s => s.id === activeId) ?? scenarios[0] ?? null


  const funnelMetrics = useMemo(
    () => computeMetrics(activeScenario),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(activeScenario)]
  )

  // ── Persistence (debounced) ──────────────────────────────────────────────────
  function debouncedSave(nextFunnels) {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => saveFunnelsToLS(nextFunnels), 400)
  }

  // ── Funnel CRUD ───────────────────────────────────────────────────────────────
  function createFunnel() {
    const id      = crypto.randomUUID()
    const scen    = makeScenario(t('funil.cenarios.nomePadrao', { n: 1 }))
    const num     = funnels.length + 1
    const funnel  = {
      id,
      name:      t('funil.lista.nomePadrao', { n: num }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      scenarios: [scen],
    }
    setFunnels(prev => { const next = [...prev, funnel]; debouncedSave(next); return next })
    openFunnel(funnel)
  }

  function openFunnel(funnel) {
    setActiveFunnelId(funnel.id)
    setActiveScenId(funnel.scenarios?.[0]?.id ?? null)
    setView('canvas')
    setDragState(null); setConnectingFrom(null)
    setSelectedConnId(null); setSelectedNodeId(null); setEditNode(null)
  }

  function closeFunnel() {
    setActiveFunnelId(null); setActiveScenId(null)
  }

  function renameFunnel(funnelId, newName) {
    setFunnels(prev => {
      const next = prev.map(f => f.id === funnelId
        ? { ...f, name: newName.trim() || f.name, updatedAt: new Date().toISOString() }
        : f)
      debouncedSave(next); return next
    })
  }

  function duplicateFunnel(funnelId) {
    const src = funnels.find(f => f.id === funnelId)
    if (!src) return
    const newId = crypto.randomUUID()
    const newScenarios = (src.scenarios ?? []).map(s => {
      const nodeMap = new Map()
      const newNodes = (s.nodes ?? []).map(n => { const nid = crypto.randomUUID(); nodeMap.set(n.id, nid); return { ...n, id: nid } })
      const newConns = (s.connections ?? []).map(c => ({ ...c, id: crypto.randomUUID(), fromId: nodeMap.get(c.fromId) ?? c.fromId, toId: nodeMap.get(c.toId) ?? c.toId }))
      return { ...s, id: crypto.randomUUID(), nodes: newNodes, connections: newConns }
    })
    const copy = { id: newId, name: t('funil.lista.copia', { nome: src.name }), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), scenarios: newScenarios }
    setFunnels(prev => { const next = [...prev, copy]; debouncedSave(next); return next })
    showToast(t('funil.lista.duplicado'))
  }

  function deleteFunnel(funnelId) {
    if (!window.confirm(t('funil.lista.confirmarExcluir'))) return
    setFunnels(prev => { const next = prev.filter(f => f.id !== funnelId); debouncedSave(next); return next })
    if (activeFunnelId === funnelId) closeFunnel()
  }

  // ── Patch active funnel helper ────────────────────────────────────────────────
  function patchActiveFunnel(fn) {
    if (!activeFunnelId) return
    setFunnels(prev => {
      const next = prev.map(f => f.id !== activeFunnelId ? f : { ...fn(f), updatedAt: new Date().toISOString() })
      debouncedSave(next); return next
    })
  }

  // ── Scenario mutators ─────────────────────────────────────────────────────────
  function patchScenario(scenId, fn) {
    patchActiveFunnel(f => ({ ...f, scenarios: f.scenarios.map(s => s.id === scenId ? fn(s) : s) }))
  }

  function addNode(type, x, y) {
    if (TRAFFIC_TYPES.includes(type)) {
      const hasSameType = activeScenario?.nodes.some(n => n.type === type)
      if (hasSameType) { showToast(t('funil.conexao.trafegoDuplicado', { tipo: t(getNodeDef(type).label) }), 'error'); return }
    }
    const def     = getNodeDef(type)
    const newNode = { id: crypto.randomUUID(), type, label: t(def.label), x: Math.max(0, x - NODE_W / 2), y: Math.max(0, y - NODE_H / 2), conversionRate: DEFAULT_CONV[type] ?? 100, notes: '' }
    patchScenario(activeId, s => ({ ...s, nodes: [...s.nodes, newNode] }))
  }

  function updateNode(nodeId, patch) {
    patchScenario(activeId, s => ({ ...s, nodes: s.nodes.map(n => n.id === nodeId ? { ...n, ...patch } : n) }))
  }

  function deleteNode(nodeId) {
    patchScenario(activeId, s => ({ ...s, nodes: s.nodes.filter(n => n.id !== nodeId), connections: s.connections.filter(c => c.fromId !== nodeId && c.toId !== nodeId) }))
    if (selectedNodeId === nodeId) setSelectedNodeId(null)
    if (connectingFrom?.nodeId === nodeId) setConnectingFrom(null)
  }

  function addConnection(fromId, fromPort, toId) {
    if (fromId === toId) { setConnectingFrom(null); return }
    const conns = activeScenario.connections
    // Each output port may have only one outgoing connection
    if (conns.some(c => c.fromId === fromId && (c.fromPort || 'yes') === fromPort)) {
      showToast(t('funil.conexao.portaOcupada'), 'error'); setConnectingFrom(null); return
    }
    if (conns.some(c => c.fromId === fromId && (c.fromPort || 'yes') === fromPort && c.toId === toId)) {
      showToast(t('funil.conexao.jaExiste'), 'error'); setConnectingFrom(null); return
    }
    if (canReach(toId, fromId, conns)) { showToast(t('funil.conexao.circular'), 'error'); setConnectingFrom(null); return }
    patchScenario(activeId, s => ({ ...s, connections: [...s.connections, { id: crypto.randomUUID(), fromId, fromPort, toId }] }))
    setConnectingFrom(null)
  }

  function deleteConnection(connId) {
    patchScenario(activeId, s => ({ ...s, connections: s.connections.filter(c => c.id !== connId) }))
    setSelectedConnId(null)
  }

  function updateCalc(field, value) {
    patchScenario(activeId, s => ({ ...s, calc: { ...s.calc, [field]: value } }))
  }

  // ── Scenario management ──────────────────────────────────────────────────────
  function addScenario() {
    if (scenarios.length >= MAX_SCENARIOS) { showToast(t('funil.cenarios.maximo', { max: MAX_SCENARIOS }), 'error'); return }
    const s = makeScenario(t('funil.cenarios.nomePadrao', { n: scenarios.length + 1 }))
    patchActiveFunnel(f => ({ ...f, scenarios: [...f.scenarios, s] }))
    setActiveScenId(s.id)
  }

  function duplicateScenario() {
    if (scenarios.length >= MAX_SCENARIOS) { showToast(t('funil.cenarios.maximo', { max: MAX_SCENARIOS }), 'error'); return }
    const src = activeScenario
    const dup = { ...JSON.parse(JSON.stringify(src)), id: crypto.randomUUID(), name: t('funil.cenarios.copia', { nome: src.name }) }
    patchActiveFunnel(f => ({ ...f, scenarios: [...f.scenarios, dup] }))
    setActiveScenId(dup.id)
  }

  function deleteScenario(id) {
    if (scenarios.length <= 1) { showToast(t('funil.cenarios.minimo'), 'error'); return }
    const next    = scenarios.filter(s => s.id !== id)
    const nextAct = id === activeId ? next[0].id : activeId
    patchActiveFunnel(f => ({ ...f, scenarios: next }))
    setActiveScenId(nextAct)
  }

  function renameScenario(id, name) {
    patchScenario(id, s => ({ ...s, name: name.trim() || s.name }))
  }

  function switchScenario(id) {
    setActiveScenId(id); setSelectedNodeId(null); setSelectedConnId(null); setConnectingFrom(null)
  }

  // ── Canvas mouse events ──────────────────────────────────────────────────────
  // Converte coordenadas de tela em coordenadas lógicas do canvas
  // (canvas-inner). Como o canvas-inner usa transform:scale(zoom) com
  // origem em 0,0, o offset vindo de scrollLeft/Top já está em pixels
  // de tela e precisa ser dividido pelo zoom para virar coord lógica.
  function screenToCanvas(e) {
    const canvas = canvasRef.current
    const rect   = canvas.getBoundingClientRect()
    const x = (e.clientX - rect.left + canvas.scrollLeft) / zoom
    const y = (e.clientY - rect.top  + canvas.scrollTop)  / zoom
    return { x, y }
  }

  function onNodeMouseDown(e, node) {
    e.preventDefault()
    e.stopPropagation()
    if (connectingFrom) { addConnection(connectingFrom.nodeId, connectingFrom.port, node.id); return }
    const { x, y } = screenToCanvas(e)
    setDragState({
      nodeId: node.id,
      startMouseX: x,
      startMouseY: y,
      origNodeX: node.x,
      origNodeY: node.y,
    })
    setSelectedNodeId(node.id)
    setSelectedConnId(null)
  }

  function onCanvasMouseMove(e) {
    if (!dragState) return
    const { x: mx, y: my } = screenToCanvas(e)
    const dx = mx - dragState.startMouseX
    const dy = my - dragState.startMouseY
    updateNode(dragState.nodeId, {
      x: Math.max(0, dragState.origNodeX + dx),
      y: Math.max(0, dragState.origNodeY + dy),
    })
  }

  function onCanvasMouseUp() {
    setDragState(null)
  }

  function onCanvasDrop(e) {
    e.preventDefault()
    const type = e.dataTransfer.getData('nodeType')
    if (!type) return
    const { x, y } = screenToCanvas(e)
    addNode(type, x, y)
  }

  function onCanvasClick(e) {
    if (e.target === canvasRef.current || e.target.closest('.canvas-inner')) {
      if (connectingFrom) { setConnectingFrom(null); return }
      setSelectedNodeId(null)
      setSelectedConnId(null)
    }
  }

  // Listen for custom conversionRate update events from the node's inline input
  useEffect(() => {
    function handleNodeUpdate(e) {
      const { id, conversionRate } = e.detail
      updateNode(id, { conversionRate })
    }
    document.addEventListener('nodeUpdate', handleNodeUpdate)
    return () => document.removeEventListener('nodeUpdate', handleNodeUpdate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFunnelId, activeScenId])

  // ── Keyboard shortcuts ───────────────────────────────────────────────────────
  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') {
        setConnectingFrom(null)
        setSelectedConnId(null)
        setSelectedNodeId(null)
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        if (selectedConnId) deleteConnection(selectedConnId)
        else if (selectedNodeId) deleteNode(selectedNodeId)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConnId, selectedNodeId])

  // ── Render ───────────────────────────────────────────────────────────────────
  const VIEW_TABS = [
    { id: 'canvas',    label: t('funil.cabecalho.abas.canvas') },
    { id: 'metrics',   label: t('funil.cabecalho.abas.metricas') },
    { id: 'scenarios', label: t('funil.cabecalho.abas.cenarios') },
  ]

  return (
    <>


      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">

        {/* Mobile top bar */}
        <div className="lg:hidden sticky top-0 z-40 flex items-center gap-3 px-4 h-14 border-b border-rl-border bg-rl-bg/90 backdrop-blur-xl shrink-0">
          <button onClick={openSidebar} className="p-2 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all">
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-gradient-rl flex items-center justify-center">
              <GitFork className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-bold text-rl-text text-sm">
              {activeFunnel ? activeFunnel.name : t('funil.titulo')}
            </span>
          </div>
        </div>

        {/* ── LIBRARY view (no active funnel) ───────────────────────────────── */}
        {!activeFunnelId && (
          <>
            {/* Header */}
            <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 border-b border-rl-border bg-rl-surface">
              <div className="hidden lg:flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-gradient-rl flex items-center justify-center">
                  <GitFork className="w-3.5 h-3.5 text-white" />
                </div>
                <span className="font-bold text-sm text-rl-text">{t('funil.titulo')}</span>
              </div>
            </div>
            <FunnelList
              funnels={funnels}
              onOpen={id => { const f = funnels.find(x => x.id === id); if (f) openFunnel(f) }}
              onCreate={createFunnel}
              onDuplicate={duplicateFunnel}
              onRename={renameFunnel}
              onDelete={deleteFunnel}
            />
          </>
        )}

        {/* ── CANVAS view (active funnel open) ──────────────────────────────── */}
        {activeFunnelId && activeScenario && (
          <>
            {/* Header */}
            <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 border-b border-rl-border bg-rl-surface">

              {/* Back + funnel name */}
              <button
                onClick={closeFunnel}
                className="hidden lg:flex items-center gap-1.5 text-rl-muted hover:text-rl-text transition-colors group"
                title={t('funil.cabecalho.voltarLista')}
              >
                <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                <span className="text-xs font-medium">{t('funil.cabecalho.funis')}</span>
              </button>

              <div className="hidden lg:block w-px h-5 bg-rl-border" />

              {/* Funnel name (inline editable) */}
              {renamingFunnel ? (
                <input
                  value={funnelNameDraft}
                  onChange={e => setFunnelNameDraft(e.target.value)}
                  onBlur={() => { renameFunnel(activeFunnelId, funnelNameDraft); setRenamingFunnel(false) }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { renameFunnel(activeFunnelId, funnelNameDraft); setRenamingFunnel(false) }
                    if (e.key === 'Escape') setRenamingFunnel(false)
                  }}
                  className="text-sm font-bold text-rl-text bg-transparent border-b border-rl-purple outline-none w-48"
                  autoFocus
                />
              ) : (
                <button
                  onClick={() => { setFunnelNameDraft(activeFunnel.name); setRenamingFunnel(true) }}
                  className="hidden lg:flex items-center gap-1.5 group"
                  title={t('funil.cabecalho.renomearFunil')}
                >
                  <span className="text-sm font-bold text-rl-text">{activeFunnel.name}</span>
                  <Pencil className="w-3 h-3 text-rl-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              )}

              <div className="hidden lg:block w-px h-5 bg-rl-border" />

              {/* View tabs */}
              <div className="flex items-center gap-0.5 p-0.5 bg-rl-bg rounded-lg border border-rl-border">
                {VIEW_TABS.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setView(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                      view === tab.id ? 'bg-rl-card shadow text-rl-text' : 'text-rl-muted hover:text-rl-text'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="w-px h-5 bg-rl-border" />

              {/* Scenario tabs */}
              <div className="flex items-center gap-1">
                {scenarios.map(s => (
                  <button
                    key={s.id}
                    onClick={() => switchScenario(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                      s.id === activeId
                        ? 'bg-rl-purple/10 border-rl-purple/30 text-rl-purple'
                        : 'border-transparent text-rl-muted hover:text-rl-text hover:bg-rl-surface'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
                {scenarios.length < MAX_SCENARIOS && (
                  <button onClick={addScenario} className="p-1.5 rounded-lg text-rl-muted hover:text-rl-text hover:bg-rl-surface transition-all" title={t('funil.cenarios.adicionar')}>
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex-1" />

              {/* Keyboard hints */}
              {view === 'canvas' && (
                <div className="hidden xl:flex items-center gap-3 text-2xs text-rl-muted">
                  <span className="text-rl-green font-medium">{t('funil.no.sim')}</span><span>{t('funil.cabecalho.convertidos')}</span>
                  <span className="text-rl-red font-medium">{t('funil.no.nao')}</span><span>{t('funil.cabecalho.naoConvertidos')}</span>
                  <span>{t('funil.cabecalho.duploClique')}</span>
                  <span>{t('funil.cabecalho.del')}</span>
                  <span>{t('funil.cabecalho.esc')}</span>
                </div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 flex min-h-0">

              {/* Palette (canvas view only) */}
              {view === 'canvas' && (
                <PalettePanel onAddNode={(type) => {
                  const canvas = canvasRef.current
                  const x = canvas ? canvas.scrollLeft + canvas.clientWidth / 2 : 300
                  const y = canvas ? canvas.scrollTop  + canvas.clientHeight / 2 : 200
                  addNode(type, x, y)
                }} />
              )}

              {/* Canvas */}
              {view === 'canvas' && (
                <div
                  ref={canvasRef}
                  className="flex-1 relative canvas-grid"
                  style={{ overflow: dragState ? 'hidden' : 'auto', cursor: connectingFrom ? 'crosshair' : 'default' }}
                  onMouseMove={onCanvasMouseMove}
                  onMouseUp={onCanvasMouseUp}
                  onMouseLeave={onCanvasMouseUp}
                  onDragOver={e => e.preventDefault()}
                  onDrop={onCanvasDrop}
                  onClick={onCanvasClick}
                >
                  {/* Controles de zoom — sticky no canto superior direito do canvas */}
                  <div
                    className="absolute top-3 right-3 z-30 flex items-center gap-1 bg-rl-card border border-rl-border rounded-xl shadow-md p-1"
                    style={{ pointerEvents: 'auto' }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={zoomOut}
                      disabled={zoom <= ZOOM_MIN + 0.001}
                      title={t('funil.zoom.diminuir')}
                      aria-label={t('funil.zoom.diminuirAria')}
                      className="p-1.5 rounded-lg text-rl-muted hover:text-rl-purple hover:bg-rl-purple/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      onClick={zoomReset}
                      title={t('funil.zoom.resetar')}
                      className="px-2 py-1 rounded-lg text-xs font-semibold tabular-nums text-rl-text hover:bg-rl-surface transition-all min-w-[44px]"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      onClick={zoomIn}
                      disabled={zoom >= ZOOM_MAX - 0.001}
                      title={t('funil.zoom.aumentar')}
                      aria-label={t('funil.zoom.aumentarAria')}
                      className="p-1.5 rounded-lg text-rl-muted hover:text-rl-purple hover:bg-rl-purple/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <div className="w-px h-5 bg-rl-border mx-0.5" />
                    <button
                      onClick={zoomReset}
                      title={t('funil.zoom.ajustar')}
                      aria-label={t('funil.zoom.resetarAria')}
                      className="p-1.5 rounded-lg text-rl-muted hover:text-rl-purple hover:bg-rl-purple/10 transition-all"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {/* Spacer: define a área de scroll igual ao tamanho visual
                      após o zoom. O canvas-inner é o que de fato é escalado
                      via transform — mantém suas coords originais 0..CANVAS_*
                      para que os nós sejam posicionados sem precisar
                      recalcular tudo. */}
                  <div
                    style={{
                      width:  CANVAS_W * zoom,
                      height: CANVAS_H * zoom,
                      position: 'relative',
                    }}
                  >
                  <div
                    className="canvas-inner"
                    style={{
                      width: CANVAS_W,
                      height: CANVAS_H,
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      transform: `scale(${zoom})`,
                      transformOrigin: '0 0',
                    }}
                  >
                    <SVGConnections
                      connections={activeScenario.connections}
                      nodes={activeScenario.nodes}
                      selectedConnId={selectedConnId}
                      onSelectConn={id => { setSelectedConnId(id); setSelectedNodeId(null) }}
                    />
                    {activeScenario.nodes.map(node => {
                      const stage = funnelMetrics.stages.find(s => s.node.id === node.id)
                      const totalBudget = funnelMetrics.summary?.totalBudget ?? 0
                      const nodeCpl = (node.type === 'optinpage' && stage?.converted > 0 && totalBudget > 0)
                        ? totalBudget / stage.converted
                        : null
                      return (
                        <div key={node.id} className="group">
                          <FunnelNode
                            node={node}
                            isSelected={selectedNodeId === node.id}
                            isConnecting={connectingFrom?.nodeId === node.id}
                            connectingFrom={connectingFrom}
                            visitorCount={stage?.visitors}
                            convertedCount={stage?.converted}
                            cpl={nodeCpl}
                            onMouseDown={e => onNodeMouseDown(e, node)}
                            onOutputPortClick={port => {
                              if (connectingFrom?.nodeId === node.id) { setConnectingFrom(null); return }
                              if (connectingFrom) { addConnection(connectingFrom.nodeId, connectingFrom.port, node.id); return }
                              setConnectingFrom({ nodeId: node.id, port })
                            }}
                            onInputPortClick={() => {
                              if (connectingFrom && connectingFrom.nodeId !== node.id)
                                addConnection(connectingFrom.nodeId, connectingFrom.port, node.id)
                            }}
                            onDoubleClick={() => setEditNode(node)}
                            onDelete={() => deleteNode(node.id)}
                          />
                        </div>
                      )
                    })}
                    {activeScenario.nodes.length === 0 && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <GitFork className="w-12 h-12 text-rl-muted/30 mb-3" />
                        <h3 className="text-base font-semibold text-rl-muted/60 mb-1">{t('funil.vazio.titulo')}</h3>
                        <p className="text-sm text-rl-muted/40 mb-4">{t('funil.vazio.dica')}</p>
                        <div className="pointer-events-auto flex gap-2">
                          <button onClick={() => addNode('meta', 300, 200)} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rl-card border border-rl-blue/30 text-sm font-semibold text-rl-blue hover:bg-rl-blue/10 transition-all shadow-sm">
                            <NodeIcon type="meta" size={18} /> Meta Ads
                          </button>
                          <button onClick={() => addNode('google', 520, 200)} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rl-card border border-rl-red/30 text-sm font-semibold text-rl-red hover:bg-rl-red/10 transition-all shadow-sm">
                            <NodeIcon type="google" size={18} /> Google Ads
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              )}

              {view === 'metrics' && (
                <div className="flex-1 overflow-hidden flex flex-col">
                  <MetricsView metrics={funnelMetrics} scenarioName={activeScenario.name} />
                </div>
              )}

              {view === 'scenarios' && (
                <div className="flex-1 overflow-hidden flex flex-col">
                  <ScenariosView
                    scenarios={scenarios}
                    activeId={activeId}
                    onSwitch={switchScenario}
                    onDuplicate={duplicateScenario}
                    onDelete={deleteScenario}
                    onRename={renameScenario}
                  />
                </div>
              )}

              {/* Calculator sidebar */}
              <CalcSidebar
                scenario={activeScenario}
                metrics={funnelMetrics}
                onUpdateCalc={updateCalc}
              />
            </div>
          </>
        )}
      </div>

      {/* Node edit modal */}
      {editNode && (
        <NodeEditModal
          node={editNode}
          onSave={patch => updateNode(editNode.id, patch)}
          onClose={() => setEditNode(null)}
        />
      )}

      <Toast toast={toast} />
    </>
  )
}
