import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AuthConfirmPage } from "./components/AuthConfirmPage";
import { AUTH_CONFIRM_PATH } from "./lib/authConfirm";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";
import { configureNativeChrome } from "./lib/nativeRuntime";

void configureNativeChrome();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      {/* Email links (confirm signup, reset password, magic link, email change) land on a standalone page. */}
      {window.location.pathname.replace(/\/+$/, "") === AUTH_CONFIRM_PATH ? <AuthConfirmPage /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);
