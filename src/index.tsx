/* @refresh reload */
import { render } from "@solidjs/web";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import { applyStoredTheme, ThemeProvider } from "./lib/theme";

// Apply the persisted Catppuccin flavor before the first paint.
applyStoredTheme();

render(
  () => (
    <ThemeProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>
  ),
  document.getElementById("root") as HTMLElement,
);
