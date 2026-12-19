import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Minimal hash router (#/path?query). Hash routing works with any static host,
 * inside a Capacitor WebView, and keeps the Android / browser back button working.
 */
const RouterContext = createContext(null);

function parseHash() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", params: Object.fromEntries(new URLSearchParams(query)) };
}

const currentIdx = () => window.history.state?.bigsisIdx || 0;

export function RouterProvider({ children }) {
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener("popstate", onChange);
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("popstate", onChange);
      window.removeEventListener("hashchange", onChange);
    };
  }, []);

  const navigate = useCallback((to, { replace = false } = {}) => {
    const hash = `#${to}`;
    if (replace) window.history.replaceState({ bigsisIdx: currentIdx() }, "", hash);
    else window.history.pushState({ bigsisIdx: currentIdx() + 1 }, "", hash);
    setRoute(parseHash());
    window.scrollTo(0, 0);
  }, []);

  /** Goes back inside the app, or to Home when the page was opened directly. */
  const back = useCallback(() => {
    if (currentIdx() > 0) window.history.back();
    else navigate("/", { replace: true });
  }, [navigate]);

  const value = useMemo(() => ({ ...route, navigate, back }), [route, navigate, back]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter() {
  return useContext(RouterContext);
}
