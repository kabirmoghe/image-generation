import { ToolDefinition, ImageGenerationParams, ToolExecutionResult } from '@/types/tools';
import { uploadBase64ToS3, isBase64Image } from './s3';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const tools: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate a new image based on a text prompt. Returns an image URL that you can reference later. If imageUrl is provided, modify that existing image instead of creating a new one. IMPORTANT: After generating, you will NOT automatically see the image - use view_image tool if you need to see what was generated.',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'Detailed description of the image to generate or how to modify the existing image. Be specific about style, composition, colors, and subject matter.',
          },
          imageUrl: {
            type: 'string',
            description: 'Optional: URL of an existing image to modify. If provided, the prompt describes how to modify this image. Get this URL from a previous generate_image result or view_image call.',
          },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'view_image',
      description: 'View an image to see its contents. Use this when you need to see what an image looks like - for example, to describe it to the user, to decide how to modify it, or to verify a generation result. The image will be shown to you so you can see and describe its contents.',
      parameters: {
        type: 'object',
        properties: {
          imageUrl: {
            type: 'string',
            description: 'The URL of the image to view. This should be a URL from a previous generate_image result.',
          },
        },
        required: ['imageUrl'],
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
      case 'view_image':
        return await viewImage(args);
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

interface ViewImageParams {
  imageUrl: string;
}

async function viewImage(params: ViewImageParams): Promise<ToolExecutionResult> {
  console.log('\n👁️ VIEW IMAGE');
  console.log('Image URL:', params.imageUrl);

  if (!params.imageUrl) {
    return {
      success: false,
      error: 'imageUrl is required',
    };
  }

  // Return a special result that signals the API route to inject this image into context
  return {
    success: true,
    data: {
      // This message will persist in history - remind LLM the viewing was temporary
      message: `[Image viewed this turn only - view expired] To see this image again, call view_image with URL: ${params.imageUrl}`,
      imageUrl: params.imageUrl,
    },
    // Special flag that tells the API route to inject this image as multimodal content
    _viewImageUrl: params.imageUrl,
  };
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

    console.log('Calling Nano Banana API via fetch...');

    // Use raw fetch for image generation - SDK strips out the images array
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
    console.log('Response content length:', assistantMessage.length);

    // Extract image URLs from the response
    // Images come in data.choices[0].message.images array
    const imageUrls: string[] = [];
    const images = data.choices[0]?.message?.images;

    if (images && Array.isArray(images)) {
      console.log('Found images array with', images.length, 'items');
      for (const img of images) {
        let url = img.image_url?.url;
        if (url && typeof url === 'string') {
          // If it's base64, upload to S3 to get a public URL
          if (isBase64Image(url)) {
            console.log('Uploading base64 image to S3...');
            try {
              url = await uploadBase64ToS3(url);
              console.log('Uploaded to S3:', url);
            } catch (uploadError) {
              console.error('Failed to upload to S3:', uploadError);
              // Fall back to base64 if upload fails
            }
          }
          imageUrls.push(url);
        }
      }
    }

    console.log('Image URLs found:', imageUrls.length);

    if (imageUrls.length === 0) {
      throw new Error('No images returned from image generation model');
    }

    console.log('✅ Nano Banana Success!');
    console.log('Images extracted:', imageUrls.length);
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

