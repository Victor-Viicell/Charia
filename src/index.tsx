/* @refresh reload */
import { render } from "@solidjs/web";
import App from "./App";
import { applyStoredTheme, ThemeProvider } from "./lib/theme";

// Apply the persisted Catppuccin flavor before the first paint.
applyStoredTheme();

render(
  () => (
    <ThemeProvider>
      <App />
    </ThemeProvider>
  ),
  document.getElementById("root") as HTMLElement,
);
