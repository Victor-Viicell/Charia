import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";

import * as authSchema from "./db/auth-schema.js";
import { db } from "./db/drizzle.js";

/**
 * Social providers are only registered when their credentials are present, so
 * the module (and the schema-generation CLI) can load without every secret.
 */
const socialProviders = {
  ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {}),
  ...(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET
    ? {
        discord: {
          clientId: process.env.DISCORD_CLIENT_ID,
          clientSecret: process.env.DISCORD_CLIENT_SECRET,
        },
      }
    : {}),
  ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID,
          clientSecret: process.env.GITHUB_CLIENT_SECRET,
        },
      }
    : {}),
};

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
  plugins: [username({ displayUsername: false })],
  socialProviders,
  user: {
    deleteUser: {
      enabled: true,
    },
    additionalFields: {
      // Billing state is owned by the Stripe webhook (server side); clients
      // must never be able to set their own plan.
      plan: {
        type: "string",
        required: false,
        defaultValue: "free",
        input: false,
      },
      billingPeriod: {
        type: "string",
        required: false,
        defaultValue: "monthly",
        input: false,
      },
      stripeCustomerId: {
        type: "string",
        required: false,
        input: false,
      },
      stripeSubscriptionId: {
        type: "string",
        required: false,
        input: false,
      },
      stripeCancelAtPeriodEnd: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
      stripeCurrentPeriodEnd: {
        type: "date",
        required: false,
        input: false,
      },
      pendingPlan: {
        type: "string",
        required: false,
        input: false,
      },
      pendingBillingPeriod: {
        type: "string",
        required: false,
        input: false,
      },
      pendingPlanEffectiveAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
});
