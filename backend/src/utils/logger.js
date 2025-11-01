import winston from 'winston';
import { environment } from '../config/environment.js';

// Formato personalizado para logs
const customFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? `\n${JSON.stringify(meta, null, 2)}` : '';
    return `${timestamp} [${level.toUpperCase()}]: ${message}${metaStr}`;
  })
);

// Transportes de logs
const transports = [];

// Archivo de errores (siempre activo)
transports.push(
  new winston.transports.File({
    filename: `${environment.LOG_DIR}/error.log`,
    level: 'error',
    maxsize: 5242880, // 5MB
    maxFiles: 5,
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    )
  })
);

// Archivo de logs combinados
transports.push(
  new winston.transports.File({
    filename: `${environment.LOG_DIR}/combined.log`,
    maxsize: 5242880, // 5MB
    maxFiles: 5,
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    )
  })
);

// Consola en desarrollo
if (environment.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
        winston.format.printf(({ level, message, timestamp }) => {
          return `${timestamp} [${level}]: ${message}`;
        })
      )
    })
  );
}

// Crear logger
const logger = winston.createLogger({
  level: environment.LOG_LEVEL,
  format: customFormat,
  transports,
  exitOnError: false
});

// Función para logging estructurado de actividades de usuario
logger.userActivity = (userId, action, details = {}) => {
  logger.info('User activity', {
    userId,
    action,
    details,
    category: 'USER_ACTIVITY'
  });
};

// Función para logging de consultas de IA
logger.aiQuery = (userId, query, responseTime, metadata = {}) => {
  logger.info('AI Query processed', {
    userId,
    query: environment.NODE_ENV === 'production' ? '[REDACTED]' : query,
    responseTime,
    metadata,
    category: 'AI_QUERY'
  });
};

// Función para logging de errores de IA
logger.aiError = (userId, error, query = null, context = null) => {
  logger.error('AI Error', {
    userId,
    error: error.message,
    query: environment.NODE_ENV === 'production' ? '[REDACTED]' : query,
    context: environment.NODE_ENV === 'production' ? '[REDACTED]' : context,
    stack: error.stack,
    category: 'AI_ERROR'
  });
};

// Función para logging de operaciones de recursos
logger.resourceOperation = (operation, userId, resourceId, details = {}) => {
  logger.info('Resource operation', {
    operation,
    userId,
    resourceId,
    details,
    category: 'RESOURCE_OPERATION'
  });
};

// Función para logging de seguridad
logger.securityEvent = (event, userId, details = {}) => {
  logger.warn('Security event', {
    event,
    userId,
    details,
    category: 'SECURITY'
  });
};

// Función para logging de rendimiento
logger.performance = (operation, duration, details = {}) => {
  logger.info('Performance metric', {
    operation,
    duration,
    details,
    category: 'PERFORMANCE'
  });
};

export default logger;