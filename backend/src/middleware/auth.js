import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

/**
 * Middleware para verificar autenticación JWT
 */
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Token de autenticación requerido'
      });
    }

    const token = authHeader.substring(7);
    const user = await AuthService.getUserFromToken(token);

    if (!user) {
      return res.status(401).json({
        error: 'Token inválido o expirado'
      });
    }

    req.user = user;
    next();
  } catch (error) {
    logger.error('Error en autenticación:', {
      error: error.message,
      ip: req.ip
    });

    res.status(401).json({
      error: 'Error de autenticación'
    });
  }
};

/**
 * Middleware para verificar rol de administrador
 */
export const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Autenticación requerida'
    });
  }

  if (req.user.role !== 'admin') {
    logger.securityEvent('UNAUTHORIZED_ADMIN_ACCESS', req.user.id, {
      attemptedRoute: req.originalUrl,
      userRole: req.user.role
    });

    return res.status(403).json({
      error: 'Acceso denegado. Se requieren privilegios de administrador.'
    });
  }

  next();
};

/**
 * Middleware para verificar rol de estudiante o superior
 */
export const requireStudent = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Autenticación requerida'
    });
  }

  if (!['student', 'admin'].includes(req.user.role)) {
    return res.status(403).json({
      error: 'Acceso denegado. Se requieren privilegios de estudiante o superior.'
    });
  }

  next();
};