import { createRouter, defineRoutes } from "@solidjs/router";

import {
  BotsPage,
  LorebooksPage,
  TagsPage,
  UsersPage,
} from "~/pages/catalog";
import {
  CreateBotPage,
  CreateLorebookPage,
  EditBotPage,
  EditLorebookPage,
  AdminBotPage,
  AdminLorebookPage,
} from "~/pages/create";
import {
  BotDetailPage,
  LorebookDetailPage,
  TagDetailPage,
} from "~/pages/detail";
import { HomePage, IndexPage } from "~/pages/home";
import { LeaderboardPage } from "~/pages/leaderboard";
import {
  MyBotsPage,
  MyFavoritesPage,
  MyLorebooksPage,
  MySessionsPage,
} from "~/pages/library";
import {
  LocalizeBotLanguagePage,
  LocalizeBotPage,
  LocalizeLorebookLanguagePage,
  LocalizeLorebookPage,
} from "~/pages/localize";
import { LoginPage } from "~/pages/login";
import { NotFoundPage } from "~/pages/not-found";
import { NotificationsPage } from "~/pages/notifications";
import { ProfilePage } from "~/pages/profile";
import { SearchPage } from "~/pages/search";
import { SessionPage } from "~/pages/session";
import { InkWellTestPage } from "~/pages/ink-test";
import { AdminReportsPage } from "~/pages/admin-reports";
import { AdminUserPage } from "~/pages/admin-users";
import { SubscriptionPage } from "~/pages/subscription";
import { UserDetailPage } from "~/pages/user-detail";

export const routes = defineRoutes([
  // Public entry points
  { path: "/", component: IndexPage },
  { path: "/login", component: LoginPage },

  // Signed-in home
  { path: "/home", component: HomePage },

  // Discovery
  { path: "/search", component: SearchPage },
  { path: "/bots", component: BotsPage },
  { path: "/lorebooks", component: LorebooksPage },
  { path: "/users", component: UsersPage },
  { path: "/tags", component: TagsPage },

  // Creation
  { path: "/create_bot", component: CreateBotPage },
  { path: "/create_lorebook", component: CreateLorebookPage },

  // Detail pages
  { path: "/bots/:bot_id", component: BotDetailPage },
  { path: "/bots/:bot_id/edit", component: EditBotPage },
  { path: "/bots/:bot_id/localize", component: LocalizeBotPage },
  {
    path: "/bots/:bot_id/localize/:language",
    component: LocalizeBotLanguagePage,
  },
  { path: "/lorebooks/:lorebook_id", component: LorebookDetailPage },
  { path: "/lorebooks/:lorebook_id/edit", component: EditLorebookPage },
  { path: "/lorebooks/:lorebook_id/localize", component: LocalizeLorebookPage },
  {
    path: "/lorebooks/:lorebook_id/localize/:language",
    component: LocalizeLorebookLanguagePage,
  },
  { path: "/users/:user_username", component: UserDetailPage },
  { path: "/tags/:tag_name", component: TagDetailPage },

  // Conversations
  { path: "/sessions/:session_id", component: SessionPage },

  // Library
  { path: "/profile", component: ProfilePage },
  { path: "/my_bots", component: MyBotsPage },
  { path: "/my_lorebooks", component: MyLorebooksPage },
  { path: "/my_favorites", component: MyFavoritesPage },
  { path: "/my_sessions", component: MySessionsPage },

  // Account & community
  { path: "/subscription", component: SubscriptionPage },
  { path: "/leaderboard", component: LeaderboardPage },
  { path: "/notifications", component: NotificationsPage },

  // Internal admin tools
  { path: "/admin/ink", component: InkWellTestPage },
  { path: "/admin/reports", component: AdminReportsPage },
  { path: "/admin/users/:user_id", component: AdminUserPage },
  { path: "/admin/bots/:bot_id", component: AdminBotPage },
  { path: "/admin/lorebooks/:lorebook_id", component: AdminLorebookPage },

  // Catch-all
  { path: "*404", component: NotFoundPage },
]);

export const Router = createRouter({ routes });
