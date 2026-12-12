/**
 * ============================================================================
 * COMPONENTE RAÍZ: App (Orquestador de Flujo — MEXICANADA)
 * ============================================================================
 * Qué hace:
 * Coordina las 5 pantallas del MVP Demo de MEXICANADA y mantiene el estado
 * en memoria del comercio (perfil, widgets activos, inventario, carrito,
 * corte de ingresos del día e historial CoDi):
 *   - 'welcome': Pantalla 1 (Bienvenida)
 *   - 'pin-login': Pantalla 1B (Acceso rápido con PIN / PIN demo 1234)
 *   - 'onboarding': Pantalla 2 (Registro guiado en 4 pasos aislados)
 *   - 'proposal': Pantalla 3 (Propuesta modular de widgets de IA)
 *   - 'dashboard': Pantalla 4 (Tablero Bento Grid + Mini-Tutorial Spotlight)
 *   - Modal CoDi: Pantalla 5 (Cobro QR CoDi en vivo + Webhook simulado)
 *
 * Qué es personalizable:
 * Los valores iniciales de ejemplo provienen de THEME_CONFIG.initialData.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import CodiChargeModal from './components/CodiChargeModal';
import DashboardScreen from './components/DashboardScreen';
import { GlobalModalProvider } from './components/GlobalModalProvider';
import OnboardingWizard from './components/OnboardingWizard';
import PinLoginScreen from './components/PinLoginScreen';
import PreDashboardLayout from './components/PreDashboardLayout';
import SpotlightTour from './components/SpotlightTour';
import WelcomeScreen from './components/WelcomeScreen';
import WidgetProposalScreen from './components/WidgetProposalScreen';
import { THEME_CONFIG } from './config/themeConfig';
import { mockNoteCodiSale } from './services/mockModuleStore';
import {
  backendKeyFromUiId,
  buildMockAIRecommendation,
  UI_WIDGET_IDS,
} from './services/apiContract';
import {
  adjustLiveStock,
  approveAssistantProposal,
  buildDemoCredentials,
  createLiveProduct,
  fetchLiveProducts,
  forgetLiveRecommendation,
  initiateCodiCharge,
  loadLiveSnapshot,
  logoutLiveSession,
  registerOrLoginDemoSession,
  requestLiveRecommendation,
  USE_MOCK,
} from './services/codiService';

const DEFAULT_ALL_WIDGETS = [
  UI_WIDGET_IDS.POS_SALES,
  UI_WIDGET_IDS.INVENTORY,
  UI_WIDGET_IDS.CODI_PAYMENTS,
  UI_WIDGET_IDS.DAILY_METRICS,
];

const DEMO_PROFILE_STORAGE_KEY = 'mexicanada_demo_profile';
const DEFAULT_BUSINESS_PROFILE = {
  businessName: THEME_CONFIG.brand.defaultBusinessName,
  ownerName: THEME_CONFIG.brand.defaultOwnerName,
  pin: THEME_CONFIG.brand.demoPin,
  prompt: '',
  logoDataUrl: '',
};

const EMPTY_REGISTRATION_DRAFT = {
  businessName: '',
  ownerName: '',
  pin: '',
  prompt: '',
  logoDataUrl: '',
};

const SESSION_FLAG_KEY = 'mexicanada_session_active';

/** Si la persona ya había entrado y no cerró sesión, al recargar vuelve directo a su negocio. */
function readSavedSession() {
  try {
    if (window.localStorage.getItem(SESSION_FLAG_KEY) !== '1') return null;
    const saved = JSON.parse(window.localStorage.getItem(DEMO_PROFILE_STORAGE_KEY) || 'null');
    if (!saved?.businessProfile || typeof saved.businessProfile !== 'object') return null;
    const widgetIds =
      Array.isArray(saved.activeWidgetIds) && saved.activeWidgetIds.length
        ? saved.activeWidgetIds
        : DEFAULT_ALL_WIDGETS;
    return {
      businessProfile: { ...DEFAULT_BUSINESS_PROFILE, ...saved.businessProfile },
      activeWidgetIds: widgetIds,
    };
  } catch {
    return null;
  }
}

function setSessionFlag(active) {
  try {
    if (active) window.localStorage.setItem(SESSION_FLAG_KEY, '1');
    else window.localStorage.removeItem(SESSION_FLAG_KEY);
  } catch {
    /* sin almacenamiento: simplemente no se recuerda la sesión */
  }
}

