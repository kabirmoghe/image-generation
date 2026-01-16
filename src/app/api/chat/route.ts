import { NextRequest, NextResponse } from 'next/server';
import { sendChatRequest } from '@/lib/openrouter';
import { executeTool } from '@/lib/tools';
import { ChatMessage } from '@/types/chat';

export async function POST(request: NextRequest) {
  try {
    const { messages, lastImageUrl } = await request.json();

    console.log('\n========================================');
    console.log('📨 NEW CHAT REQUEST');
    console.log('========================================');
    console.log('📝 Messages count:', messages.length);
    console.log('📝 Last message:', messages[messages.length - 1]);

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: 'Messages array is required' },
        { status: 400 }
      );
    }

    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'OPENROUTER_API_KEY not configured' },
        { status: 500 }
      );
    }

    console.log('\n🤖 Calling Main Agent (Gemini 3 Flash)...');
    // Call OpenRouter API with the main conversational agent (Gemini 3 Flash)
    const response = await sendChatRequest(messages as ChatMessage[], apiKey);

    // Extract the assistant's message
    const assistantMessage = response.choices[0]?.message;
    if (!assistantMessage) {
      throw new Error('No response from model');
    }

    console.log('✅ Main Agent Response:', {
      content: assistantMessage.content?.substring(0, 100) + '...',
      hasToolCalls: !!assistantMessage.tool_calls,
      toolCallsCount: assistantMessage.tool_calls?.length || 0,
    });

    // Check if there are tool calls
    if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      console.log('\n🔧 TOOL CALLS DETECTED');
      console.log('Tool calls:', JSON.stringify(assistantMessage.tool_calls, null, 2));

      // Execute tools server-side
      const toolResults = [];
      const generatedImages: string[] = [];

      for (const toolCall of assistantMessage.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments);

        console.log(`\n🛠️  Executing tool: ${toolCall.function.name}`);
        console.log('Arguments:', args);

        // If the tool is asking to modify an image but uses a hallucinated URL,
        // replace it with the actual last generated image
        if (args.imageUrl && lastImageUrl && !args.imageUrl.startsWith('data:')) {
          console.log('🔄 Replacing hallucinated URL with actual last image');
          args.imageUrl = lastImageUrl;
        }

        // Execute the tool
        const result = await executeTool(toolCall.function.name, args, apiKey);

        console.log('✅ Tool execution result:', {
          success: result.success,
          hasImages: !!result.data?.generatedImages,
          imageCount: result.data?.generatedImages?.length || 0,
        });

        // Extract generated images from tool result
        if (result.success && result.data?.generatedImages) {
          generatedImages.push(...result.data.generatedImages);
        }

        // Strip images from tool result to avoid token overflow
        const resultWithoutImages = {
          ...result,
          data: {
            ...result.data,
            generatedImages: undefined, // Remove the massive base64 images
          },
        };

        toolResults.push({
          tool_call_id: toolCall.id,
          role: 'tool',
          name: toolCall.function.name,
          content: JSON.stringify(resultWithoutImages),
        });
      }

      // Build messages array with tool results
      // For Gemini, images must be in user messages, not tool messages
      const toolResultMessages = toolResults.map((tr, idx) => ({
        id: `msg-${Date.now()}-${idx}`,
        role: tr.role as 'tool',
        content: tr.content,
        tool_call_id: tr.tool_call_id,
        name: tr.name,
        timestamp: Date.now(),
      }));

      const messagesWithToolResults: ChatMessage[] = [
        ...messages,
        {
          id: `msg-${Date.now()}`,
          role: 'assistant',
          content: assistantMessage.content || '',
          tool_calls: assistantMessage.tool_calls,
          timestamp: Date.now(),
        },
        ...toolResultMessages,
      ];

      console.log('\n🔄 Calling Main Agent with tool results...');
      // Call the main agent again with tool results
      const followUpResponse = await sendChatRequest(messagesWithToolResults, apiKey);
      const followUpMessage = followUpResponse.choices[0]?.message;

      if (!followUpMessage) {
        throw new Error('No response from model after tool execution');
      }

      console.log('✅ Follow-up Agent Response:', {
        content: followUpMessage.content?.substring(0, 100) + '...',
        finish_reason: followUpResponse.choices[0].finish_reason,
      });

      console.log('\n📤 FINAL RESPONSE');
      console.log('Images generated:', generatedImages.length);
      if (generatedImages.length > 0) {
        console.log('🖼️  Images being sent to frontend:');
        generatedImages.forEach((img, idx) => {
          console.log(`  Image ${idx}:`, {
            type: img.startsWith('data:') ? 'base64' : 'url',
            length: img.length,
            preview: img.substring(0, 50) + '...',
          });
        });
      }
      console.log('========================================\n');

      // Return the final response with images
      const finalResponse = {
        content: followUpMessage.content || '',
        tool_calls: [],
        finish_reason: followUpResponse.choices[0].finish_reason,
        usage: followUpResponse.usage,
        images: generatedImages.length > 0 ? generatedImages : undefined,
        // Include intermediate messages for client to update state
        intermediateMessages: [
          {
            role: 'assistant',
            content: assistantMessage.content || '',
            tool_calls: assistantMessage.tool_calls,
          },
          ...toolResults,
        ],
      };

      console.log('📦 Final response structure:', {
        hasContent: !!finalResponse.content,
        contentLength: finalResponse.content.length,
        hasImages: !!finalResponse.images,
        imageCount: finalResponse.images?.length || 0,
        hasIntermediateMessages: !!finalResponse.intermediateMessages,
        intermediateCount: finalResponse.intermediateMessages.length,
      });

      return NextResponse.json(finalResponse);
    }

    console.log('\n📤 FINAL RESPONSE (no tools)');
    console.log('Content:', assistantMessage.content?.substring(0, 100) + '...');
    console.log('========================================\n');

    // No tool calls, return the response directly
    return NextResponse.json({
      content: assistantMessage.content || '',
      tool_calls: [],
      finish_reason: response.choices[0].finish_reason,
      usage: response.usage,
    });
  } catch (error) {
    console.error('API route error:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 }
    );
  }
}
