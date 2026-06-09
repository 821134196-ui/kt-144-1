import { Response } from 'express';

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export function success<T>(res: Response, data: T, statusCode = 200): Response<ApiResponse<T>> {
  return res.status(statusCode).json({
    success: true,
    data,
  });
}

export function successWithPagination<T>(
  res: Response,
  data: T,
  pagination: { page: number; pageSize: number; total: number },
  statusCode = 200,
): Response<ApiResponse<T>> {
  const totalPages = Math.ceil(pagination.total / pagination.pageSize) || 1;
  return res.status(statusCode).json({
    success: true,
    data,
    pagination: {
      ...pagination,
      totalPages,
    },
  });
}
