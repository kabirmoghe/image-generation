export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, any>;
      required?: string[];
    };
  };
}

export interface ToolExecutionResult {
  success: boolean;
  data?: any;
  error?: string;
  // Special flag for view_image tool - tells API route to inject image as multimodal content
  _viewImageUrl?: string;
}

export interface ImageGenerationParams {
  prompt: string;
  imageUrl?: string; // Optional: for modifying existing images
}
