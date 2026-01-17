import { ChatMessage } from '@/types/chat';
import { tools } from './tools';
import { getOpenRouterClient } from './openrouter-client';

const SYSTEM_PROMPT = `You are an AI image generation assistant. Your role is to help users create and modify images through conversation.

You have access to two tools:

1. **generate_image** - Creates or modifies images
   - For new images: Call with 'prompt' parameter describing the image
   - For modifications: Call with 'prompt' AND 'imageUrl' (URL from a previous generation)
   - Returns an image URL in the tool result - you will NOT automatically see the image

2. **view_image** - Lets you see an image's contents
   - Call with 'imageUrl' to visually inspect an image
   - Use this when you need to describe an image, verify a generation, or decide how to modify it
   - After calling this, you will be able to see the image and describe what's in it

**Typical workflow:**
1. User asks for an image → call generate_image → receive URL in result
2. To accurately describe/verify the result → call view_image with that URL → describe what you see
3. User asks for modifications → call generate_image with the imageUrl parameter
4. If you need to see the modification → call view_image again

**When to use view_image:**
- After generating, when you want to verify and describe the result to the user
- Before modifying, if you need to understand the current image
- When the user asks "what does it look like?" or similar questions
- For iterative refinement where you need to see intermediate results

**When NOT to use view_image:**
- If you just generated an image and the user seems satisfied
- If you're just passing the URL to another generate_image call without needing to see it
- Avoid calling it repeatedly for the same image

**Important:**
- Image URLs from generate_image results are the source of truth - use these for modifications
- Be conversational and helpful, do not generate images until the user has clearly asked for one
- Ask clarifying questions if the user's request is vague`;

export interface OpenRouterMessage {
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string | any[]; // Can be string or array of content parts for multimodal
  tool_calls?: any[];
  tool_call_id?: string;
  name?: string;
}

export interface OpenRouterResponse {
  id: string;
  choices: Array<{
    message: {
      role: 'assistant';
      content: string;
      tool_calls?: any[];
    };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export async function sendChatRequest(
  messages: ChatMessage[],
  apiKey: string,
  mainAgentModel?: string
): Promise<OpenRouterResponse> {
  const model = mainAgentModel || process.env.MAIN_AGENT_MODEL || 'google/gemini-3-flash-preview';

  // Convert internal message format to SDK format (camelCase)
  const openRouterMessages: any[] = messages.map((msg) => {
    // If message has images, format as multimodal content
    if (msg.images && msg.images.length > 0) {
      const contentParts: any[] = [];

      // Add text content if present
      if (msg.content) {
        contentParts.push({
          type: 'text',
          text: msg.content,
        });
      }

      // Add images
      msg.images.forEach((imageUrl) => {
        const imagePart = {
          type: 'image_url' as const,
          imageUrl: {  // SDK uses camelCase
            url: imageUrl, // This can be a URL or base64 data URI
          },
        };
        contentParts.push(imagePart);

        console.log('  📸 Image part structure:', {
          type: imagePart.type,
          hasImageUrl: !!imagePart.imageUrl,
          urlType: imageUrl.startsWith('data:') ? 'base64' : 'url',
          urlLength: imageUrl.length,
        });
      });

      return {
        role: msg.role,
        content: contentParts,
        // SDK uses camelCase for tool-related fields
        ...(msg.tool_calls && { toolCalls: msg.tool_calls }),
        ...(msg.tool_call_id && { toolCallId: msg.tool_call_id }),
        ...(msg.name && { name: msg.name }),
      };
    }

    // Standard text-only message
    return {
      role: msg.role,
      content: msg.content,
      // SDK uses camelCase for tool-related fields
      ...(msg.tool_calls && { toolCalls: msg.tool_calls }),
      ...(msg.tool_call_id && { toolCallId: msg.tool_call_id }),
      ...(msg.name && { name: msg.name }),
    };
  });

  // Prepend system prompt if not already present
  const hasSystemPrompt = openRouterMessages.some(msg => msg.role === 'system');
  if (!hasSystemPrompt) {
    openRouterMessages.unshift({
      role: 'system',
      content: SYSTEM_PROMPT,
    });
  }

  console.log('📡 OpenRouter Request:');
  console.log('  Model:', model);
  console.log('  Messages:', openRouterMessages.length);
  console.log('  Tools available:', tools.length);
  console.log('  Message roles:', openRouterMessages.map(m => m.role).join(', '));

  // Log detailed message structure
  console.log('\n  📋 FULL MESSAGE STRUCTURE:');
  openRouterMessages.forEach((msg, idx) => {
    console.log(`\n  Message ${idx}:`);
    console.log(`    Role: ${msg.role}`);

    if (Array.isArray(msg.content)) {
      console.log(`    Content: [multimodal array with ${msg.content.length} parts]`);
      msg.content.forEach((part: any, partIdx: number) => {
        if (part.type === 'text') {
          console.log(`      Part ${partIdx}: type=text, text="${part.text?.substring(0, 50)}..."`);
        } else if (part.type === 'image_url') {
          console.log(`      Part ${partIdx}: type=image_url, url=${part.imageUrl?.url?.substring(0, 30)}... (${part.imageUrl?.url?.length} chars)`);
        }
      });
    } else {
      const contentPreview = typeof msg.content === 'string'
        ? msg.content.substring(0, 60) + '...'
        : msg.content;
      console.log(`    Content: "${contentPreview}"`);
    }

    if (msg.toolCalls) {
      console.log(`    Tool calls: ${msg.toolCalls.length}`);
      msg.toolCalls.forEach((tc: any, tcIdx: number) => {
        console.log(`      [${tcIdx}] ${tc.function?.name}(${tc.function?.arguments?.substring(0, 40)}...)`);
      });
    }
    if (msg.toolCallId) console.log(`    Tool call ID: ${msg.toolCallId}`);
    if (msg.name) console.log(`    Name: ${msg.name}`);
  });
  console.log('');

  console.log('\n📤 Sending request to OpenRouter via SDK...');

  const client = getOpenRouterClient(apiKey);
  const responseData = await client.chat.send({
    model: model,
    messages: openRouterMessages as any,
    tools: tools as any,
    toolChoice: 'auto',
  });

  console.log('📡 OpenRouter Response:');
  console.log('  Finish reason:', responseData.choices[0]?.finishReason);
  console.log('  Has tool calls:', !!responseData.choices[0]?.message?.toolCalls);
  const content = responseData.choices[0]?.message?.content;
  console.log('  Content length:', typeof content === 'string' ? content.length : 0);
  if (responseData.usage) {
    console.log('  Token usage:', responseData.usage);
  }

  // Convert SDK camelCase response to our snake_case interface
  return {
    id: responseData.id,
    choices: responseData.choices.map(choice => ({
      message: {
        role: 'assistant' as const,
        content: typeof choice.message?.content === 'string' ? choice.message.content : '',
        tool_calls: choice.message?.toolCalls,
      },
      finish_reason: choice.finishReason || '',
    })),
    usage: responseData.usage ? {
      prompt_tokens: responseData.usage.promptTokens || 0,
      completion_tokens: responseData.usage.completionTokens || 0,
      total_tokens: responseData.usage.totalTokens || 0,
    } : undefined,
  };
}

export function extractImagesFromContent(content: string): string[] {
  // Gemini may return image URLs in its content
  // This regex looks for markdown image syntax: ![alt](url)
  const imageRegex = /!\[.*?\]\((https?:\/\/[^\)]+)\)/g;
  const matches = content.matchAll(imageRegex);
  return Array.from(matches, (match) => match[1]);
}
