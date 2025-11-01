import { ResourceService } from '../services/resource-service.js';
import logger from '../utils/logger.js';

/**
 * Controlador para manejo de recursos académicos
 */
export class ResourcesController {
  /**
   * Sube un nuevo recurso académico
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async uploadResource(req, res) {
    try {
      const resource = await ResourceService.uploadResource(
        req.file,
        req.body,
        req.user.id
      );

      logger.info('Recurso subido exitosamente:', {
        resourceId: resource.id,
        uploaderId: req.user.id,
        filename: req.file.originalname,
        size: req.file.size,
        ip: req.ip
      });

      res.status(201).json({
        success: true,
        message: 'Recurso subido exitosamente',
        resource: {
          id: resource.id,
          original_filename: resource.original_filename,
          title: resource.title,
          career: resource.career,
          upload_date: resource.upload_date
        }
      });
    } catch (error) {
      logger.error('Error en controlador de subida de recurso:', {
        error: error.message,
        uploaderId: req.user?.id,
        filename: req.file?.originalname,
        ip: req.ip
      });

      if (error.message.includes('Tipo de archivo no soportado')) {
        res.status(400).json({
          error: error.message
        });
      } else if (error.message.includes('Archivo demasiado grande')) {
        res.status(413).json({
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
   * Lista recursos con filtros y paginación
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getResources(req, res) {
    try {
      const resources = await ResourceService.getResources(
        req.query,
        req.pagination || {}
      );

      // Obtener total para paginación (simplificado)
      const total = resources.length;

      res.json({
        success: true,
        data: resources,
        pagination: {
          limit: req.query.limit || 20,
          offset: req.query.offset || 0,
          total: total
        }
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo recursos:', {
        error: error.message,
        filters: req.query,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Obtiene un recurso específico por ID
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getResourceById(req, res) {
    try {
      const resource = await ResourceService.getResourceById(
        req.params.id,
        req.user?.id
      );

      res.json({
        success: true,
        data: resource
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo recurso por ID:', {
        error: error.message,
        resourceId: req.params.id,
        userId: req.user?.id,
        ip: req.ip
      });

      if (error.message.includes('no encontrado')) {
        res.status(404).json({
          error: error.message
        });
      } else if (error.message.includes('Acceso denegado')) {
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
   * Busca recursos por término de búsqueda
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async searchResources(req, res) {
    try {
      const resources = await ResourceService.searchResources(
        req.query.q,
        req.query
      );

      res.json({
        success: true,
        data: resources,
        query: req.query.q,
        total_results: resources.length
      });
    } catch (error) {
      logger.error('Error en controlador buscando recursos:', {
        error: error.message,
        query: req.query.q,
        filters: req.query,
        userId: req.user?.id,
        ip: req.ip
      });

      if (error.message.includes('Término de búsqueda requerido')) {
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
   * Elimina un recurso
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async deleteResource(req, res) {
    try {
      await ResourceService.deleteResource(req.params.id, req.user.id);

      logger.info('Recurso eliminado exitosamente:', {
        resourceId: req.params.id,
        deletedBy: req.user.id,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Recurso eliminado exitosamente'
      });
    } catch (error) {
      logger.error('Error en controlador eliminando recurso:', {
        error: error.message,
        resourceId: req.params.id,
        userId: req.user.id,
        ip: req.ip
      });

      if (error.message.includes('no encontrado')) {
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
   * Actualiza los metadatos de un recurso
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async updateResource(req, res) {
    try {
      const updatedResource = await ResourceService.updateResource(
        req.params.id,
        req.body,
        req.user.id
      );

      logger.info('Recurso actualizado exitosamente:', {
        resourceId: req.params.id,
        updatedBy: req.user.id,
        updatedFields: Object.keys(req.body),
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Recurso actualizado exitosamente',
        resource: updatedResource
      });
    } catch (error) {
      logger.error('Error en controlador actualizando recurso:', {
        error: error.message,
        resourceId: req.params.id,
        userId: req.user.id,
        updateData: req.body,
        ip: req.ip
      });

      if (error.message.includes('no encontrado')) {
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
   * Obtiene estadísticas de recursos del sistema
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async getResourceStats(req, res) {
    try {
      const stats = await ResourceService.getResourceStats();

      logger.info('Estadísticas de recursos obtenidas:', {
        userId: req.user?.id,
        ip: req.ip
      });

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      logger.error('Error en controlador obteniendo estadísticas de recursos:', {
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