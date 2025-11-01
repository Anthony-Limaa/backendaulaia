import express from 'express';
import Joi from 'joi';
import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

/**
 * Esquemas de validación
 */
const registerSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'El email debe tener un formato válido',
    'any.required': 'El email es requerido'
  }),
  username: Joi.string().alphanum().min(3).max(30).required().messages({
    'string.alphanum': 'El nombre de usuario solo puede contener letras y números',
    'string.min': 'El nombre de usuario debe tener al menos 3 caracteres',
    'string.max': 'El nombre de usuario no puede exceder 30 caracteres',
    'any.required': 'El nombre de usuario es requerido'
  }),
  password: Joi.string().min(8).required().messages({
    'string.min': 'La contraseña debe tener al menos 8 caracteres',
    'any.required': 'La contraseña es requerida'
  }),
  full_name: Joi.string().min(2).max(100).required().messages({
    'string.min': 'El nombre completo debe tener al menos 2 caracteres',
    'string.max': 'El nombre completo no puede exceder 100 caracteres',
    'any.required': 'El nombre completo es requerido'
  }),
  career: Joi.string().min(2).max(50).required().messages({
    'string.min': 'La carrera debe tener al menos 2 caracteres',
    'string.max': 'La carrera no puede exceder 50 caracteres',
    'any.required': 'La carrera es requerida'
  }),
  role: Joi.string().valid('student', 'admin').default('student').messages({
    'any.only': 'El rol debe ser student o admin'
  })
});

const loginSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'El email debe tener un formato válido',
    'any.required': 'El email es requerido'
  }),
  password: Joi.string().required().messages({
    'any.required': 'La contraseña es requerida'
  })
});

const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'El refresh token es requerido'
  })
});

/**
 * Middleware de validación
 */
const validate = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Datos de entrada inválidos',
        details: errors
      });
    }
    next();
  };
};

/**
 * POST /api/auth/register
 * Registra un nuevo usuario (solo administradores)
 */
router.post('/register', authenticateToken, requireAdmin, validate(registerSchema), async (req, res) => {
  try {
    const { email, username, password, full_name, career } = req.body;

    // Verificar si el usuario ya existe
    const existingUser = await import('../models/user.js').then(m => m.User.findByEmail(email));
    if (existingUser) {
      return res.status(409).json({
        error: 'El email ya está registrado'
      });
    }

    // Crear usuario
    const result = await AuthService.register({
      email,
      username,
      password,
      full_name,
      career,
      is_active: true
    });

    logger.info('Usuario registrado exitosamente:', {
      userId: result.user.id,
      email: result.user.email,
      career: result.user.career
    });

    res.status(201).json({
      success: true,
      message: 'Usuario registrado exitosamente',
      user: result.user,
      token: result.token,
      refreshToken: result.refreshToken
    });
  } catch (error) {
    logger.error('Error en registro de usuario:', {
      error: error.message,
      email: req.body.email
    });

    if (error.message.includes('ya existe')) {
      res.status(409).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * POST /api/auth/login
 * Inicia sesión de usuario
 */
router.post('/login', validate(loginSchema), async (req, res) => {
  try {
    const { email, password } = req.body;

    const result = await AuthService.login(email, password);

    logger.info('Usuario inició sesión:', {
      userId: result.user.id,
      email: result.user.email,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({
      success: true,
      message: 'Inicio de sesión exitoso',
      user: result.user,
      token: result.token,
      refreshToken: result.refreshToken
    });
  } catch (error) {
    logger.warn('Intento de login fallido:', {
      email: req.body.email,
      ip: req.ip,
      error: error.message
    });

    if (error.message.includes('Credenciales inválidas') || error.message.includes('Cuenta desactivada')) {
      res.status(401).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * POST /api/auth/refresh
 * Refresca el token de acceso
 */
router.post('/refresh', validate(refreshTokenSchema), async (req, res) => {
  try {
    const { refreshToken } = req.body;

    const result = await AuthService.refreshToken(refreshToken);

    logger.info('Token refrescado exitosamente');

    res.json({
      success: true,
      message: 'Token refrescado exitosamente',
      token: result.token,
      refreshToken: result.refreshToken
    });
  } catch (error) {
    logger.warn('Error refrescando token:', {
      error: error.message,
      ip: req.ip
    });

    res.status(401).json({
      error: 'Token inválido o expirado'
    });
  }
});

/**
 * POST /api/auth/logout
 * Cierra la sesión del usuario
 */
router.post('/logout', validate(refreshTokenSchema), async (req, res) => {
  try {
    const { refreshToken } = req.body;

    await AuthService.logout(refreshToken);

    logger.info('Usuario cerró sesión exitosamente');

    res.json({
      success: true,
      message: 'Sesión cerrada exitosamente'
    });
  } catch (error) {
    logger.error('Error cerrando sesión:', {
      error: error.message
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/auth/me
 * Obtiene información del usuario autenticado
 */
router.get('/me', authenticateToken, async (req, res) => {
  try {
    res.json({
      success: true,
      user: req.user.toSafeJSON()
    });
  } catch (error) {
    logger.error('Error obteniendo información del usuario:', {
      error: error.message,
      userId: req.user?.id
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/auth/users
 * Lista todos los usuarios (solo administradores)
 */
router.get('/users', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const users = await AuthService.listUsers();

    res.json({
      success: true,
      users: users.map(user => user.toSafeJSON())
    });
  } catch (error) {
    logger.error('Error listando usuarios:', {
      error: error.message,
      adminId: req.user.id
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * POST /api/auth/change-password
 * Cambia la contraseña del usuario autenticado
 */
router.post('/change-password', async (req, res) => {
  try {
    // Obtener token del header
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
        error: 'Token inválido o usuario no encontrado'
      });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        error: 'La contraseña actual y nueva son requeridas'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        error: 'La nueva contraseña debe tener al menos 8 caracteres'
      });
    }

    await AuthService.changePassword(user.id, currentPassword, newPassword);

    logger.info('Contraseña cambiada exitosamente:', {
      userId: user.id,
      email: user.email
    });

    res.json({
      success: true,
      message: 'Contraseña cambiada exitosamente'
    });
  } catch (error) {
    logger.error('Error cambiando contraseña:', {
      error: error.message,
      userId: 'unknown'
    });

    if (error.message.includes('Contraseña actual incorrecta')) {
      res.status(400).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

export default router;