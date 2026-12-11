/**
 * ============================================================================
 * COMPONENTE: DashboardScreen (Pantalla 4 — Tablero Modular Bento Grid)
 * ============================================================================
 * Qué hace:
 * Renderiza el mostrador operativo del negocio con:
 *  - Encabezado editorial abierto con identidad del negocio e ingresos del día.
 *  - Tarjeta destacada de ingresos cobrados hoy ($1,450.00 MXN inicial) +
 *    estado "CoDi activo sin comisión".
 *  - Dos columnas independientes que muestran ÚNICAMENTE los widgets aprobados
 *    en la Pantalla 3 (identificados mediante UI_WIDGET_IDS de apiContract.js).
 *  - Lista visual de productos con stock, botones táctiles + / - y registro rápido
 *    de nuevos productos en memoria.
 *  - Barra inferior flotante de cobro ("Cobrar $[Total] con CoDi").
 *
 * Qué es personalizable:
 * Etiquetas y datos iniciales en THEME_CONFIG; llaves de widgets en apiContract.js.
 */

import {
  Banknote,
  CheckCircle2,
  HandCoins,
  HelpCircle,
  LayoutGrid,
  LogOut,
  Minus,
  Package,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  useDroppable,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { ORDERED_BACKEND_KEYS, UI_WIDGET_IDS, WIDGET_KEYS_MAP } from '../services/apiContract';
import {
  BusinessProfileView,
  DashboardSidebar,
  ModuleSettingsView,
  SalesHistoryView,
} from './DashboardNavigation';
import CashCutWidget from './CashCutWidget';
import { fetchDayOverview, USE_MOCK } from '../services/codiService';
import ClientsWidget from './ClientsWidget';
import CounterPaymentModal from './CounterPaymentModal';
import ExpensesWidget from './ExpensesWidget';
import { useGlobalModal } from './GlobalModalProvider';

const WIDGET_COLUMNS_STORAGE_KEY = 'mexicanada-demo-widget-columns';

function splitWidgetColumns(widgetIds) {
  const midpoint = Math.ceil(widgetIds.length / 2);
  return {
    leftColumn: widgetIds.slice(0, midpoint),
    rightColumn: widgetIds.slice(midpoint),
  };
}

function normalizeWidgetColumns(savedColumns, activeWidgetIds) {
  const columns = { leftColumn: [], rightColumn: [] };
  const assignedIds = new Set();

  ['leftColumn', 'rightColumn'].forEach((column) => {
    const savedIds = Array.isArray(savedColumns?.[column]) ? savedColumns[column] : [];
    columns[column] = savedIds.filter((id) => {
      if (!activeWidgetIds.includes(id) || assignedIds.has(id)) return false;
      assignedIds.add(id);
      return true;
    });
  });

  activeWidgetIds.forEach((id) => {
    if (assignedIds.has(id)) return;
    const targetColumn =
      columns.leftColumn.length <= columns.rightColumn.length ? 'leftColumn' : 'rightColumn';
    columns[targetColumn].push(id);
  });

  return columns;
}

function readWidgetColumns(activeWidgetIds) {
  if (typeof window === 'undefined') return splitWidgetColumns(activeWidgetIds);

  try {
    const storedColumns = window.localStorage.getItem(WIDGET_COLUMNS_STORAGE_KEY);
    if (!storedColumns) return splitWidgetColumns(activeWidgetIds);

    const parsedColumns = JSON.parse(storedColumns);
    if (
      !parsedColumns ||
      !Array.isArray(parsedColumns.leftColumn) ||
      !Array.isArray(parsedColumns.rightColumn)
    ) {
      throw new Error('La distribución guardada de widgets no es válida.');
    }
    return normalizeWidgetColumns(parsedColumns, activeWidgetIds);
  } catch (error) {
    console.error('No se pudo recuperar la distribución guardada de los widgets.', error);
    return splitWidgetColumns(activeWidgetIds);
  }
}

function getWidgetColumn(widgetId, columns) {
  if (widgetId === 'leftColumn' || widgetId === 'rightColumn') return widgetId;
  if (columns.leftColumn.includes(widgetId)) return 'leftColumn';
  if (columns.rightColumn.includes(widgetId)) return 'rightColumn';
  return null;
}

function getDropInsertionIndex(active, over, columnId, items) {
  const activeRect = active.rect.current.translated;
  const activeCenter = activeRect ? activeRect.top + activeRect.height / 2 : null;
  const overCenter = over.rect.top + over.rect.height / 2;

  if (over.id === columnId) {
    return activeCenter !== null && activeCenter < overCenter ? 0 : items.length;
  }

  const overIndex = items.indexOf(over.id);
  if (overIndex < 0) return null;
  return overIndex + (activeCenter !== null && activeCenter > overCenter ? 1 : 0);
}

function SortableWidgetColumn({ columnId, widgetIds, mobileGapAfter = false, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: columnId });

  return (
    <SortableContext items={widgetIds} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        aria-label={columnId === 'leftColumn' ? 'Columna izquierda' : 'Columna derecha'}
        className={`flex min-h-0 flex-col gap-4 rounded-3xl transition-colors lg:min-h-[240px] lg:gap-6 ${
          mobileGapAfter ? 'pb-4 lg:pb-0' : ''
        } ${
          isOver ? 'bg-[#1B3687]/[0.035]' : ''
        }`}
      >
        {children}
      </div>
    </SortableContext>
  );
}

