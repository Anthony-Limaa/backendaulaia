import { Resource } from '../models/resource.js';
import { User } from '../models/user.js';
import { environment } from '../config/environment.js';
import fs from 'fs/promises';
import path from 'path';
import logger from '../utils/logger.js';
// Importación dinámica de pdf-parse para evitar inicialización automática
let pdfParse;
import mammoth from 'mammoth';
import documentProcessorService from './document-processor-service.js';

/**
 * Servicio para gestión de recursos académicos en AulaIA
 */
export class ResourceService {
  /**
   * Sube y procesa un nuevo recurso académico
   * @param {Object} file - Archivo subido (de multer)
   * @param {Object} metadata - Metadatos del recurso
   * @param {number} uploaderId - ID del usuario que sube el recurso
   * @returns {Promise<Resource>} Recurso creado
   */
  static async uploadResource(file, metadata, uploaderId) {
    try {
      // Validar archivo
      this.validateFile(file);

      // Crear nombre único para el archivo
      const fileExtension = path.extname(file.originalname).toLowerCase();
      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substr(2, 9);
      const storedFilename = `${timestamp}_${randomSuffix}${fileExtension}`;
      const filePath = path.join(environment.UPLOAD_DIR, storedFilename);

      // Mover archivo a ubicación permanente
      await fs.rename(file.path, filePath);

      // Preparar datos del recurso
      const resourceData = {
        original_filename: file.originalname,
        stored_filename: storedFilename,
        file_path: filePath,
        file_size: file.size,
        file_type: file.mimetype,
        title: metadata.title || file.originalname,
        description: metadata.description || '',
        career: metadata.career,
        course: metadata.course,
        semester: metadata.semester,
        uploader_id: uploaderId,
        is_public: metadata.is_public ?? true
      };

      // Crear registro en base de datos
      const resource = await Resource.create(resourceData);

      // Procesar documento e indexar en Qdrant (si está disponible)
      try {
        await this.processAndIndexDocument(resource, filePath);
      } catch (indexError) {
        // Loggear error pero no fallar la subida
        logger.error('Error indexando documento en Qdrant:', {
          error: indexError.message,
          resourceId: resource.id,
          filename: file.originalname
        });
      }

      logger.resourceOperation('RESOURCE_UPLOADED', uploaderId, resource.id, {
        filename: file.originalname,
        career: metadata.career,
        size: file.size
      });

      return resource;
    } catch (error) {
      // Limpiar archivo temporal si existe un error
      if (file && file.path) {
        try {
          await fs.unlink(file.path);
        } catch (unlinkError) {
          logger.error('Error eliminando archivo temporal:', {
            error: unlinkError.message,
            filePath: file.path
          });
        }
      }

      logger.error('Error subiendo recurso:', {
        error: error.message,
        filename: file?.originalname,
        uploaderId
      });
      throw error;
    }
  }

  /**
   * Valida que el archivo sea aceptable para subir
   * @param {Object} file - Archivo a validar
   */
  static validateFile(file) {
    // Verificar que se proporcionó un archivo
    if (!file) {
      throw new Error('No se proporcionó ningún archivo');
    }

    // Validar tipo de archivo
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'image/webp'
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      throw new Error(`Tipo de archivo no soportado: ${file.mimetype}. Tipos permitidos: PDF, DOCX, TXT, JPG, PNG, GIF, WEBP`);
    }

