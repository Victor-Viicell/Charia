import { type ParentComponent } from "solid-js";

import { Brand } from "~/components/layout/brand";

/** Minimal centered chrome for sign-in and other focused flows. */
export const AuthLayout: ParentComponent = (props) => (
  <div class="bg-background relative flex min-h-screen flex-col">
    <div class="absolute inset-x-0 top-0 p-6">
      <Brand />
    </div>
    <main class="flex flex-1 items-center justify-center p-6">
      <div class="w-full max-w-sm">{props.children}</div>
    </main>
  </div>
);
