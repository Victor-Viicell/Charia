import { Show, type ParentComponent } from "solid-js";

import { PageHeader } from "~/components/page-header";
import { Card, CardContent } from "~/components/ui/card";
import { isAdminEmail } from "~/lib/admin";
import { useAuth } from "~/lib/auth";

/** Renders children only for staff accounts; otherwise shows an access notice. */
export const AdminGate: ParentComponent<{
  title: string;
  description?: string;
}> = (props) => {
  const auth = useAuth();
  const allowed = () => isAdminEmail(auth.user()?.email);

  return (
    <Show
      when={allowed()}
      fallback={
        <div class="mx-auto max-w-2xl">
          <PageHeader title={props.title} description={props.description} />
          <Card>
            <CardContent class="flex flex-col items-center gap-2 py-12 text-center">
              <p class="font-medium">Admin access required</p>
              <p class="text-muted-foreground text-sm">
                This page is only available to staff accounts.
              </p>
            </CardContent>
          </Card>
        </div>
      }
    >
      {props.children}
    </Show>
  );
};
