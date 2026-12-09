import { createRouter, defineRoutes } from "@solidjs/router";

import {
  BotsPage,
  LorebooksPage,
  PresetsPage,
  TagsPage,
  UsersPage,
} from "~/pages/catalog";
import { CreateBotPage, CreateLorebookPage } from "~/pages/create";
import {
  BotDetailPage,
  LorebookDetailPage,
  PresetDetailPage,
  TagDetailPage,
  UserDetailPage,
} from "~/pages/detail";
import { HomePage, IndexPage } from "~/pages/home";
import { LeaderboardPage } from "~/pages/leaderboard";
import {
  MyBotsPage,
  MyFavoritesPage,
  MyLorebooksPage,
  MyPresetsPage,
  MySessionsPage,
} from "~/pages/library";
import { LoginPage } from "~/pages/login";
import { NotFoundPage } from "~/pages/not-found";
import { NotificationsPage } from "~/pages/notifications";
import { ProfilePage } from "~/pages/profile";
import { SearchPage } from "~/pages/search";
import { SettingsPage } from "~/pages/settings";
import { SubscriptionPage } from "~/pages/subscription";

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
  { path: "/presets", component: PresetsPage },
  { path: "/users", component: UsersPage },
  { path: "/tags", component: TagsPage },

  // Creation
  { path: "/create_bot", component: CreateBotPage },
  { path: "/create_lorebook", component: CreateLorebookPage },

  // Detail pages
  { path: "/bots/:bot_id", component: BotDetailPage },
  { path: "/lorebooks/:lorebook_id", component: LorebookDetailPage },
  { path: "/presets/:preset_id", component: PresetDetailPage },
  { path: "/users/:user_username", component: UserDetailPage },
  { path: "/tags/:tag_name", component: TagDetailPage },

  // Library
  { path: "/profile", component: ProfilePage },
  { path: "/my_bots", component: MyBotsPage },
  { path: "/my_lorebooks", component: MyLorebooksPage },
  { path: "/my_presets", component: MyPresetsPage },
  { path: "/my_favorites", component: MyFavoritesPage },
  { path: "/my_sessions", component: MySessionsPage },

  // Account & community
  { path: "/settings", component: SettingsPage },
  { path: "/subscription", component: SubscriptionPage },
  { path: "/leaderboard", component: LeaderboardPage },
  { path: "/notifications", component: NotificationsPage },

  // Catch-all
  { path: "*404", component: NotFoundPage },
]);

export const Router = createRouter({ routes });
