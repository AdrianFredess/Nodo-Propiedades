import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { cerrarSesion, leerSesionGuardada } from '../../shared/auth/session';
import { BrandMark } from '../../shared/ui/BrandMark';
import {
  Bot,
  Building2,
  CalendarDays,
  Inbox,
  LayoutDashboard,
  MessagesSquare,
  SquareKanban,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { TempNotifications } from '../../features/notifications/TempNotifications';
import { config } from '../../shared/api/client';
import { useBotConfig } from '../../shared/hooks/useBotConfig';
import type { RealtimeStatus } from '../../shared/hooks/useRealtime';
import type { TempToast } from '../../shared/hooks/useTempNotifications';
import type { LeadsPayload } from '../../shared/types/lead';

interface AppShellProps {
  payload: LeadsPayload | null;
  lastUpdated: string | null;
  tempToasts?: TempToast[];
  tempUnread?: number;
  onDismissTemp?: (id: string) => void;
  onMarkTempRead?: () => void;
  realtimeStatus?: RealtimeStatus;
  /** Chats donde la IA está pausada y el cliente espera respuesta. */
  bandejaPendientes?: number;
}

const links: { to: string; label: string; end: boolean; icon: LucideIcon; group: 'trabajo' | 'matias' }[] = [
  { to: '/app', label: 'Mi día', end: true, icon: Sun, group: 'trabajo' },
  { to: '/app/bandeja', label: 'Bandeja', end: false, icon: Inbox, group: 'trabajo' },
  { to: '/app/pipeline', label: 'Clientes', end: false, icon: SquareKanban, group: 'trabajo' },
  { to: '/app/agenda', label: 'Agenda', end: false, icon: CalendarDays, group: 'trabajo' },
  { to: '/app/catalogo', label: 'Propiedades', end: false, icon: Building2, group: 'trabajo' },
  { to: '/app/resumen', label: 'Resultados', end: false, icon: LayoutDashboard, group: 'trabajo' },
  { to: '/app/config', label: 'Configurar', end: false, icon: Bot, group: 'matias' },
  { to: '/app/probar', label: 'Probar', end: false, icon: MessagesSquare, group: 'matias' },
];

function realtimeText(status: RealtimeStatus | undefined): string {
  if (status === 'open') return 'En vivo';
  if (status === 'connecting') return 'Reconectando…';
  if (status === 'closed') return 'Actualización periódica';
  return 'Sin conexión en vivo';
}

function timeOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}

function realtimeClass(status: RealtimeStatus | undefined): string {
  if (status === 'open') return ' is-open';
  if (status === 'connecting') return ' is-connecting';
  if (status === 'closed') return ' is-closed';
  return '';
}

export function AppShell({
  payload,
  lastUpdated,
  tempToasts = [],
  tempUnread = 0,
  onDismissTemp,
  onMarkTempRead,
  realtimeStatus = 'off',
  bandejaPendientes = 0,
}: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const email = leerSesionGuardada()?.email ?? '';
  const botCfg = useBotConfig();
  const brandName = String(botCfg?.inmobiliaria_nombre || '').trim() || 'Nodo Propiedades';
  const asesor = String(botCfg?.asesor_nombre || '').trim() || 'Matías';
  const source = payload?.source ?? (config.useMock ? 'mock' : 'live');
  const routeKey = location.pathname.startsWith('/app/bandeja')
    ? 'bandeja'
    : location.pathname.startsWith('/app/pipeline')
    ? 'pipeline'
    : location.pathname.startsWith('/app/catalogo')
      ? 'catalogo'
      : location.pathname.startsWith('/app/leads')
        ? 'lead'
        : location.pathname.startsWith('/app/agenda')
          ? 'agenda'
          : 'resumen';



  return (
    <div className={`shell shell--${routeKey}`}>
      <aside className="shell__nav">
        <div className="shell__brand">
          <BrandMark />
          <div className="shell__brand-text">
            <span className="shell__brand-mark">{brandName}</span>
            <span className="shell__brand-sub">Panel comercial</span>
          </div>
        </div>
        <nav className="shell__links" aria-label="Principal">
          {(['trabajo', 'matias'] as const).map((group) => (
            <div className="shell__group" key={group}>
              {group === 'matias' ? (
                <span className="shell__group-label">Asistente {asesor}</span>
              ) : null}
              {links
                .filter((l) => l.group === group)
                .map((link) => {
                  const Icon = link.icon;
                  return (
                    <NavLink
                      key={link.to}
                      to={link.to}
                      end={link.end}
                      className={({ isActive }: { isActive: boolean }) =>
                        isActive ? 'shell__link shell__link--active' : 'shell__link'
                      }
                    >
                      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                      <span>{link.label}</span>
                      {link.to === '/app/bandeja' && bandejaPendientes > 0 ? (
                        <span
                          className="shell__badge"
                          aria-label={`${bandejaPendientes} ${bandejaPendientes === 1 ? 'chat espera' : 'chats esperan'} tu respuesta`}
                        >
                          {bandejaPendientes}
                        </span>
                      ) : null}
                    </NavLink>
                  );
                })}
            </div>
          ))}
        </nav>
        <div className="shell__meta">
          <div className="shell__meta-row">
            <span className="shell__avatar" aria-hidden="true">{asesor[0]}</span>
            <div>
              <strong>{asesor}</strong>
              <span className="shell__meta-status">
                <span
                  className={`shell__meta-live-dot${realtimeClass(realtimeStatus)}`}
                />
                {realtimeStatus === 'open' ? 'Atendiendo clientes' : realtimeText(realtimeStatus)}
              </span>
            </div>
          </div>
          <div className="shell__meta-foot">
            {source === 'mock' ? 'Datos de demostración · ' : ''}
            {lastUpdated ? 'Actualizado ' + timeOnly(lastUpdated) : ''}
          </div>
          <button
            type="button"
            className="shell__logout"
            title={email ? `Sesión de ${email}` : undefined}
            onClick={() => {
              cerrarSesion();
              navigate('/', { replace: true });
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
      <main className="shell__main">
        <header className="shell__topbar" aria-label="Acciones del panel">
          <div className={`shell__ws-badge${realtimeClass(realtimeStatus)}`}>
            <span className={`shell__ws-dot${realtimeClass(realtimeStatus)}`} />
            {realtimeText(realtimeStatus)}
          </div>
          <TempNotifications
            toasts={tempToasts}
            unreadCount={tempUnread}
            dismiss={onDismissTemp ?? (() => undefined)}
            markAllRead={onMarkTempRead ?? (() => undefined)}
          />
        </header>
        <div className="shell__content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
