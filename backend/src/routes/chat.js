import express from 'express';
import Joi from 'joi';
import { ChatService } from '../services/chat-service.js';
import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

const router = express.Router();

/**
 * Esquemas de validación
 */
const chatQuerySchema = Joi.object({
  query: Joi.string().min(3).max(1000).required().messages({
    'string.min': 'La consulta debe tener al menos 3 caracteres',
    'string.max': 'La consulta no puede exceder 1000 caracteres',
    'any.required': 'La consulta es requerida'
  }),
  documentIds: Joi.array().items(Joi.number().integer().positive()).optional().messages({
    'array.items': 'Los IDs de documentos deben ser números enteros positivos'
  }),
  context: Joi.string().max(500).allow('').optional().messages({
    'string.max': 'El contexto no puede exceder 500 caracteres'
  }),
  maxTokens: Joi.number().integer().min(100).max(2000).optional().default(500).messages({
    'number.integer': 'maxTokens debe ser un número entero',
    'number.min': 'maxTokens debe ser al menos 100',
    'number.max': 'maxTokens no puede ser mayor a 2000'
  }),
  temperature: Joi.number().min(0).max(2).optional().default(0.7).messages({
    'number.min': 'temperature debe ser al menos 0',
    'number.max': 'temperature no puede ser mayor a 2'
  })
});

const getHistorySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).optional().default(20).messages({
    'number.integer': 'limit debe ser un número entero',
    'number.min': 'limit debe ser al menos 1',
    'number.max': 'limit no puede ser mayor a 100'
  }),
  offset: Joi.number().integer().min(0).optional().default(0).messages({
    'number.integer': 'offset debe ser un número entero',
    'number.min': 'offset no puede ser negativo'
  })
});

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
 * Middleware para verificar autenticación requerida
 */
const requireAuth = async (req, res, next) => {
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

    req.user = user;
    next();
  } catch (error) {
    logger.error('Error verificando autenticación:', {
      error: error.message
    });
    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
};

/**
 * POST /api/chat
 * Envía una consulta al sistema RAG
 */
router.post('/', optionalAuth, async (req, res) => {
  try {
    const { error, value } = chatQuerySchema.validate(req.body);

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Datos de consulta inválidos',
        details: errors
      });
    }

    // Verificar que haya documentos disponibles si se especifican IDs específicos
    if (value.documentIds && value.documentIds.length > 0) {
      // Aquí se podría verificar que los documentos existen y son accesibles
      // Por ahora, se deja la validación al servicio
    }

    const chatResponse = await ChatService.processQuery(
      value.query,
      {
        documentIds: value.documentIds,
        context: value.context,
        userId: req.user?.id,
        maxTokens: value.maxTokens,
        temperature: value.temperature
      }
    );

    logger.info('Consulta procesada exitosamente:', {
      userId: req.user?.id,
      queryLength: value.query.length,
      responseLength: chatResponse.response.length,
      sourcesCount: chatResponse.sources?.length || 0
    });

    res.json({
      success: true,
      response: chatResponse.response,
      sources: chatResponse.sources || [],
      context_used: chatResponse.context_used,
      query_id: chatResponse.query_id
    });
  } catch (error) {
    logger.error('Error procesando consulta de chat:', {
      error: error.message,
      userId: req.user?.id,
      query: req.body.query?.substring(0, 100)
    });

    // Verificar si el error es específico del servicio de IA
    if (error.message.includes('GEMINI_API_KEY no está configurada') ||
        error.message.includes('Error de API de Gemini') ||
        error.message.includes('No se recibió respuesta válida de Gemini')) {
      res.status(503).json({
        error: 'Servicio de IA temporalmente no disponible'
      });
    } else if (error.message.includes('No hay documentos disponibles')) {
      res.status(503).json({
        error: 'No hay documentos disponibles para responder tu consulta'
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * GET /api/chat/history
 * Obtiene el historial de consultas del usuario
 */
router.get('/history', requireAuth, async (req, res) => {
  try {
    const { error, value } = getHistorySchema.validate(req.query);

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Parámetros de consulta inválidos',
        details: errors
      });
    }

    const history = await ChatService.getQueryHistory(
      req.user.id,
      {
        limit: value.limit,
        offset: value.offset
      }
    );

    res.json({
      success: true,
      data: history,
      pagination: {
        limit: value.limit,
        offset: value.offset,
        total: history.length // En una implementación real, esto vendría de la consulta
      }
    });
  } catch (error) {
    logger.error('Error obteniendo historial de consultas:', {
      error: error.message,
      userId: req.user.id,
      pagination: req.query
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/chat/history/:queryId
 * Obtiene una consulta específica del historial
 */
router.get('/history/:queryId', requireAuth, async (req, res) => {
  try {
    const queryId = req.params.queryId;

    if (!queryId || queryId.trim().length === 0) {
      return res.status(400).json({
        error: 'ID de consulta inválido'
      });
    }

    const query = await ChatService.getQueryById(queryId, req.user.id);

    if (!query) {
      return res.status(404).json({
        error: 'Consulta no encontrada'
      });
    }

    res.json({
      success: true,
      data: query
    });
  } catch (error) {
    logger.error('Error obteniendo consulta específica:', {
      error: error.message,
      userId: req.user.id,
      queryId: req.params.queryId
    });

    if (error.message.includes('no encontrada')) {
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
 * DELETE /api/chat/history/:queryId
 * Elimina una consulta del historial
 */
router.delete('/history/:queryId', requireAuth, async (req, res) => {
  try {
    const queryId = req.params.queryId;

    if (!queryId || queryId.trim().length === 0) {
      return res.status(400).json({
        error: 'ID de consulta inválido'
      });
    }

    await ChatService.deleteQuery(queryId, req.user.id);

    logger.info('Consulta eliminada del historial:', {
      userId: req.user.id,
      queryId: queryId
    });

    res.json({
      success: true,
      message: 'Consulta eliminada del historial'
    });
  } catch (error) {
    logger.error('Error eliminando consulta del historial:', {
      error: error.message,
      userId: req.user.id,
      queryId: req.params.queryId
    });

    if (error.message.includes('no encontrada')) {
      res.status(404).json({
        error: error.message
      });
    } else if (error.message.includes('No tienes permiso')) {
      res.status(403).json({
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
 * GET /api/chat/stats
 * Obtiene estadísticas de uso del chat
 */
router.get('/stats', optionalAuth, async (req, res) => {
  try {
    const userId = req.user?.id;

    const stats = await ChatService.getChatStats(userId);

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('Error obteniendo estadísticas del chat:', {
      error: error.message,
      userId: req.user?.id
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

export default router;