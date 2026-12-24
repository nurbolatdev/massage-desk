# AI assistant

Turns free-text messages into actions. It never decides availability or prices itself — it calls tools that run the same domain code as the app.

| Tool | Effect |
|---|---|
| `get_services` | Services, prices, durations |
| `find_slots` | Free times from the slot calculator |
| `create_booking` | Only after an explicit "yes" from the client |
| `get_client_bookings` | Upcoming appointments |
| `reschedule_booking` / `cancel_booking` | Changes |
| `escalate_to_human` | Hand-off to the master + push |

**Guardrails:** introduces itself as the master's AI assistant; facts only from tools; summary and confirmation before booking; escalation for medical questions, complaints, uncertainty; replies in the client's language (Russian, Kazakh, Uzbek); silent while the master has taken over.

**Provider-neutral:** the model is called over plain HTTP; endpoint, model and key come from environment variables (`AI_API_URL`, `AI_MODEL`, `AI_API_KEY`).

## Model client

The API can send a conversation to the model and get back the reply text. The bot does not call this client yet, and no run is written to `ai_runs` yet; the log of model calls comes next.

- Request: `POST {AI_API_URL}` with `Authorization: Bearer <AI_API_KEY>`, in the chat completions format: `{"model": …, "messages": [{"role": "system" | "user" | "assistant", "content": …}]}`. `AI_API_URL` is the full request address, not a base address. No other parameters are sent; tool calls are not supported yet.
- Response: the text is `choices[0].message.content`; token counts are `usage.prompt_tokens` and `usage.completion_tokens`. A missing or unusable token count is left empty and the text is still accepted.
- Settings: if any of `AI_API_URL`, `AI_MODEL` or `AI_API_KEY` is empty, the client is off and the API starts normally. A non-empty value in a wrong form stops the API from starting: the address must be `https` without query, fragment or user info; the model and the key are printable ASCII without spaces, the model at most 200 characters.
- Timeouts and redirects: `app.ai.connect-timeout` is `5s`, `app.ai.read-timeout` is `30s` (each `> 0` and `<= 120s`); HTTP redirects are never followed.
- Retries: the client never retries; the caller decides. It must not be called inside a database transaction.
- Failures: each has a reason and the HTTP status (`0` when there was no response). Error response bodies are not read, and neither the conversation nor the key is put into the failure.

  | Condition | Reason |
  |---|---|
  | `AI_API_URL`, `AI_MODEL` or `AI_API_KEY` is empty (no request is made) | `NOT_CONFIGURED` |
  | connection or response timeout | `TIMEOUT` |
  | HTTP `401` or `403` | `UNAUTHORIZED` |
  | HTTP `429` | `RATE_LIMITED` |
  | HTTP `5xx`, or an I/O error other than a timeout | `UNAVAILABLE` |
  | other HTTP `4xx` | `REJECTED` |
  | any other response that is not `2xx`, such as a redirect, or a `2xx` response without reply text or not valid JSON | `INVALID_RESPONSE` |

**Quality:** 30–50 reference conversations with automated checks (M3); the plan is to store every run in `ai_runs` (tools, tokens, cost, latency, errors) and show it in the admin panel.
