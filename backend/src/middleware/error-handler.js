import logger from '../utils/logger.js';
import { environment } from '../config/environment.js';

/**
 * Middleware personalizado para manejo de errores
 */
const errorHandler = (err, req, res, next) => {
  // Información básica del error
  const errorInfo = {
    message: err.message || 'Error interno del servidor',
    stack: environment.NODE_ENV === 'development' ? err.stack : undefined,
    statusCode: err.statusCode || 500,
    code: err.code || 'INTERNAL_ERROR',
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.id
  };

  // Logging del error
  logger.error('Error en aplicación:', errorInfo);

  // Preparar respuesta para el cliente
  const clientResponse = {
    success: false,
    error: errorInfo.message,
    timestamp: errorInfo.timestamp
  };

  // Incluir detalles adicionales en desarrollo
  if (environment.NODE_ENV === 'development') {
    clientResponse.stack = errorInfo.stack;
    clientResponse.code = errorInfo.code;
    clientResponse.path = errorInfo.path;
  }

  // Manejar diferentes tipos de errores
  if (err.name === 'ValidationError') {
    clientResponse.details = err.details;
    errorInfo.statusCode = 400;
  } else if (err.name === 'UnauthorizedError') {
    errorInfo.statusCode = 401;
  } else if (err.name === 'ForbiddenError') {
    errorInfo.statusCode = 403;
  } else if (err.name === 'NotFoundError') {
    errorInfo.statusCode = 404;
  } else if (err.name === 'SyntaxError' && err.status === 400 && 'body' in err) {
    clientResponse.error = 'Datos JSON malformados';
    errorInfo.statusCode = 400;
  }

  // Enviar respuesta
  res.status(errorInfo.statusCode).json(clientResponse);
};

/**
 * Middleware para manejar errores 404 de rutas no encontradas
 */
export const notFoundHandler = (req, res) => {
  const error = new Error(`Ruta no encontrada: ${req.originalUrl}`);
  error.statusCode = 404;
  error.code = 'ROUTE_NOT_FOUND';

  logger.warn('Ruta no encontrada:', {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  });

  res.status(404).json({
    success: false,
    error: 'Ruta no encontrada',
    path: req.originalUrl,
    method: req.method
  });
};

/**
 * Middleware para manejar errores de método HTTP no permitido
 */
export const methodNotAllowedHandler = (req, res) => {
  logger.warn('Método HTTP no permitido:', {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip
  });

  res.status(405).json({
    success: false,
    error: 'Método HTTP no permitido',
    allowedMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    receivedMethod: req.method
  });
};

/**
 * Middleware para capturar errores síncronos no manejados
 */
export const uncaughtExceptionHandler = (error) => {
  logger.error('Uncaught Exception:', {
    error: error.message,
    stack: error.stack,
    type: 'UNCAUGHT_EXCEPTION'
  });

  // En producción, reiniciar el proceso después de un tiempo
  if (environment.NODE_ENV === 'production') {
    setTimeout(() => {
      process.exit(1);
    }, 1000);
  }
};

/**
 * Middleware para capturar promesas rechazadas no manejadas
 */
export const unhandledRejectionHandler = (reason, promise) => {
  logger.error('Unhandled Promise Rejection:', {
    reason: reason?.message || reason,
    stack: reason?.stack,
    type: 'UNHANDLED_REJECTION',
    promise: promise.toString()
  });

  // En producción, salir después de un tiempo
  if (environment.NODE_ENV === 'production') {
    setTimeout(() => {
      process.exit(1);
    }, 1000);
  }
};

export default errorHandler;