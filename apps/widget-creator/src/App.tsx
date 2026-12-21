import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { BlockingError } from '@aurora-is-near/intents-swap-widget';

import { useGetWidgetConfig } from '@/api/hooks';
import { patchWidgetConfigUsed } from '@/api/requests/patchWidgetConfigUsed';
import { CreatorProvider, QueryProvider } from './providers';
import { IntegrationModal } from './features/IntegrationModal';
import { useApplyRemoteWidgetConfig } from './hooks/useApplyRemoteWidgetConfig';
import { useSyncRemoteWidgetConfig } from './hooks/useSyncRemoteWidgetConfig';
import {
  getUrlBooleanParam,
  getUrlParam,
  isFramed,
} from './utils/get-url-param';

import { Menu } from './components/Menu';
import { Header } from './components/Header';
import { MaintenanceBanner } from './components/MaintenanceBanner';
import { CreatorPanel } from './components/creatorPanel/CreatorPanel';
import { WidgetSection } from './components/widget/WidgetSection';
import { WidgetContent } from './components/widget/WidgetContent';
import { useCreator } from './hooks/useCreatorConfig';

const AppContent = () => {
  const { dispatch } = useCreator();

  const apiKey = getUrlParam('apiKey');
  const configId = getUrlParam('configId');

  const appliedConfigIdRef = useRef<string | null>(null);

  const { isRemoteWidgetConfigApplied, isRemoteWidgetConfigLoading } =
    useApplyRemoteWidgetConfig({
      enabled: !configId,
    });

  useSyncRemoteWidgetConfig({
    enabled: !configId && isRemoteWidgetConfigApplied,
  });

  const {
    data: publicWidgetConfig,
    error: publicWidgetConfigError,
    status: publicWidgetConfigStatus,
  } = useGetWidgetConfig(configId);

  useLayoutEffect(() => {
    if (publicWidgetConfigStatus !== 'success' || !publicWidgetConfig) {
      return;
    }

    const appliedConfigKey = `${publicWidgetConfig.uuid}:${apiKey ?? ''}`;

    if (appliedConfigIdRef.current === appliedConfigKey) {
      return;
    }

    dispatch({
      type: 'APPLY_REMOTE_WIDGET_CONFIG',
      payload: {
        config: publicWidgetConfig.config,
        theme: publicWidgetConfig.theme,
        apiKey: apiKey ?? undefined,
      },
    });

    appliedConfigIdRef.current = appliedConfigKey;
  }, [apiKey, dispatch, publicWidgetConfig, publicWidgetConfigStatus]);

  // Pick up on a key arriving via the query params. A key arriving without a
  // config. This can be used to test the widget with a specific key.
  //
  // Without this it keeps the placeholder, which useWidgetConfig quietly swaps
  // for the demo key, and the swap is attributed to that instead.
  useLayoutEffect(() => {
    if (!apiKey || configId) {
      return;
    }

    dispatch({ type: 'SET_API_KEY', payload: apiKey });
  }, [apiKey, configId, dispatch]);

  const { ready } = usePrivy();
  const isRemoteConfigLoading = configId
    ? publicWidgetConfigStatus === 'pending'
    : !ready || isRemoteWidgetConfigLoading;

  const isEmbedded = getUrlBooleanParam('embed');
  const widgetConfigLoadError = configId ? publicWidgetConfigError : null;

  useEffect(() => {
    if (
      !configId ||
      !isEmbedded ||
      !publicWidgetConfig ||
      publicWidgetConfigStatus !== 'success'
    ) {
      return;
    }

    const { lastTimeUsed } = publicWidgetConfig;
    const isStale =
      !lastTimeUsed ||
      Date.now() - new Date(lastTimeUsed).getTime() > 24 * 60 * 60 * 1000;

    if (isStale) {
      void patchWidgetConfigUsed(configId);
    }
  }, [isEmbedded, configId, publicWidgetConfig, publicWidgetConfigStatus]);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const openExportModal = () => {
    setIsDrawerOpen(false);
    setIsExportModalOpen(true);
  };

  // Only the embed view may be framed. Refuse to render the dashboard inside
  // another site's frame, so its controls cannot be clickjacked.
  if (!isEmbedded && isFramed()) {
    return (
      <div className="flex flex-col justify-center items-center gap-csw-lg w-full h-full p-csw-2xl text-center text-csw-gray-50">
        <p className="text-csw-label-md">
          Intents Studio can&apos;t be opened inside another page.
        </p>
        <a
          className="text-csw-label-md text-csw-accent-200 underline"
          href={window.location.href}
          target="_blank"
          rel="noopener noreferrer">
          Open Intents Studio in a new tab
        </a>
      </div>
    );
  }

  if (isEmbedded && isRemoteConfigLoading) {
    return (
      <div className="flex justify-center items-center w-full h-full">
        <div className="max-w-[496px] w-full p-csw-2xl gap-csw-lg relative flex flex-col">
          <div className="gap-csw-lg relative flex flex-col">
            <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[165px]" />
            <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[165px]" />
          </div>
          <div className="gap-csw-lg relative flex flex-col">
            <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[44px]" />
            <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[48px]" />
          </div>
        </div>
      </div>
    );
  }

  if (isEmbedded) {
    if (!apiKey) {
      return (
        <WidgetSection isEmbedded>
          <div className="sw w-full max-w-[456px] px-csw-2xl">
            <BlockingError message="API key is required." />
          </div>
        </WidgetSection>
      );
    }

    if (widgetConfigLoadError) {
      return (
        <WidgetSection isEmbedded>
          <BlockingError message="Couldn't load widget configuration." />
        </WidgetSection>
      );
    }

    return (
      <WidgetSection isEmbedded>
        <WidgetContent />
      </WidgetSection>
    );
  }

  if (isRemoteConfigLoading) {
    return (
      <div className="flex flex-col min-h-full sm:h-full bg-[#1D1E24]">
        <MaintenanceBanner />
        <main className="flex flex-col flex-grow py-csw-2xl sm:p-csw-2xl relative sm:min-h-0 lg:overflow-hidden bg-[#1D1E24]">
          <Header
            onOpenDrawer={() => setIsDrawerOpen(true)}
            onOpenExportModal={openExportModal}
          />
          <div className="flex items-center lg:items-stretch flex-grow mt-csw-2xl gap-csw-2xl flex-col lg:flex-row lg:h-[calc(100%-62px)]">
            <WidgetSection>
              <aside className="mt-csw-2xl sm:mt-csw-10xl m-auto sw w-full max-w-[456px] sm:w-[456px]">
                <div className="w-full gap-csw-lg relative flex flex-col">
                  <div className="gap-csw-lg relative flex flex-col">
                    <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[165px]" />
                    <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[165px]" />
                  </div>
                  <div className="gap-csw-lg relative flex flex-col">
                    <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[44px]" />
                    <div className="animate-pulse rounded-csw-lg bg-csw-gray-800 h-[48px]" />
                  </div>
                </div>
              </aside>
            </WidgetSection>
            <section className="hidden lg:flex bg-csw-gray-950 rounded-csw-lg max-w-full w-full lg:max-w-[455px] lg:w-full lg:h-full">
              <div className="flex flex-col px-csw-2xl sm:pt-[22px] pb-csw-2xl overflow-y-auto custom-scrollbar custom-scrollbar-offset-2xl h-full w-full gap-[22px]">
                <div className="bg-csw-gray-800 animate-pulse rounded-csw-md w-full h-[38px]" />
                <div className="bg-csw-gray-800 animate-pulse rounded-csw-md w-full h-[274px]" />
                <div className="bg-csw-gray-800 animate-pulse rounded-csw-md w-full h-[380px]" />
                <div className="bg-csw-gray-800 animate-pulse rounded-csw-md w-full h-[324px]" />
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col min-h-full sm:h-full bg-[#1D1E24]">
        <MaintenanceBanner />
        <main className="flex flex-col flex-grow py-csw-2xl sm:p-csw-2xl relative sm:min-h-0 lg:overflow-hidden bg-[#1D1E24]">
          <Header
            onOpenDrawer={() => setIsDrawerOpen(true)}
            onOpenExportModal={openExportModal}
          />
          <div className="flex items-center lg:items-stretch flex-grow mt-csw-2xl gap-csw-2xl flex-col lg:flex-row lg:h-[calc(100%-62px)]">
            <WidgetSection>
              <aside className="mt-csw-2xl sm:mt-csw-10xl m-auto sw w-full lg:w-auto">
                {widgetConfigLoadError ? (
                  <div className="w-full max-w-[456px] sm:w-[456px]">
                    <BlockingError message="Couldn't load widget configuration." />
                  </div>
                ) : (
                  <WidgetContent />
                )}
              </aside>
            </WidgetSection>
            <section className="hidden lg:flex bg-csw-gray-950 rounded-csw-lg max-w-full w-full lg:max-w-[455px] lg:w-full lg:h-full">
              <CreatorPanel />
            </section>
          </div>
        </main>
      </div>
      <Menu
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onOpenExportModal={openExportModal}
      />
      <IntegrationModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
      />
    </>
  );
};

function App() {
  return (
    <QueryProvider>
      <CreatorProvider>
        <AppContent />
      </CreatorProvider>
    </QueryProvider>
  );
}

export default App;
