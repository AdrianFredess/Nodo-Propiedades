import { useCallback, useRef, useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { AppShell } from './app/layout/AppShell';
import { ConfigBotPage } from './features/config/ConfigBotPage';
import { ProbarPage } from './features/probar/ProbarPage';
import { CatalogoPage } from './features/catalogo/CatalogoPage';
import { PropiedadDetailPage } from './features/catalogo/PropiedadDetailPage';
import { LeadDetailPage } from './features/lead-detail/LeadDetailPage';
import { AdvisorActionBanner } from './features/notifications/AdvisorActionBanner';
import { PipelinePage } from './features/pipeline/PipelinePage';
import { HoyPage } from './features/hoy/HoyPage';
import { AgendaPage } from './features/agenda/AgendaPage';
import { BandejaPage } from './features/bandeja/BandejaPage';
import { useBandeja } from './features/bandeja/useBandeja';
import { useBotConfig } from './shared/hooks/useBotConfig';
import { useAgenda } from './features/agenda/useAgenda';
import { ResumenPage } from './features/resumen/ResumenPage';
import { useAdvisorActions } from './shared/hooks/useAdvisorActions';
import { useChatUnread } from './shared/hooks/useChatUnread';
import { useLeads } from './shared/hooks/useLeads';
import type { RealtimeEvent } from './shared/hooks/useRealtime';
import { useTempNotifications } from './shared/hooks/useTempNotifications';
import { formatDateTime } from './shared/lib/time';
import type { Propiedad } from './shared/types/lead';
import type { Visita } from './shared/api/client';

function openLeadIdFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/leads\/([^/]+)/);
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function LeadDetailRoute({
  findLead,
  loading,
  getHighlightKeys,
  clearHighlight,
  appendChatMessage,
  patchLead,
  propiedades,
  visitas,
}: {
  findLead: ReturnType<typeof useLeads>['findLead'];
  loading: boolean;
  getHighlightKeys: (leadId: string) => Set<string>;
  clearHighlight: (leadId: string) => void;
  appendChatMessage: ReturnType<typeof useLeads>['appendChatMessage'];
  patchLead: ReturnType<typeof useLeads>['patchLead'];
  propiedades: Propiedad[];
  visitas: Visita[];
}) {
  const { leadId } = useParams();
  const decoded = leadId ? decodeURIComponent(leadId) : '';
  const lead = decoded ? findLead(decoded) : undefined;
  return (
    <LeadDetailPage
      lead={lead}
      loading={loading && !lead}
      highlightKeys={lead ? getHighlightKeys(lead.id) : undefined}
      onClearHighlight={lead ? () => clearHighlight(lead.id) : undefined}
      appendChatMessage={appendChatMessage}
      onLeadPatch={patchLead}
      propiedades={propiedades}
      visitas={visitas}
    />
  );
}

function PropiedadDetailRoute({
  propiedades,
  loading,
}: {
  propiedades: Propiedad[];
  loading: boolean;
}) {
  const { propiedadId } = useParams();
  const decoded = propiedadId ? decodeURIComponent(propiedadId) : '';
  const propiedad = propiedades.find((p) => p.id === decoded);
  return (
    <PropiedadDetailPage
      propiedad={propiedad}
      loading={loading && !propiedad}
    />
  );
}

