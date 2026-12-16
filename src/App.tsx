import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CustomFieldsView } from './components/CustomFieldsView.tsx';
import { DashboardView, type NavTab } from './components/DashboardView.tsx';
import { ExportsView } from './components/ExportsView.tsx';
import { RosterView } from './components/RosterView.tsx';
import { ServersView } from './components/ServersView.tsx';
import { ServicesView } from './components/ServicesView.tsx';
import { SettingsUsersView } from './components/SettingsUsersView.tsx';
import { fetchAuthStatus, fetchBootstrap, setAuthToken } from './lib/api.ts';
import type { BootstrapPayload, UserAccount } from './types.ts';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Übersicht', icon: LayoutDashboard },
  { id: 'rosters', label: 'Dienstplan', icon: CalendarClock },
  { id: 'services', label: 'Gottesdienste', icon: Calendar },
  { id: 'servers', label: 'Ministranten', icon: Users },
  { id: 'fields', label: 'Datenfelder', icon: Sliders },
  { id: 'exports', label: 'PDF & iCal', icon: FileText },
  { id: 'settings', label: 'Pfarrei & Team', icon: Settings },
];

export default function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      setLoadError(null);
      const payload = await fetchBootstrap();
      setData(payload);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Daten konnten nicht geladen werden.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await fetchAuthStatus();
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (status.user) {
          setUser(status.user);
          await loadWorkspace();
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Verbindung zum Server fehlgeschlagen.');
        }
      } finally {
        if (active) setCheckingAuth(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  const handleAuthenticated = async (token: string, loggedUser: UserAccount) => {
    setAuthToken(token);
    setUser(loggedUser);
    setNeedsSetup(false);
    await loadWorkspace();
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setData(null);
    setActiveTab('dashboard');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center text-sm text-[#6E655B]">
        Lade Ministrantenamt...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen needsSetup={needsSetup} onAuthenticated={handleAuthenticated} />;
  }

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-[#E2DACD] bg-[#F3EFE6] shrink-0">
        <div className="px-6 py-6 border-b border-[#E2DACD]">
          <span className="font-serif text-2xl font-semibold text-[#1C1917] tracking-tight block whitespace-nowrap">
            Ministrantenamt
          </span>
          <span className="text-xs text-[#6E655B] mt-1 block truncate">
            {data?.settings.parishName ?? 'Pfarrei-Verwaltung'}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#6B1D2F] text-[#FBF9F5]'
                    : 'text-[#1C1917] hover:bg-[#EAE3D5]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2DACD] space-y-3">
          <div className="px-2">
            <p className="text-xs font-medium text-[#1C1917] truncate">{user.displayName}</p>
            <p className="text-xs text-[#6E655B]">
              {user.role === 'admin' ? 'Administrator' : 'Oberministrant'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center gap-2 px-3 py-2 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#FBF9F5] text-xs font-medium text-[#1C1917] cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-[#6B1D2F]" />
            <span>Abmelden</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-[#1C1917]/40 flex">
          <aside className="w-64 bg-[#F3EFE6] border-r border-[#E2DACD] h-full flex flex-col">
            <div className="px-5 py-4 border-b border-[#E2DACD] flex items-center justify-between">
              <span className="font-serif text-xl font-semibold text-[#1C1917]">
                Ministrantenamt
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-[#6E655B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#6B1D2F] text-[#FBF9F5]'
                        : 'text-[#1C1917] hover:bg-[#EAE3D5]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E2DACD]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center gap-2 px-3 py-2 border border-[#E2DACD] bg-[#FFFFFF] text-xs font-medium cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-[#6B1D2F]" />
                <span>Abmelden</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 border-b border-[#E2DACD] bg-[#FBF9F5] px-4 lg:px-8 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Menü öffnen"
              className="lg:hidden p-1.5 border border-[#E2DACD] bg-[#FFFFFF] text-[#1C1917]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-xs text-[#6E655B] truncate">
              {data?.settings.parishName ?? 'Ministrantenamt'} / {activeNav.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('rosters')}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Dienstplan öffnen
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-5 md:p-8 lg:p-10 max-w-7xl w-full mx-auto">
          {loadError && (
            <div className="mb-6 border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
              {loadError}
            </div>
          )}

          {!data ? (
            <div className="py-16 text-center text-sm text-[#6E655B]">
              Lade Pfarreidaten...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView data={data} onNavigate={setActiveTab} />
              )}
              {activeTab === 'rosters' && (
                <RosterView data={data} onRefresh={loadWorkspace} />
              )}
              {activeTab === 'services' && (
                <ServicesView data={data} onRefresh={loadWorkspace} />
              )}
              {activeTab === 'servers' && (
                <ServersView data={data} onRefresh={loadWorkspace} />
              )}
              {activeTab === 'fields' && (
                <CustomFieldsView data={data} onRefresh={loadWorkspace} />
              )}
              {activeTab === 'exports' && (
                <ExportsView data={data} onRefresh={loadWorkspace} />
              )}
              {activeTab === 'settings' && (
                <SettingsUsersView
                  data={data}
                  currentUser={user}
                  onRefresh={loadWorkspace}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
