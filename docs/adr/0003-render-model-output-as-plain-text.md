# 0003. Render model output as plain text

## Status

Accepted

## Context

Model output is untrusted. It can be steered by the question, by the history the client sends and by
the documents it reads. Rendering it as HTML or as Markdown with links and images would let that
text run script or send data to another host.

## Decision

Answers are inserted as React text nodes, with `white-space: pre-wrap` to keep line breaks. There is
no `dangerouslySetInnerHTML` and no Markdown renderer. The system prompt asks for plain text so the
output reads well this way.

As a second layer the server sends a Content Security Policy that allows only same-origin
resources, no inline script and no framing. Zod's schema compiler is turned off (`jitless`) because
it probes for `new Function`, which that policy reports as a violation.

## Alternatives

- Markdown with sanitising: nicer lists and code blocks, at the price of a parser, a sanitiser and a
  policy for links and images. A support assistant answering in short paragraphs does not need it.
- A custom subset renderer: a new parser to get wrong.

## Consequences

- If the model writes Markdown anyway, the reader sees the raw characters.
- Code blocks and clickable links are not available. Adding them means adding a renderer that
  builds elements, never HTML strings, and revisiting this record.
