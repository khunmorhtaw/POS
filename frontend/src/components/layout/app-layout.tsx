import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Activity,
  BadgeDollarSign,
  BarChart3,
  BookOpen,
  Boxes,
  ChevronDown,
  ClipboardList,
  FileClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Pill,
  ReceiptText,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { useT } from '../../lib/i18n'
import type { Role } from '../../lib/types'
import { cn } from '../../lib/utils'
import { initials } from '../../lib/format'
import { ChangePasswordDialog } from './change-password-dialog'
import { LanguageSwitcher } from '../language-switcher'

interface NavItem {
  to: string
  labelKey: string
  icon: typeof LayoutDashboard
  roles?: Role[]
}

interface NavGroup {
  labelKey: string
  items: NavItem[]
}

const NAV: NavGroup[] = [
  {
    labelKey: 'nav.overview',
    items: [
      { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { to: '/pos', labelKey: 'nav.pos', icon: ShoppingCart },
      { to: '/sales', labelKey: 'nav.sales', icon: ReceiptText },
    ],
  },
  {
    labelKey: 'nav.catalog',
    items: [
      { to: '/products', labelKey: 'nav.products', icon: Pill },
      { to: '/catalog', labelKey: 'nav.categoriesBrands', icon: Boxes, roles: ['owner', 'manager', 'pharmacist'] },
    ],
  },
  {
    labelKey: 'nav.stock',
    items: [
      { to: '/inventory', labelKey: 'nav.inventory', icon: Package, roles: ['owner', 'manager', 'pharmacist'] },
      { to: '/opening-stock', labelKey: 'nav.openingStock', icon: ClipboardList, roles: ['owner', 'manager', 'pharmacist'] },
      { to: '/purchases', labelKey: 'nav.purchases', icon: Truck, roles: ['owner', 'manager', 'pharmacist'] },
      { to: '/suppliers', labelKey: 'nav.suppliers', icon: Store, roles: ['owner', 'manager', 'pharmacist'] },
    ],
  },
  {
    labelKey: 'nav.customers',
    items: [{ to: '/customers', labelKey: 'nav.customers', icon: Users }],
  },
  {
    labelKey: 'nav.insights',
    items: [
      { to: '/reports', labelKey: 'nav.reports', icon: BarChart3, roles: ['owner', 'manager', 'pharmacist'] },
      { to: '/audit-logs', labelKey: 'nav.auditLog', icon: FileClock, roles: ['owner', 'manager'] },
    ],
  },
  {
    labelKey: 'nav.administration',
    items: [
      { to: '/users', labelKey: 'nav.staff', icon: UserRound, roles: ['owner', 'manager'] },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings, roles: ['owner'] },
    ],
  },
  {
    labelKey: 'nav.help',
    items: [{ to: '/guide', labelKey: 'nav.guide', icon: BookOpen }],
  },
]

function NavRow({ item, onClick }: { item: NavItem; onClick?: () => void }) {
  const t = useT()
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onClick}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
          isActive
            ? 'bg-emerald-500/15 text-emerald-300'
            : 'text-slate-400 hover:bg-white/5 hover:text-white',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{t(item.labelKey)}</span>
    </NavLink>
  )
}

export function AppLayout() {
  const { user, logout, hasRole } = useAuth()
  const t = useT()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)

  if (!user) return null

  const groups = NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || hasRole(...item.roles)),
  })).filter((group) => group.items.length > 0)

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-white shadow-lg shadow-emerald-900/30">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white">{t('nav.brand')}</p>
          <p className="text-[11px] text-slate-400">{t('nav.tagline')}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {groups.map((group) => (
          <div key={group.labelKey}>
            <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              {t(group.labelKey)}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavRow key={item.to} item={item} onClick={() => setMobileOpen(false)} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-white/5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                {initials(user.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-white">{user.name}</p>
                <p className="truncate text-[11px] capitalize text-slate-400">{t(`roles.${user.role}`)}</p>
              </div>
              <ChevronDown className="h-4 w-4 text-slate-500" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side="top"
              align="start"
              className="z-50 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
            >
              <DropdownMenu.Item
                className="cursor-pointer rounded-md px-3 py-2 text-sm text-slate-700 outline-none hover:bg-slate-100"
                onSelect={() => setPasswordOpen(true)}
              >
                {t('nav.changePassword')}
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
              <DropdownMenu.Item
                className="cursor-pointer rounded-md px-3 py-2 text-sm text-red-600 outline-none hover:bg-red-50"
                onSelect={() => {
                  logout()
                  navigate('/login')
                }}
              >
                <span className="flex items-center gap-2">
                  <LogOut className="h-4 w-4" /> {t('nav.signOut')}
                </span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  )

  return (
    <div className="flex h-full bg-slate-50">
      <aside className="hidden w-64 shrink-0 bg-slate-950 lg:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-slate-950 shadow-2xl">
            <button
              type="button"
              className="absolute right-3 top-3 rounded-md p-1 text-slate-400 hover:bg-white/10"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <BadgeDollarSign className="h-4 w-4 text-emerald-600" />
              <span className="hidden sm:inline">{t('nav.greeting')}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <LanguageSwitcher />
            <span className="hidden rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 sm:inline">
              {t(`roles.${user.role}`)}
            </span>
            <span className="font-medium text-slate-700">{user.name}</span>
          </div>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-8">
          <Outlet />
        </main>
      </div>

      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </div>
  )
}
