import express from 'express';
import { StatsService } from '../services/stats-service.js';
import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

const router = express.Router();

/**
 * Middleware para verificar autenticación opcional
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const user = await AuthService.getUserFromToken(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (error) {
    // Continuar sin usuario autenticado
    next();
  }
};

/**
 * GET /api/stats
 * Obtiene estadísticas generales del sistema
 */
router.get('/', optionalAuth, async (req, res) => {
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
    logger.error('Error obteniendo estadísticas generales:', {
      error: error.message,
      userId: req.user?.id
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/stats/career/:careerName
 * Obtiene estadísticas específicas para una carrera
 */
router.get('/career/:careerName', optionalAuth, async (req, res) => {
  try {
    const { careerName } = req.params;
    const userId = req.user?.id;

    if (!careerName || careerName.trim().length === 0) {
      return res.status(400).json({
        error: 'Nombre de carrera inválido'
      });
    }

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
    logger.error('Error obteniendo estadísticas por carrera:', {
      error: error.message,
      userId: req.user?.id,
      careerName: req.params.careerName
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
});

/**
 * GET /api/stats/user
 * Obtiene estadísticas personales del usuario autenticado
 */
router.get('/user', async (req, res) => {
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
        error: 'Token inválido o usuario no encontrado'
      });
    }

    logger.info('Solicitud de estadísticas personales:', {
      userId: user.id,
      email: user.email
    });

    const stats = await StatsService.getUserStats(user.id);

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('Error obteniendo estadísticas personales:', {
      error: error.message,
      userId: 'unknown'
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/stats/dashboard
 * Obtiene datos para el dashboard principal (usuarios autenticados)
 */
router.get('/dashboard', async (req, res) => {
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
        error: 'Token inválido o usuario no encontrado'
      });
    }

    logger.info('Solicitud de datos del dashboard:', {
      userId: user.id,
      career: user.career
    });

    const dashboardData = await StatsService.getDashboardData(user.id, user.career);

    res.json({
      success: true,
      data: dashboardData
    });
  } catch (error) {
    logger.error('Error obteniendo datos del dashboard:', {
      error: error.message,
      userId: 'unknown',
      career: 'unknown'
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/stats/trends
 * Obtiene tendencias de uso del sistema
 */
router.get('/trends', optionalAuth, async (req, res) => {
  try {
    const userId = req.user?.id;
    const days = parseInt(req.query.days) || 30; // Default: últimos 30 días

    if (days < 1 || days > 365) {
      return res.status(400).json({
        error: 'El rango de días debe estar entre 1 y 365'
      });
    }

    logger.info('Solicitud de tendencias:', {
      userId: userId,
      days: days
    });

    const trends = await StatsService.getUsageTrends(days, userId);

    res.json({
      success: true,
      data: trends,
      period: `${days} días`
    });
  } catch (error) {
    logger.error('Error obteniendo tendencias:', {
      error: error.message,
      userId: req.user?.id,
      days: req.query.days
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

export default router;