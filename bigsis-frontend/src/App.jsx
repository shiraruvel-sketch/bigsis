import { useEffect, useRef } from "react";
import AuthorityModal from "./components/AuthorityModal";
import ReportModal from "./components/ReportModal";
import StatusBar from "./components/StatusBar";
import Toast from "./components/Toast";
import { AppDataProvider, useAppData } from "./context/AppDataContext";
import { RouterProvider, useRouter } from "./context/RouterContext";
import { UiProvider } from "./context/UiContext";
import AddContactPage from "./pages/AddContactPage";
import ChatSimulatorPage from "./pages/ChatSimulatorPage";
import ContactProfilePage from "./pages/ContactProfilePage";
import EmergencyPage from "./pages/EmergencyPage";
import GuidePage from "./pages/GuidePage";
import HomePage from "./pages/HomePage";
import ManualCheckPage from "./pages/ManualCheckPage";
import OnboardingPage from "./pages/OnboardingPage";
import SettingsPage from "./pages/SettingsPage";
import { consumeLaunchRoute, onNativeEvent } from "./services/native";

function renderRoute(path) {
  const contact = path.match(/^\/contact\/(.+)$/);
  if (contact) return <ContactProfilePage id={decodeURIComponent(contact[1])} />;
  switch (path) {
    case "/add": return <AddContactPage />;
    case "/check": return <ManualCheckPage />;
    case "/simulator": return <ChatSimulatorPage />;
    case "/emergency": return <EmergencyPage />;
    case "/guide": return <GuidePage />;
    case "/settings": return <SettingsPage />;
    case "/welcome": return <OnboardingPage />;
    default: return <HomePage />;
  }
}

/** Android app: first-run onboarding + routes requested by the bubble / notifications. */
function useNativeRouting() {
  const { native, settings } = useAppData();
  const { navigate, path } = useRouter();

  useEffect(() => {
    if (!native) return undefined;
    const go = (route) => {
      if (!route) return;
      navigate(route);
    };
    consumeLaunchRoute().then((route) => {
      if (route) go(route);
      else if (!settings.onboarded && path !== "/welcome") navigate("/welcome", { replace: true });
    });
    return onNativeEvent("navigate", (e) => go(e?.route));
    // Run once on start; later navigations arrive through the "navigate" event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native]);
}

function Shell() {
  const { path, params } = useRouter();
  const scrollRef = useRef(null);
  const isChat = path === "/simulator";
  useNativeRouting();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [path]);

  return (
    <>
      <StatusBar />
      <div
        ref={scrollRef}
        key={`${path}?${params.contact || ""}`}
        className={isChat ? "flex-1 min-h-0 flex flex-col" : "flex-1 min-h-0 overflow-y-auto scroll-thin px-5 pb-6 animate-page-in"}
      >
        {renderRoute(path)}
      </div>
      <AuthorityModal />
      <ReportModal />
      <Toast />
    </>
  );
}

export default function App() {
  return (
    <AppDataProvider>
      <UiProvider>
        <RouterProvider>
          <div className="min-h-[100dvh] bg-gradient-to-br from-[#ECE6F8] via-[#F7F5FC] to-[#FDEEF2] flex items-center justify-center p-0 sm:p-5">
            <div className="relative w-full sm:max-w-[404px] h-[100dvh] sm:h-[min(828px,calc(100dvh-40px))] sm:rounded-[46px] bg-[#FCFBFE] sm:border-[10px] sm:border-[#1E1B3A] shadow-[0_24px_70px_-15px_rgba(30,27,58,0.28)] overflow-hidden flex flex-col">
              <Shell />
            </div>
          </div>
        </RouterProvider>
      </UiProvider>
    </AppDataProvider>
  );
}
