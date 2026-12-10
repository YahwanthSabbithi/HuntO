# AI gateway

Every model call goes through `apps/api/src/gateway.ts`. Feature code asks for a task and a prompt. It does not import a vendor SDK.

Providers, in priority order when configured: an OpenAI-compatible base URL, Gemini, Groq, OpenRouter, Cerebras, and NVIDIA. Keys are encrypted with AES-256-GCM before they are stored. API responses expose a key hint to the owner only.

The gateway retries a rate-limited call, falls through to the next configured provider, records usage without the prompt text, and validates JSON when a schema is supplied. Resume JSON from a model is checked with Zod and then dropped unless the claim appears in the source text.

Task routing uses lighter models for extraction when you set `LLM_MODEL_{PROVIDER}_{TASK}`. Cover-letter polish is discarded if it adds a skill or a year count that was not in the template.

Scores are not model output. Weights default to technical skills 30, experience 20, responsibilities 15, designation 10, education 10, location and work mode 10, and other preferences 5. They are renormalized. An excluded company or a disallowed work mode forces the score to 0 and keeps the breakdown.

If no provider is configured, or all of them fail, matching and templates still run. Polish is queued and retried, and it will not overwrite a letter the user edited.
