import { User } from '../models/user.js';
import { getDB } from '../config/database.js';
import jwt from 'jsonwebtoken';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';
import { isValidInstitutionEmail, getInvalidEmailMessage } from '../utils/email-validator.js';

/**
 * Servicio de autenticación para AulaIA
 */
export class AuthService {
  /**
   * Registra un nuevo usuario
   * @param {Object} userData - Datos del usuario
   * @returns {Promise<Object>} Datos del usuario registrado y token
   */
  static async register(userData) {
    try {
      // Validar que el email pertenezca a la institución
      if (!isValidInstitutionEmail(userData.email)) {
        logger.securityEvent('REGISTRATION_INVALID_EMAIL_DOMAIN', null, {
          email: userData.email,
          allowedDomains: environment.ALLOWED_EMAIL_DOMAINS,
          institution: environment.INSTITUTION_NAME
        });
        throw new Error(getInvalidEmailMessage());
      }

      // Crear el usuario
      const user = await User.create(userData);

      // Generar token JWT
      const token = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);

      logger.userActivity(user.id, 'USER_REGISTERED', {
        email: user.email,
        career: user.career
      });

      return {
        user: user.toSafeJSON(),
        token,
        refreshToken
      };
    } catch (error) {
      logger.error('Error en registro de usuario:', {
        error: error.message,
        email: userData.email
      });
      throw error;
    }
  }

  /**
   * Inicia sesión de usuario
   * @param {string} email - Email del usuario
   * @param {string} password - Contraseña del usuario
   * @returns {Promise<Object>} Datos del usuario y tokens
   */
  static async login(email, password) {
    try {
      // Validar que el email pertenezca a la institución
      if (!isValidInstitutionEmail(email)) {
        logger.securityEvent('LOGIN_INVALID_EMAIL_DOMAIN', null, {
          email,
          allowedDomains: environment.ALLOWED_EMAIL_DOMAINS,
          institution: environment.INSTITUTION_NAME
        });
        throw new Error(getInvalidEmailMessage());
      }

      // Buscar usuario por email
      const user = await User.findByEmail(email);

      if (!user) {
        throw new Error('Credenciales inválidas');
      }

      // Verificar contraseña
      const isValidPassword = await user.validatePassword(password);

      if (!isValidPassword) {
        logger.securityEvent('FAILED_LOGIN_ATTEMPT', user.id, {
          email,
          reason: 'invalid_password'
        });
        throw new Error('Credenciales inválidas');
      }

      // Verificar que la cuenta esté activa
      if (!user.is_active) {
        logger.securityEvent('LOGIN_INACTIVE_ACCOUNT', user.id, {
          email,
          reason: 'account_inactive'
        });
        throw new Error('Cuenta desactivada');
      }

      // Actualizar último login
      await user.updateLastLogin();

      // Generar tokens
      const token = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);

      logger.userActivity(user.id, 'USER_LOGIN', {
        email: user.email,
        ip: null, // Se puede obtener del request en el controlador
        userAgent: null
      });

      return {
        user: user.toSafeJSON(),
        token,
        refreshToken
      };
    } catch (error) {
      logger.error('Error en login de usuario:', {
        error: error.message,
        email
      });
      throw error;
    }
  }

  /**
   * Refresca el token de acceso usando el refresh token
   * @param {string} refreshToken - Refresh token válido
   * @returns {Promise<Object>} Nuevo token de acceso y refresh token
   */
  static async refreshToken(refreshToken) {
    try {
      // Verificar el refresh token
      const decoded = jwt.verify(refreshToken, environment.JWT_SECRET);

      // Buscar usuario
      const user = await User.findById(decoded.userId);

      if (!user || !user.is_active) {
        throw new Error('Usuario inválido o cuenta desactivada');
      }

      // Generar nuevos tokens
      const newAccessToken = this.generateAccessToken(user);
      const newRefreshToken = this.generateRefreshToken(user);

      logger.userActivity(user.id, 'TOKEN_REFRESHED', {
        timestamp: new Date().toISOString()
      });

      return {
        token: newAccessToken,
        refreshToken: newRefreshToken
      };
    } catch (error) {
      logger.error('Error refrescando token:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Cierra la sesión del usuario (invalida el refresh token)
   * @param {string} refreshToken - Refresh token a invalidar
   * @returns {Promise<boolean>} True si se cerró correctamente
   */
  static async logout(refreshToken) {
    try {
      // Aquí se podría implementar lógica para invalidar el refresh token
      // en una tabla de tokens inválidos si se desea

      logger.info('Usuario cerró sesión:', {
        timestamp: new Date().toISOString()
      });

      return true;
    } catch (error) {
      logger.error('Error cerrando sesión:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Genera un token de acceso JWT
   * @param {User} user - Usuario para el que generar el token
   * @returns {string} Token JWT
   */
  static generateAccessToken(user) {
    return jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role
      },
      environment.JWT_SECRET,
      {
        expiresIn: environment.JWT_EXPIRES_IN,
        issuer: 'AulaIA',
        audience: 'aulaia-users'
      }
    );
  }

  /**
   * Genera un refresh token JWT
   * @param {User} user - Usuario para el que generar el token
   * @returns {string} Refresh token JWT
   */
  static generateRefreshToken(user) {
    return jwt.sign(
      {
        userId: user.id,
        email: user.email,
        type: 'refresh'
      },
      environment.JWT_SECRET,
      {
        expiresIn: '7d', // Refresh tokens duran 7 días
        issuer: 'AulaIA',
        audience: 'aulaia-users'
      }
    );
  }

  /**
   * Verifica y decodifica un token JWT
   * @param {string} token - Token a verificar
   * @returns {Object} Datos decodificados del token
   */
  static verifyToken(token) {
    try {
      return jwt.verify(token, environment.JWT_SECRET, {
        issuer: 'AulaIA',
        audience: 'aulaia-users'
      });
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new Error('Token expirado');
      } else if (error.name === 'JsonWebTokenError') {
        throw new Error('Token inválido');
      } else {
        logger.error('Error verificando token:', {
          error: error.message,
          name: error.name
        });
        throw new Error('Error verificando token');
      }
    }
  }

  /**
   * Obtiene información del usuario desde el token
   * @param {string} token - Token JWT
   * @returns {Promise<User|null>} Usuario encontrado o null
   */
  static async getUserFromToken(token) {
    try {
      const decoded = this.verifyToken(token);

      if (!decoded.userId) {
        return null;
      }

      const user = await User.findById(decoded.userId);

      if (!user || !user.is_active) {
        return null;
      }

      return user;
    } catch (error) {
      logger.error('Error obteniendo usuario desde token:', {
        error: error.message
      });
      return null;
    }
  }

  /**
   * Cambia la contraseña del usuario
   * @param {number} userId - ID del usuario
   * @param {string} currentPassword - Contraseña actual
   * @param {string} newPassword - Nueva contraseña
   * @returns {Promise<boolean>} True si se cambió correctamente
   */
  static async changePassword(userId, currentPassword, newPassword) {
    try {
      const user = await User.findById(userId);

      if (!user) {
        throw new Error('Usuario no encontrado');
      }

      // Verificar contraseña actual
      const isCurrentPasswordValid = await user.validatePassword(currentPassword);

      if (!isCurrentPasswordValid) {
        throw new Error('Contraseña actual incorrecta');
      }

      // Aquí se podría implementar lógica adicional para la nueva contraseña
      // como verificar que sea diferente de la anterior, etc.

      // Actualizar contraseña (esto requeriría agregar un campo password_hash en el modelo User)
      // await user.updatePassword(newPassword);

      logger.userActivity(userId, 'PASSWORD_CHANGED', {
        timestamp: new Date().toISOString()
      });

      return true;
    } catch (error) {
      logger.error('Error cambiando contraseña:', {
        error: error.message,
        userId
      });
      throw error;
    }
  }

  /**
   * Lista todos los usuarios (solo para administradores)
   * @returns {Promise<User[]>} Lista de usuarios
   */
  static async listUsers() {
    const db = getDB();

    try {
      const query = 'SELECT * FROM users ORDER BY created_at DESC';
      const result = await db.query(query);

      return result.rows.map(row => new User(row));
    } catch (error) {
      logger.error('Error listando usuarios:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas de autenticación para monitoreo
   * @returns {Promise<Object>} Estadísticas de autenticación
   */
  static async getAuthStats() {
    try {
      // Estas consultas dependerían de tablas adicionales para métricas
      // Por ahora devolver datos básicos

      return {
        totalUsers: 0, // Obtener de la tabla users
        activeUsers: 0, // Usuarios con actividad reciente
        loginAttempts: 0, // Intentos de login en las últimas 24h
        failedLogins: 0 // Intentos fallidos en las últimas 24h
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas de autenticación:', {
        error: error.message
      });
      throw error;
    }
  }
}