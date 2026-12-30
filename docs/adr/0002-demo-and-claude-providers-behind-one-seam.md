# 0002. A demo provider and a Claude provider behind one seam

## Status

Accepted

## Context

Someone trying the project for five minutes has no API key, and tests must never call a paid API.
The interesting behaviour (streaming, stopping, retrying, citing) lives outside the model.

## Decision

A provider is an object with a label and one function: it takes the messages, the retrieved
articles and an abort signal, and yields `text`, `cite` and `end` events. There are two:

- The demo provider quotes the retrieved articles word by word with a fixed delay. It is
  deterministic and the UI says that no model is being called.
- The Claude provider is used when `ANTHROPIC_API_KEY` is set. It sends the articles as documents
  with citations enabled, so citations come from the API instead of being guessed from the text.
  Server-side refusal fallback is turned on. The model is `claude-opus-5-6` unless
  `ANTHROPIC_MODEL` says otherwise.

The key is read on the server only and is never sent to the browser.

The Claude provider is tested with the real SDK and a fake `fetch`, which checks the request body,
the event mapping and that an abort reaches the upstream request.

## Alternatives

- Requiring a key: the project would not run on a fresh clone.
- Recorded model responses: they look like a model and are not one, which misleads the person
  trying the demo.
- A multi-vendor abstraction library: much more surface than two implementations need.

## Consequences

- The demo ignores conversation context beyond what retrieval uses, and its answers are stiff.
- Prompt quality with the real model is not covered by tests. That needs an evaluation set.
- Adding a provider means writing one function and one branch in `server/src/main.ts`, then naming
  it in the server info schema in `contracts/` and in the client notice.
