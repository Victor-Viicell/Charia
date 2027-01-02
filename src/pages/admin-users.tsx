import { useNavigate, useParams } from "@solidjs/router";
import { For, Show, createEffect, createSignal } from "solid-js";

import { AdminGate } from "~/components/admin-gate";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { LabeledField } from "~/components/form-field";
import { SaveIcon, TrashIcon, UsersIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  deleteAdminUser,
  fetchAdminUser,
  updateAdminUser,
  type AdminUserDetail,
} from "~/lib/admin-api";
import {
  INK_TIERS,
  INK_TIER_ORDER,
  getInkTierPricing,
  type InkTierId,
} from "~/lib/ink";
import { cn } from "~/lib/utils";

const PLAN_OPTIONS = INK_TIER_ORDER.map((id) => ({
  value: id,
  label: INK_TIERS[id].name,
}));

const PERIOD_OPTIONS = [
  { value: "monthly", label: "Monthly" },
  { value: "weekly", label: "Weekly" },
];

function AdminUserForm(props: { initial: AdminUserDetail }) {
  const navigate = useNavigate();
  const [user, setUser] = createSignal(props.initial);
  const [name, setName] = createSignal(props.initial.name);
  const [username, setUsername] = createSignal(props.initial.username ?? "");
  const [email, setEmail] = createSignal(props.initial.email);
  const [plan, setPlan] = createSignal<InkTierId>(props.initial.plan);
  const [billingPeriod, setBillingPeriod] = createSignal<"monthly" | "weekly">(
    props.initial.billingPeriod,
  );
  const [planOverride, setPlanOverride] = createSignal(
    props.initial.planOverride,
  );
  const [inkBalance, setInkBalance] = createSignal(
    String(Math.round(props.initial.inkBalance)),
  );
  const [inkMaxCapacity, setInkMaxCapacity] = createSignal(
    String(Math.round(props.initial.inkMaxCapacity)),
  );
  const [inkRegenPerMin, setInkRegenPerMin] = createSignal(
    String(props.initial.inkRegenPerMin),
  );
  const [stripeCustomerId, setStripeCustomerId] = createSignal(
    props.initial.stripeCustomerId ?? "",
  );
  const [stripeSubscriptionId, setStripeSubscriptionId] = createSignal(
    props.initial.stripeSubscriptionId ?? "",
  );
  const [saving, setSaving] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [actionBusy, setActionBusy] = createSignal(false);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [deleteOpen, setDeleteOpen] = createSignal(false);

  createEffect(
    () => props.initial,
    (next) => {
      setUser(next);
      setName(next.name);
      setUsername(next.username ?? "");
      setEmail(next.email);
      setPlan(next.plan);
      setBillingPeriod(next.billingPeriod);
      setPlanOverride(next.planOverride);
      setInkBalance(String(Math.round(next.inkBalance)));
      setInkMaxCapacity(String(Math.round(next.inkMaxCapacity)));
      setInkRegenPerMin(String(next.inkRegenPerMin));
      setStripeCustomerId(next.stripeCustomerId ?? "");
      setStripeSubscriptionId(next.stripeSubscriptionId ?? "");
      setSaved(false);
      setError(null);
    },
  );

  const applyTierDefaults = () => {
    const pricing = getInkTierPricing(plan(), billingPeriod());
    setInkMaxCapacity(String(pricing.maxCapacity));
    setInkRegenPerMin(String(pricing.regenPerMinute));
  };

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const balance = Number(inkBalance());
    const capacity = Number(inkMaxCapacity());
    const regen = Number(inkRegenPerMin());
    if (!Number.isFinite(balance) || balance < 0) {
      setError("Ink drops must be a non-negative number.");
      return;
    }
    if (!Number.isFinite(capacity) || capacity < 1) {
      setError("Max capacity must be at least 1.");
      return;
    }
    if (!Number.isFinite(regen) || regen < 0) {
      setError("Refill rate must be a non-negative number.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateAdminUser(user().id, {
        name: name().trim(),
        username: username().trim() || null,
        email: email().trim(),
        plan: plan(),
        billingPeriod: billingPeriod(),
        planOverride: planOverride(),
        inkBalance: balance,
        inkMaxCapacity: Math.round(capacity),
        inkRegenPerMin: regen,
        stripeCustomerId: stripeCustomerId().trim() || null,
        stripeSubscriptionId: stripeSubscriptionId().trim() || null,
      });
      setUser(updated);
      setInkBalance(String(Math.round(updated.inkBalance)));
      setInkMaxCapacity(String(Math.round(updated.inkMaxCapacity)));
      setInkRegenPerMin(String(updated.inkRegenPerMin));
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not save the user.",
      );
    } finally {
      setSaving(false);
    }
  };

  const profileHref = () =>
    `/users/${encodeURIComponent(user().username ?? user().id)}`;

  const toggleBan = async () => {
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await updateAdminUser(user().id, {
        banned: !user().banned,
      });
      setUser(updated);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Could not update ban state.",
      );
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <>
      <form class="space-y-4" onSubmit={save}>
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <UsersIcon class="size-4" />
            Account
          </CardTitle>
          <CardDescription>
            {user().id} · joined{" "}
            {new Date(user().createdAt).toLocaleDateString()}
            {user().emailVerified ? " · email verified" : " · email unverified"}
          </CardDescription>
        </CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-2">
          <LabeledField id="admin-user-name" label="Display name">
            <Input
              id="admin-user-name"
              value={name()}
              onValueChange={(value) => setName(value)}
            />
          </LabeledField>
          <LabeledField id="admin-user-username" label="Username">
            <Input
              id="admin-user-username"
              value={username()}
              onValueChange={(value) => setUsername(value)}
            />
          </LabeledField>
          <LabeledField id="admin-user-email" label="Email">
            <Input
              id="admin-user-email"
              type="email"
              value={email()}
              onValueChange={(value) => setEmail(value)}
            />
          </LabeledField>
          <div class="flex items-end">
            <a
              href={profileHref()}
              class={cn(buttonVariants({ variant: "outline" }), "w-full")}
            >
              View public profile
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Subscription tier</CardTitle>
          <CardDescription>
            Manually override the user's plan. Changing the tier updates their
            Stripe subscription: downgrading to Free cancels it immediately,
            other tiers swap the price without proration. The plan is pinned
            locally until the user changes plans themselves, and scheduled plan
            changes are cleared.
          </CardDescription>
        </CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-2">
          <LabeledField id="admin-user-plan" label="Plan">
            <Select
              value={plan()}
              onValueChange={(value) => {
                if (value && (INK_TIER_ORDER as string[]).includes(value)) {
                  setPlan(value as InkTierId);
                  setPlanOverride(true);
                }
              }}
              items={PLAN_OPTIONS}
            >
              <SelectTrigger id="admin-user-plan" class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={PLAN_OPTIONS}>
                  {(option) => (
                    <SelectItem value={option.value} label={option.label}>
                      {option.label}
                    </SelectItem>
                  )}
                </For>
              </SelectContent>
            </Select>
          </LabeledField>
          <LabeledField id="admin-user-period" label="Billing period">
            <Select
              value={billingPeriod()}
              onValueChange={(value) => {
                if (value === "monthly" || value === "weekly") {
                  setBillingPeriod(value);
                  setPlanOverride(true);
                }
              }}
              items={PERIOD_OPTIONS}
            >
              <SelectTrigger id="admin-user-period" class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <For each={PERIOD_OPTIONS}>
                  {(option) => (
                    <SelectItem value={option.value} label={option.label}>
                      {option.label}
                    </SelectItem>
                  )}
                </For>
              </SelectContent>
            </Select>
          </LabeledField>
          <label class="flex items-start gap-2 text-sm sm:col-span-2">
            <Checkbox
              checked={planOverride()}
              onCheckedChange={(checked) => setPlanOverride(Boolean(checked))}
            />
            <span>
              <span class="font-medium">Pin plan locally</span>
              <span class="text-muted-foreground block text-xs">
                Ignore Stripe plan sync for this account until the user changes
                plans themselves or you uncheck this.
              </span>
            </span>
          </label>
          <Show when={user().pendingPlan}>
            <p class="text-muted-foreground text-xs sm:col-span-2">
              Scheduled change: {user().pendingPlan}
              {user().pendingPlanEffectiveAt
                ? ` on ${new Date(user().pendingPlanEffectiveAt!).toLocaleDateString()}`
                : ""}
            </p>
          </Show>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ink Well</CardTitle>
          <CardDescription>
            Set the user's current Ink Drops and well limits. Values are frozen
            at the moment you save, then normal refill resumes.
          </CardDescription>
        </CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-3">
          <LabeledField id="admin-user-drops" label="Ink Drops balance">
            <Input
              id="admin-user-drops"
              type="number"
              min="0"
              step="1"
              value={inkBalance()}
              onValueChange={(value) => setInkBalance(value)}
            />
          </LabeledField>
          <LabeledField id="admin-user-capacity" label="Max capacity">
            <Input
              id="admin-user-capacity"
              type="number"
              min="1"
              step="1"
              value={inkMaxCapacity()}
              onValueChange={(value) => setInkMaxCapacity(value)}
            />
          </LabeledField>
          <LabeledField id="admin-user-regen" label="Refill / minute">
            <Input
              id="admin-user-regen"
              type="number"
              min="0"
              step="0.01"
              value={inkRegenPerMin()}
              onValueChange={(value) => setInkRegenPerMin(value)}
            />
          </LabeledField>
          <div class="sm:col-span-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={applyTierDefaults}
            >
              Apply {INK_TIERS[plan()].name} tier defaults
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stripe</CardTitle>
          <CardDescription>
            Reference IDs for troubleshooting billing. Leave empty to unlink.
          </CardDescription>
        </CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-2">
          <LabeledField id="admin-user-stripe-customer" label="Customer ID">
            <Input
              id="admin-user-stripe-customer"
              value={stripeCustomerId()}
              onValueChange={(value) => setStripeCustomerId(value)}
            />
          </LabeledField>
          <LabeledField id="admin-user-stripe-sub" label="Subscription ID">
            <Input
              id="admin-user-stripe-sub"
              value={stripeSubscriptionId()}
              onValueChange={(value) => setStripeSubscriptionId(value)}
            />
          </LabeledField>
        </CardContent>
      </Card>

      <Card class="border-destructive/40">
        <CardHeader>
          <CardTitle>Moderation</CardTitle>
          <CardDescription>
            Banning stops the account from generating replies or translations.
            Deleting removes the account and everything it owns.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={user().banned ? "secondary" : "destructive"}
              disabled={actionBusy()}
              onClick={() => void toggleBan()}
            >
              {user().banned ? "Unban user" : "Ban user"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={actionBusy()}
              onClick={() => setDeleteOpen(true)}
            >
              <TrashIcon class="size-4" />
              Delete account
            </Button>
            <Show when={user().banned}>
              <Badge variant="destructive">Banned</Badge>
            </Show>
          </div>
          <Show when={actionError()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>
        </CardContent>
      </Card>

      <div class="flex flex-wrap items-center justify-end gap-2">
        <Show when={saved()}>
          <Badge variant="secondary">Saved</Badge>
        </Show>
        <Show when={error()}>
          {(message) => (
            <p class="text-destructive text-sm" role="alert">
              {message()}
            </p>
          )}
        </Show>
        <Button type="submit" disabled={saving()}>
          <SaveIcon class="size-4" />
          {saving() ? "Saving…" : "Save changes"}
        </Button>
      </div>
      </form>

      <ConfirmDialog
        open={deleteOpen()}
        onOpenChange={setDeleteOpen}
        title="Delete user account"
        description="This permanently deletes the account, its bots, lorebooks, sessions, and comments."
        confirmLabel="Delete account"
        busyLabel="Deleting…"
        onConfirm={async () => {
          await deleteAdminUser(user().id);
          navigate("/users", { replace: true });
        }}
      />
    </>
  );
}

function AdminUserPanel() {
  const params = useParams();
  const [user, setUser] = createSignal<AdminUserDetail | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(
    () => params.user_id ?? "",
    (key) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      setUser(null);
      if (!key) {
        setLoading(false);
        return;
      }
      void fetchAdminUser(key)
        .then((data) => {
          if (!cancelled) setUser(data);
        })
        .catch((caught) => {
          if (!cancelled) {
            setError(
              caught instanceof Error ? caught.message : "User not found.",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
  );

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title="Manage user"
        description="Edit account details, subscription tier, and Ink Drops."
      />
      <Show
        when={!loading()}
        fallback={
          <p class="text-muted-foreground py-12 text-center text-sm">
            Loading user…
          </p>
        }
      >
        <Show when={user()} fallback={<p class="text-destructive text-sm">{error() ?? "User not found."}</p>}>
          {(account) => <AdminUserForm initial={account()} />}
        </Show>
      </Show>
    </div>
  );
}

export function AdminUserPage() {
  return (
    <AdminGate
      title="Manage user"
      description="Edit account details, subscription tier, and Ink Drops."
    >
      <AdminUserPanel />
    </AdminGate>
  );
}