function SortableWidgetCard({ widgetId, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: widgetId,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      role="group"
      aria-roledescription="widget reordenable"
      className={`relative select-none cursor-grab active:cursor-grabbing ${
        isDragging
          ? 'z-0 touch-none rounded-2xl border-2 border-dashed border-[#1B3687]/40 opacity-35'
          : 'rounded-3xl border border-transparent'
      }`}
    >
      {children}
    </div>
  );
}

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
  onCounterSaleDone,
  onRefreshTotals,
  getWorkspaceId,
  onToggleWidget,
  onUpdateBusinessProfile,
  onReplayTour,
  isTourOpen,
  tourStepId,
  onLogout,
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );
  const [showNewProductForm, setShowNewProductForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('10');
  const [customChargeAmount, setCustomChargeAmount] = useState('');
  const [customChargeConcept, setCustomChargeConcept] = useState('');
  // Monto libre que se suma a la cuenta actual (p. ej. un combo aún no registrado) y se cobra junto con los productos.
  const [extraLine, setExtraLine] = useState(null);
  const [isOpeningCodiCharge, setIsOpeningCodiCharge] = useState(false);
  const [codiChargeError, setCodiChargeError] = useState('');
  // Cobro en efectivo o fiado de la cuenta actual ('cash' | 'fiado' | null) y versión de datos de los módulos.
  const [counterPaymentMode, setCounterPaymentMode] = useState(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [widgetColumns, setWidgetColumns] = useState(() =>
    readWidgetColumns(activeWidgetIds)
  );
  const [activeWidget, setActiveWidget] = useState(null);
  const [activeView, setActiveView] = useState('counter');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const isTourMenuStep = isTourOpen && tourStepId?.startsWith('menu-');
  const sidebarIsOpen = isTourOpen ? Boolean(isTourMenuStep) : isSidebarOpen;
  const dragStartColumnsRef = useRef(null);
  const dragOriginColumnRef = useRef(null);

  const { copy, colors } = THEME_CONFIG;
  const { confirm } = useGlobalModal();

  useEffect(() => {
    if (!isTourOpen) setIsSidebarOpen(false);
  }, [isTourOpen]);

  const isWidgetActive = (uiId) => activeWidgetIds.includes(uiId);

  useEffect(() => {
    setWidgetColumns((currentColumns) => {
      const mergedColumns = normalizeWidgetColumns(currentColumns, activeWidgetIds);
      const sameColumn = (column) =>
        currentColumns[column].length === mergedColumns[column].length &&
        currentColumns[column].every((id, index) => id === mergedColumns[column][index]);
      return sameColumn('leftColumn') && sameColumn('rightColumn')
        ? currentColumns
        : mergedColumns;
    });
  }, [activeWidgetIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        WIDGET_COLUMNS_STORAGE_KEY,
        JSON.stringify(normalizeWidgetColumns(widgetColumns, activeWidgetIds))
      );
    } catch (error) {
      console.error('No se pudo guardar la distribución de los widgets.', error);
    }
  }, [activeWidgetIds, widgetColumns]);

  const handleWidgetDragStart = (event) => {
    const { active } = event;
    const snapshot = normalizeWidgetColumns(widgetColumns, activeWidgetIds);
    dragStartColumnsRef.current = snapshot;
    dragOriginColumnRef.current = getWidgetColumn(active.id, snapshot);
    setActiveWidget({
      id: active.id,
      width: event.active.rect.current.initial?.width,
    });
  };

  const handleWidgetDragOver = ({ active, over }) => {
    if (!over) return;

    setWidgetColumns((currentColumns) => {
      const columns = normalizeWidgetColumns(currentColumns, activeWidgetIds);
      const sourceColumn = getWidgetColumn(active.id, columns);
      const targetColumn = getWidgetColumn(over.id, columns);
      if (!sourceColumn || !targetColumn) return currentColumns;

      if (sourceColumn === targetColumn) {
        if (dragOriginColumnRef.current === sourceColumn || over.id === active.id) {
          return currentColumns;
        }

        const targetItems = columns[targetColumn].filter((id) => id !== active.id);
        const insertionIndex = getDropInsertionIndex(
          active,
          over,
          targetColumn,
          targetItems
        );
        if (insertionIndex === null) return currentColumns;

        targetItems.splice(insertionIndex, 0, active.id);
        return { ...columns, [targetColumn]: targetItems };
      }

      const sourceItems = [...columns[sourceColumn]];
      const targetItems = [...columns[targetColumn]];
      const sourceIndex = sourceItems.indexOf(active.id);
      if (sourceIndex < 0) return currentColumns;
      sourceItems.splice(sourceIndex, 1);

      const insertionIndex = getDropInsertionIndex(
        active,
        over,
        targetColumn,
        targetItems
      );
      if (insertionIndex === null) return currentColumns;
      targetItems.splice(insertionIndex, 0, active.id);

      return {
        ...columns,
        [sourceColumn]: sourceItems,
        [targetColumn]: targetItems,
      };
    });
  };

  const finishWidgetDrag = () => {
    setActiveWidget(null);
    dragOriginColumnRef.current = null;
    dragStartColumnsRef.current = null;
  };

  const handleWidgetDragEnd = ({ active, over }) => {
    if (!over) {
      if (dragStartColumnsRef.current) {
        setWidgetColumns(dragStartColumnsRef.current);
      }
      finishWidgetDrag();
      return;
    }

    setWidgetColumns((currentColumns) => {
      const columns = normalizeWidgetColumns(currentColumns, activeWidgetIds);
      const activeColumn = getWidgetColumn(active.id, columns);
      const targetColumn = getWidgetColumn(over.id, columns);
      if (!activeColumn || !targetColumn) return columns;

      if (activeColumn !== targetColumn) {
        const sourceItems = [...columns[activeColumn]];
        const targetItems = [...columns[targetColumn]];
        const sourceIndex = sourceItems.indexOf(active.id);
        if (sourceIndex < 0) return columns;
        sourceItems.splice(sourceIndex, 1);
        const insertionIndex = getDropInsertionIndex(
          active,
          over,
          targetColumn,
          targetItems
        );
        if (insertionIndex === null) return columns;
        targetItems.splice(insertionIndex, 0, active.id);
        return {
          ...columns,
          [activeColumn]: sourceItems,
          [targetColumn]: targetItems,
        };
      }

      if (dragOriginColumnRef.current !== targetColumn) return columns;
      const oldIndex = columns[targetColumn].indexOf(active.id);
      const newIndex =
        over.id === targetColumn ? columns[targetColumn].length - 1 : columns[targetColumn].indexOf(over.id);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return columns;
      return {
        ...columns,
        [targetColumn]: arrayMove(columns[targetColumn], oldIndex, newIndex),
      };
    });

    finishWidgetDrag();
  };

  const handleWidgetDragCancel = () => {
    if (dragStartColumnsRef.current) {
      setWidgetColumns(dragStartColumnsRef.current);
    }
    finishWidgetDrag();
  };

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
  const extraAmount = extraLine?.amount || 0;
  const chargeTotal = cartTotal + extraAmount;
  const hasOrder = cartItemCount > 0 || extraAmount > 0;

  // Al confirmarse un pago nuevo, la cuenta ya se cobró: el monto libre pendiente se descarta.
  const confirmedTransactionsRef = useRef(transactions.length);
  useEffect(() => {
    if (transactions.length > confirmedTransactionsRef.current) setExtraLine(null);
    confirmedTransactionsRef.current = transactions.length;
  }, [transactions.length]);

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

  const requestCodiCharge = async (chargeRequest) => {
    if (isOpeningCodiCharge) return false;
    setIsOpeningCodiCharge(true);
    setCodiChargeError('');
    try {
      await onOpenCodiCharge(chargeRequest);
      return true;
    } catch (error) {
      console.error('No se pudo iniciar el cobro CoDi.', error);
      setCodiChargeError(error.message || 'No se pudo iniciar el cobro. Intenta de nuevo.');
      return false;
    } finally {
      setIsOpeningCodiCharge(false);
    }
  };

  const handleAddExtraToOrder = () => {
    const parsed = Number(customChargeAmount);
    if (Number.isNaN(parsed) || parsed <= 0) return;
    setExtraLine({ amount: parsed, concept: customChargeConcept.trim() || 'Cobro libre' });
    setCustomChargeAmount('');
    setCustomChargeConcept('');
  };

  const handleCustomCodiSubmit = async (e) => {
    e.preventDefault();
    const parsed = Number(customChargeAmount);
    if (Number.isNaN(parsed) || parsed <= 0) return;

    const chargeStarted = await requestCodiCharge({
      totalAmount: parsed,
      items: [],
      customConcept: customChargeConcept.trim() || 'Cobro rápido directo',
    });

    if (chargeStarted) {
      setCustomChargeAmount('');
      setCustomChargeConcept('');
    }
  };

  const handleNavigate = (view) => {
    setActiveView(view);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setIsSidebarOpen(false);
    }
  };

  const handleRequestLogout = async () => {
    const confirmed = await confirm({
      title: '¿Seguro que deseas salir de tu mostrador?',
      message: 'Tus datos y tu PIN quedan guardados en este dispositivo para volver a entrar.',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (confirmed) onLogout();
  };

  const handleRequestClearCart = async () => {
    const confirmed = await confirm({
      title: '¿Quieres vaciar la cuenta?',
      message: 'Se quitarán todos los productos agregados a esta cuenta.',
      confirmLabel: 'Vaciar cuenta',
      cancelLabel: 'Conservar cuenta',
      tone: 'danger',
    });
    if (confirmed) {
      onClearCart();
      setExtraLine(null);
    }
  };

  // Métricas derivadas para el widget de resumen
  const confirmedCount = transactions.length;
  const averageTicket = confirmedCount > 0 ? todayRevenue / confirmedCount : todayRevenue;

  const salesMeta = getWidgetMeta(UI_WIDGET_IDS.POS_SALES);
  const inventoryMeta = getWidgetMeta(UI_WIDGET_IDS.INVENTORY);
  const codiMeta = getWidgetMeta(UI_WIDGET_IDS.CODI_PAYMENTS);
  const metricsMeta = getWidgetMeta(UI_WIDGET_IDS.DAILY_METRICS);

  // Cada pago (CoDi, efectivo o fiado) cambia lo que muestran Clientes, Gastos y Corte.
  const transactionsCount = transactions.length;
  const lastTransactionsCountRef = useRef(transactionsCount);
  useEffect(() => {
    if (lastTransactionsCountRef.current === transactionsCount) return;
    lastTransactionsCountRef.current = transactionsCount;
    setDataVersion((version) => version + 1);
  }, [transactionsCount]);

  // Un abono o un gasto cambian los módulos vecinos y las cifras del día (por ejemplo, un fiado que se liquida).
  const bumpDataVersion = () => {
    setDataVersion((version) => version + 1);
    onRefreshTotals?.();
  };

  // Resumen del día y bitácora de ventas (CoDi + efectivo + fiado), siempre al día.
  const [overview, setOverview] = useState({ summary: null, ledger: [] });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const workspaceId = USE_MOCK ? null : await getWorkspaceId?.();
        const data = await fetchDayOverview(workspaceId, transactions);
        if (!cancelled) setOverview(data);
      } catch {
        if (!cancelled) setOverview({ summary: null, ledger: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion, transactions.length, todayRevenue]);

  const handleCounterPaymentDone = (outcome) => {
    setExtraLine(null);
    setDataVersion((version) => version + 1);
    onCounterSaleDone?.(outcome);
  };

  const renderWidgetCard = (widgetId) => {
    if (widgetId === UI_WIDGET_IDS.POS_SALES && salesMeta) {
      return (
        <article
          data-tour="tour-products"
          className="flex flex-col rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#163a96]/10 text-[#163a96]">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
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
              onPointerDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              onClick={() => setShowNewProductForm((previous) => !previous)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#163a96] bg-[#fffdf9] px-3.5 py-2 font-ui text-xs font-bold text-[#163a96] hover:bg-[#163a96]/5 sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo</span>
            </button>
          </div>

          {showNewProductForm && (
            <form
              onSubmit={handleCreateProduct}
              className="animate-gentle-pop mb-4 space-y-3 rounded-2xl border border-[#163a96]/40 bg-[#fffdf9] p-4"
            >
              <p className="font-ui text-sm font-bold text-[#2C221E]">
                {copy.dashboard.addProductTitle}
              </p>
              <input
                type="text"
                onPointerDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
                required
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="Nombre (ej. Agua de Jamaica 1L)"
                className="min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm text-[#2C221E] focus:border-[#163a96] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  onPointerDown={(event) => event.stopPropagation()}
                  onTouchStart={(event) => event.stopPropagation()}
                  min="1"
                  step="any"
                  required
                  value={newPrice}
                  onChange={(event) => setNewPrice(event.target.value)}
                  placeholder="Precio ($ MXN)"
                  className="min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                />
                <input
                  type="number"
                  onPointerDown={(event) => event.stopPropagation()}
                  onTouchStart={(event) => event.stopPropagation()}
                  min="0"
                  value={newStock}
                  onChange={(event) => setNewStock(event.target.value)}
                  placeholder="Stock inicial"
                  className="min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onTouchStart={(event) => event.stopPropagation()}
                  onClick={() => setShowNewProductForm(false)}
                  className="min-h-[44px] rounded-xl px-4 font-ui text-sm text-[#6A5B53] hover:bg-[#ffeed7]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  onPointerDown={(event) => event.stopPropagation()}
                  onTouchStart={(event) => event.stopPropagation()}
                  className="min-h-[44px] rounded-xl px-5 font-ui text-sm font-bold text-white"
                  style={{ backgroundColor: colors.primary }}
                >
                  Guardar producto
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-[#E5D0B4]/60">
            {products.map((product) => {
              const quantityInCart = cart[product.id] || 0;
              const outOfStock = product.stock <= 0;
              const maxReached = quantityInCart >= product.stock;

              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-ui text-base font-bold leading-snug text-[#2C221E]">
                      {product.name}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 font-ui text-sm tabular-nums text-[#6A5B53]">
                      <span className="font-bold text-[#163a96]">${formatMxn(product.price)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.stock <= 5 ? 'font-bold text-[#a6160b]' : 'text-[#6A5B53]'
                        }
                      >
                        {outOfStock ? 'Agotado' : `${product.stock} disponibles`}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {quantityInCart > 0 && (
                      <>
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onTouchStart={(event) => event.stopPropagation()}
                          onClick={() => onRemoveFromCart(product.id)}
                          aria-label={`Quitar uno de ${product.name}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5D0B4] bg-[#fffdf9] text-[#2C221E] hover:border-[#a6160b]"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center font-ui text-base font-bold tabular-nums text-[#2C221E]">
                          {quantityInCart}
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onTouchStart={(event) => event.stopPropagation()}
                      disabled={outOfStock || maxReached}
                      onClick={() => onAddToCart(product.id)}
                      aria-label={`Agregar ${product.name}`}
                      className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-35"
                      style={{ backgroundColor: colors.primary }}
                    >
                      <Plus className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {hasOrder && (
            <div className="mt-4 flex items-center justify-between border-t border-[#E5D0B4] pt-3">
              <span className="font-ui text-xs text-[#6A5B53]">
                {cartItemCount} {cartItemCount === 1 ? 'artículo en cuenta' : 'artículos en cuenta'}
                {extraAmount > 0 ? ` + ${extraLine.concept} $${formatMxn(extraAmount)}` : ''}
              </span>
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
                onClick={handleRequestClearCart}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 font-ui text-xs font-bold text-[#a6160b] hover:bg-[#a6160b]/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vaciar cuenta</span>
              </button>
            </div>
          )}
        </article>
      );
    }

    if (widgetId === UI_WIDGET_IDS.INVENTORY && inventoryMeta) {
      return (
        <article
          data-tour={`tour-module-${UI_WIDGET_IDS.INVENTORY}`}
          className="flex flex-col rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#094909]/10 text-[#094909]">
              <Package className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                {inventoryMeta.title}
              </h2>
              <p className="font-ui text-xs text-[#6A5B53]">Ajuste rápido de existencias</p>
            </div>
          </div>
          <div className="divide-y divide-[#E5D0B4]/60">
            {products.map((product) => {
              const isLow = product.stock <= 5;
              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-ui text-sm font-bold text-[#2C221E]">
                      {product.name}
                    </p>
                    <p
                      className={`mt-0.5 font-ui text-xs tabular-nums ${
                        isLow ? 'font-bold text-[#a6160b]' : 'text-[#6A5B53]'
                      }`}
                    >
                      {isLow ? `Stock bajo · ${product.stock} u.` : `${product.stock} unidades`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isWidgetActive(UI_WIDGET_IDS.POS_SALES) && (
                      <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onTouchStart={(event) => event.stopPropagation()}
                        onClick={() => onAddToCart(product.id)}
                        disabled={product.stock <= 0 || (cart[product.id] || 0) >= product.stock}
                        aria-label={`Agregar ${product.name} a la cuenta`}
                        className="min-h-[44px] rounded-xl px-3 font-ui text-xs font-bold text-white disabled:opacity-35"
                        style={{ backgroundColor: colors.primary }}
                      >
                        + Cuenta
                      </button>
                    )}
                    <button
                      type="button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onTouchStart={(event) => event.stopPropagation()}
                      onClick={() => onAdjustStock(product.id, -1)}
                      disabled={product.stock <= 0}
                      aria-label={`Restar stock de ${product.name}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E5D0B4] bg-[#fffdf9] font-ui text-sm font-bold text-[#2C221E] disabled:opacity-35"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onTouchStart={(event) => event.stopPropagation()}
                      onClick={() => onAdjustStock(product.id, 1)}
                      aria-label={`Sumar stock de ${product.name}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-[#094909]/40 bg-[#fffdf9] font-ui text-sm font-bold text-[#094909]"
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      );
    }

    if (widgetId === UI_WIDGET_IDS.CODI_PAYMENTS && codiMeta) {
      return (
        <article
          data-tour={`tour-module-${UI_WIDGET_IDS.CODI_PAYMENTS}`}
          className="flex flex-col rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#163a96]/10 text-[#163a96]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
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
          <form
            onSubmit={handleCustomCodiSubmit}
            className="mb-4 space-y-2.5 rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] p-3.5"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="number"
                onPointerDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
                min="0.01"
                step="any"
                value={customChargeAmount}
                onChange={(event) => setCustomChargeAmount(event.target.value)}
                placeholder="Monto libre ($ MXN)"
                className="min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm tabular-nums text-[#2C221E] focus:border-[#163a96] focus:outline-none"
              />
              <input
                type="text"
                onPointerDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
                value={customChargeConcept}
                onChange={(event) => setCustomChargeConcept(event.target.value)}
                placeholder="Concepto (opcional)"
                className="min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm text-[#2C221E] focus:border-[#163a96] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              onClick={handleAddExtraToOrder}
              disabled={
                isOpeningCodiCharge ||
                !customChargeAmount ||
                Number(customChargeAmount) <= 0
              }
              className="min-h-[44px] w-full rounded-xl border px-4 font-ui text-sm font-bold disabled:opacity-40"
              style={{ borderColor: colors.primary, color: colors.primary }}
            >
              {cartItemCount > 0 ? 'Sumar a la cuenta actual' : 'Agregar a la cuenta (con otros productos)'}
            </button>
            <button
              type="submit"
              onPointerDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              disabled={
                isOpeningCodiCharge ||
                !customChargeAmount ||
                Number(customChargeAmount) <= 0
              }
              className="min-h-[44px] w-full rounded-xl px-4 font-ui text-sm font-bold text-white disabled:opacity-40"
              style={{ backgroundColor: colors.primary }}
            >
              {isOpeningCodiCharge ? 'Preparando cobro...' : 'Generar QR de cobro rápido'}
            </button>
          </form>
          <div className="space-y-2.5">
            <p className="font-ui text-xs font-bold text-[#6A5B53]">Últimos pagos confirmados</p>
            <div className="divide-y divide-[#E5D0B4]/60">
              {(overview.ledger.length ? overview.ledger.filter((row) => row.status === 'paid') : transactions)
                .slice(0, 4)
                .map((transaction) => (
                <div
                  key={transaction.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0">
                    <p className="truncate font-ui text-sm font-bold text-[#2C221E]">
                      {transaction.concept}
                    </p>
                    <p className="font-ui text-xs tabular-nums text-[#6A5B53]">
                      {transaction.id} · {transaction.time}
                    </p>
                  </div>
                  <span className="shrink-0 font-ui text-sm font-bold tabular-nums text-[#094909]">
                    +${formatMxn(transaction.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>
      );
    }

    if (widgetId === UI_WIDGET_IDS.DAILY_METRICS && metricsMeta) {
      return (
        <article
          data-tour={`tour-module-${UI_WIDGET_IDS.DAILY_METRICS}`}
          className="flex flex-col justify-between rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#a6160b]/10 text-[#a6160b]">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
                {metricsMeta.title}
              </h2>
              <p className="font-ui text-xs text-[#6A5B53]">Corte en vivo de hoy</p>
            </div>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] p-4">
              <p className="font-ui text-xs text-[#6A5B53]">Cobros confirmados</p>
              <p className="mt-1 font-ui text-2xl font-bold tabular-nums text-[#2C221E]">
                {confirmedCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] p-4">
              <p className="font-ui text-xs text-[#6A5B53]">Ticket promedio</p>
              <p className="mt-1 font-ui text-2xl font-bold tabular-nums text-[#2C221E]">
                ${formatMxn(averageTicket)}
              </p>
            </div>
          </div>
          {overview.summary && (
            <dl className="mb-4 divide-y divide-[#E5D0B4]/60 rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] px-4 py-1 font-ui text-sm">
              {[
                ['Cobrado con CoDi', overview.summary.codi, 'text-[#2C221E]'],
                ['Cobrado en efectivo', overview.summary.cash, 'text-[#2C221E]'],
                ['Fiado hoy (sin cobrar)', overview.summary.fiado, 'text-[#a6160b]'],
                ['Por cobrar a clientes', overview.summary.receivable, 'text-[#a6160b]'],
                overview.summary.expenses !== null && overview.summary.expenses !== undefined
                  ? ['Gastos de hoy', -overview.summary.expenses, 'text-[#2C221E]']
                  : null,
              ]
                .filter(Boolean)
                .map(([label, value, tone]) => (
                  <div key={label} className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-[#6A5B53]">{label}</dt>
                    <dd className={`font-bold tabular-nums ${tone}`}>
                      {value < 0 ? '-' : ''}${formatMxn(Math.abs(value))}
                    </dd>
                  </div>
                ))}
              {overview.summary.expenses !== null && overview.summary.expenses !== undefined && (
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-bold text-[#2C221E]">Ganancia del día</dt>
                  <dd className="font-bold tabular-nums text-[#094909]">
                    {todayRevenue - overview.summary.expenses < 0 ? '-' : ''}$
                    {formatMxn(Math.abs(todayRevenue - overview.summary.expenses))}
                  </dd>
                </div>
              )}
            </dl>
          )}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#094909]/25 bg-[#094909]/8 p-3.5">
            <div>
              <p className="font-ui text-xs font-bold text-[#094909]">Ahorro en comisiones hoy</p>
              <p className="mt-0.5 font-ui text-xs text-[#2C221E]">
                Con terminal bancaria tradicional pagarías ~3.5% + IVA
              </p>
            </div>
            <span className="shrink-0 font-ui text-base font-bold tabular-nums text-[#094909]">
              +${formatMxn((overview.summary ? overview.summary.codi : todayRevenue) * 0.04)}
            </span>
          </div>
        </article>
      );
    }

    if (widgetId === UI_WIDGET_IDS.CLIENTS) {
      return <ClientsWidget getWorkspaceId={getWorkspaceId} dataVersion={dataVersion} onChanged={bumpDataVersion} tour={`tour-module-${widgetId}`} />;
    }

    if (widgetId === UI_WIDGET_IDS.EXPENSES) {
      return <ExpensesWidget getWorkspaceId={getWorkspaceId} dataVersion={dataVersion} onChanged={bumpDataVersion} tour={`tour-module-${widgetId}`} />;
    }

    if (widgetId === UI_WIDGET_IDS.CASH_CUT) {
      return <CashCutWidget getWorkspaceId={getWorkspaceId} dataVersion={dataVersion} tour={`tour-module-${widgetId}`} />;
    }

    return null;
  };

  return (
    <div className="flex min-h-screen bg-[#FAF2E6] text-[#2C221E]">
      <button
        type="button"
        data-tour="tour-menu"
        aria-label={sidebarIsOpen ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={sidebarIsOpen}
        onClick={() => setIsSidebarOpen((open) => !open)}
        className="fixed left-2 top-2 z-[60] inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FAF2E6]/95 text-[#1B3687] shadow-sm transition-colors hover:bg-[#1B3687]/10"
      >
        {sidebarIsOpen ? (
          <X className="h-5 w-5" aria-hidden="true" />
        ) : (
          <LayoutGrid className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
      <DashboardSidebar
        isOpen={sidebarIsOpen}
        isTourMenuStep={Boolean(isTourMenuStep)}
        activeView={activeView}
        onNavigate={handleNavigate}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#2C221E]/10 bg-[#FAF2E6]/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-end gap-2 pl-14 pr-4 sm:gap-3 sm:pl-16 sm:pr-6">
            <button
              type="button"
              onClick={() => {
                setActiveView('counter');
                onReplayTour();
              }}
              aria-label="Ver guía rápida"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 font-ui text-xs font-bold text-[#1B3687] transition-colors hover:bg-[#1B3687]/10 sm:text-sm"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Guía</span>
            </button>
            <button
              type="button"
              onClick={handleRequestLogout}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 font-ui text-xs font-bold text-[#A8241C] transition-colors hover:bg-[#A8241C]/10 sm:text-sm"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-5 sm:px-6 sm:pt-7">
          {activeView === 'counter' && (
            <>
              <section
                data-tour="tour-revenue"
                className="mb-6 flex flex-col justify-between gap-5 border-b border-[#2C221E]/10 pb-6 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div
                    aria-hidden="true"
                    className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FFFDF9] font-editorial text-2xl font-bold text-[#1B3687] sm:h-24 sm:w-24 ${
                      businessProfile.logoDataUrl
                        ? 'border-2 border-[#1B3687]/20'
                        : 'border-2 border-dashed border-[#1B3687]/40'
                    }`}
                  >
                    {businessProfile.logoDataUrl ? (
                      <img
                        src={businessProfile.logoDataUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (businessProfile.businessName || 'M').trim().charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="break-words font-ui text-lg font-medium text-[#2C221E]/80 sm:text-xl">
                      Hola, {businessProfile.ownerName || 'Comerciante'}
                    </p>
                    <h1 className="mt-0.5 break-words font-serif text-3xl font-bold leading-tight text-[#2C221E] sm:text-4xl">
                      {businessProfile.businessName || 'Mi negocio'}
                    </h1>
                    <p className="mt-1 inline-flex items-center gap-1.5 font-ui text-xs font-bold text-[#1E6B38] sm:text-sm">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>CoDi activo sin comisión</span>
                    </p>
                  </div>
                </div>

                <div className="shrink-0 rounded-2xl border border-[#2C221E]/10 bg-[#FFFDF9] px-5 py-3 sm:text-right">
                  <p className="font-ui text-xs text-[#6A5B53]">{copy.dashboard.todayRevenueLabel}</p>
                  <p className="mt-0.5 font-ui text-3xl font-bold tabular-nums text-[#2C221E]">
                    ${formatMxn(todayRevenue)}{' '}
                    <span className="text-sm font-normal text-[#6A5B53]">MXN</span>
                  </p>
                </div>
              </section>

              <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleWidgetDragStart}
                onDragOver={handleWidgetDragOver}
                onDragEnd={handleWidgetDragEnd}
                onDragCancel={handleWidgetDragCancel}
              >
                <section
                  data-tour="tour-widgets"
                  className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-x-6 gap-y-0 lg:grid-cols-2 lg:gap-6"
                >
                  <SortableWidgetColumn
                    columnId="leftColumn"
                    widgetIds={widgetColumns.leftColumn}
                    mobileGapAfter={
                      widgetColumns.leftColumn.length > 0 && widgetColumns.rightColumn.length > 0
                    }
                  >
                    {widgetColumns.leftColumn.map((widgetId) => {
                      const content = renderWidgetCard(widgetId);
                      return content ? (
                        <SortableWidgetCard key={widgetId} widgetId={widgetId}>
                          {content}
                        </SortableWidgetCard>
                      ) : null;
                    })}
                  </SortableWidgetColumn>

                  <SortableWidgetColumn
                    columnId="rightColumn"
                    widgetIds={widgetColumns.rightColumn}
                  >
                    {widgetColumns.rightColumn.map((widgetId) => {
                      const content = renderWidgetCard(widgetId);
                      return content ? (
                        <SortableWidgetCard key={widgetId} widgetId={widgetId}>
                          {content}
                        </SortableWidgetCard>
                      ) : null;
                    })}
                  </SortableWidgetColumn>
                </section>

                <DragOverlay
                  dropAnimation={{
                    duration: 220,
                    easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
                  }}
                >
                  {activeWidget ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none touch-none scale-[1.02] rounded-3xl border-2 border-[#1B3687] bg-[#FFFDF9] shadow-2xl cursor-grabbing"
                      style={{ width: activeWidget.width }}
                    >
                      {renderWidgetCard(activeWidget.id)}
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            </>
          )}

          {activeView === 'modules' && (
            <ModuleSettingsView
              activeWidgetIds={activeWidgetIds}
              onToggleWidget={onToggleWidget}
            />
          )}

          {activeView === 'sales' && <SalesHistoryView transactions={overview.ledger.length ? overview.ledger : transactions} />}

          {activeView === 'business' && (
            <BusinessProfileView
              businessProfile={businessProfile}
              onSaveProfile={onUpdateBusinessProfile}
            />
          )}
        </main>

        {activeView === 'counter' && (
          <div
            data-tour="tour-checkout"
            className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#2C221E]/10 bg-[#FFFDF9]/95 px-4 py-3 backdrop-blur-md"
          >
            {codiChargeError && (
              <p
                role="alert"
                className="mb-2 rounded-xl border border-[#A8241C]/20 bg-[#FAF2E6] px-3 py-2 font-ui text-xs text-[#A8241C]"
              >
                {codiChargeError}
              </p>
            )}
            {hasOrder && !isOpeningCodiCharge && (
              <div className="mx-auto mb-2 flex max-w-5xl gap-2">
                <button
                  type="button"
                  onClick={() => setCounterPaymentMode('cash')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#094909]/40 bg-[#fffdf9] px-3 font-ui text-sm font-bold text-[#094909] hover:bg-[#094909]/5"
                >
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                  <span>Cobrar en efectivo</span>
                </button>
                {isWidgetActive(UI_WIDGET_IDS.CLIENTS) && (
                  <button
                    type="button"
                    onClick={() => setCounterPaymentMode('fiado')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#163a96]/40 bg-[#fffdf9] px-3 font-ui text-sm font-bold text-[#163a96] hover:bg-[#163a96]/5"
                  >
                    <HandCoins className="h-4 w-4" aria-hidden="true" />
                    <span>Fiar a un cliente</span>
                  </button>
                )}
              </div>
            )}
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
              <div className="min-w-0">
                {hasOrder ? (
                  <>
                    <p className="font-ui text-xs tabular-nums text-[#6A5B53]">
                      Pedido actual · {cartItemCount} {cartItemCount === 1 ? 'artículo' : 'artículos'}
                      {extraAmount > 0 && (
                        <>
                          {' + '}
                          <span className="font-bold">{extraLine.concept} ${formatMxn(extraAmount)}</span>{' '}
                          <button
                            type="button"
                            onClick={() => setExtraLine(null)}
                            aria-label="Quitar el monto libre de la cuenta"
                            className="font-bold text-[#a6160b]"
                          >
                            ✕
                          </button>
                        </>
                      )}
                    </p>
                    <p className="font-ui text-xl font-bold tabular-nums text-[#2C221E]">
                      ${formatMxn(chargeTotal)} MXN
                    </p>
                  </>
                ) : (
                  <p className="truncate font-ui text-xs text-[#6A5B53] sm:text-sm">
                    {copy.dashboard.emptyCartText}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={chargeTotal <= 0 || isOpeningCodiCharge}
                onClick={() =>
                  requestCodiCharge({
                    totalAmount: chargeTotal,
                    items: cartItemsList,
                    extraAmount,
                    customConcept: extraAmount > 0 ? extraLine.concept : undefined,
                  })
                }
                className="min-h-12 shrink-0 rounded-2xl px-5 py-2.5 font-ui text-base font-bold text-white shadow-sm transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:px-7 sm:text-lg"
                style={{ backgroundColor: colors.primary }}
              >
                {isOpeningCodiCharge
                  ? 'Preparando cobro...'
                  : (
                    <>
                      {copy.dashboard.checkoutCtaPrefix} ${formatMxn(chargeTotal)}{' '}
                      {copy.dashboard.checkoutCtaSuffix}
                    </>
                  )}
              </button>
            </div>
          </div>
        )}
      </div>

      {counterPaymentMode && (
        <CounterPaymentModal
          key={counterPaymentMode}
          mode={counterPaymentMode}
          total={chargeTotal}
          items={cartItemsList}
          extraAmount={extraAmount}
          extraConcept={extraLine?.concept}
          getWorkspaceId={getWorkspaceId}
          onClose={() => setCounterPaymentMode(null)}
          onDone={handleCounterPaymentDone}
        />
      )}
    </div>
  );
}