export default function App() {
  const [savedSession] = useState(readSavedSession);
  const [screen, setScreen] = useState(savedSession ? 'dashboard' : 'welcome');
  const [editingStepRequest, setEditingStepRequest] = useState(null);
  const [registrationDraft, setRegistrationDraft] = useState(EMPTY_REGISTRATION_DRAFT);
  const [persistenceError, setPersistenceError] = useState('');
  const [businessProfile, setBusinessProfile] = useState(savedSession?.businessProfile ?? DEFAULT_BUSINESS_PROFILE);
  const [activeWidgetIds, setActiveWidgetIds] = useState(savedSession?.activeWidgetIds ?? DEFAULT_ALL_WIDGETS);
  const [products, setProducts] = useState(USE_MOCK ? THEME_CONFIG.initialData.products : []);
  const [cart, setCart] = useState({});
  const cartRef = useRef({});
  cartRef.current = cart;
  const [todayRevenue, setTodayRevenue] = useState(
    USE_MOCK ? THEME_CONFIG.initialData.todayRevenue : 0
  );
  const [transactions, setTransactions] = useState(() =>
    USE_MOCK
      ? THEME_CONFIG.initialData.initialTransactions.map((transaction) => ({
          ...transaction,
          createdAt: new Date().toISOString(),
        }))
      : []
  );

  // La guía se abre al confirmar un espacio nuevo o desde el botón "Guía".
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourStepId, setTourStepId] = useState(null);

  // Estado del cobro CoDi en vivo
  const [activeCharge, setActiveCharge] = useState(null);
  const [workspaceId, setWorkspaceId] = useState(null);
  const workspaceIdRef = useRef(null);
  const livePromiseRef = useRef(null);
  const processedPaymentIdsRef = useRef(new Set());

  const applySnapshot = useCallback((snapshot) => {
    setProducts(snapshot.products);
    setTodayRevenue(snapshot.todayRevenue);
    setTransactions(snapshot.transactions);
  }, []);

  /**
   * Modo real: abre la sesión del negocio (cuenta, módulos, productos) UNA sola vez por negocio
   * y carga el tablero con lo que dice el backend. Quien la pida mientras tanto espera lo mismo.
   */
  const ensureLiveWorkspace = useCallback(
    (profile) => {
      if (USE_MOCK) return Promise.resolve(null);
      let email;
      try {
        email = buildDemoCredentials(profile).email;
      } catch (error) {
        return Promise.reject(error);
      }
      if (livePromiseRef.current?.email === email) return livePromiseRef.current.promise;

      const promise = (async () => {
        const session = await registerOrLoginDemoSession(profile);
        workspaceIdRef.current = session.workspaceId;
        setWorkspaceId(session.workspaceId);
        applySnapshot(session);
        return session.workspaceId;
      })();
      livePromiseRef.current = { email, promise };
      promise.catch(() => {
        if (livePromiseRef.current?.promise === promise) livePromiseRef.current = null;
      });
      return promise;
    },
    [applySnapshot]
  );

  // Al recargar con una sesión recordada, se vuelve a abrir el negocio en el servidor.
  useEffect(() => {
    if (!savedSession || USE_MOCK) return;
    ensureLiveWorkspace(savedSession.businessProfile).catch((error) => {
      console.error('No se pudo reabrir la sesión guardada.', error);
      setSessionFlag(false);
      setScreen('pin-login');
    });
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestRecommendation = useCallback(
    (profile) =>
      USE_MOCK
        ? Promise.resolve(buildMockAIRecommendation(profile))
        : requestLiveRecommendation(profile),
    []
  );

  const persistDemoProfile = (profile, widgetIds) => {
    try {
      window.localStorage.setItem(
        DEMO_PROFILE_STORAGE_KEY,
        JSON.stringify({ businessProfile: profile, activeWidgetIds: widgetIds })
      );
      setPersistenceError('');
      return true;
    } catch (error) {
      console.error('No se pudo guardar el perfil de demostración.', error);
      setPersistenceError('No se pudieron guardar los cambios en este dispositivo.');
      return false;
    }
  };

  const handleUpdateBusinessProfile = (updates) => {
    const nextProfile = { ...businessProfile, ...updates };
    const saved = persistDemoProfile(nextProfile, activeWidgetIds);
    setBusinessProfile(nextProfile);
    return saved;
  };

  const handleOnboardingComplete = (collectedData) => {
    setRegistrationDraft((currentDraft) => ({ ...currentDraft, ...collectedData }));
    setEditingStepRequest(null);
    setScreen('proposal');
  };

  const handleCancelSingleEdit = () => {
    setEditingStepRequest(null);
    setScreen('proposal');
  };

  const handleEditProfileField = (step) => {
    setEditingStepRequest(step);
    setScreen('onboarding');
  };

  const handleApproveWidgets = async (selectedUiIds, aiProposal) => {
    const confirmedProfile = { ...registrationDraft };
    if (!USE_MOCK) {
      // Solo ahora se instalan en el servidor los módulos que la persona aprobó.
      const approvedKeys = selectedUiIds.map(backendKeyFromUiId).filter(Boolean);
      const installable = approvedKeys.filter((key) => aiProposal?.offeredKeys?.includes(key));
      if (aiProposal?.proposalId && aiProposal?.workspaceId && installable.length > 0) {
        await approveAssistantProposal(aiProposal.workspaceId, aiProposal.proposalId, installable);
      }
      forgetLiveRecommendation();
      await ensureLiveWorkspace(confirmedProfile);
    }
    if (!persistDemoProfile(confirmedProfile, selectedUiIds)) return;
    setSessionFlag(true);
    setBusinessProfile(confirmedProfile);
    setActiveWidgetIds(selectedUiIds);
    setScreen('dashboard');
    setTourStepId('menu-overview');
    setIsTourOpen(true);
  };

  const handleToggleWidget = (widgetId) => {
    const nextWidgetIds = activeWidgetIds.includes(widgetId)
      ? activeWidgetIds.filter((id) => id !== widgetId)
      : [...activeWidgetIds, widgetId];
    const saved = persistDemoProfile(businessProfile, nextWidgetIds);
    setActiveWidgetIds(nextWidgetIds);
    return saved;
  };

  const handlePinLoginSuccess = ({ businessProfile: savedProfile, activeWidgetIds: savedWidgetIds }) => {
    persistDemoProfile(savedProfile, savedWidgetIds);
    setSessionFlag(true);
    setBusinessProfile(savedProfile);
    setActiveWidgetIds(savedWidgetIds);
    setIsTourOpen(false);
    setTourStepId(null);
    setScreen('dashboard');
    if (!USE_MOCK) {
      ensureLiveWorkspace(savedProfile).catch((error) => {
        console.error('No se pudo abrir el negocio en el servidor.', error);
        setPersistenceError(error.message || 'No se pudo conectar con el servidor.');
      });
    }
  };

  const handleStartRegistration = () => {
    setRegistrationDraft({ ...EMPTY_REGISTRATION_DRAFT });
    setEditingStepRequest(null);
    setIsTourOpen(false);
    setTourStepId(null);
    setScreen('onboarding');
  };

  const handleReturnToWelcome = () => {
    setRegistrationDraft({ ...EMPTY_REGISTRATION_DRAFT });
    setEditingStepRequest(null);
    setScreen('welcome');
  };

  const handleFinishTour = () => {
    setIsTourOpen(false);
    setTourStepId(null);
  };

  // Acciones de carrito e inventario
  const handleAddToCart = (productId) => {
    setCart((prev) => {
      const product = products.find((p) => p.id === productId);
      const currentQty = prev[productId] || 0;
      if (!product || currentQty >= product.stock) return prev;
      return { ...prev, [productId]: currentQty + 1 };
    });
  };

  const handleRemoveFromCart = (productId) => {
    setCart((prev) => {
      const currentQty = prev[productId] || 0;
      if (currentQty <= 1) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: currentQty - 1 };
    });
  };

  const handleClearCart = () => {
    setCart({});
  };

  const reloadLiveProducts = async () => {
    if (!workspaceIdRef.current) return;
    setProducts(await fetchLiveProducts(workspaceIdRef.current));
  };

  const reportLiveError = (error, fallbackMessage) => {
    console.error(fallbackMessage, error);
    setPersistenceError(error?.message || fallbackMessage);
  };

  const handleAdjustStock = (productId, delta) => {
    if (!USE_MOCK) {
      adjustLiveStock(workspaceIdRef.current, productId, delta)
        .then(reloadLiveProducts)
        .catch((error) => reportLiveError(error, 'No se pudo ajustar el inventario.'));
      return;
    }
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p
      )
    );
  };

  const handleAddProduct = ({ name, price, stock, category }) => {
    if (!USE_MOCK) {
      createLiveProduct(workspaceIdRef.current, { name, price, stock, category })
        .then(reloadLiveProducts)
        .catch((error) => reportLiveError(error, 'No se pudo guardar el producto.'));
      return;
    }
    const newProduct = {
      id: `prod-${Date.now()}`,
      name,
      price,
      stock,
      category: category || 'General',
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  const handleOpenCodiCharge = async ({ totalAmount, items, customConcept, extraAmount }) => {
    const activeWorkspaceId = await ensureLiveWorkspace(businessProfile);

    const charge = await initiateCodiCharge({
      workspaceId: activeWorkspaceId,
      items: items || [],
      fallbackAmountMxn: totalAmount,
      extraAmountMxn: extraAmount,
      concept: customConcept,
      businessName: businessProfile.businessName,
    });
    const itemCount = (items || []).reduce(
      (total, item) => total + (Number(item.quantity) || 0),
      0
    );
    const fallbackConcept =
      customConcept ||
      (itemCount > 0
        ? `Cobro ${businessProfile.businessName} (${itemCount} ${itemCount === 1 ? 'artículo' : 'artículos'})`
        : `Cobro directo ${businessProfile.businessName}`);

    setActiveCharge({
      ...charge,
      workspaceId: activeWorkspaceId,
      businessName: businessProfile.businessName,
      items: items || [],
      customConcept,
      concept: charge.concept || fallbackConcept,
    });
  };

  /**
   * Efectivo o fiado cerrados desde el mostrador. En modo real el servidor ya descontó el inventario
   * y calculó los ingresos: solo se recarga el tablero. En demostración se actualiza en memoria.
   */
  const handleCounterSaleDone = useCallback(({ mode, total }) => {
    const soldItems = Object.entries(cartRef.current)
      .filter(([, quantity]) => quantity > 0);
    setCart({});
    if (!USE_MOCK) {
      if (workspaceIdRef.current) {
        loadLiveSnapshot(workspaceIdRef.current)
          .then(applySnapshot)
          .catch((error) => console.error('No se pudo actualizar el tablero.', error));
      }
      return;
    }
    if (mode === 'cash') setTodayRevenue((previous) => previous + Number(total || 0));
    setProducts((previousProducts) =>
      previousProducts.map((product) => {
        const sold = soldItems.find(([id]) => id === product.id);
        return sold ? { ...product, stock: Math.max(0, product.stock - sold[1]) } : product;
      })
    );
  }, [applySnapshot]);

  /** Recarga ingresos e inventario sin tocar la cuenta en curso (tras un abono o un gasto). */
  const handleRefreshTotals = useCallback(() => {
    if (USE_MOCK || !workspaceIdRef.current) return;
    loadLiveSnapshot(workspaceIdRef.current)
      .then(applySnapshot)
      .catch((error) => console.error('No se pudo actualizar el tablero.', error));
  }, [applySnapshot]);

  const handlePaymentConfirmed = useCallback(({
    transactionId,
    saleId,
    chargeId,
    amount,
    concept,
    items,
    confirmedAt,
  }) => {
    const paymentId = saleId || chargeId || transactionId;
    if (paymentId && processedPaymentIdsRef.current.has(paymentId)) return;
    if (paymentId) processedPaymentIdsRef.current.add(paymentId);

    // Modo real: el inventario, el ingreso del día y el historial los calcula el backend.
    if (!USE_MOCK) {
      setCart({});
      if (workspaceIdRef.current) {
        loadLiveSnapshot(workspaceIdRef.current)
          .then(applySnapshot)
          .catch((error) => console.error('No se pudo actualizar el tablero.', error));
      }
      return;
    }

    // 1. Sumar el monto al total cobrado hoy
    setTodayRevenue((prev) => prev + Number(amount || 0));
    mockNoteCodiSale(amount);

    // 2. Descontar stock de los productos vendidos (mínimo 1 unidad por cada línea vendida)
    if (Array.isArray(items) && items.length > 0) {
      setProducts((prevProducts) =>
        prevProducts.map((product) => {
          const soldLine = items.find((item) => item.id === product.id);
          if (!soldLine) return product;
          const unitsToDeduct = Math.max(1, soldLine.quantity || 1);
          return {
            ...product,
            stock: Math.max(0, product.stock - unitsToDeduct),
          };
        })
      );
      setCart({});
    }

    // 3. Registrar la transacción en el historial CoDi
    const confirmedDate = confirmedAt ? new Date(confirmedAt) : new Date();
    const now = Number.isNaN(confirmedDate.getTime()) ? new Date() : confirmedDate;
    const formattedTime = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    setTransactions((prev) => [
      {
        id: paymentId || transactionId,
        concept: concept || 'Cobro CoDi confirmado',
        amount,
        time: formattedTime,
        createdAt: now.toISOString(),
        status: 'confirmed',
      },
      ...prev,
    ]);
  }, [applySnapshot]);

  return (
    <GlobalModalProvider>
      <>
      {persistenceError && (
        <div
          role="alert"
          className="fixed left-1/2 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between gap-4 rounded-xl border border-[#A8241C]/20 bg-[#FFFDF9] px-4 py-3 font-ui text-sm font-semibold text-[#A8241C] shadow-lg"
        >
          <span>{persistenceError}</span>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setPersistenceError('')}
            className="rounded-lg px-2 py-1 text-lg leading-none hover:bg-[#A8241C]/10"
          >
            ×
          </button>
        </div>
      )}
      {screen !== 'dashboard' && (
        <PreDashboardLayout
          lockDesktopHeight={screen === 'onboarding' || screen === 'pin-login'}
          immersive={screen === 'proposal'}
          hideFooterOnDesktop={screen === 'pin-login'}
        >
          {screen === 'welcome' && (
            <WelcomeScreen
              onCreateSpace={handleStartRegistration}
              onEnterBusiness={() => setScreen('pin-login')}
            />
          )}

          {screen === 'pin-login' && (
            <PinLoginScreen
              onSuccess={handlePinLoginSuccess}
              onBack={() => setScreen('welcome')}
            />
          )}

          {screen === 'onboarding' && (
            <OnboardingWizard
              initialData={registrationDraft}
              editingStepRequest={editingStepRequest}
              onCancelSingleEdit={handleCancelSingleEdit}
              onBackToWelcome={handleReturnToWelcome}
              onComplete={handleOnboardingComplete}
            />
          )}

          {screen === 'proposal' && (
            <WidgetProposalScreen
              businessProfile={registrationDraft}
              onEditField={handleEditProfileField}
              onApprove={handleApproveWidgets}
              onRequestRecommendation={requestRecommendation}
            />
          )}
        </PreDashboardLayout>
      )}

      {screen === 'dashboard' && (
        <>
          <DashboardScreen
            businessProfile={businessProfile}
            activeWidgetIds={activeWidgetIds}
            products={products}
            cart={cart}
            todayRevenue={todayRevenue}
            transactions={transactions}
            onAddToCart={handleAddToCart}
            onRemoveFromCart={handleRemoveFromCart}
            onClearCart={handleClearCart}
            onAdjustStock={handleAdjustStock}
            onAddProduct={handleAddProduct}
            onOpenCodiCharge={handleOpenCodiCharge}
            onCounterSaleDone={handleCounterSaleDone}
            onRefreshTotals={handleRefreshTotals}
            getWorkspaceId={() => ensureLiveWorkspace(businessProfile)}
            onToggleWidget={handleToggleWidget}
            onUpdateBusinessProfile={handleUpdateBusinessProfile}
            onReplayTour={() => {
              setTourStepId('menu-overview');
              setIsTourOpen(true);
            }}
            isTourOpen={isTourOpen}
            tourStepId={tourStepId}
            onLogout={() => {
              setCart({});
              livePromiseRef.current = null;
              void logoutLiveSession();
              setSessionFlag(false);
              setIsTourOpen(false);
              setTourStepId(null);
              setScreen('welcome');
            }}
          />

          <SpotlightTour
            isOpen={isTourOpen}
            activeWidgetIds={activeWidgetIds}
            onFinish={handleFinishTour}
            onStepChange={setTourStepId}
          />

          <CodiChargeModal
            isOpen={Boolean(activeCharge)}
            orderData={activeCharge}
            onClose={() => setActiveCharge(null)}
            onPaymentConfirmed={handlePaymentConfirmed}
          />
        </>
      )}
      </>
    </GlobalModalProvider>
  );
}
