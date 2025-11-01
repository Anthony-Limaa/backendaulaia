import logger from '../utils/logger.js';

/**
 * Middleware para logging de todas las requests HTTP
 */
export const requestLogger = (req, res, next) => {
  // Información básica de la request
  const requestInfo = {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    contentType: req.get('Content-Type'),
    contentLength: req.get('Content-Length'),
    timestamp: new Date().toISOString()
  };

  // Agregar información del usuario si está autenticado
  if (req.user) {
    requestInfo.userId = req.user.id;
    requestInfo.userEmail = req.user.email;
  }

  // Determinar el nivel de logging basado en el método HTTP
  const logLevel = getLogLevel(req.method);

  // Loggear la request
  logger[logLevel]('HTTP Request', requestInfo);

  // Capturar tiempo de respuesta
  const startTime = Date.now();

  // Función para loggear la respuesta
  const logResponse = () => {
    const duration = Date.now() - startTime;
    const responseInfo = {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      timestamp: new Date().toISOString()
    };

    // Agregar información del usuario si está disponible
    if (req.user) {
      responseInfo.userId = req.user.id;
    }

    // Determinar nivel de logging basado en el código de estado
    const responseLogLevel = getResponseLogLevel(res.statusCode);

    logger[responseLogLevel]('HTTP Response', responseInfo);

    // Loggear métricas de rendimiento para respuestas lentas
    if (duration > 5000) { // Más de 5 segundos
      logger.warn('Respuesta lenta detectada', {
        method: req.method,
        url: req.originalUrl,
        duration: `${duration}ms`,
        statusCode: res.statusCode,
        userId: req.user?.id
      });
    }
  };

  // Escuchar cuando la respuesta termine
  res.on('finish', logResponse);

  next();
};

/**
 * Determina el nivel de logging basado en el método HTTP
 */
const getLogLevel = (method) => {
  switch (method) {
    case 'POST':
    case 'PUT':
    case 'DELETE':
      return 'info';
    case 'GET':
    default:
      return 'debug';
  }
};

/**
 * Determina el nivel de logging basado en el código de estado HTTP
 */
const getResponseLogLevel = (statusCode) => {
  if (statusCode >= 500) {
    return 'error';
  } else if (statusCode >= 400) {
    return 'warn';
  } else if (statusCode >= 300) {
    return 'info';
  } else {
    return 'debug';
  }
};

/**
 * Middleware específico para logging de errores de seguridad
 */
export const securityLogger = (req, res, next) => {
  // Detectar posibles ataques o comportamiento sospechoso
  const suspiciousPatterns = [
    /union.*select/i,
    /script.*alert/i,
    /javascript:/i,
    /<script/i,
    /eval\(/i,
    /exec\(/i
  ];

  const checkSuspiciousContent = (content) => {
    if (typeof content === 'string') {
      return suspiciousPatterns.some(pattern => pattern.test(content));
    }
    return false;
  };

  // Verificar query parameters
  if (req.query && Object.values(req.query).some(checkSuspiciousContent)) {
    logger.securityEvent('SUSPICIOUS_QUERY_PARAMS', req.user?.id, {
      ip: req.ip,
      url: req.originalUrl,
      query: req.query,
      userAgent: req.get('User-Agent')
    });
  }

  // Verificar body content (si es JSON)
  if (req.body && typeof req.body === 'object') {
    const bodyString = JSON.stringify(req.body);
    if (checkSuspiciousContent(bodyString)) {
      logger.securityEvent('SUSPICIOUS_BODY_CONTENT', req.user?.id, {
        ip: req.ip,
        url: req.originalUrl,
        method: req.method,
        userAgent: req.get('User-Agent')
      });
    }
  }

  next();
};

/**
 * Middleware para logging de actividades de usuarios autenticados
 */
export const userActivityLogger = (req, res, next) => {
  // Solo loggear actividades de usuarios autenticados
  if (req.user) {
    const activity = {
      userId: req.user.id,
      email: req.user.email,
      action: `${req.method} ${req.path}`,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      timestamp: new Date().toISOString()
    };

    // Loggear actividad del usuario
    logger.userActivity(req.user.id, activity.action, {
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      url: req.originalUrl
    });
  }

  next();
};