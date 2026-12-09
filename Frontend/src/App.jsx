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

import { useState } from 'react';
import CodiChargeModal from './components/CodiChargeModal';
import DashboardScreen from './components/DashboardScreen';
import OnboardingWizard from './components/OnboardingWizard';
import PinLoginScreen from './components/PinLoginScreen';
import PreDashboardLayout from './components/PreDashboardLayout';
import SpotlightTour from './components/SpotlightTour';
import WelcomeScreen from './components/WelcomeScreen';
import WidgetProposalScreen from './components/WidgetProposalScreen';
import { THEME_CONFIG } from './config/themeConfig';
import { UI_WIDGET_IDS } from './services/apiContract';

const DEFAULT_ALL_WIDGETS = [
  UI_WIDGET_IDS.POS_SALES,
  UI_WIDGET_IDS.INVENTORY,
  UI_WIDGET_IDS.CODI_PAYMENTS,
  UI_WIDGET_IDS.DAILY_METRICS,
];

export default function App() {
  const [screen, setScreen] = useState('welcome');
  const [editingStepRequest, setEditingStepRequest] = useState(null);

  const [businessProfile, setBusinessProfile] = useState({
    businessName: THEME_CONFIG.brand.defaultBusinessName,
    ownerName: THEME_CONFIG.brand.defaultOwnerName,
    pin: THEME_CONFIG.brand.demoPin,
    prompt: '',
  });

  const [activeWidgetIds, setActiveWidgetIds] = useState(DEFAULT_ALL_WIDGETS);
  const [products, setProducts] = useState(THEME_CONFIG.initialData.products);
  const [cart, setCart] = useState({});
  const [todayRevenue, setTodayRevenue] = useState(THEME_CONFIG.initialData.todayRevenue);
  const [transactions, setTransactions] = useState(
    THEME_CONFIG.initialData.initialTransactions
  );

  // Control del Mini-Tutorial Spotlight en primera entrada al Dashboard
  const [hasSeenTour, setHasSeenTour] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

  // Estado del cobro CoDi en vivo
  const [activeCharge, setActiveCharge] = useState(null);

  const handleOnboardingComplete = (collectedData) => {
    setBusinessProfile(collectedData);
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

  const handleApproveWidgets = (selectedUiIds) => {
    setActiveWidgetIds(selectedUiIds);
    setScreen('dashboard');
    if (!hasSeenTour) {
      setIsTourOpen(true);
    }
  };

  const handlePinLoginSuccess = () => {
    setScreen('dashboard');
    if (!hasSeenTour) {
      setIsTourOpen(true);
    }
  };

  const handleFinishTour = () => {
    setIsTourOpen(false);
    setHasSeenTour(true);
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

  const handleAdjustStock = (productId, delta) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p
      )
    );
  };

  const handleAddProduct = ({ name, price, stock, category }) => {
    const newProduct = {
      id: `prod-${Date.now()}`,
      name,
      price,
      stock,
      category: category || 'General',
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  const handleOpenCodiCharge = ({ totalAmount, items, customConcept }) => {
    const txId = `CODI-${Math.floor(1000 + Math.random() * 9000)}`;
    setActiveCharge({
      transactionId: txId,
      businessName: businessProfile.businessName,
      totalAmount,
      items: items || [],
      customConcept,
    });
  };

  const handlePaymentConfirmed = ({ transactionId, amount, concept, items }) => {
    // 1. Sumar el monto al total cobrado hoy
    setTodayRevenue((prev) => prev + Number(amount || 0));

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
    const now = new Date();
    const formattedTime = now.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    setTransactions((prev) => [
      {
        id: transactionId,
        concept: concept || 'Cobro CoDi confirmado',
        amount,
        time: formattedTime,
        status: 'confirmed',
      },
      ...prev,
    ]);
  };

  return (
    <>
      {screen !== 'dashboard' && (
        <PreDashboardLayout
          lockDesktopHeight={screen === 'onboarding'}
          immersive={screen === 'proposal'}
        >
          {screen === 'welcome' && (
            <WelcomeScreen
              onCreateSpace={() => setScreen('onboarding')}
              onEnterBusiness={() => setScreen('pin-login')}
            />
          )}

          {screen === 'pin-login' && (
            <PinLoginScreen
              expectedPin={businessProfile.pin}
              onSuccess={handlePinLoginSuccess}
              onBack={() => setScreen('welcome')}
            />
          )}

          {screen === 'onboarding' && (
            <OnboardingWizard
              initialData={businessProfile}
              editingStepRequest={editingStepRequest}
              onCancelSingleEdit={handleCancelSingleEdit}
              onBackToWelcome={() => setScreen('welcome')}
              onComplete={handleOnboardingComplete}
            />
          )}

          {screen === 'proposal' && (
            <WidgetProposalScreen
              businessProfile={businessProfile}
              onEditField={handleEditProfileField}
              onApprove={handleApproveWidgets}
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
            onReplayTour={() => setIsTourOpen(true)}
            onLogout={() => {
              setCart({});
              setScreen('welcome');
            }}
          />

          <SpotlightTour isOpen={isTourOpen} onFinish={handleFinishTour} />

          <CodiChargeModal
            isOpen={Boolean(activeCharge)}
            orderData={activeCharge}
            onClose={() => setActiveCharge(null)}
            onPaymentConfirmed={handlePaymentConfirmed}
          />
        </>
      )}
    </>
  );
}
