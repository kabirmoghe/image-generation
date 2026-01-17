'use client';

import { useState } from 'react';
import { ChatMessage as ChatMessageType } from '@/types/chat';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import Image from 'next/image';
import ReactMarkdown from 'react-markdown';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface ChatMessageProps {
  message: ChatMessageType;
}

// Extract JSON thought block from message content if present
function extractThoughtBlock(content: string): { thought: string | null; cleanContent: string } {
  const trimmed = content.trim();

  // Check if content starts with a JSON object
  if (!trimmed.startsWith('{')) {
    return { thought: null, cleanContent: content };
  }

  // Find the matching closing brace, accounting for strings
  let braceCount = 0;
  let inString = false;
  let escapeNext = false;
  let jsonEndIndex = -1;

  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === '\\' && inString) {
      escapeNext = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === '{') braceCount++;
      if (char === '}') braceCount--;

      if (braceCount === 0) {
        jsonEndIndex = i + 1;
        break;
      }
    }
  }

  if (jsonEndIndex === -1) {
    return { thought: null, cleanContent: content };
  }

  const jsonStr = trimmed.slice(0, jsonEndIndex);
  const remaining = trimmed.slice(jsonEndIndex).trim();

  try {
    const parsed = JSON.parse(jsonStr);
    // Check if it has action/thought fields (model reasoning format)
    if (parsed.action || parsed.thought) {
      // Show the thought if available, otherwise show action
      const thoughtText = parsed.thought || `Action: ${parsed.action}`;

      return {
        thought: thoughtText,
        cleanContent: remaining,
      };
    }
  } catch {
    // Not valid JSON, return as-is
  }

  return { thought: null, cleanContent: content };
}

export function ChatMessage({ message }: ChatMessageProps) {
  const [isThoughtExpanded, setIsThoughtExpanded] = useState(false);

  const isUser = message.role === 'user';
  const isToolMessage = message.role === 'tool';
  const isToolCallMessage = message.tool_calls && message.tool_calls.length > 0;
  const hasContent = message.content && message.content.trim().length > 0;

  // Extract thought/reasoning block from assistant messages
  const { thought, cleanContent } = !isUser && hasContent
    ? extractThoughtBlock(message.content)
    : { thought: null, cleanContent: message.content };

  // Don't render tool result messages - they're internal
  if (isToolMessage) return null;

  // Render tool call messages as a simple status line (no bubble)
  if (isToolCallMessage && !hasContent) {
    const toolName = message.tool_calls![0].function.name;
    const displayName = toolName === 'generate_image' ? 'Used image generation tool' : `Called ${toolName}`;

    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <div className="flex-1 h-px bg-border" />
        <span className="flex items-center gap-1.5">
          <span className="animate-pulse">🌿</span>
          {displayName}...
        </span>
        <div className="flex-1 h-px bg-border" />
      </div>
    );
  }

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <Avatar className="h-8 w-8 flex-shrink-0">
        <AvatarFallback className={`text-sm font-semibold ${isUser ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground'}`}>
          {isUser ? 'U' : 'AI'}
        </AvatarFallback>
      </Avatar>

      <div className={`flex flex-col gap-2 max-w-[80%] ${isUser ? 'items-end' : 'items-start'}`}>
        {/* Collapsible thought/reasoning block */}
        {thought && (
          <button
            onClick={() => setIsThoughtExpanded(!isThoughtExpanded)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            {isThoughtExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>Model reasoning</span>
          </button>
        )}
        {thought && isThoughtExpanded && (
          <div className="text-xs text-muted-foreground bg-muted border border-border rounded px-3 py-2 italic">
            {thought}
          </div>
        )}

        <Card className={`px-4 py-2 shadow-sm ${isUser ? 'bg-primary text-primary-foreground' : 'bg-white dark:bg-white/10 border-border'}`}>
          {isUser ? (
            <p className="text-sm whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="text-sm">
              <ReactMarkdown
                components={{
                  p: ({ children }) => <p className="my-1 leading-relaxed">{children}</p>,
                  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                  em: ({ children }) => <em className="italic">{children}</em>,
                  ul: ({ children }) => <ul className="my-1 ml-4 list-disc">{children}</ul>,
                  ol: ({ children }) => <ol className="my-1 ml-4 list-decimal">{children}</ol>,
                  li: ({ children }) => <li className="my-0.5">{children}</li>,
                  code: ({ children, className }) => {
                    const isBlock = className?.includes('language-');
                    return isBlock ? (
                      <code className="block my-2 p-2 bg-muted rounded text-xs overflow-x-auto">{children}</code>
                    ) : (
                      <code className="px-1 py-0.5 bg-muted rounded text-xs">{children}</code>
                    );
                  },
                  pre: ({ children }) => <pre className="my-2">{children}</pre>,
                  a: ({ href, children }) => <a href={href} className="text-primary underline hover:text-primary/80">{children}</a>,
                  h1: ({ children }) => <h1 className="text-lg font-semibold my-2">{children}</h1>,
                  h2: ({ children }) => <h2 className="text-base font-semibold my-2">{children}</h2>,
                  h3: ({ children }) => <h3 className="text-sm font-semibold my-1">{children}</h3>,
                  blockquote: ({ children }) => <blockquote className="border-l-2 border-border pl-3 my-2 italic text-muted-foreground">{children}</blockquote>,
                }}
              >
                {cleanContent}
              </ReactMarkdown>
            </div>
          )}
        </Card>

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
                <div key={idx} className="relative w-full rounded-lg overflow-hidden border border-border shadow-sm">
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

        <span className="text-xs text-muted-foreground/70">
          {new Date(message.timestamp).toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}