export default function App() {
  const location = useLocation();
  const openLeadId = openLeadIdFromPath(location.pathname);

  const {
    latest: advisorLatest,
    dismiss: dismissAdvisor,
    unreadCount: advisorUnread,
    pushFromEvent,
  } = useAdvisorActions();
  const [agendaKey, setAgendaKey] = useState(0);
  const bandejaEvent = useRef<((e: RealtimeEvent) => void) | null>(null);
  const onRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      pushFromEvent(event);
      bandejaEvent.current?.(event);
      if (event.type === 'agenda.updated') setAgendaKey((k) => k + 1);
    },
    [pushFromEvent],
  );
  const agenda = useAgenda(agendaKey);

  const {
    leads,
    propiedades,
    payload,
    loading,
    error,
    lastUpdated,
    findLead,
    patchPropiedad,
    patchLead,
    appendChatMessage,
    realtimeStatus,
  } = useLeads({ onRealtimeEvent });

  const bandeja = useBandeja(realtimeStatus);
  bandejaEvent.current = bandeja.handleEvent;
  const asesor = String(useBotConfig()?.asesor_nombre || '').trim() || 'Matías';

  const { toasts, dismiss, markAllRead, unreadCount } =
    useTempNotifications(leads);

  const { unreadByLead, getHighlightKeys, clearHighlight } = useChatUnread(
    leads,
    openLeadId,
  );

  const realtimeLabel =
    realtimeStatus === 'open'
      ? 'vivo'
      : realtimeStatus === 'connecting'
        ? 'conectando…'
        : realtimeStatus === 'closed'
          ? 'polling'
          : undefined;

  return (
    <>
      <AdvisorActionBanner
        action={advisorLatest}
        onDismiss={dismissAdvisor}
        onSent={(action, text) => {
          appendChatMessage({
            leadId: action.leadId,
            chatId: action.chatId,
            text,
            side: 'bot',
            source: 'panel-advisor',
          });
        }}
      />
      <Routes>
        <Route
          element={
            <AppShell
              payload={payload}
              lastUpdated={lastUpdated}
              tempToasts={toasts}
              tempUnread={unreadCount + advisorUnread}
              onDismissTemp={dismiss}
              onMarkTempRead={markAllRead}
              realtimeStatus={realtimeStatus}
              bandejaPendientes={bandeja.pendientes}
            />
          }
        >
          <Route
            index
            element={
              <>
                {error ? <div className="error-banner">{error}</div> : null}
                {loading && !payload ? (
                  <div className="empty-state">Cargando panel…</div>
                ) : (
                  <HoyPage leads={leads} visitas={agenda.visitas} />
                )}
              </>
            }
          />
          <Route
            path="pipeline"
            element={
              <div className="pipeline-route">
                {error ? <div className="error-banner">{error}</div> : null}
                <PipelinePage leads={leads} unreadByLead={unreadByLead} />
              </div>
            }
          />
          <Route
            path="bandeja/:chatId?"
            element={<BandejaPage bandeja={bandeja} findLead={findLead} asesor={asesor} />}
          />
          <Route
            path="catalogo"
            element={
              <CatalogoPage
                propiedades={propiedades}
                loading={loading}
                error={error}
                realtimeLabel={realtimeLabel}
                onLocalPatch={patchPropiedad}
              />
            }
          />
          <Route
            path="agenda"
            element={
              <AgendaPage
                leads={leads}
                visitas={agenda.visitas}
                loading={agenda.loading}
                error={agenda.error}
                onPatch={agenda.patchLocal}
                onRefresh={() => void agenda.refresh()}
              />
            }
          />
          <Route path="config" element={<ConfigBotPage />} />
          <Route path="probar" element={<ProbarPage />} />
          <Route
            path="resumen"
            element={
              <ResumenPage
                leads={leads}
                sourceLabel={payload?.source ?? 'live'}
                lastUpdatedLabel={lastUpdated ? formatDateTime(lastUpdated) : '—'}
              />
            }
          />
          <Route
            path="catalogo/:propiedadId"
            element={
              <PropiedadDetailRoute
                propiedades={propiedades}
                loading={loading}
              />
            }
          />
          <Route
            path="leads/:leadId"
            element={
              <LeadDetailRoute
                findLead={findLead}
                loading={loading}
                getHighlightKeys={getHighlightKeys}
                clearHighlight={clearHighlight}
                appendChatMessage={appendChatMessage}
                patchLead={patchLead}
                propiedades={propiedades}
                visitas={agenda.visitas}
              />
            }
          />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Route>
      </Routes>
    </>
  );
}
