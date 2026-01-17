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
      const toolResults: any[] = [];
      const assistantMessages: any[] = []; // Track all assistant messages for client
      const generatedImages: string[] = [];
      const imagesToView: string[] = []; // Images from view_image tool calls

      // Track the first assistant message
      assistantMessages.push({
        role: 'assistant',
        content: assistantMessage.content || '',
        tool_calls: assistantMessage.tool_calls,
      });

      for (const toolCall of assistantMessage.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments);

        console.log(`\n🛠️  Executing tool: ${toolCall.function.name}`);
        console.log('Arguments:', args);

        // If the tool is asking to modify an image but uses a hallucinated URL,
        // replace it with the actual last generated image
        if (args.imageUrl && lastImageUrl && !args.imageUrl.startsWith('http')) {
          console.log('🔄 Replacing hallucinated URL with actual last image');
          args.imageUrl = lastImageUrl;
        }

        // Execute the tool
        const result = await executeTool(toolCall.function.name, args, apiKey);

        console.log('✅ Tool execution result:', {
          success: result.success,
          hasImages: !!result.data?.generatedImages,
          imageCount: result.data?.generatedImages?.length || 0,
          hasViewImage: !!result._viewImageUrl,
        });

        // Extract generated images from tool result
        if (result.success && result.data?.generatedImages) {
          generatedImages.push(...result.data.generatedImages);
        }

        // Check if this is a view_image result - collect URLs to inject as multimodal
        if (result._viewImageUrl) {
          imagesToView.push(result._viewImageUrl);
          console.log('👁️ Will inject image for viewing:', result._viewImageUrl);
        }

        // Prepare result for model (strip internal flags and base64)
        const resultForModel = {
          success: result.success,
          data: result.data ? {
            ...result.data,
            // Only strip base64 images, keep URLs
            generatedImages: result.data.generatedImages?.filter(
              (img: string) => !img.startsWith('data:')
            ),
          } : undefined,
          error: result.error,
        };

        toolResults.push({
          tool_call_id: toolCall.id,
          role: 'tool',
          name: toolCall.function.name,
          content: JSON.stringify(resultForModel),
        });
      }

      // Build messages array with tool results
      const toolResultMessages = toolResults.map((tr, idx) => ({
        id: `msg-${Date.now()}-${idx}`,
        role: tr.role as 'tool',
        content: tr.content,
        tool_call_id: tr.tool_call_id,
        name: tr.name,
        timestamp: Date.now(),
      }));

      // If view_image was called, inject those images as multimodal content
      // This is the ONLY way the model can actually SEE images
      const viewImageMessage = imagesToView.length > 0 ? [{
        id: `msg-${Date.now()}-view`,
        role: 'user' as const,
        content: `[Viewing ${imagesToView.length} image(s) - describe what you see]`,
        images: imagesToView,
        timestamp: Date.now(),
      }] : [];

      if (viewImageMessage.length > 0) {
        console.log('👁️ Injecting', imagesToView.length, 'image(s) for model to view');
      }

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
        ...viewImageMessage,
      ];

      console.log('\n🔄 Calling Main Agent with tool results...');
      // Call the main agent again with tool results
      let followUpResponse = await sendChatRequest(messagesWithToolResults, apiKey);
      let followUpMessage = followUpResponse.choices[0]?.message;

      if (!followUpMessage) {
        throw new Error('No response from model after tool execution');
      }

      console.log('✅ Follow-up Agent Response:', {
        content: followUpMessage.content?.substring(0, 100) + '...',
        hasToolCalls: !!followUpMessage.tool_calls,
        finish_reason: followUpResponse.choices[0].finish_reason,
      });

      // Handle chained tool calls (e.g., generate → view → modify → view → ...)
      // This allows the agent to iterate and refine images before responding
      let currentMessages = messagesWithToolResults;
      let loopCount = 0;
      const maxLoops = 10; // Allow substantial iteration, but prevent runaway loops

      while (followUpMessage.tool_calls && followUpMessage.tool_calls.length > 0 && loopCount < maxLoops) {
        loopCount++;
        console.log(`\n🔄 Chained tool call detected (loop ${loopCount})`);

        // Track this chained assistant message for client
        assistantMessages.push({
          role: 'assistant',
          content: followUpMessage.content || '',
          tool_calls: followUpMessage.tool_calls,
        });

        // Add assistant message with tool calls
        currentMessages = [
          ...currentMessages,
          {
            id: `msg-${Date.now()}-chain-${loopCount}`,
            role: 'assistant' as const,
            content: followUpMessage.content || '',
            tool_calls: followUpMessage.tool_calls,
            timestamp: Date.now(),
          },
        ];

        // Execute the chained tools
        const chainedToolResults = [];
        const chainedImagesToView: string[] = [];

        for (const toolCall of followUpMessage.tool_calls) {
          const args = JSON.parse(toolCall.function.arguments);
          console.log(`🛠️  Chained tool: ${toolCall.function.name}`, args);

          const result = await executeTool(toolCall.function.name, args, apiKey);

          // Collect any new generated images
          if (result.success && result.data?.generatedImages) {
            generatedImages.push(...result.data.generatedImages);
          }

          // Collect images to view
          if (result._viewImageUrl) {
            chainedImagesToView.push(result._viewImageUrl);
          }

          // Add to intermediate messages for client
          toolResults.push({
            tool_call_id: toolCall.id,
            role: 'tool',
            name: toolCall.function.name,
            content: JSON.stringify({
              success: result.success,
              data: result.data,
              error: result.error,
            }),
          });

          chainedToolResults.push({
            id: `msg-${Date.now()}-chain-result`,
            role: 'tool' as const,
            content: JSON.stringify({ success: result.success, data: result.data, error: result.error }),
            tool_call_id: toolCall.id,
            name: toolCall.function.name,
            timestamp: Date.now(),
          });
        }

        // Add tool results to messages
        currentMessages = [...currentMessages, ...chainedToolResults];

        // If view_image was called, inject image
        if (chainedImagesToView.length > 0) {
          console.log('👁️ Injecting', chainedImagesToView.length, 'image(s) for viewing');
          currentMessages.push({
            id: `msg-${Date.now()}-view-chain`,
            role: 'user' as const,
            content: `[Viewing ${chainedImagesToView.length} image(s) - describe what you see]`,
            images: chainedImagesToView,
            timestamp: Date.now(),
          });
        }

        // Call model again
        followUpResponse = await sendChatRequest(currentMessages as ChatMessage[], apiKey);
        followUpMessage = followUpResponse.choices[0]?.message;

        if (!followUpMessage) {
          throw new Error('No response from model in chained tool call');
        }

        console.log('✅ Chained response:', {
          content: followUpMessage.content?.substring(0, 100) + '...',
          hasMoreToolCalls: !!followUpMessage.tool_calls,
        });
      }

      console.log('\n📤 FINAL RESPONSE');
      console.log('Images generated:', generatedImages.length);
      console.log('========================================\n');

      // Build properly interleaved intermediate messages for client
      // Structure: [assistant1, tool_results1..., assistant2, tool_results2..., ...]
      const intermediateMessages: any[] = [];

      for (const assistantMsg of assistantMessages) {
        // Add the assistant message
        intermediateMessages.push(assistantMsg);

        // Add all tool results that belong to this assistant's tool calls
        if (assistantMsg.tool_calls) {
          for (const toolCall of assistantMsg.tool_calls) {
            // Find the matching tool result
            const matchingResult = toolResults.find(
              (tr) => tr.tool_call_id === toolCall.id
            );
            if (matchingResult) {
              intermediateMessages.push(matchingResult);
            }
          }
        }
      }

      // Return the final response with images
      const finalResponse = {
        content: followUpMessage.content || '',
        tool_calls: [],
        finish_reason: followUpResponse.choices[0].finish_reason,
        usage: followUpResponse.usage,
        images: generatedImages.length > 0 ? generatedImages : undefined,
        intermediateMessages,
      };

      console.log('📦 Final response:', {
        contentLength: finalResponse.content.length,
        imageCount: finalResponse.images?.length || 0,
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

    // Handle SDK errors which may have additional context
    let errorMessage = 'Internal server error';
    let statusCode = 500;

    if (error instanceof Error) {
      errorMessage = error.message;

      // Check for common SDK error patterns
      if (error.message.includes('401') || error.message.includes('Unauthorized')) {
        statusCode = 401;
        errorMessage = 'Invalid API key';
      } else if (error.message.includes('429') || error.message.includes('rate limit')) {
        statusCode = 429;
        errorMessage = 'Rate limit exceeded';
      } else if (error.message.includes('400') || error.message.includes('Bad Request')) {
        statusCode = 400;
      }
    }

    return NextResponse.json(
      { error: errorMessage },
      { status: statusCode }
    );
  }
}
