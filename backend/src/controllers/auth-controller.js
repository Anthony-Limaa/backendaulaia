import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

/**
 * Controlador para manejo de autenticación
 */
export class AuthController {
  /**
   * Registra un nuevo usuario
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async register(req, res) {
    try {
      const { email, username, password, full_name, career, role = 'student' } = req.body;

      const result = await AuthService.register({
        email,
        username,
        password,
        full_name,
        career,
        role,
        is_active: true
      });

      logger.info('Usuario registrado exitosamente:', {
        userId: result.user.id,
        email: result.user.email,
        career: result.user.career,
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });

      res.status(201).json({
        success: true,
        message: 'Usuario registrado exitosamente',
        user: result.user,
        token: result.token,
        refreshToken: result.refreshToken
      });
    } catch (error) {
      logger.error('Error en controlador de registro:', {
        error: error.message,
        email: req.body.email,
        ip: req.ip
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
  }

  /**
   * Inicia sesión de usuario
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async login(req, res) {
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
      } else if (error.message.includes('Solo se permiten') || error.message.includes('Dominios autorizados')) {
        res.status(400).json({
          error: error.message
        });
      } else {
        res.status(500).json({
          error: 'Error interno del servidor'
        });
      }
    }
  }

  /**
   * Refresca el token de acceso
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async refreshToken(req, res) {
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
  }

  /**
   * Cierra la sesión del usuario
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async logout(req, res) {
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
  }

  /**
   * Obtiene información del usuario autenticado
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getMe(req, res) {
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
  }

  /**
   * Cambia la contraseña del usuario autenticado
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async changePassword(req, res) {
    try {
      const { currentPassword, newPassword } = req.body;

      await AuthService.changePassword(req.user.id, currentPassword, newPassword);

      logger.info('Contraseña cambiada exitosamente:', {
        userId: req.user.id,
        email: req.user.email
      });

      res.json({
        success: true,
        message: 'Contraseña cambiada exitosamente'
      });
    } catch (error) {
      logger.error('Error cambiando contraseña:', {
        error: error.message,
        userId: req.user.id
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
  }

  /**
   * Lista todos los usuarios (solo administradores)
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async listUsers(req, res) {
    try {
      const users = await AuthService.listUsers();

      logger.info('Lista de usuarios obtenida por admin:', {
        adminId: req.user.id,
        adminEmail: req.user.email,
        usersCount: users.length
      });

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
  }
}