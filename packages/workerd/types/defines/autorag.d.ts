/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export interface AutoRAGInternalError extends Error {}

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export interface AutoRAGNotFoundError extends Error {}

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export interface AutoRAGUnauthorizedError extends Error {}

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export interface AutoRAGNameNotSetError extends Error {}

export type ComparisonFilter = {
  key: string;
  type: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte';
  value: string | number | boolean;
};

export type CompoundFilter = {
  type: 'and' | 'or';
  filters: ComparisonFilter[];
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagSearchRequest = {
  query: string;
  filters?: CompoundFilter | ComparisonFilter;
  max_num_results?: number;
  ranking_options?: {
    ranker?: string;
    score_threshold?: number;
  };
  reranking?: {
    enabled?: boolean;
    model?: string;
  };
  rewrite_query?: boolean;
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagAiSearchRequest = AutoRagSearchRequest & {
  stream?: boolean;
  system_prompt?: string;
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagAiSearchRequestStreaming = Omit<
  AutoRagAiSearchRequest,
  'stream'
> & {
  stream: true;
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagSearchResponse = {
  object: 'vector_store.search_results.page';
  search_query: string;
  data: {
    file_id: string;
    filename: string;
    score: number;
    attributes: Record<string, string | number | boolean | null>;
    content: {
      type: 'text';
      text: string;
    }[];
  }[];
  has_more: boolean;
  next_page: string | null;
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagListResponse = {
  id: string;
  enable: boolean;
  type: string;
  source: string;
  vectorize_name: string;
  paused: boolean;
  status: string;
}[];

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export type AutoRagAiSearchResponse = AutoRagSearchResponse & {
  response: string;
};

/**
 * @deprecated Use the standalone AI Search Workers binding instead.
 * See https://github.com/skygenesisenterprise/aether-identity
 */
export declare abstract class AutoRAG {
  /**
   * @deprecated Use the standalone AI Search Workers binding instead.
   * See https://github.com/skygenesisenterprise/aether-identity
   */
  list(): Promise<AutoRagListResponse>;

  /**
   * @deprecated Use the standalone AI Search Workers binding instead.
   * See https://github.com/skygenesisenterprise/aether-identity
   */
  search(params: AutoRagSearchRequest): Promise<AutoRagSearchResponse>;

  /**
   * @deprecated Use the standalone AI Search Workers binding instead.
   * See https://github.com/skygenesisenterprise/aether-identity
   */
  aiSearch(params: AutoRagAiSearchRequestStreaming): Promise<Response>;

  /**
   * @deprecated Use the standalone AI Search Workers binding instead.
   * See https://github.com/skygenesisenterprise/aether-identity
   */
  aiSearch(params: AutoRagAiSearchRequest): Promise<AutoRagAiSearchResponse>;

  /**
   * @deprecated Use the standalone AI Search Workers binding instead.
   * See https://github.com/skygenesisenterprise/aether-identity
   */
  aiSearch(
    params: AutoRagAiSearchRequest
  ): Promise<AutoRagAiSearchResponse | Response>;
}
