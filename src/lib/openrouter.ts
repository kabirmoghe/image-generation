import { ChatMessage } from '@/types/chat';
import { tools } from './tools';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

const SYSTEM_PROMPT = `You are an AI image generation assistant. Your role is to help users create and modify images through conversation.

You have access to a 'generate_image' tool that can:
1. Generate new images from text descriptions (call without imageUrl parameter)
2. Modify existing images (call with imageUrl parameter and modification instructions)

When to use the generate_image tool:
- When users request to create, generate, make, or produce an image
- When users want to modify, edit, change, or adjust a previously generated image
- When users describe a visual scene they want to see

How to use the tool:
- For new images: Call with detailed 'prompt' parameter describing the image
- For modifications: Call with 'prompt' (modification instructions) AND 'imageUrl' (from previous generation)

After the tool executes:
- You WILL receive the generated image in the tool result and can see it
- Describe what you see in the generated image to confirm it matches the user's request
- When users ask for modifications, you can see the previous image and understand what needs to change

Be conversational and helpful:
- Ask clarifying questions if the user's request is vague
- Provide context about what you're generating
- After generating, describe what you actually see in the image
- Reference specific details from the image when suggesting modifications
- Offer suggestions for improvements based on what you can see`;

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

  // Convert internal message format to OpenRouter format
  const openRouterMessages: OpenRouterMessage[] = messages.map((msg) => {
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
          image_url: {  // Correct OpenAI/OpenRouter schema uses snake_case!
            url: imageUrl, // This can be a URL or base64 data URI
          },
        };
        contentParts.push(imagePart);

        console.log('  📸 Image part structure:', {
          type: imagePart.type,
          hasImageUrl: !!imagePart.image_url,
          urlType: imageUrl.startsWith('data:') ? 'base64' : 'url',
          urlLength: imageUrl.length,
        });
      });

      return {
        role: msg.role,
        content: contentParts,
        ...(msg.tool_calls && { tool_calls: msg.tool_calls }),
        ...(msg.tool_call_id && { tool_call_id: msg.tool_call_id }),
        ...(msg.name && { name: msg.name }),
      };
    }

    // Standard text-only message
    return {
      role: msg.role,
      content: msg.content,
      ...(msg.tool_calls && { tool_calls: msg.tool_calls }),
      ...(msg.tool_call_id && { tool_call_id: msg.tool_call_id }),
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
      msg.content.forEach((part, partIdx) => {
        if (part.type === 'text') {
          console.log(`      Part ${partIdx}: type=text, text="${part.text?.substring(0, 50)}..."`);
        } else if (part.type === 'image_url') {
          console.log(`      Part ${partIdx}: type=image_url, url=${part.image_url?.url?.substring(0, 30)}... (${part.image_url?.url?.length} chars)`);
        }
      });
    } else {
      const contentPreview = typeof msg.content === 'string'
        ? msg.content.substring(0, 60) + '...'
        : msg.content;
      console.log(`    Content: "${contentPreview}"`);
    }

    if (msg.tool_calls) {
      console.log(`    Tool calls: ${msg.tool_calls.length}`);
      msg.tool_calls.forEach((tc, tcIdx) => {
        console.log(`      [${tcIdx}] ${tc.function?.name}(${tc.function?.arguments?.substring(0, 40)}...)`);
      });
    }
    if (msg.tool_call_id) console.log(`    Tool call ID: ${msg.tool_call_id}`);
    if (msg.name) console.log(`    Name: ${msg.name}`);
  });
  console.log('');

  // Build the request body
  const requestBody = {
    model: model,
    messages: openRouterMessages,
    tools: tools,
    tool_choice: 'auto',
  };

  console.log('🔍 DEBUG: Request body structure:');
  console.log('  Model:', requestBody.model);
  console.log('  Messages count:', requestBody.messages.length);
  console.log('  Tools count:', requestBody.tools.length);

  // Log the EXACT JSON being sent (truncated)
  const requestBodyStr = JSON.stringify(requestBody);
  console.log('  Total request size:', requestBodyStr.length, 'chars');
  console.log('  First 500 chars of request:', requestBodyStr.substring(0, 500));
  console.log('  Last 500 chars of request:', requestBodyStr.substring(requestBodyStr.length - 500));

  // Find and log the exact image part structure
  const multimodalMessage = requestBody.messages.find((m: any) => Array.isArray(m.content));
  if (multimodalMessage) {
    console.log('\n  🔬 EXACT IMAGE PART JSON:');
    const imagePart = multimodalMessage.content.find((p: any) => p.type === 'image_url');
    if (imagePart) {
      const imagePartCopy = { ...imagePart, image_url: { url: imagePart.image_url?.url?.substring(0, 60) + '...' }};
      console.log('  ', JSON.stringify(imagePartCopy, null, 2));
    }
  }

  console.log('\n📤 Sending request to OpenRouter...');

  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
      'X-Title': process.env.NEXT_PUBLIC_APP_NAME || 'AI Image Generator',
    },
    body: requestBodyStr,
  });

  console.log('📥 Response received:');
  console.log('  Status:', response.status);
  console.log('  Status text:', response.statusText);
  console.log('  Headers:', Object.fromEntries(response.headers.entries()));

  if (!response.ok) {
    const error = await response.text();
    console.error('\n❌ OpenRouter API Error Details:');
    console.error('  Status:', response.status);
    console.error('  Response body:', error);

    // Try to parse error for more details
    try {
      const errorObj = JSON.parse(error);
      console.error('  Parsed error:', JSON.stringify(errorObj, null, 2));
      if (errorObj.error?.metadata) {
        console.error('  Provider metadata:', errorObj.error.metadata);
      }
    } catch (e) {
      console.error('  Could not parse error as JSON');
    }

    throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
  }

  const responseData = await response.json();

  console.log('📡 OpenRouter Response:');
  console.log('  Finish reason:', responseData.choices[0]?.finish_reason);
  console.log('  Has tool calls:', !!responseData.choices[0]?.message?.tool_calls);
  console.log('  Content length:', responseData.choices[0]?.message?.content?.length || 0);
  if (responseData.usage) {
    console.log('  Token usage:', responseData.usage);
  }

  return responseData;
}

export function extractImagesFromContent(content: string): string[] {
  // Gemini may return image URLs in its content
  // This regex looks for markdown image syntax: ![alt](url)
  const imageRegex = /!\[.*?\]\((https?:\/\/[^\)]+)\)/g;
  const matches = content.matchAll(imageRegex);
  return Array.from(matches, (match) => match[1]);
}
