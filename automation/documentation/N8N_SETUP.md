# n8n automation setup (optional)

Dulan One works without n8n. Use it when you want AI research/copy through your own workflow and **image generation** through an image service of your choice (Claude produces text only; it does not create finished images).

## How the integration works

1. A user clicks **Generate** in *Social Media → AI Content Generation* (or on a content item).
2. The API records an `ai_generations` row and a background job posts to `N8N_WEBHOOK_URL` with header `x-dulan-signature` = HMAC-SHA256(raw body, `N8N_WEBHOOK_SECRET`).
   The payload contains only marketing context: the brief, approved research and the client's public brand profile. No payroll, personal or financial data is ever sent.
3. The workflow verifies the signature, calls Claude (text) or your image service (images), then calls back `POST {API_PUBLIC_URL}/api/integrations/n8n/callback`, signed the same way and carrying the generation's one-time `callbackToken`.
4. Results appear in the content item for **human review**. Nothing is applied or published automatically; applying copy to an approved item clears its approval.

## Steps

1. Start n8n (`docker compose --profile automation up -d n8n`) or use your existing n8n.
2. Set n8n environment variables: `DULAN_WEBHOOK_SECRET` (same value as the API's `N8N_WEBHOOK_SECRET`), `ANTHROPIC_API_KEY`, optionally `ANTHROPIC_MODEL`, `IMAGE_API_URL`, `IMAGE_API_KEY`.
3. Import `automation/n8n-workflows/dulan-ai-content-generation.json`, open **Image generation service (configure)** and adapt it to your provider's API (it must return HTTPS image URLs).
4. Activate the workflow and copy its production webhook URL into the API's `N8N_WEBHOOK_URL`.
5. In Dulan One: *Administration → Integrations → n8n → Test connection*.

## Notes and limits

- The workflow JSON is a template and **has not been executed in this delivery environment**; test it in your n8n instance before relying on it.
- Retries: failed generations can be retried from the UI; the API retries webhook delivery up to 3 times.
- Costs: set `social.ai.inputUsdPerMTok` / `social.ai.outputUsdPerMTok` in System settings to record estimated cost per generation from token usage. Prices are not hard-coded.
