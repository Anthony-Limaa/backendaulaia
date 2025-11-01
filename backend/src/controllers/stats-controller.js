import { StatsService } from '../services/stats-service.js';
import logger from '../utils/logger.js';

/**
 * Controlador para manejo de estadísticas
 */
export class StatsController {
  /**
   * Obtiene estadísticas generales del sistema
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getGeneralStats(req, res) {
    try {
      const userId = req.user?.id;

      logger.info('Solicitud de estadísticas generales:', {
        userId: userId,
        ip: req.ip
      });

      const stats = await StatsService.getGeneralStats(userId);

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo estadísticas generales:', {
        error: error.message,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Obtiene estadísticas específicas para una carrera
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getCareerStats(req, res) {
    try {
      const { careerName } = req.params;
      const userId = req.user?.id;

      logger.info('Solicitud de estadísticas por carrera:', {
        userId: userId,
        careerName: careerName,
        ip: req.ip
      });

      const stats = await StatsService.getCareerStats(careerName, userId);

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo estadísticas por carrera:', {
        error: error.message,
        userId: req.user?.id,
        careerName: req.params.careerName,
        ip: req.ip
      });

      if (error.message.includes('Carrera no encontrada')) {
        res.status(404).json({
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
   * Obtiene estadísticas personales del usuario autenticado
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getUserStats(req, res) {
    try {
      logger.info('Solicitud de estadísticas personales:', {
        userId: req.user.id,
        email: req.user.email,
        ip: req.ip
      });

      const stats = await StatsService.getUserStats(req.user.id);

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo estadísticas personales:', {
        error: error.message,
        userId: req.user.id,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Obtiene datos para el dashboard principal
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getDashboardData(req, res) {
    try {
      logger.info('Solicitud de datos del dashboard:', {
        userId: req.user.id,
        career: req.user.career,
        ip: req.ip
      });

      const dashboardData = await StatsService.getDashboardData(req.user.id, req.user.career);

      res.json({
        success: true,
        data: dashboardData
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo datos del dashboard:', {
        error: error.message,
        userId: req.user.id,
        career: req.user.career,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Obtiene tendencias de uso del sistema
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getUsageTrends(req, res) {
    try {
      const userId = req.user?.id;
      const days = parseInt(req.query.days) || 30;

      logger.info('Solicitud de tendencias:', {
        userId: userId,
        days: days,
        ip: req.ip
      });

      const trends = await StatsService.getUsageTrends(days, userId);

      res.json({
        success: true,
        data: trends,
        period: `${days} días`
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo tendencias:', {
        error: error.message,
        userId: req.user?.id,
        days: req.query.days,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
}