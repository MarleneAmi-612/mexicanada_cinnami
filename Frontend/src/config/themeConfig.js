/**
 * ============================================================================
 * CONFIGURACIÓN CENTRAL DE IDENTIDAD, TEXTOS Y DATOS DEMO — MEXICANADA
 * ============================================================================
 * Edita este archivo para personalizar colores, tipografías, mensajes de la
 * interfaz, prompts rápidos y datos iniciales de demostración sin modificar
 * la lógica de los componentes.
 */

export const THEME_CONFIG = {
  brand: {
    name: 'MEXICANADA',
    tagline: 'Tu mostrador digital sin comisiones',
    demoPin: '1234',
    defaultBusinessName: 'Ej. Taquería La Güera',
    defaultOwnerName: 'Ej. Lupita',
  },

  colors: {
    canvas: 'var(--color-canvas)', // Fondo general definido en index.css
    surface: '#fff8ee',       // Superficie suave para tarjetas Bento
    surfaceCard: '#fffdf9',   // Tarjeta elevada de alto contraste
    primary: '#163a96',       // Azul cobalto profundo (CTAs y acentos de marca)
    secondary: '#a6160b',     // Rojo terracota (palabras en cursiva y bordes)
    positive: '#094909',      // Verde bosque (confirmación CoDi y detalles botánicos)
    ink: '#2C221E',           // Café carbón oscuro (texto principal)
    inkMuted: '#6A5B53',      // Café suave para subtítulos y etiquetas
    border: '#E5D0B4',        // Borde cálido artesanal
  },

  fonts: {
    display: "'Playfair Display', Georgia, serif",
    body: "'Inria Serif', Georgia, serif",
  },

  copy: {
    welcome: {
      eyebrow: 'Punto de venta modular para México',
      headlineLead: 'Cobra rápido.',
      headlineAccent: 'Sin comisiones.',
      subtitle:
        'Arma tu mostrador en menos de un minuto. Acepta pagos CoDi al instante y lleva tus cuentas claras desde el celular.',
      createCta: 'Crear mi espacio - Demo',
      loginCta: 'Entrar a mi negocio - Demo',
      description:
        'MEXICANADA es un punto de venta modular y sin comisiones que te permite cobrar con CoDi, llevar tu inventario y ver tus ganancias desde el celular',
    },

    pinLogin: {
      titleLead: 'Entra a tu',
      titleAccent: 'mostrador',
      subtitle: 'Ingresa tu PIN de 4 dígitos para abrir la caja',
      demoButton: 'Usar PIN demo: 1234',
      errorMessage: 'Ese PIN no coincide. Intenta de nuevo o usa el PIN demo 1234.',
      backButton: 'Volver al inicio',
    },

    onboarding: {
      backButton: 'Atrás',
      continueButton: 'Continuar',
      successMessages: [
        '¡Luce genial! El nombre de tu negocio quedó registrado.',
        '¡Chulada de nombre! Ya quedó guardado.',
        '¡PIN listo! Tu acceso quedó configurado.',
        '¡Qué buena idea! Tu mensaje quedó registrado.',
      ],
      steps: {
        businessName: {
          titleLead: '¿Cómo se llama tu',
          titleAccent: 'negocio?',
          placeholder: 'Ej. Taquería El Sol, Abarrotes Doña Mary...',
          helper: 'Así aparecerá en tu tablero y en tus comprobantes de cobro.',
        },
        ownerName: {
          titleLead: '¿Cuál es tu',
          titleAccent: 'nombre?',
          placeholder: 'Ej. Lupita, Don Beto, Sofía...',
          helper: 'Para saludarte al abrir tu caja cada día.',
        },
        pinSetup: {
          titleLead: 'Crearemos un PIN de 4 dígitos para',
          titleAccent: 'entrar',
          subtitle: 'Escribe los 4 dígitos que desees',
          helper: 'Usa un número fácil de recordar para desbloquear tu caja rápido.',
        },
        aiDiscovery: {
          titleLead: '¿Qué vendes y qué te gustaría',
          titleAccent: 'controlar hoy?',
          placeholder:
            'Cuéntame con tus palabras: qué productos o servicios ofreces y qué te cuesta más trabajo llevar al día...',
          micIdleLabel: 'Toca para dictar con tu voz',
          micListeningLabel: 'Escuchando... toca para detener',
          micHint: 'O elige una de estas ideas rápidas:',
          analyzeCta: 'Armar mi mostrador',
        },
      },
      quickPrompts: [
        'Vendo tacos y atole, quiero cobrar rápido',
        'Tengo tiendita y quiero cuidar mi inventario',
        'Cobro servicios y quiero ver mis ganancias',
      ],
    },

    proposal: {
      loadingTitle: 'Armando tu mostrador a la medida...',
      loadingSubtitle: 'Estamos seleccionando las herramientas ideales según lo que nos contaste.',
      titleLead: 'Preparamos esto para',
      subtitle: 'Enciende o apaga las piezas que necesites. Siempre podrás ajustarlas después.',
      approveCta: 'Aprobar y abrir mi espacio',
    },

    dashboard: {
      codiActiveLabel: 'CoDi activo sin comisión',
      todayRevenueLabel: 'Cobrado hoy',
      checkoutCtaPrefix: 'Cobrar',
      checkoutCtaSuffix: 'con CoDi',
      emptyCartText: 'Agrega productos del mostrador para iniciar un cobro',
      addProductTitle: 'Nuevo producto rápido',
    },

    codiModal: {
      titleLead: 'Cobro con',
      titleAccent: 'CoDi',
      pendingStatus: 'Pendiente de pago',
      confirmedStatus: '¡Pago Confirmado!',
      instruction:
        'Pide a tu cliente que escanee este código QR desde la app de su banco. El dinero cae directo a tu cuenta sin comisiones.',
      simulateWebhookCta: '[Simular Webhook de Pago Confirmado]',
      doneCta: 'Listo, volver al mostrador',
    },

    spotlightTour: [
      {
        id: 'products',
        targetAttr: 'tour-products',
        stepLabel: 'Paso 1 de 3',
        title: 'Agrega productos a la cuenta',
        description:
          'Toca el botón + en cualquier producto para sumarlo al pedido actual o registra uno nuevo al momento.',
        cta: 'Entendido',
      },
      {
        id: 'checkout',
        targetAttr: 'tour-checkout',
        stepLabel: 'Paso 2 de 3',
        title: 'Genera el cobro CoDi',
        description:
          'Cuando el pedido esté listo, toca aquí para mostrar el código QR de CoDi y cobrar sin pagar comisiones.',
        cta: 'Entendido',
      },
      {
        id: 'revenue',
        targetAttr: 'tour-revenue',
        stepLabel: 'Paso 3 de 3',
        title: 'Mira tus ingresos confirmados',
        description:
          'Cada pago confirmado se suma en tiempo real a tu corte del día y descuenta el inventario automáticamente.',
        cta: '¡Listo, a vender!',
      },
    ],
  },

  initialData: {
    todayRevenue: 1450.0,
    products: [
      {
        id: 'prod-1',
        name: 'Orden de Tacos al Pastor (4 pzas)',
        price: 75,
        stock: 28,
        category: 'Antojitos',
      },
      {
        id: 'prod-2',
        name: 'Atole de Guayaba (Vaso 1/2 L)',
        price: 35,
        stock: 16,
        category: 'Bebidas',
      },
      {
        id: 'prod-3',
        name: 'Gringa de Pastor con Quesillo',
        price: 90,
        stock: 12,
        category: 'Especiales',
      },
      {
        id: 'prod-4',
        name: 'Agua Fresca de Horchata',
        price: 30,
        stock: 22,
        category: 'Bebidas',
      },
      {
        id: 'prod-5',
        name: 'Quesadilla de Chicharrón',
        price: 45,
        stock: 5,
        category: 'Antojitos',
      },
      {
        id: 'prod-6',
        name: 'Refresco de Vidrio 355 ml',
        price: 25,
        stock: 34,
        category: 'Bebidas',
      },
    ],
    initialTransactions: [
      {
        id: 'CODI-9041',
        concept: '2× Tacos al Pastor, 1× Horchata',
        amount: 180,
        time: '18:42',
        status: 'confirmed',
      },
      {
        id: 'CODI-9040',
        concept: '1× Gringa de Pastor, 1× Atole',
        amount: 125,
        time: '18:15',
        status: 'confirmed',
      },
    ],
  },
};
