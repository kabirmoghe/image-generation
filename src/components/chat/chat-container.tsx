'use client';

import { useEffect, useRef } from 'react';
import { useChat } from '@/hooks/use-chat';
import { ChatMessage } from './chat-message';
import { ChatInput } from './chat-input';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';

export function ChatContainer() {
  const {
    activeConversation,
    isLoading,
    isReady,
    error,
    sendMessage,
    clearConversation,
  } = useChat();

  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages arrive or loading state changes
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages, isLoading]);

  // Don't render until localStorage is loaded (prevents hydration mismatch)
  if (!isReady) {
    return (
      <div className="flex flex-col h-screen max-w-4xl mx-auto bg-background">
        <div className="flex items-center justify-between p-4 border-b border-border bg-background">
          <h1 className="text-xl font-semibold text-foreground">AI Image Studio</h1>
        </div>
        <div className="flex-1 flex items-center justify-center bg-background">
          <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen max-w-4xl mx-auto bg-background">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border bg-background">
        <h1 className="text-xl font-semibold text-foreground">AI Image Studio</h1>
        <Button variant="outline" onClick={clearConversation} className="text-sm">
          Clear Chat
        </Button>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4 bg-background">
        <div>
          {activeConversation?.messages.length === 0 && (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <p className="text-center">Start a conversation by describing an image you'd like to create ✨</p>
            </div>
          )}

          <div className="flex flex-col gap-4">
            {activeConversation?.messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))}
          </div>

          {isLoading && (
            <div className="flex items-center gap-2 text-muted-foreground text-sm mt-4">
              <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
              <span>Creating something beautiful...</span>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
              Error: {error}
            </div>
          )}

          {/* Scroll anchor */}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <ChatInput onSend={sendMessage} disabled={isLoading} />
    </div>
  );
}
