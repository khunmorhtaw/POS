import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AppLayout } from './components/layout/app-layout'
import { RequireAuth, RequireRole } from './components/require-auth'
import { AuthProvider } from './lib/auth'
import { AuditLogsPage } from './pages/audit-logs-page'
import { CatalogPage } from './pages/catalog-page'
import { CustomersPage } from './pages/customers-page'
import { DashboardPage } from './pages/dashboard-page'
import { GuidePage } from './pages/guide-page'
import { InventoryPage } from './pages/inventory-page'
import { LoginPage } from './pages/login-page'
import { NotFoundPage } from './pages/not-found-page'
import { OpeningStockPage } from './pages/opening-stock-page'
import { PosPage } from './pages/pos-page'
import { ProductsPage } from './pages/products-page'
import { PurchasesPage } from './pages/purchases-page'
import { ReportsPage } from './pages/reports-page'
import { SalesPage } from './pages/sales-page'
import { SettingsPage } from './pages/settings-page'
import { SuppliersPage } from './pages/suppliers-page'
import { UsersPage } from './pages/users-page'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="pos" element={<PosPage />} />
                <Route path="sales" element={<SalesPage />} />
                <Route path="products" element={<ProductsPage />} />
                <Route path="customers" element={<CustomersPage />} />
                <Route path="guide" element={<GuidePage />} />

                <Route element={<RequireRole roles={['owner', 'manager', 'pharmacist']} />}>
                  <Route path="catalog" element={<CatalogPage />} />
                  <Route path="inventory" element={<InventoryPage />} />
                  <Route path="opening-stock" element={<OpeningStockPage />} />
                  <Route path="purchases" element={<PurchasesPage />} />
                  <Route path="suppliers" element={<SuppliersPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                </Route>

                <Route element={<RequireRole roles={['owner', 'manager']} />}>
                  <Route path="users" element={<UsersPage />} />
                  <Route path="audit-logs" element={<AuditLogsPage />} />
                </Route>

                <Route element={<RequireRole roles={['owner']} />}>
                  <Route path="settings" element={<SettingsPage />} />
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster position="top-right" richColors closeButton />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
