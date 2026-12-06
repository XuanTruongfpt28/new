import { Request, Response, NextFunction } from 'express';

export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error('❌ [ERROR]:', err?.message || err);

  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({
      success: false,
      message: 'Origin not allowed',
    });
  }

  const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : 500;
  const isDev = process.env.NODE_ENV === 'development';

  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && !isDev ? 'Lỗi hệ thống (Internal Server Error)' : (err?.message || 'Internal Server Error'),
    stack: isDev ? err?.stack : undefined,
  });
};
