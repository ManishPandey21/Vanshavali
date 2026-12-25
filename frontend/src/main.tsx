import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { i18nReady } from "./i18n";
import "./fonts";
import "./index.css";
import "./lib/textSize";
import App from "./App";
import { RouteFocus } from "./components/layout/RouteFocus";
import { ApiError } from "./api/client";
import { preload } from "./lib/preload";

const queryClient = new QueryClient({
  defaultOptions: {
    // without a connection a request fails at once with plain words, instead of waiting without any
    mutations: { networkMode: "always" },
    queries: {
      networkMode: "always",
      refetchOnReconnect: true,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Never retry authorisation/404 answers: the server is the authority.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

preload(queryClient);

const root = ReactDOM.createRoot(document.getElementById("root")!);
// Render even if a language file failed to load: keys are better than a blank page.
void i18nReady.catch(() => undefined).then(() =>
  root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <RouteFocus />
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
  ),
);
