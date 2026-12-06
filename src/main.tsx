import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AuthConfirmPage } from "./components/AuthConfirmPage";
import { isAuthConfirmPath } from "./lib/authConfirm";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";
import { configureNativeChrome } from "./lib/nativeRuntime";

void configureNativeChrome();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      {/* Email links (confirm signup, reset password, magic link, email change) land on a standalone page. */}
      {isAuthConfirmPath(window.location.pathname) ? <AuthConfirmPage /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);
