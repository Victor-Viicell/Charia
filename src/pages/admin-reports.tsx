import { For, Show, createMemo, createSignal, onSettled } from "solid-js";

import { AdminGate } from "~/components/admin-gate";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { MoreHorizontalIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { SearchField } from "~/components/search-field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  deleteAdminReport,
  fetchAdminReports,
  updateAdminReport,
  type AdminReport,
  type AdminReportStatus,
  type AdminUserRef,
} from "~/lib/admin-api";
import { cn } from "~/lib/utils";

const TABS = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
  { id: "dismissed", label: "Dismissed" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function reportTargetHref(report: AdminReport): string | null {
  if (!report.targetId) return null;
  if (report.targetType === "bot") {
    return `/bots/${encodeURIComponent(report.targetId)}`;
  }
  if (report.targetType === "lorebook") {
    return `/lorebooks/${encodeURIComponent(report.targetId)}`;
  }
  if (report.targetType === "user") {
    return `/users/${encodeURIComponent(report.targetId)}`;
  }
  if (report.targetType === "tag") {
    return `/tags/${encodeURIComponent(report.targetId)}`;
  }
  return null;
}

function userHref(user: AdminUserRef | null): string | null {
  if (!user) return null;
  return `/users/${encodeURIComponent(user.username ?? user.id)}`;
}

function userLabel(user: AdminUserRef | null): string {
  if (!user) return "Unknown user";
  return user.name || user.username || user.email;
}

function initials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function statusVariant(status: string) {
  if (status === "open") return "destructive" as const;
  if (status === "resolved") return "default" as const;
  return "outline" as const;
}

function UserCell(props: { user: AdminUserRef | null }) {
  const label = () => userLabel(props.user);
  return (
    <div class="flex min-w-0 items-center gap-2">
      <span class="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-full text-[0.65rem] font-medium">
        {initials(label())}
      </span>
      <Show when={userHref(props.user)} fallback={<span>{label()}</span>}>
        {(href) => (
          <a
            href={href()}
            class="text-foreground hover:text-primary truncate hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {label()}
          </a>
        )}
      </Show>
    </div>
  );
}

function ReportsPanel() {
  const [reports, setReports] = createSignal<AdminReport[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [tab, setTab] = createSignal<TabId>("all");
  const [search, setSearch] = createSignal("");
  const [busyId, setBusyId] = createSignal<string | null>(null);
  const [selected, setSelected] = createSignal<AdminReport | null>(null);
  const [deleteTarget, setDeleteTarget] = createSignal<AdminReport | null>(
    null,
  );

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setReports(await fetchAdminReports());
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load reports.",
      );
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    void load();
  });

  const filtered = createMemo(() => {
    const filter = tab();
    const needle = search().trim().toLowerCase();
    return reports().filter((report) => {
      if (filter !== "all" && report.status !== filter) return false;
      if (!needle) return true;
      const haystack = [
        report.id,
        report.reason,
        report.reason.replace(/_/g, " "),
        report.details,
        report.targetType,
        report.targetId ?? "",
        report.targetName ?? "",
        userLabel(report.reporter),
        report.reporter?.username ?? "",
        report.reporter?.email ?? "",
        userLabel(report.targetUser),
        report.targetUser?.username ?? "",
        report.targetUser?.email ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  });

  const setStatus = async (report: AdminReport, status: AdminReportStatus) => {
    if (busyId()) return;
    setBusyId(report.id);
    setError(null);
    try {
      const updated = await updateAdminReport(report.id, status);
      setReports((items) =>
        items.map((item) => (item.id === report.id ? updated : item)),
      );
      if (selected()?.id === report.id) setSelected(updated);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not update report.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const runAction = (report: AdminReport, value: unknown) => {
    if (value === "view") setSelected(report);
    else if (value === "resolve") void setStatus(report, "resolved");
    else if (value === "dismiss") void setStatus(report, "dismissed");
    else if (value === "reopen") void setStatus(report, "open");
    else if (value === "delete") setDeleteTarget(report);
  };

  const targetLabel = (report: AdminReport) =>
    report.targetName ??
    (report.targetId
      ? `${report.targetType} ${report.targetId}`
      : report.targetType);

  return (
    <div class="mx-auto max-w-6xl">
      <PageHeader
        title="Reports"
        description="Review user-submitted moderation reports and update their status."
      >
        <SearchField
          id="admin-reports-search"
          value={search()}
          onValueChange={setSearch}
          ariaLabel="Search reports"
          placeholder="Search…"
          class="w-full sm:w-64"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={loading()}
        >
          Refresh
        </Button>
      </PageHeader>

      <div class="border-border mb-4 flex items-center gap-1 overflow-x-auto border-b">
        <For each={TABS}>
          {(entry) => {
            const active = () => tab() === entry.id;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={active() ? "true" : "false"}
                onClick={() => setTab(entry.id)}
                class={cn(
                  "relative shrink-0 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-2",
                  active()
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {entry.label}
                <Show when={active()}>
                  <span
                    aria-hidden="true"
                    class="bg-primary absolute inset-x-2 bottom-0 h-0.5 rounded-full"
                  />
                </Show>
              </button>
            );
          }}
        </For>
      </div>

      <Show when={error()}>
        {(message) => (
          <p class="text-destructive mb-4 text-sm" role="alert">
            {message()}
          </p>
        )}
      </Show>

      <div class="border-border overflow-hidden rounded-xl border">
        <Show
          when={!loading()}
          fallback={
            <p class="text-muted-foreground py-12 text-center text-sm">
              Loading reports…
            </p>
          }
        >
          <Show
            when={filtered().length > 0}
            fallback={
              <p class="text-muted-foreground py-12 text-center text-sm">
                No reports match this view.
              </p>
            }
          >
            <Table>
              <TableHeader>
                <TableRow class="hover:bg-transparent">
                  <TableHead>Report</TableHead>
                  <TableHead>Submitter</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead class="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <For each={filtered()}>
                  {(report) => {
                    const href = () => reportTargetHref(report);
                    return (
                      <TableRow
                        class="cursor-pointer"
                        onClick={() => setSelected(report)}
                      >
                        <TableCell class="font-mono text-xs text-muted-foreground">
                          #{report.id.slice(0, 8)}
                        </TableCell>
                        <TableCell>
                          <UserCell user={report.reporter} />
                        </TableCell>
                        <TableCell>
                          <div class="flex min-w-0 items-center gap-1.5">
                            <Show when={href()} fallback={<span>{targetLabel(report)}</span>}>
                              {(link) => (
                                <a
                                  href={link()}
                                  class="hover:text-primary max-w-48 truncate hover:underline"
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  {targetLabel(report)}
                                </a>
                              )}
                            </Show>
                            <Badge variant="outline" class="capitalize">
                              {report.targetType}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell class="capitalize">
                          {report.reason.replace(/_/g, " ")}
                        </TableCell>
                        <TableCell class="text-muted-foreground text-xs whitespace-nowrap">
                          {new Date(report.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={statusVariant(report.status)}
                            class="capitalize"
                          >
                            {report.status}
                          </Badge>
                        </TableCell>
                        <TableCell class="text-right">
                          <div onClick={(event) => event.stopPropagation()}>
                            <DropdownMenu
                              onAction={(value) => runAction(report, value)}
                            >
                              <DropdownMenuTrigger
                                render={(partProps) => (
                                  <button
                                    {...partProps}
                                    type="button"
                                    class="text-muted-foreground hover:text-foreground grid size-7 cursor-pointer place-items-center rounded-md transition-colors"
                                    aria-label="Report actions"
                                    title="Report actions"
                                  >
                                    <MoreHorizontalIcon class="size-4" />
                                  </button>
                                )}
                              />
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem value="view">
                                  View details
                                </DropdownMenuItem>
                                <Show when={report.status !== "resolved"}>
                                  <DropdownMenuItem value="resolve">
                                    Resolve
                                  </DropdownMenuItem>
                                </Show>
                                <Show when={report.status !== "dismissed"}>
                                  <DropdownMenuItem value="dismiss">
                                    Dismiss
                                  </DropdownMenuItem>
                                </Show>
                                <Show when={report.status !== "open"}>
                                  <DropdownMenuItem value="reopen">
                                    Reopen
                                  </DropdownMenuItem>
                                </Show>
                                <DropdownMenuItem value="delete" variant="destructive">
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  }}
                </For>
              </TableBody>
            </Table>
          </Show>
        </Show>
      </div>

      <Dialog
        open={selected() !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent class="sm:max-w-lg">
          <Show when={selected()}>
            {(report) => (
              <>
                <DialogHeader>
                  <DialogTitle class="flex flex-wrap items-center gap-2">
                    <span class="capitalize">
                      {report().reason.replace(/_/g, " ")}
                    </span>
                    <Badge
                      variant={statusVariant(report().status)}
                      class="capitalize"
                    >
                      {report().status}
                    </Badge>
                  </DialogTitle>
                  <DialogDescription>
                    Reported {new Date(report().createdAt).toLocaleString()}
                  </DialogDescription>
                </DialogHeader>
                <div class="space-y-3 text-sm">
                  <div class="grid gap-2 sm:grid-cols-2">
                    <div>
                      <p class="text-muted-foreground text-xs">Target</p>
                      <Show
                        when={reportTargetHref(report())}
                        fallback={<p>{targetLabel(report())}</p>}
                      >
                        {(link) => (
                          <a
                            href={link()}
                            class="text-primary hover:underline"
                          >
                            {targetLabel(report())}
                          </a>
                        )}
                      </Show>
                      <Badge variant="outline" class="mt-1 capitalize">
                        {report().targetType}
                      </Badge>
                    </div>
                    <div>
                      <p class="text-muted-foreground text-xs">Owner</p>
                      <Show
                        when={report().targetUser}
                        fallback={<p>Unknown user</p>}
                      >
                        {(owner) => (
                          <a
                            href={userHref(owner()) ?? "#"}
                            class="text-primary hover:underline"
                          >
                            {userLabel(owner())}
                          </a>
                        )}
                      </Show>
                    </div>
                    <div>
                      <p class="text-muted-foreground text-xs">Submitter</p>
                      <Show
                        when={report().reporter}
                        fallback={<p>Unknown user</p>}
                      >
                        {(reporter) => (
                          <a
                            href={userHref(reporter()) ?? "#"}
                            class="text-primary hover:underline"
                          >
                            {userLabel(reporter())}
                          </a>
                        )}
                      </Show>
                    </div>
                    <div>
                      <p class="text-muted-foreground text-xs">Report ID</p>
                      <p class="font-mono text-xs">{report().id}</p>
                    </div>
                  </div>
                  <Show when={report().details.trim()}>
                    <div class="space-y-1">
                      <p class="text-muted-foreground text-xs">Details</p>
                      <p class="bg-muted/50 rounded-lg p-3 leading-relaxed whitespace-pre-wrap">
                        {report().details}
                      </p>
                    </div>
                  </Show>
                  <Show when={(report().images?.length ?? 0) > 0}>
                    <div class="space-y-1.5">
                      <p class="text-muted-foreground text-xs">Attachments</p>
                      <div class="flex flex-wrap gap-2">
                        <For each={report().images ?? []}>
                          {(image) => (
                            <a
                              href={image.url}
                              target="_blank"
                              rel="noreferrer"
                              class="bg-muted block size-24 overflow-hidden rounded-lg border"
                            >
                              <img
                                src={image.url}
                                alt="Report attachment"
                                class="size-full object-cover"
                              />
                            </a>
                          )}
                        </For>
                      </div>
                    </div>
                  </Show>
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelected(null)}
                  >
                    Close
                  </Button>
                </DialogFooter>
              </>
            )}
          </Show>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget() !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete report"
        description="This permanently removes the report and its attachments from the moderation queue."
        onConfirm={async () => {
          const report = deleteTarget();
          if (!report) return;
          await deleteAdminReport(report.id);
          setReports((items) => items.filter((item) => item.id !== report.id));
          if (selected()?.id === report.id) setSelected(null);
        }}
      />
    </div>
  );
}

export function AdminReportsPage() {
  return (
    <AdminGate
      title="Reports"
      description="Review user-submitted moderation reports and update their status."
    >
      <ReportsPanel />
    </AdminGate>
  );
}
