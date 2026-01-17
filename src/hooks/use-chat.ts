import { useState, useCallback, useEffect } from 'react';
import { ChatMessage, Conversation, ChatState } from '@/types/chat';
import { useLocalStorage } from './use-local-storage';
import { createNewConversation } from '@/lib/storage';

const INITIAL_STATE: ChatState = {
  conversations: [],
  activeConversationId: null,
  isLoading: false,
  error: null,
};

export function useChat() {
  const [state, setState, isStorageLoaded] = useLocalStorage<ChatState>('ai-image-chat-state', INITIAL_STATE);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConversation = state.conversations.find(
    (c) => c.id === state.activeConversationId
  );

  const createConversation = useCallback(() => {
    const newConv = createNewConversation();
    setState((prev) => ({
      ...prev,
      conversations: [...prev.conversations, newConv],
      activeConversationId: newConv.id,
    }));
    return newConv.id;
  }, [setState]);

  // Initialize conversation if none exists (only after localStorage is loaded)
  useEffect(() => {
    if (isStorageLoaded && state.conversations.length === 0) {
      createConversation();
    }
  }, [isStorageLoaded, state.conversations.length, createConversation]);

  const addMessage = useCallback(
    (conversationId: string, message: Omit<ChatMessage, 'id' | 'timestamp'>) => {
      const newMessage: ChatMessage = {
        ...message,
        id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: Date.now(),
      };

      setState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((conv) =>
          conv.id === conversationId
            ? {
                ...conv,
                messages: [...conv.messages, newMessage],
                updatedAt: Date.now(),
              }
            : conv
        ),
      }));

      return newMessage;
    },
    [setState]
  );

  const sendMessage = useCallback(
    async (content: string) => {
      if (!activeConversation) {
        setError('No active conversation');
        return;
      }

      const convId = activeConversation.id;
      // Capture current messages BEFORE state update
      const currentMessages = activeConversation.messages;

      console.log('\n💬 [CLIENT] Sending message:', content);

      setIsLoading(true);
      setError(null);

      try {
        // Add user message
        const userMessage = addMessage(convId, {
          role: 'user',
          content,
        });

        console.log('[CLIENT] User message added to state');

        // Build messages for API using captured messages + new user message
        // (Don't read from state here - it's stale after addMessage)
        const allMessages = [...currentMessages, userMessage];

        // Keep URL-based images in context (they're small strings)
        // Only strip base64 images to avoid token overflow
        const messagesForAPI = allMessages.map((msg) => ({
          ...msg,
          images: msg.images?.filter((img) => !img.startsWith('data:')),
        }));

        // Find the most recent image URL for modifications
        const lastImageUrl = [...allMessages]
          .reverse()
          .find((msg) => msg.images && msg.images.length > 0)
          ?.images?.[0];

        console.log('[CLIENT] Calling /api/chat with', messagesForAPI.length, 'messages');
        if (lastImageUrl) {
          console.log('[CLIENT] Last image URL available for modifications:', {
            type: lastImageUrl.startsWith('data:') ? 'base64' : 'url',
            length: lastImageUrl.length,
          });
        }

        // Call API route - server handles tool execution
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: messagesForAPI,
            lastImageUrl, // Send most recent image URL separately
          }),
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const data = await response.json();

        console.log('[CLIENT] Response received:', {
          hasIntermediateMessages: !!data.intermediateMessages,
          intermediateCount: data.intermediateMessages?.length || 0,
          hasImages: !!data.images,
          imageCount: data.images?.length || 0,
          contentLength: data.content?.length || 0,
        });

        // If there are intermediate messages (tool calls), add them
        if (data.intermediateMessages) {
          console.log('[CLIENT] Adding', data.intermediateMessages.length, 'intermediate messages');
          for (const msg of data.intermediateMessages) {
            addMessage(convId, {
              role: msg.role,
              content: msg.content || '',
              tool_calls: msg.tool_calls,
              tool_call_id: msg.tool_call_id,
              name: msg.name,
            });
          }
        }

        // Add final assistant response with images (for UI display)
        addMessage(convId, {
          role: 'assistant',
          content: data.content,
          images: data.images,
        });

        console.log('[CLIENT] Message flow complete ✅\n');
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        setError(errorMessage);
        console.error('[CLIENT] ❌ Chat error:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [activeConversation, addMessage]
  );

  const clearConversation = useCallback(() => {
    if (state.activeConversationId) {
      setState((prev) => ({
        ...prev,
        conversations: prev.conversations.filter(
          (c) => c.id !== state.activeConversationId
        ),
        activeConversationId: null,
      }));
      // Create a new conversation immediately
      setTimeout(() => createConversation(), 0);
    }
  }, [state.activeConversationId, setState, createConversation]);

  return {
    conversations: state.conversations,
    activeConversation,
    isLoading,
    isReady: isStorageLoaded,
    error,
    sendMessage,
    createConversation,
    clearConversation,
  };
}
