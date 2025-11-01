import { ChatService } from '../services/chat-service.js';
import logger from '../utils/logger.js';

/**
 * Controlador para manejo del chat RAG
 */
export class ChatController {
  /**
   * Procesa una consulta del usuario
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async processQuery(req, res) {
    try {
      const chatResponse = await ChatService.processQuery(
        req.body.query,
        {
          documentIds: req.body.documentIds,
          context: req.body.context,
          userId: req.user?.id,
          maxTokens: req.body.maxTokens,
          temperature: req.body.temperature
        }
      );

      logger.info('Consulta procesada exitosamente:', {
        userId: req.user?.id,
        queryLength: req.body.query.length,
        responseLength: chatResponse.response.length,
        sourcesCount: chatResponse.sources?.length || 0,
        ip: req.ip
      });

      res.json({
        success: true,
        response: chatResponse.response,
        sources: chatResponse.sources || [],
        context_used: chatResponse.context_used,
        query_id: chatResponse.query_id
      });
    } catch (error) {
      logger.error('Error en controlador procesando consulta de chat:', {
        error: error.message,
        userId: req.user?.id,
        query: req.body.query?.substring(0, 100),
        ip: req.ip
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
  }

  /**
   * Obtiene el historial de consultas del usuario
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getHistory(req, res) {
    try {
      const history = await ChatService.getQueryHistory(
        req.user.id,
        req.query
      );

      res.json({
        success: true,
        data: history,
        pagination: {
          limit: req.query.limit || 20,
          offset: req.query.offset || 0,
          total: history.length
        }
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo historial de consultas:', {
        error: error.message,
        userId: req.user.id,
        pagination: req.query,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Obtiene una consulta específica del historial
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getQueryById(req, res) {
    try {
      const query = await ChatService.getQueryById(req.params.queryId, req.user.id);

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
      logger.error('Error en controlador obteniendo consulta específica:', {
        error: error.message,
        userId: req.user.id,
        queryId: req.params.queryId,
        ip: req.ip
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
  }

  /**
   * Elimina una consulta del historial
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async deleteQuery(req, res) {
    try {
      await ChatService.deleteQuery(req.params.queryId, req.user.id);

      logger.info('Consulta eliminada del historial:', {
        userId: req.user.id,
        queryId: req.params.queryId,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Consulta eliminada del historial'
      });
    } catch (error) {
      logger.error('Error en controlador eliminando consulta del historial:', {
        error: error.message,
        userId: req.user.id,
        queryId: req.params.queryId,
        ip: req.ip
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
  }

  /**
   * Obtiene estadísticas de uso del chat
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getChatStats(req, res) {
    try {
      const stats = await ChatService.getChatStats(req.user?.id);

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo estadísticas del chat:', {
        error: error.message,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
}