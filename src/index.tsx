import React from "react";
import ReactDOM from "react-dom/client";
import * as Sentry from "@sentry/react";
import "./index.css";
import App from "./App";
import { ErrorFallback } from "./ErrorFallback";
import "@fontsource/pontano-sans";
import "@fontsource/libre-caslon-text/400-italic.css";

// Initialize Sentry error tracking
if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    // The SDK collects all of this by default. A public music player needs
    // none of it to debug an error.
    dataCollection: {
      userInfo: false,
      cookies: false,
      // Keep only the browser name and version, needed to reproduce bugs.
      httpHeaders: { request: { allow: ["User-Agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
    },
    integrations: [
      Sentry.browserTracingIntegration(),
    ],

    // Performance Monitoring
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0, // 10% in production, 100% in dev

    // Only send errors in production
    beforeSend(event, hint) {
      // Don't send errors in development
      if (import.meta.env.DEV) {
        console.error("Sentry (dev mode, not sent):", hint.originalException || hint.syntheticException);
        return null;
      }
      return event;
    },
  });
}

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);
root.render(
  <React.StrictMode>
    <Sentry.ErrorBoundary
      fallback={(errorData) => <ErrorFallback error={errorData.error} resetError={errorData.resetError} />}
    >
      <App />
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
