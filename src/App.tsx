import { createSignal } from "solid-js";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { ThemeSwitcher } from "~/components/theme-switcher";
import { useTheme } from "~/lib/theme";
import "./App.css";

function App() {
  const theme = useTheme();
  const [name, setName] = createSignal("");
  const [greetMsg, setGreetMsg] = createSignal("");

  async function greet(e: SubmitEvent) {
    e.preventDefault();
    // Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
    setGreetMsg(await invoke("greet", { name: name() }));
  }

  return (
    <main class="bg-background flex min-h-screen items-center justify-center p-6">
      <Card class="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Welcome to Charia</CardTitle>
          <CardDescription>
            {theme.current().label} · Tauri + Solid 2 + Solid UI is ready.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form class="flex flex-col gap-3" onSubmit={greet}>
            <Input
              value={name()}
              onValueChange={(value) => setName(value)}
              placeholder="Enter a name..."
              aria-label="Name"
            />
            <Button type="submit" class="w-full">
              Greet
            </Button>
          </form>
          <p class="text-muted-foreground mt-3 min-h-5 text-sm">{greetMsg()}</p>
          <div class="mt-4 flex flex-col gap-2 border-t pt-4">
            <span class="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Theme
            </span>
            <ThemeSwitcher />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

export default App;
