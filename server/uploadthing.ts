import { createUploadthing, UploadThingError, UTApi } from "uploadthing/server";
import type { FileRouter } from "uploadthing/server";

import { auth } from "./auth.js";

const f = createUploadthing();

/**
 * Server-side UploadThing client for deleting files (orphan cleanup). Reads
 * `UPLOADTHING_TOKEN` from the environment automatically.
 */
export const utapi = new UTApi();

/** Resolve the caller from the Better Auth session (cookie or bearer token). */
async function authenticate(req: Request): Promise<{ userId: string } | null> {
  const session = await auth.api.getSession({ headers: req.headers });
  return session?.user ? { userId: session.user.id } : null;
}

export const uploadRouter = {
  /** Bot and profile avatars. One image, up to 2 MB. */
  avatar: f({
    image: { maxFileSize: "2MB", maxFileCount: 1 },
  })
    .middleware(async ({ req }) => {
      const user = await authenticate(req);
      if (!user) {
        throw new UploadThingError({
          code: "FORBIDDEN",
          message: "Unauthorized",
        });
      }
      return { userId: user.userId };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      // Runs on the server after the file is stored.
      return { uploadedBy: metadata.userId, url: file.ufsUrl };
    }),
  /** Images and files attached to chat messages. */
  chatAttachment: f({
    image: { maxFileSize: "4MB", maxFileCount: 4 },
    text: { maxFileSize: "1MB", maxFileCount: 4 },
    pdf: { maxFileSize: "4MB", maxFileCount: 4 },
  })
    .middleware(async ({ req }) => {
      const user = await authenticate(req);
      if (!user) {
        throw new UploadThingError({
          code: "FORBIDDEN",
          message: "Unauthorized",
        });
      }
      return { userId: user.userId };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      return { uploadedBy: metadata.userId, url: file.ufsUrl };
    }),
  /** Screenshots attached to moderation reports. */
  reportImage: f({
    image: { maxFileSize: "4MB", maxFileCount: 4 },
  })
    .middleware(async ({ req }) => {
      const user = await authenticate(req);
      if (!user) {
        throw new UploadThingError({
          code: "FORBIDDEN",
          message: "Unauthorized",
        });
      }
      return { userId: user.userId };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      return { uploadedBy: metadata.userId, url: file.ufsUrl };
    }),
} satisfies FileRouter;

export type UploadRouter = typeof uploadRouter;