    // Validar tamaño de archivo
    if (file.size > environment.MAX_FILE_SIZE) {
      const maxSizeMB = environment.MAX_FILE_SIZE / (1024 * 1024);
      throw new Error(`Archivo demasiado grande. Máximo permitido: ${maxSizeMB}MB`);
    }
  }

  /**
   * Procesa y indexa un documento en el sistema RAG
   * @param {Resource} resource - Recurso a procesar
   * @param {string} filePath - Ruta del archivo
   */
  static async processAndIndexDocument(resource, filePath) {
    try {
      // Usar el nuevo servicio de procesamiento de documentos para RAG con pgvector
      await documentProcessorService.processUploadedDocument(
        filePath,
        resource.id,
        resource.uploader_id,
        resource.original_filename
      );
    } catch (err) {
      logger.error('Error en processAndIndexDocument con pgvector:', {
        error: err?.message || String(err),
        resourceId: resource.id,
        filename: resource.original_filename
      });
      throw err;
    }
  }

  /**
   * Obtiene recursos con filtros y paginación
   * @param {Object} filters - Filtros de búsqueda
   * @param {Object} pagination - Configuración de paginación
   * @returns {Promise<Resource[]>} Array de recursos
   */
  static async getResources(filters = {}, pagination = {}) {
    try {
      const { career, course, semester, uploaderId, includeUploader } = filters;
      const { limit = 20, offset = 0 } = pagination;

      let resources;

      if (uploaderId) {
        // Obtener recursos de un usuario específico
        resources = await Resource.findByUploader(uploaderId, limit, offset);
      } else if (career) {
        // Obtener recursos de una carrera específica
        resources = await Resource.findByCareer(career, limit, offset);
      } else {
        // Obtener todos los recursos públicos
        resources = await Resource.findAll(limit, offset);
      }

      // Aplicar filtros adicionales
      if (course) {
        resources = resources.filter(r => r.course === course);
      }

      if (semester) {
        resources = resources.filter(r => r.semester === semester);
      }

      // Agregar información del uploader si se solicita
      if (includeUploader) {
        for (const resource of resources) {
          if (resource.uploader_id) {
            const uploader = await User.findById(resource.uploader_id);
            if (uploader) {
              resource.uploader = {
                id: uploader.id,
                username: uploader.username,
                full_name: uploader.full_name
              };
            }
          }
        }
      }

      return resources;
    } catch (error) {
      logger.error('Error obteniendo recursos:', {
        error: error.message,
        filters,
        pagination
      });
      throw error;
    }
  }

  /**
   * Busca recursos por término de búsqueda
   * @param {string} query - Término de búsqueda
   * @param {Object} filters - Filtros adicionales
   * @returns {Promise<Resource[]>} Array de recursos que coinciden
   */
  static async searchResources(query, filters = {}) {
    try {
      if (!query || query.trim().length === 0) {
        throw new Error('Término de búsqueda requerido');
      }

      const resources = await Resource.search(query.trim(), filters.career);

      // Aplicar filtros adicionales
      let filteredResources = resources;

      if (filters.course) {
        filteredResources = filteredResources.filter(r => r.course === filters.course);
      }

      if (filters.semester) {
        filteredResources = filteredResources.filter(r => r.semester === filters.semester);
      }

      return filteredResources;
    } catch (error) {
      logger.error('Error buscando recursos:', {
        error: error.message,
        query,
        filters
      });
      throw error;
    }
  }

  /**
   * Obtiene un recurso específico por ID
   * @param {number} resourceId - ID del recurso
   * @param {number} userId - ID del usuario que solicita (para verificar permisos)
   * @returns {Promise<Resource>} Recurso encontrado
   */
  static async getResourceById(resourceId, userId = null) {
    try {
      const resource = await Resource.findById(resourceId);

      if (!resource) {
        throw new Error('Recurso no encontrado');
      }

      // Verificar permisos de acceso
      if (!this.canAccessResource(resource, userId)) {
        throw new Error('Acceso denegado al recurso');
      }

      // Marcar como accedido
      await resource.markAsAccessed();

      return resource;
    } catch (error) {
      logger.error('Error obteniendo recurso por ID:', {
        error: error.message,
        resourceId,
        userId
      });
      throw error;
    }
  }

  /**
   * Verifica si un usuario puede acceder a un recurso
   * @param {Resource} resource - Recurso a verificar
   * @param {number} userId - ID del usuario
   * @returns {boolean} True si puede acceder
   */
  static canAccessResource(resource, userId) {
    if (!userId) {
      return resource.is_public;
    }

    return resource.uploader_id === userId || resource.is_public;
  }

  /**
   * Elimina un recurso
   * @param {number} resourceId - ID del recurso a eliminar
   * @param {number} userId - ID del usuario que solicita la eliminación
   * @returns {Promise<boolean>} True si se eliminó correctamente
   */
  static async deleteResource(resourceId, userId) {
    try {
      const resource = await Resource.findById(resourceId);

      if (!resource) {
        throw new Error('Recurso no encontrado');
      }

      // Verificar que el usuario sea el propietario
      if (resource.uploader_id !== userId) {
        throw new Error('No tienes permiso para eliminar este recurso');
      }

      // Eliminar archivo físico
      try {
        await fs.unlink(resource.file_path);
      } catch (fileError) {
        logger.error('Error eliminando archivo físico:', {
          error: fileError.message,
          filePath: resource.file_path
        });
        // Continuar con la eliminación del registro de la base de datos
      }

      // Eliminar registro de la base de datos
      await resource.delete();

      logger.resourceOperation('RESOURCE_DELETED', userId, resourceId, {
        filename: resource.original_filename
      });

      return true;
    } catch (error) {
      logger.error('Error eliminando recurso:', {
        error: error.message,
        resourceId,
        userId
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas de recursos del sistema
   * @returns {Promise<Object>} Estadísticas de recursos
   */
  static async getResourceStats() {
    try {
      // Obtener métricas básicas
      const totalResources = await Resource.findAll();
      const totalSize = totalResources.reduce((sum, r) => sum + r.file_size, 0);
      const resourcesByCareer = await this.getResourcesByCareer();
      const recentUploads = await this.getRecentUploads();

      return {
        totalResources: totalResources.length,
        totalSizeBytes: totalSize,
        totalSizeMB: Math.round(totalSize / (1024 * 1024) * 100) / 100,
        resourcesByCareer,
        recentUploads: recentUploads.slice(0, 10),
        averageFileSize: totalResources.length > 0 ?
          Math.round(totalSize / totalResources.length) : 0
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas de recursos:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Obtiene recursos agrupados por carrera
   * @returns {Promise<Array>} Array con estadísticas por carrera
   */
  static async getResourcesByCareer() {
    try {
      // Esta consulta requeriría lógica más compleja
      // Por ahora devolver datos simulados
      return [
        { career: 'ingenieria', count: 150 },
        { career: 'medicina', count: 89 },
        { career: 'derecho', count: 67 },
        { career: 'administracion', count: 45 }
      ];
    } catch (error) {
      logger.error('Error obteniendo recursos por carrera:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Obtiene recursos subidos recientemente
   * @param {number} limit - Número máximo de recursos
   * @returns {Promise<Resource[]>} Recursos recientes
   */
  static async getRecentUploads(limit = 20) {
    try {
      return await Resource.findAll(limit, 0);
    } catch (error) {
      logger.error('Error obteniendo recursos recientes:', {
        error: error.message,
        limit
      });
      throw error;
    }
  }

  /**
   * Actualiza los metadatos de un recurso
   * @param {number} resourceId - ID del recurso
   * @param {Object} updateData - Datos a actualizar
   * @param {number} userId - ID del usuario que solicita la actualización
   * @returns {Promise<Resource>} Recurso actualizado
   */
  static async updateResource(resourceId, updateData, userId) {
    try {
      const resource = await Resource.findById(resourceId);

      if (!resource) {
        throw new Error('Recurso no encontrado');
      }

      // Verificar que el usuario sea el propietario
      if (resource.uploader_id !== userId) {
        throw new Error('No tienes permiso para editar este recurso');
      }

      // Actualizar recurso
      const updatedResource = await resource.update(updateData);

      logger.resourceOperation('RESOURCE_UPDATED', userId, resourceId, {
        updatedFields: Object.keys(updateData)
      });

      return updatedResource;
    } catch (error) {
      logger.error('Error actualizando recurso:', {
        error: error.message,
        resourceId,
        userId,
        updateData
      });
      throw error;
    }
  }
}