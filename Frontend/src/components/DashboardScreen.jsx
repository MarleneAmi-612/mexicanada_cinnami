/**
 * ============================================================================
 * COMPONENTE: DashboardScreen (Pantalla 4 — Tablero Modular Bento Grid)
 * ============================================================================
 * Qué hace:
 * Renderiza el mostrador operativo del negocio con:
 *  - Encabezado limpio con BrandLogo horizontal, nombre del negocio y saludo.
 *  - Tarjeta destacada de ingresos cobrados hoy ($1,450.00 MXN inicial) +
 *    estado "CoDi activo sin comisión".
 *  - Bento Grid adaptable que muestra ÚNICAMENTE los widgets aprobados en la
 *    Pantalla 3 (identificados mediante UI_WIDGET_IDS de apiContract.js).
 *  - Lista visual de productos con stock, botones táctiles + / - y registro rápido
 *    de nuevos productos en memoria.
 *  - Barra inferior flotante de cobro ("Cobrar $[Total] con CoDi").
 *
 * Qué es personalizable:
 * Etiquetas y datos iniciales en THEME_CONFIG; llaves de widgets en apiContract.js.
 */

import {
  CheckCircle2,
  HelpCircle,
  LogOut,
  Minus,
  Package,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { ORDERED_BACKEND_KEYS, UI_WIDGET_IDS, WIDGET_KEYS_MAP } from '../services/apiContract';
import BrandLogo from './BrandLogo';

function formatMxn(amount) {
  return Number(amount || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function DashboardScreen({
  businessProfile,
  activeWidgetIds,
  products,
  cart,
  todayRevenue,
  transactions,
  onAddToCart,
  onRemoveFromCart,
  onClearCart,
  onAdjustStock,
  onAddProduct,
  onOpenCodiCharge,
  onReplayTour,
  onLogout,
}) {
  const [showNewProductForm, setShowNewProductForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('10');
  const [customChargeAmount, setCustomChargeAmount] = useState('');
  const [customChargeConcept, setCustomChargeConcept] = useState('');

  const { copy, colors } = THEME_CONFIG;

  const isWidgetActive = (uiId) => activeWidgetIds.includes(uiId);

  // Calculamos el total del carrito actual
  const cartItemsList = products
    .filter((p) => (cart[p.id] || 0) > 0)
    .map((p) => ({
      ...p,
      quantity: cart[p.id],
      subtotal: p.price * cart[p.id],
    }));

  const cartItemCount = cartItemsList.reduce((acc, item) => acc + item.quantity, 0);
  const cartTotal = cartItemsList.reduce((acc, item) => acc + item.subtotal, 0);

  // Obtenemos metadatos de widgets activos desde el contrato sin usar llaves crudas en duro
  const getWidgetMeta = (targetUiId) => {
    const matchedKey = ORDERED_BACKEND_KEYS.find(
      (key) => WIDGET_KEYS_MAP[key].uiId === targetUiId
    );
    return matchedKey ? WIDGET_KEYS_MAP[matchedKey] : null;
  };

  const handleCreateProduct = (e) => {
    e.preventDefault();
    const parsedPrice = Number(newPrice);
    const parsedStock = Math.max(0, parseInt(newStock || '0', 10));
    if (!newName.trim() || Number.isNaN(parsedPrice) || parsedPrice <= 0) return;

    onAddProduct({
      name: newName.trim(),
      price: parsedPrice,
      stock: Number.isNaN(parsedStock) ? 10 : parsedStock,
      category: 'Nuevo',
    });

    setNewName('');
    setNewPrice('');
    setNewStock('10');
    setShowNewProductForm(false);
  };

  const handleCustomCodiSubmit = (e) => {
    e.preventDefault();
    const parsed = Number(customChargeAmount);
    if (Number.isNaN(parsed) || parsed <= 0) return;

    onOpenCodiCharge({
      totalAmount: parsed,
      items: [],
      customConcept: customChargeConcept.trim() || 'Cobro rápido directo',
    });

    setCustomChargeAmount('');
    setCustomChargeConcept('');
  };

  const activeCount = activeWidgetIds.length;
  const gridColsClass =
    activeCount === 1
      ? 'grid-cols-1'
      : activeCount === 2
        ? 'grid-cols-1 lg:grid-cols-2'
        : 'grid-cols-1 lg:grid-cols-12';

  // Métricas derivadas para el widget de resumen
  const confirmedCount = transactions.length;
  const averageTicket = confirmedCount > 0 ? todayRevenue / confirmedCount : todayRevenue;

  const salesMeta = getWidgetMeta(UI_WIDGET_IDS.POS_SALES);
  const inventoryMeta = getWidgetMeta(UI_WIDGET_IDS.INVENTORY);
  const codiMeta = getWidgetMeta(UI_WIDGET_IDS.CODI_PAYMENTS);
  const metricsMeta = getWidgetMeta(UI_WIDGET_IDS.DAILY_METRICS);

  return (
    <div className="min-h-screen bg-canvas text-[#2C221E] pb-28">
      {/* Encabezado limpio (Top Bar) */}
      <header className="sticky top-0 z-30 bg-canvas-translucent backdrop-blur-md border-b border-[#E5D0B4]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <BrandLogo variant="horizontal" className="!w-32 sm:!w-36 !h-8" />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onReplayTour}
              aria-label="Ver guía rápida"
              className="min-h-[44px] px-3 rounded-xl font-ui text-xs sm:text-sm font-bold text-[#163a96] hover:bg-[#fff8ee] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Guía</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] px-3 rounded-xl font-ui text-xs sm:text-sm font-bold text-[#6A5B53] hover:text-[#a6160b] hover:bg-[#fff8ee] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-5">
        {/* Cabecera del negocio + Tarjeta destacada de ingresos hoy */}
        <section
          data-tour="tour-revenue"
          className="bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div>
            <p className="font-ui text-sm text-[#6A5B53]">
              Hola, <strong className="text-[#2C221E]">{businessProfile.ownerName || 'Comerciante'}</strong>
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C221E] mt-0.5 text-balance">
              {businessProfile.businessName || THEME_CONFIG.brand.defaultBusinessName}
            </h1>
            <div className="flex items-center gap-2 mt-2 font-ui text-xs sm:text-sm font-bold text-[#094909]">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{copy.dashboard.codiActiveLabel}</span>
            </div>
          </div>

          <div className="bg-[#fffdf9] border border-[#E5D0B4] rounded-2xl px-5 py-4 sm:text-right shrink-0">
            <p className="font-ui text-xs text-[#6A5B53]">{copy.dashboard.todayRevenueLabel}</p>
            <p className="font-ui text-3xl sm:text-4xl font-bold tabular-nums text-[#2C221E] mt-0.5">
              ${formatMxn(todayRevenue)} <span className="text-sm font-normal text-[#6A5B53]">MXN</span>
            </p>
          </div>
        </section>

        {/* Bento Grid dinámico de widgets activos */}
        <section className={`grid gap-5 ${gridColsClass}`}>
          {/* WIDGET 1: Punto de Venta Rápido */}
          {isWidgetActive(UI_WIDGET_IDS.POS_SALES) && salesMeta && (
            <article
              data-tour="tour-products"
              className={`bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col ${
                activeCount >= 3 ? 'lg:col-span-7' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#163a96]/10 text-[#163a96] flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                      {salesMeta.title}
                    </h2>
                    <p className="font-ui text-xs text-[#6A5B53]">
                      {products.length} productos disponibles
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowNewProductForm((prev) => !prev)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#163a96] text-[#163a96] bg-[#fffdf9] font-ui text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 hover:bg-[#163a96]/5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Nuevo</span>
                </button>
              </div>

              {/* Formulario inline para registrar producto en memoria */}
              {showNewProductForm && (
                <form
                  onSubmit={handleCreateProduct}
                  className="bg-[#fffdf9] border border-[#163a96]/40 rounded-2xl p-4 mb-4 space-y-3 animate-gentle-pop"
                >
                  <p className="font-ui text-sm font-bold text-[#2C221E]">
                    {copy.dashboard.addProductTitle}
                  </p>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nombre (ej. Agua de Jamaica 1L)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 font-ui text-sm text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      placeholder="Precio ($ MXN)"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      value={newStock}
                      onChange={(e) => setNewStock(e.target.value)}
                      placeholder="Stock inicial"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewProductForm(false)}
                      className="min-h-[44px] px-4 rounded-xl font-ui text-sm text-[#6A5B53] hover:bg-[#ffeed7] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl text-white font-ui text-sm font-bold cursor-pointer"
                      style={{ backgroundColor: colors.primary }}
                    >
                      Guardar producto
                    </button>
                  </div>
                </form>
              )}

              {/* Lista táctil de productos */}
              <div className="divide-y divide-[#E5D0B4]/60">
                {products.map((product) => {
                  const qtyInCart = cart[product.id] || 0;
                  const outOfStock = product.stock <= 0;
                  const maxReached = qtyInCart >= product.stock;

                  return (
                    <div
                      key={product.id}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-ui text-base font-bold text-[#2C221E] leading-snug">
                          {product.name}
                        </p>
                        <div className="flex items-center gap-2 font-ui text-sm text-[#6A5B53] mt-0.5 tabular-nums">
                          <span className="font-bold text-[#163a96]">
                            ${formatMxn(product.price)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              product.stock <= 5 ? 'text-[#a6160b] font-bold' : 'text-[#6A5B53]'
                            }
                          >
                            {outOfStock ? 'Agotado' : `${product.stock} disponibles`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {qtyInCart > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => onRemoveFromCart(product.id)}
                              aria-label={`Quitar uno de ${product.name}`}
                              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#fffdf9] border border-[#E5D0B4] flex items-center justify-center text-[#2C221E] hover:border-[#a6160b] active:scale-[0.95] cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-7 text-center font-ui text-base font-bold tabular-nums text-[#2C221E]">
                              {qtyInCart}
                            </span>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={outOfStock || maxReached}
                          onClick={() => onAddToCart(product.id)}
                          aria-label={`Agregar ${product.name}`}
                          className="min-h-[46px] min-w-[46px] rounded-xl text-white flex items-center justify-center transition-transform active:scale-[0.94] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                          style={{ backgroundColor: colors.primary }}
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {cartItemCount > 0 && (
                <div className="mt-4 pt-3 border-t border-[#E5D0B4] flex items-center justify-between">
                  <span className="font-ui text-xs text-[#6A5B53]">
                    {cartItemCount} {cartItemCount === 1 ? 'artículo en cuenta' : 'artículos en cuenta'}
                  </span>
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="min-h-[40px] px-3 rounded-xl font-ui text-xs font-bold text-[#a6160b] hover:bg-[#a6160b]/10 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Vaciar cuenta</span>
                  </button>
                </div>
              )}
            </article>
          )}

          {/* WIDGET 2: Inventario Express */}
          {isWidgetActive(UI_WIDGET_IDS.INVENTORY) && inventoryMeta && (
            <article
              data-tour={
                !isWidgetActive(UI_WIDGET_IDS.POS_SALES) ? 'tour-products' : undefined
              }
              className={`bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col ${
                activeCount >= 3 ? 'lg:col-span-5' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#094909]/10 text-[#094909] flex items-center justify-center shrink-0">
                    <Package className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                      {inventoryMeta.title}
                    </h2>
                    <p className="font-ui text-xs text-[#6A5B53]">
                      Ajuste rápido de existencias
                    </p>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#E5D0B4]/60">
                {products.map((product) => {
                  const isLow = product.stock <= 5;
                  return (
                    <div
                      key={product.id}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-ui text-sm font-bold text-[#2C221E] truncate">
                          {product.name}
                        </p>
                        <p
                          className={`font-ui text-xs mt-0.5 tabular-nums ${
                            isLow ? 'text-[#a6160b] font-bold' : 'text-[#6A5B53]'
                          }`}
                        >
                          {isLow ? `Stock bajo · ${product.stock} u.` : `${product.stock} unidades`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isWidgetActive(UI_WIDGET_IDS.POS_SALES) && (
                          <button
                            type="button"
                            onClick={() => onAddToCart(product.id)}
                            disabled={product.stock <= 0 || (cart[product.id] || 0) >= product.stock}
                            aria-label={`Agregar ${product.name} a la cuenta`}
                            className="min-h-[44px] px-3 rounded-xl text-white font-ui text-xs font-bold disabled:opacity-35 cursor-pointer"
                            style={{ backgroundColor: colors.primary }}
                          >
                            + Cuenta
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAdjustStock(product.id, -1)}
                          disabled={product.stock <= 0}
                          aria-label={`Restar stock de ${product.name}`}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#fffdf9] border border-[#E5D0B4] font-ui text-sm font-bold text-[#2C221E] disabled:opacity-35 cursor-pointer"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(product.id, 1)}
                          aria-label={`Sumar stock de ${product.name}`}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#fffdf9] border border-[#094909]/40 font-ui text-sm font-bold text-[#094909] cursor-pointer"
                        >
                          +1
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          )}

          {/* WIDGET 3: Cobros CoDi sin comisión */}
          {isWidgetActive(UI_WIDGET_IDS.CODI_PAYMENTS) && codiMeta && (
            <article
              className={`bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col ${
                activeCount >= 3 ? 'lg:col-span-6' : ''
              }`}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#163a96]/10 text-[#163a96] flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                    {codiMeta.title}
                  </h2>
                  <p className="font-ui text-xs text-[#6A5B53]">
                    Cobro directo por monto libre o historial reciente
                  </p>
                </div>
              </div>

              {/* Cobro rápido de monto libre */}
              <form
                onSubmit={handleCustomCodiSubmit}
                className="bg-[#fffdf9] border border-[#E5D0B4] rounded-2xl p-3.5 mb-4 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={customChargeAmount}
                    onChange={(e) => setCustomChargeAmount(e.target.value)}
                    placeholder="Monto libre ($ MXN)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customChargeConcept}
                    onChange={(e) => setCustomChargeConcept(e.target.value)}
                    placeholder="Concepto (opcional)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 font-ui text-sm text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!customChargeAmount || Number(customChargeAmount) <= 0}
                  className="w-full min-h-[44px] px-4 rounded-xl text-white font-ui text-sm font-bold disabled:opacity-40 cursor-pointer"
                  style={{ backgroundColor: colors.primary }}
                >
                  Generar QR de cobro rápido
                </button>
              </form>

              {/* Últimos cobros CoDi confirmados */}
              <div className="space-y-2.5">
                <p className="font-ui text-xs font-bold text-[#6A5B53]">Últimos pagos confirmados</p>
                <div className="divide-y divide-[#E5D0B4]/60">
                  {transactions.slice(0, 4).map((tx) => (
                    <div
                      key={tx.id}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-ui text-sm font-bold text-[#2C221E] truncate">
                          {tx.concept}
                        </p>
                        <p className="font-ui text-xs text-[#6A5B53] tabular-nums">
                          {tx.id} · {tx.time}
                        </p>
                      </div>
                      <span className="font-ui text-sm font-bold tabular-nums text-[#094909] shrink-0">
                        +${formatMxn(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          )}

          {/* WIDGET 4: Resumen de ingresos del día */}
          {isWidgetActive(UI_WIDGET_IDS.DAILY_METRICS) && metricsMeta && (
            <article
              className={`bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col justify-between ${
                activeCount >= 3 ? 'lg:col-span-6' : ''
              }`}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#a6160b]/10 text-[#a6160b] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                    {metricsMeta.title}
                  </h2>
                  <p className="font-ui text-xs text-[#6A5B53]">Corte en vivo de hoy</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-[#fffdf9] border border-[#E5D0B4] rounded-2xl p-4">
                  <p className="font-ui text-xs text-[#6A5B53]">Cobros confirmados</p>
                  <p className="font-ui text-2xl font-bold tabular-nums text-[#2C221E] mt-1">
                    {confirmedCount}
                  </p>
                </div>

                <div className="bg-[#fffdf9] border border-[#E5D0B4] rounded-2xl p-4">
                  <p className="font-ui text-xs text-[#6A5B53]">Ticket promedio</p>
                  <p className="font-ui text-2xl font-bold tabular-nums text-[#2C221E] mt-1">
                    ${formatMxn(averageTicket)}
                  </p>
                </div>
              </div>

              <div className="bg-[#094909]/8 border border-[#094909]/25 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-ui text-xs font-bold text-[#094909]">Ahorro en comisiones hoy</p>
                  <p className="font-ui text-xs text-[#2C221E] mt-0.5">
                    Con terminal bancaria tradicional pagarías ~3.5% + IVA
                  </p>
                </div>
                <span className="font-ui text-base font-bold tabular-nums text-[#094909] shrink-0">
                  +${formatMxn(todayRevenue * 0.04)}
                </span>
              </div>
            </article>
          )}
        </section>
      </main>

      {/* Barra inferior flotante de cobro */}
      <div
        data-tour="tour-checkout"
        className="fixed bottom-0 left-0 right-0 z-30 bg-[#fffdf9]/95 backdrop-blur-md border-t border-[#E5D0B4] px-4 py-3"
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            {cartItemCount > 0 ? (
              <>
                <p className="font-ui text-xs text-[#6A5B53] tabular-nums">
                  Pedido actual · {cartItemCount} {cartItemCount === 1 ? 'artículo' : 'artículos'}
                </p>
                <p className="font-ui text-xl font-bold tabular-nums text-[#2C221E]">
                  ${formatMxn(cartTotal)} MXN
                </p>
              </>
            ) : (
              <p className="font-ui text-xs sm:text-sm text-[#6A5B53] truncate">
                {copy.dashboard.emptyCartText}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={cartTotal <= 0}
            onClick={() =>
              onOpenCodiCharge({
                totalAmount: cartTotal,
                items: cartItemsList,
              })
            }
            className="min-h-[48px] px-5 sm:px-7 py-2.5 rounded-2xl text-white font-ui text-base sm:text-lg font-bold whitespace-nowrap shrink-0 transition-transform active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
            style={{ backgroundColor: colors.primary }}
          >
            {copy.dashboard.checkoutCtaPrefix} ${formatMxn(cartTotal)} {copy.dashboard.checkoutCtaSuffix}
          </button>
        </div>
      </div>
    </div>
  );
}
