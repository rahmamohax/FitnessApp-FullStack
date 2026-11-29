/**
 * Unified API Response Envelope matching BuildingBlocks.Shared.Responses.ApiResponse<T>
 */
export interface ApiResponse<T> {
  isSuccess: boolean;
  message: string;
  data: T | null;
  errors?: Record<string, string[]>;
  statusCode: number;
  timestamp: string;
}

/**
 * Unified Paginated Envelope matching BuildingBlocks.Shared.Results.Pagination.PaginatedResult<T>
 */
export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginationRequest {
  page?: number;
  pageSize?: number;
}
