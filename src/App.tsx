import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useOutletContext, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabaseConfigured } from './lib/supabase'
import { ProtectedRoute } from './components/ProtectedRoute'
import { StoreLayout, type CatalogNavigation } from './components/StoreLayout'
import { LoadingIndicator } from './components/LoadingIndicator'
import { CartProvider } from './context/CartContext'
import { StoreProvider } from './context/StoreContext'
import { AgreementPage } from './pages/AgreementPage'
import { AccountPage } from './pages/AccountPage'
import { CartPage } from './pages/CartPage'
import { CatalogPage } from './pages/CatalogPage'
import { CheckoutPage } from './pages/CheckoutPage'
import { PhoneAuthPage } from './pages/PhoneAuthPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProductPage } from './pages/ProductPage'
import { ReceiptPage } from './pages/ReceiptPage'

const AdminPage = lazy(() => import('./pages/AdminPage').then(module => ({ default: module.AdminPage })))
const CatalogAdminPage = lazy(() => import('./pages/CatalogAdminPage').then(module => ({ default: module.CatalogAdminPage })))
const DeliverySettingsPage = lazy(() => import('./pages/DeliverySettingsPage').then(module => ({ default: module.DeliverySettingsPage })))

function CrmRoutes() {
  const storefront = useOutletContext<CatalogNavigation>()
  const { crmAccess } = storefront
  const { t } = useTranslation()
  const loading = <LoadingIndicator label={t('Loading CRM…')} />

  if (crmAccess === undefined) return loading
  if (typeof crmAccess === 'string') return <section className="page-status error" role="alert">{t(crmAccess)}</section>
  if (!crmAccess) {
    return <section className="page-status"><h1>{t('Manager access required')}</h1><p>{t('Ask the store owner to add your account to this store.')}</p></section>
  }

  return <Suspense fallback={loading}><Outlet context={storefront} /></Suspense>
}

function StoreTree() {
  return (
    <StoreProvider>
      <CartProvider>
        <Outlet />
      </CartProvider>
    </StoreProvider>
  )
}

function LegacyStoreRedirect() {
  const { '*': rest } = useParams()
  return <Navigate to={rest ? `/${rest}` : '/'} replace />
}

export default function App() {
  const { t } = useTranslation()
  if (!supabaseConfigured) {
    return <main className="page-status"><h1>{t('Store temporarily unavailable')}</h1></main>
  }

  return (
    <Routes>
      <Route path="/" element={<StoreTree />}>
        <Route element={<StoreLayout />}>
          <Route index element={<CatalogPage />} />
          <Route path="category/:categoryId/:subcategoryId?" element={<CatalogPage />} />
          <Route path="product/:productId" element={<ProductPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="login" element={<PhoneAuthPage key="login" />} />
          <Route path="agreement" element={<AgreementPage />} />
          <Route path="register" element={<PhoneAuthPage key="register" register />} />
          <Route path="forgot-password" element={<Navigate to="/login" replace />} />
          <Route path="reset-password" element={<Navigate to="/login" replace />} />
          <Route path="receipt/:code" element={<ReceiptPage />} />
          <Route
            path="orders"
            element={
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="account"
            element={
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            }
          />
          <Route element={<ProtectedRoute><CrmRoutes /></ProtectedRoute>}>
            <Route path="admin" element={<AdminPage />} />
            <Route path="admin/catalog" element={<CatalogAdminPage />} />
            <Route path="admin/settings" element={<DeliverySettingsPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
      <Route path="/tatami/*" element={<LegacyStoreRedirect />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
