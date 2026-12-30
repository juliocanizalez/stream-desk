# 0001. Server-sent events over WebSockets

## Status

Accepted

## Context

An answer is one request followed by a one-way stream of output. The reader must be able to stop it,
and stopping it must stop the model call that is being paid for. The request carries the
conversation history, so it has a body.

## Decision

`POST /api/chat` answers with `text/event-stream`. The stream has four typed events (`delta`,
`citations`, `done`, `error`) whose payloads are defined once as Zod schemas in `contracts/` and
used by both sides.

The client reads the response with `fetch` and a small parser instead of `EventSource`, because
`EventSource` only sends `GET` requests and reconnects on its own, which would run the model again.

Cancellation is the HTTP connection itself. The client aborts the `fetch`, the server sees the
response close and aborts the signal that was passed to the model SDK.

A stream that ends without `done` or `error` is treated as a lost connection, so a truncated answer
is never shown as complete.

## Alternatives

- WebSockets: needed for server push or two-way traffic, neither of which exists here. They add
  connection lifecycle, message framing, a separate cancel message and their own rate limiting.
- One JSON response: simplest, but the reader waits for the whole answer and cannot stop it midway.
- Forwarding the provider's own stream: couples the browser to one vendor and exposes events the
  UI should not see.

## Consequences

- Plain HTTP: the same rate limit, body limit and validation apply as to any route.
- The parser must handle events split across network chunks. It is tested at every split point.
- There is no resumption. A dropped connection means retrying the answer from the start.
- Proxies that buffer responses must be told not to (`x-accel-buffering: no` is set).
