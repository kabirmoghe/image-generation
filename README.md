# AI Image Generation Chat

Next.js chat interface powered by two models working together:

* **Main Agent (Gemini 3 Flash):** Handles conversation flow and orchestrates tool calls using OpenRouter SDK
* **Image Tool (Gemini 2.5 Flash Image / "Nano Banana"):** Generates and modifies images via direct API calls

## Architecture

### Main Agent (OpenRouter SDK)

The main agent uses the `@openrouter/sdk` package for all API interactions. This provides type safety, automatic message formatting, and cleaner error handling. The SDK handles converting between internal snake_case message format and the SDK's camelCase format automatically.

### Image Generation (Direct API)

The image generation tool (Nano Banana) uses raw `fetch()` calls to the OpenRouter API. This is intentional—the SDK can strip multimodal image content, so direct API access ensures image data flows correctly.

### Image Storage & Viewing

Generated images are automatically uploaded to AWS S3 as public URLs. This solves the token overflow problem that base64 images cause, while keeping image URLs lightweight in conversation context.

The LLM can decide when to view images using the `view_image` tool. When called, the image URL is injected into the conversation as multimodal content, allowing the model to actually see and describe images on-demand.

## Implementation Details

* **Images stored in S3, not base64.** All generated images are uploaded to S3 immediately, and only public URLs are stored in message history. Base64 images are stripped from API requests to keep context clean.

* **Context management.** Image URLs (small strings) are kept in conversation context for reference, but the model only sees actual image pixels when it explicitly calls `view_image`. This prevents token bloat while enabling visual inspection when needed.

* **Transparent tool execution.** Tool calls are displayed as status indicators in the UI, and the model's reasoning is shown in a collapsible section for transparency.

* **User messages persist.** All user messages are stored and displayed with proper avatars, ensuring conversation history remains visible.

* **Chained tool calls.** The system supports iterative workflows (generate → view → modify → view) through automatic chaining of tool call responses.

## Tools

1. **`generate_image`** - Creates new images or modifies existing ones based on a prompt
   * Returns S3 URLs that can be referenced later
   * Automatically uploads base64 responses to S3

2. **`view_image`** - Allows the model to visually inspect an image
   * Takes an image URL (from `generate_image` results)
   * Injects the image as multimodal content so the model can see it
   * Used for describing results, verifying generations, or planning modifications

## Recent Updates

* Migrated main agent to OpenRouter SDK for better reliability and type safety
* Fixed image viewing by storing all generated images in S3 and using URLs in context
* Added `view_image` tool so the model can decide when to analyze images visually
* Improved UI with persistent user messages, visible tool call indicators, and collapsible model reasoning sections
* Optimized context management—images only enter context when `view_image` is explicitly called
