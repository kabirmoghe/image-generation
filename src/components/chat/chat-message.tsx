'use client';

import { ChatMessage as ChatMessageType } from '@/types/chat';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import Image from 'next/image';

interface ChatMessageProps {
  message: ChatMessageType;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const isToolMessage = message.role === 'tool';

  // Don't render tool messages directly - they're internal
  if (isToolMessage) return null;

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <Avatar className="h-8 w-8 flex-shrink-0">
        <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white text-sm font-semibold">
          {isUser ? 'U' : 'AI'}
        </AvatarFallback>
      </Avatar>

      <div className={`flex flex-col gap-2 max-w-[80%] ${isUser ? 'items-end' : 'items-start'}`}>
        <Card className={`px-4 py-2 ${isUser ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800'}`}>
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        </Card>

        {/* Display tool calls if present */}
        {message.tool_calls && message.tool_calls.length > 0 && (
          <div className="text-xs text-gray-500 dark:text-gray-400 flex gap-2 items-center">
            <span className="animate-pulse">🔧</span>
            <span>
              Using tool: {message.tool_calls[0].function.name}
            </span>
          </div>
        )}

        {/* Display generated images */}
        {message.images && message.images.length > 0 && (
          <div className="grid grid-cols-1 gap-2 w-full">
            {message.images.map((imageUrl, idx) => {
              console.log(`[UI] Rendering image ${idx} in message ${message.id}:`, {
                urlType: imageUrl.startsWith('data:') ? 'base64' : 'url',
                urlLength: imageUrl.length,
                urlPreview: imageUrl.substring(0, 60),
              });

              return (
                <div key={idx} className="relative w-full rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                  <Image
                    src={imageUrl}
                    alt={`Generated image ${idx + 1}`}
                    width={512}
                    height={512}
                    className="w-full h-auto"
                    unoptimized
                  />
                </div>
              );
            })}
          </div>
        )}

        <span className="text-xs text-gray-400">
          {new Date(message.timestamp).toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}
