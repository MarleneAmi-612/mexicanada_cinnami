/**
 * ============================================================================
 * COMPONENTE: ArtisanalDecorations
 * ============================================================================
 * Qué hace:
 * Provee detalles artesanales sutiles inspirados en talavera y bordado popular
 * mexicano para la pantalla de Bienvenida y el Registro Guiado:
 *  1) Cenefa geométrica superior/inferior en los colores de THEME_CONFIG.
 *  2) Ilustración botánica en arco y acentos para las demás pantallas.
 *
 * Qué es personalizable:
 * Cada bloque está aislado y marcado para reemplazar fácilmente el SVG inline
 * por archivos .svg exportados desde Figma cuando estén listos.
 */

import { useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';

/**
 * Cenefa geométrica de triángulos y arcos para los bordes superior e inferior.
 * // [ESPACIO PREPARADO PARA SVG DE FIGMA]: Reemplazar este SVG por <img src="/images/decor/cenefa.svg" ... />
 */
export function CenefaTrim({ position = 'top' }) {
  const { primary, secondary } = THEME_CONFIG.colors;

  return (
    <div
      aria-hidden="true"
      className={`w-full overflow-hidden select-none pointer-events-none ${
        position === 'bottom' ? 'rotate-180' : ''
      }`}
    >
      <svg className="block h-7 w-full sm:h-8">
        <defs>
          <pattern
            id={`cenefa-pattern-${position}`}
            x="0"
            y="0"
            width="48"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 3 L4 10 L8 3 Z M8 3 L12 10 L16 3 Z M16 3 L20 10 L24 3 Z M24 3 L28 10 L32 3 Z M32 3 L36 10 L40 3 Z M40 3 L44 10 L48 3 Z" fill={primary} />
            <path d="M0 12 H48" stroke={primary} strokeOpacity="0.35" strokeWidth="1" />
            <path d="M5 27 A19 19 0 0 1 43 27" fill="none" stroke={primary} strokeWidth="2" />
            <path d="M10 27 A14 14 0 0 1 38 27" fill="none" stroke={secondary} strokeWidth="1.5" />
            <path d="M20 27 A4 4 0 0 1 28 27" fill="none" stroke={primary} strokeWidth="1.5" />
            <circle cx="5" cy="17" r="1.4" fill={secondary} />
            <circle cx="43" cy="17" r="1.4" fill={secondary} />
          </pattern>
        </defs>
        <rect x="0" y="0" width="100%" height="100%" fill={`url(#cenefa-pattern-${position})`} />
      </svg>
    </div>
  );
}

/**
 * Ilustración botánica en arco para la composición editorial de bienvenida.
 */
export function BotanicalArch({ className = '' }) {
  const { canvas, border, primary, secondary, positive } = THEME_CONFIG.colors;

  return (
    <div aria-hidden="true" className={`shrink-0 ${className}`}>
      <svg viewBox="0 0 320 280" className="h-auto w-full" fill="none">
        <path
          d="M28 268 V150 A132 132 0 0 1 292 150 V268 Z"
          fill={canvas}
          fillOpacity="0.42"
          stroke={border}
          strokeWidth="2"
        />
        <path d="M40 268 V151 A120 120 0 0 1 280 151 V268" stroke={border} strokeOpacity="0.55" strokeWidth="1" />

        <path d="M95 264 C102 221 112 177 102 121" stroke={positive} strokeWidth="3" strokeLinecap="round" />
        <path d="M222 264 C204 220 189 177 202 112" stroke={positive} strokeWidth="3" strokeLinecap="round" />
        <path d="M159 265 C153 216 160 173 159 137" stroke={positive} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M100 217 C127 206 138 194 155 175 M213 221 C188 207 178 194 162 178 M107 174 C126 168 139 157 153 143 M201 177 C185 165 174 153 163 139" stroke={positive} strokeWidth="2" strokeLinecap="round" />

        <path d="M121 205 C94 203 81 184 90 170 C108 174 120 188 121 205 Z M130 192 C132 168 150 157 164 168 C158 185 145 194 130 192 Z" fill={positive} />
        <path d="M190 211 C215 205 230 186 220 173 C203 179 192 195 190 211 Z M183 184 C181 161 164 150 150 160 C155 176 169 186 183 184 Z" fill={positive} />
        <path d="M148 225 C127 222 116 208 123 198 C138 201 147 211 148 225 Z M170 231 C190 226 202 212 195 201 C181 204 171 215 170 231 Z" fill={positive} />

        <path d="M100 125 C82 113 78 89 91 80 C107 92 111 108 100 125 Z M105 120 C117 99 139 94 148 108 C137 122 120 128 105 120 Z" fill={secondary} />
        <path d="M202 116 C185 101 186 78 202 72 C216 87 216 103 202 116 Z M204 113 C219 94 241 94 247 109 C234 121 218 124 204 113 Z" fill={secondary} />
        <path d="M159 145 C138 133 136 108 151 99 C169 111 173 128 159 145 Z M161 140 C177 119 199 120 206 135 C193 148 176 151 161 140 Z" fill={secondary} />
        <circle cx="159" cy="132" r="5" fill={primary} />

        <path d="M73 221 C47 214 47 194 62 192 C80 194 83 207 73 221 C58 233 43 225 48 215" stroke={primary} strokeWidth="3" strokeLinecap="round" />
        <path d="M244 169 C269 161 278 178 266 188 C250 195 241 185 244 169 C257 153 273 158 271 170" stroke={primary} strokeWidth="3" strokeLinecap="round" />
        <path d="M164 247 C183 239 193 251 183 260 C170 266 161 257 164 247 C174 235 187 239 187 249" stroke={primary} strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="71" cy="246" r="3" fill={secondary} />
        <circle cx="246" cy="226" r="3" fill={secondary} />
      </svg>
    </div>
  );
}

export function StorefrontIllustration({ className = '' }) {
  const { canvas, border, primary, secondary, positive } = THEME_CONFIG.colors;

  return (
    <div aria-hidden="true" className={`shrink-0 ${className}`}>
      <svg viewBox="0 0 320 280" className="h-auto w-full" fill="none">
        <path d="M66 258 V119 A94 94 0 0 1 254 119 V258 Z" fill={border} fillOpacity="0.42" />
        <path d="M78 258 V122 A82 82 0 0 1 242 122 V258" stroke={border} strokeWidth="1.5" />

        <circle cx="160" cy="58" r="15" fill={secondary} />
        <path
          d="M160 28 V20 M160 96 V88 M130 58 H122 M198 58 H190 M139 37 L133 31 M187 85 L181 79 M181 37 L187 31 M133 85 L139 79"
          stroke={secondary}
          strokeWidth="2"
          strokeLinecap="round"
        />

        <path d="M70 242 H252 V258 H70 Z" fill="#fffdf9" stroke={primary} strokeWidth="2" />
        <path d="M91 150 H229 V242 H91 Z" fill="#fffdf9" stroke={primary} strokeWidth="2" />
        <path d="M108 184 H157 V216 H108 Z" fill={border} stroke={primary} strokeWidth="2" />
        <path d="M132.5 184 V216 M108 200 H157" stroke={primary} strokeWidth="1.5" />
        <path d="M175 182 H213 V244 H175 Z" fill={canvas} stroke={primary} strokeWidth="1.5" />
        <g>
          <path d="M177 184 H211 V242 H177 Z" fill={secondary} />
          <path d="M181 188 H207 V238 H181 Z" stroke="#d45a4d" strokeWidth="1.2" />
          <circle cx="202" cy="215" r="2" fill={canvas} />
        </g>

        <path d="M86 147 L98 111 H222 L234 147 C232 159 213 161 207 151 C201 161 181 161 175 151 C169 161 149 161 143 151 C137 161 117 161 111 151 C102 160 85 157 86 147 Z" fill={primary} />
        <path d="M105 112 L96 148 H112 L121 112 Z M137 112 L132 151 H149 L151 112 Z M169 112 L170 151 H187 L183 112 Z M201 112 L207 151 H223 L215 112 Z" fill="#fffdf9" />

        <path d="M47 241 C44 224 45 204 43 185" stroke={positive} strokeWidth="3" strokeLinecap="round" />
        <path d="M44 210 C27 207 20 195 25 185 C38 188 45 198 44 210 Z M45 222 C59 217 67 206 62 197 C51 200 44 210 45 222 Z" stroke={positive} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M34 242 H54 L51 254 H37 Z" fill={secondary} />

        <circle cx="33" cy="99" r="3" fill={positive} />
        <circle cx="273" cy="171" r="2.5" fill={primary} />
        <path d="M271 122 L275 130 L283 134 L275 138 L271 146 L267 138 L259 134 L267 130 Z" fill={secondary} />
        <path d="M49 258 H271" stroke={primary} strokeWidth="1.5" />
      </svg>
    </div>
  );
}

export function StorefrontGreeting({ className = '' }) {
  const [videoUnavailable, setVideoUnavailable] = useState(false);

  if (videoUnavailable) {
    return <StorefrontIllustration className={className} />;
  }

  return (
    <video
      aria-hidden="true"
      autoPlay
      disablePictureInPicture
      muted
      playsInline
      preload="auto"
      title="Bienvenida de Mexicanada"
      className={`block h-auto shrink-0 object-contain ${className}`}
      onLoadedMetadata={(event) => {
        event.currentTarget.playbackRate = 0.75;
      }}
      onTimeUpdate={(event) => {
        if (event.currentTarget.currentTime >= 2.4) {
          event.currentTarget.currentTime = 0;
        }
      }}
      onError={() => {
        console.error('No se pudo reproducir el video de bienvenida; se mostrará la tienda estática.');
        setVideoUnavailable(true);
      }}
    >
      <source src="/videos/Animation.mp4" type="video/mp4" />
    </video>
  );
}

/**
 * Ilustración botánica minimalista para esquinas.
 * // [ESPACIO PREPARADO PARA SVG DE FIGMA]: Reemplazar por archivo .svg de esquina botánica exportado de Figma.
 */
export function BotanicalCorner({ corner = 'top-left' }) {
  const { primary, secondary, positive } = THEME_CONFIG.colors;

  const orientationMap = {
    'top-left': 'top-4 left-2',
    'top-right': 'top-4 right-2 -scale-x-100',
    'bottom-left': 'bottom-4 left-2 -scale-y-100',
    'bottom-right': 'bottom-4 right-2 -scale-x-100 -scale-y-100',
  };

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute opacity-85 ${orientationMap[corner] || orientationMap['top-left']}`}
    >
      <svg width="74" height="74" viewBox="0 0 80 80" fill="none">
        {/* Tallo y trazo guía azul cobalto */}
        <path
          d="M10 68 C14 42, 28 24, 58 14"
          stroke={primary}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M14 54 C24 44, 34 40, 46 38"
          stroke={primary}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        {/* Hojas verde bosque */}
        <path
          d="M22 46 C15 36, 19 25, 29 29 C29 38, 26 44, 22 46 Z"
          fill={positive}
          fillOpacity="0.88"
        />
        <path
          d="M34 38 C42 30, 52 33, 49 42 C41 44, 36 42, 34 38 Z"
          fill={positive}
          fillOpacity="0.82"
        />
        <path
          d="M16 58 C8 55, 8 46, 17 48 C20 53, 19 56, 16 58 Z"
          fill={positive}
          fillOpacity="0.75"
        />
        {/* Flor minimalista roja terracota con trazo azul */}
        <circle cx="57" cy="15" r="6" fill={secondary} stroke={primary} strokeWidth="1.2" />
        <circle cx="64" cy="21" r="4.2" fill={secondary} fillOpacity="0.85" stroke={primary} strokeWidth="1.1" />
        <circle cx="51" cy="21" r="4.2" fill={secondary} fillOpacity="0.85" stroke={primary} strokeWidth="1.1" />
        <circle cx="57" cy="18" r="2.2" fill="#ffeed7" />
      </svg>
    </div>
  );
}

/**
 * Separador botánico sutil horizontal entre título y botones.
 * // [ESPACIO PREPARADO PARA SVG DE FIGMA]: Reemplazar por viñeta floral exportada de Figma.
 */
export function BotanicalDivider() {
  const { primary, secondary, positive } = THEME_CONFIG.colors;

  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-3 my-4">
      <span className="h-px w-12 bg-[#163a96]/25" />
      <svg width="36" height="18" viewBox="0 0 36 18" fill="none">
        <path d="M4 9 C9 4, 13 4, 15 9 C13 14, 9 14, 4 9 Z" fill={positive} fillOpacity="0.85" />
        <path d="M32 9 C27 4, 23 4, 21 9 C23 14, 27 14, 32 9 Z" fill={positive} fillOpacity="0.85" />
        <circle cx="18" cy="9" r="4" fill={secondary} stroke={primary} strokeWidth="1.2" />
        <circle cx="18" cy="9" r="1.3" fill="#ffeed7" />
      </svg>
      <span className="h-px w-12 bg-[#163a96]/25" />
    </div>
  );
}
