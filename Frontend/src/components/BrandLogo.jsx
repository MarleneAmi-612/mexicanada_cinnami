/**
 * ============================================================================
 * COMPONENTE: BrandLogo
 * ============================================================================
 * Qué hace:
 * Renderiza el logotipo oficial de MEXICANADA mediante una etiqueta <img>
 * apuntando a las rutas locales preparadas en /public/images/brand/.
 * No dibuja ningún logotipo con SVG ni CSS. Si los archivos PNG aún no han
 * sido cargados en la carpeta, muestra un texto tipográfico limpio dentro del
 * contenedor reservado para evitar íconos rotos en la interfaz.
 *
 * Qué es personalizable:
 * - Las rutas relativas por variante (LOGO_PATHS).
 * - Los tamaños de contenedor por variante (SIZE_CLASSES).
 */

import { useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';

const LOGO_PATHS = {
  horizontal: '/images/brand/logo-horizontal.png',
  vertical: '/images/brand/logo-vertical.png',
  icon: '/images/brand/logo-icon.png',
};

const SIZE_CLASSES = {
  horizontal: 'h-10 w-28 sm:h-12 sm:w-40 lg:h-14 lg:w-44',
  vertical: 'h-24 w-44 sm:h-28 sm:w-52',
  icon: 'h-10 w-10',
};

export default function BrandLogo({ variant = 'horizontal', className = '' }) {
  const [imageError, setImageError] = useState(false);

  const safeVariant = LOGO_PATHS[variant] ? variant : 'horizontal';
  const src = LOGO_PATHS[safeVariant];
  const sizeClass = SIZE_CLASSES[safeVariant];

  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${sizeClass} ${className}`}
    >
      {!imageError ? (
        <img
          src={src}
          alt="Mexicanada"
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span
          className={`font-editorial font-bold tracking-tight select-none whitespace-nowrap ${
            safeVariant === 'vertical' ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'
          }`}
          style={{ color: THEME_CONFIG.colors.primary }}
          aria-label="Mexicanada"
        >
          {safeVariant === 'icon' ? 'M' : 'MEXICANADA'}
        </span>
      )}
    </div>
  );
}
