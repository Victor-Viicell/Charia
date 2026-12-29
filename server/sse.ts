/** Server-Sent Events for generation streams (summary, translation, etc.). */
export function sseResponse(
  request: Request,
  run: (
    send: (event: string, data: unknown) => void,
    signal: AbortSignal,
  ) => Promise<void>,
): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (cancelled) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          cancelled = true;
        }
      };

      const onAbort = () => abort.abort();
      if (request.signal.aborted) abort.abort();
      else request.signal.addEventListener("abort", onAbort);

      try {
        await run(send, abort.signal);
      } catch (caught) {
        if (!abort.signal.aborted) {
          send("error", {
            error:
              caught instanceof Error
                ? caught.message
                : "Generation failed. Try again.",
          });
        }
      } finally {
        request.signal.removeEventListener("abort", onAbort);
        if (!cancelled) {
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        }
      }
    },
    cancel() {
      cancelled = true;
      abort.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
