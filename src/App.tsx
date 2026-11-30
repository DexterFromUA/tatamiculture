import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabaseConfigured } from './lib/supabase'
import { ProtectedRoute } from './components/ProtectedRoute'
import { StoreLayout } from './components/StoreLayout'
import { CartProvider } from './context/CartContext'
import { StoreProvider } from './context/StoreContext'
import { AgreementPage } from './pages/AgreementPage'
import { AccountPage } from './pages/AccountPage'
import { AdminPage } from './pages/AdminPage'
import { CartPage } from './pages/CartPage'
import { CatalogAdminPage } from './pages/CatalogAdminPage'
import { DeliverySettingsPage } from './pages/DeliverySettingsPage'
import { CatalogPage } from './pages/CatalogPage'
import { CheckoutPage } from './pages/CheckoutPage'
import { PhoneAuthPage } from './pages/PhoneAuthPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProductPage } from './pages/ProductPage'
import { ReceiptPage } from './pages/ReceiptPage'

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
          <Route
            path="admin"
            element={
              <ProtectedRoute>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="admin/catalog"
            element={
              <ProtectedRoute>
                <CatalogAdminPage />
              </ProtectedRoute>
            }
          />
          <Route path="admin/settings" element={<ProtectedRoute><DeliverySettingsPage /></ProtectedRoute>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
      <Route path="/tatami/*" element={<LegacyStoreRedirect />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
