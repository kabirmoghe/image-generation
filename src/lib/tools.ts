import { ToolDefinition, ImageGenerationParams, ToolExecutionResult } from '@/types/tools';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const tools: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate a new image based on a text prompt. If imageUrl is provided, modify that existing image instead of creating a new one.',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'Detailed description of the image to generate or how to modify the existing image. Be specific about style, composition, colors, and subject matter.',
          },
          imageUrl: {
            type: 'string',
            description: 'Optional: URL of an existing image to modify. If provided, the prompt describes how to modify this image.',
          },
        },
        required: ['prompt'],
      },
    },
  },
];

export async function executeTool(
  toolName: string,
  args: any,
  apiKey: string
): Promise<ToolExecutionResult> {
  try {
    switch (toolName) {
      case 'generate_image':
        return await generateImage(args, apiKey);
      default:
        return {
          success: false,
          error: `Unknown tool: ${toolName}`,
        };
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function generateImage(
  params: ImageGenerationParams,
  apiKey: string
): Promise<ToolExecutionResult> {
  try {
    const imageModel = process.env.IMAGE_MODEL || 'google/gemini-2.5-flash-image';

    console.log('\n🎨 NANO BANANA IMAGE GENERATION');
    console.log('Model:', imageModel);
    console.log('Prompt:', params.prompt);
    console.log('Modifying existing image:', !!params.imageUrl);

    // Build the message content for Nano Banana
    let messageContent = params.prompt;

    // If modifying an existing image, include it in the message
    if (params.imageUrl) {
      messageContent = `Modify this image: ${params.imageUrl}\n\nInstructions: ${params.prompt}`;
      console.log('Image URL to modify:', params.imageUrl);
    }

    console.log('Calling Nano Banana API...');
    // Call Nano Banana (Gemini 2.5 Flash Image) via OpenRouter
    const response = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        'X-Title': process.env.NEXT_PUBLIC_APP_NAME || 'AI Image Generator',
      },
      body: JSON.stringify({
        model: imageModel,
        messages: [
          {
            role: 'user',
            content: messageContent,
          },
        ],
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Nano Banana API error: ${response.status} - ${error}`);
    }

    const data = await response.json();


    console.log('Nano Banana Response:', data.choices[0]?.message);
    const assistantMessage = data.choices[0]?.message?.content || '';

    console.log('Nano Banana Response received');
    console.log('Response content length:', assistantMessage?.length || 0);

    // Extract image URLs from the response
    // Images come in data.choices[0].message.images array
    const imageUrls: string[] = [];
    const images = data.choices[0]?.message?.images;

    if (images && Array.isArray(images)) {
      for (const img of images) {
        const url = img.image_url?.url;
        if (url && typeof url === 'string') {
          imageUrls.push(url);
        }
      }
    }

    console.log('Image URLs:', imageUrls);

    if (imageUrls.length === 0) {
      throw new Error('No images returned from image generation model');
    }

    console.log('✅ Nano Banana Success!');
    console.log('Images extracted:', imageUrls.length);
    if (imageUrls.length > 0) {
      console.log('Image URLs:', imageUrls);
    }
    console.log('Raw response preview:', assistantMessage.substring(0, 200) + '...');

    return {
      success: true,
      data: {
        prompt: params.prompt,
        imageUrl: params.imageUrl,
        generatedImages: imageUrls,
        rawResponse: assistantMessage,
        message: params.imageUrl
          ? 'Image modified successfully'
          : 'Image generated successfully',
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to generate image',
    };
  }
}

function extractImageUrls(content: string): string[] {
  // Extract image URLs from markdown syntax: ![alt](url)
  const imageRegex = /!\[.*?\]\((https?:\/\/[^\)]+)\)/g;
  const matches = content.matchAll(imageRegex);
  return Array.from(matches, (match) => match[1]);
}
