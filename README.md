# Stream Desk

[![ci](https://github.com/juliocanizalez/stream-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/juliocanizalez/stream-desk/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/juliocanizalez/stream-desk)](https://github.com/juliocanizalez/stream-desk/releases)

A support-desk assistant that shows the parts of an AI chat that are easy to get wrong: typed
streaming, a stop button that really cancels the model call, partial answers that are kept and
labelled, retry and regenerate that keep the last finished answer recoverable, citations, and
announcements that a screen reader can follow. It answers from a small help center for a fictional service called Fernway. It runs
without an API key in a clearly labelled demo mode, and uses Claude when a key is set.

## Quick start

Requires Node 24 or later and pnpm 10.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. The API listens on 127.0.0.1:8787.

Production build, where one server serves both the client and the API on http://127.0.0.1:8787:

```sh
pnpm build
pnpm start
```

To answer with Claude instead of the demo provider:

```sh
export ANTHROPIC_API_KEY=your-key
pnpm start
```

| Variable            | Default           | Purpose                                           |
| ------------------- | ----------------- | ------------------------------------------------- |
| `ANTHROPIC_API_KEY` | unset             | Selects the Claude provider. Stays on the server. |
| `ANTHROPIC_MODEL`   | `claude-opus-5-6` | Model used by the Claude provider.                |
| `HOST`              | `127.0.0.1`       | Listen address.                                   |
| `PORT`              | `8787`            | Listen port. `pnpm dev` expects the default.      |

The default model needs 30-day data retention on the Anthropic account. Under zero data retention,
pick another model with `ANTHROPIC_MODEL`.

A release tarball holds the built app and needs no install: unpack it and run `node server.mjs`.

## Usage

The browser uses one endpoint, which you can also call directly:

```sh
curl -N http://127.0.0.1:8787/api/chat \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"How do I reset my password?"}]}'
```

The demo provider sends 34 events for this question. The first three and the last two:

```text
event: delta
data: {"text":"From "}

event: delta
data: {"text":"the "}

event: delta
data: {"text":"article "}

...

event: citations
data: {"sources":[{"id":"password","title":"Resetting your password","body":"Choose Forgot password on the sign-in page and open the emailed link within one hour. Resetting a password signs you out on every other device."}]}

event: done
data: {"reason":"complete"}
```

In the UI: Enter sends, Shift+Enter adds a line, Esc or Stop cancels the answer.

## Architecture

```mermaid
flowchart LR
  UI[React client] -- POST /api/chat --> API[Fastify server]
  API -- delta, citations, done, error --> UI
  API --> R[Keyword retrieval]
  R --> H[(Help center articles)]
  API --> P{Provider}
  P -- no key --> D[Demo provider]
  P -- ANTHROPIC_API_KEY --> C[Claude API]
  S[contracts: Zod schemas] -.-> UI
  S -.-> API
```

| Folder       | Contents                                                  |
| ------------ | --------------------------------------------------------- |
| `contracts/` | Request, event and limit definitions shared by both sides |
| `server/`    | Endpoint, retrieval, the two providers                    |
| `web/`       | Event parser, conversation reducer, components, plain CSS |

Behaviour worth reading in the code:

- Stopping, leaving the page or starting a new conversation aborts the request. The server passes
  that abort to the model SDK.
- A stopped or failed answer stays on screen with a label. Failed answers are left out of the
  history sent with the next question.
- Regenerating or retrying replaces the last answer, and the last finished one can be restored until
  a new one completes or another question is asked.
- Autoscroll follows new text until you scroll up, then offers a "Jump to latest" button.
- Screen readers hear whole sentences as they arrive rather than every token.

Server limits: 2,000 characters per question, 20 messages and 40,000 characters of history, 30
requests per minute per IP address, 60 seconds per answer.

## Design decisions

- [Server-sent events over WebSockets](docs/adr/0001-server-sent-events-over-websockets.md)
- [A demo provider and a Claude provider behind one seam](docs/adr/0002-demo-and-claude-providers-behind-one-seam.md)
- [Render model output as plain text](docs/adr/0003-render-model-output-as-plain-text.md)

## Testing

```sh
pnpm lint
pnpm typecheck
pnpm test
```

Vitest runs the server and contracts under Node and the client under jsdom with Testing Library. The
suite covers events split at every position, cancellation reaching the provider, rate and size
limits, timeouts, hostile markup in an answer, IME composition and scroll behaviour. No test calls
the real API.

jsdom does not lay out pages, so visual design and real screen reader output are not covered by
automated tests.

## Known limits

- Conversations live in the browser tab. A reload clears them.
- The client sends the history, so the server cannot vouch for what an earlier answer said.
- Retrieval is keyword ranking over ten English articles. Paraphrases with no shared words miss.
- The rate limit is held in memory, per process, keyed on the socket address. Behind a reverse proxy
  every visitor would share one bucket.
- There is no authentication or spending cap. Do not expose it with a real key as it is.
- A dropped stream cannot be resumed, only retried.
- Answer quality with a real model is not evaluated.

At a larger scale: authentication and per-user token budgets, a shared rate limit store, trusted
proxy configuration, conversations stored server side, hybrid search with embeddings, an evaluation
set for groundedness and citation accuracy run in CI, and traces that record latency to first token,
stop rate and error rate.

## License

[MIT](LICENSE)
