# README

Next.js chat interface connected to two models:

* **Main Agent (Gemini 3 Flash):** handles conversation and decides when to call the image tool
* **Image Tool (Gemini 2.5 Flash Image / “Nano Banana”):** generates and modifies images when invoked

## Implementation choices

* **Images are treated as UI state, not chat context.** The image tool returns images as `data:image/png;base64,...`, but those base64 strings are not included in the message history sent back to the main agent.
* **The main agent does not analyze images.** Gemini 3 Flash only receives tool confirmations / metadata, since sending base64 images into its context can exceed input limits and break requests.
* **Edits target the most recent image.** For modification prompts (e.g. “make it more purple”), the system uses the last generated image tracked on the client instead of relying on the model to reference the correct image.
* **Strict multimodal schema compliance.** Image parts use the OpenRouter/OpenAI message format with `image_url` (snake_case), not `imageUrl`.

## Issues I managed to address

* Fixed incorrect image message formatting (`image_url` vs `imageUrl`)
* Prevented base64 images from entering tool-result messages or conversation history (avoids request failures)
* Hardened image extraction to handle variations in provider response shape
* Guarded against hallucinated modification URLs by replacing them with the tracked last image

## Next steps / improvements

* Store images in a way that doesn’t depend on large base64 blobs in client message history
* Track multiple generated images so edits can target a specific earlier image, not only the latest one
* Add a lightweight “image summary” step (caption/metadata) so the main agent can reason about results without receiving the raw image data

**Would also likely shift to using SDK to make life easier**