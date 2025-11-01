import { getDB } from '../config/database.js';
import logger from '../utils/logger.js';

/**
 * Modelo de Recurso Académico para la aplicación AulaIA
 */
export class Resource {
  constructor(data) {
    this.id = data.id;
    this.original_filename = data.original_filename;
    this.stored_filename = data.stored_filename;
    this.file_path = data.file_path;
    this.file_size = data.file_size;
    this.file_type = data.file_type;
    this.title = data.title;
    this.description = data.description;
    this.career = data.career;
    this.course = data.course;
    this.semester = data.semester;
    this.uploader_id = data.uploader_id;
    this.chunks_count = data.chunks_count;
    this.upload_date = data.upload_date || new Date();
    this.last_accessed = data.last_accessed;
    this.is_public = data.is_public ?? true;
    this.status = data.status || 'active';
  }

  /**
   * Crea un nuevo recurso en la base de datos
   * @param {Object} resourceData - Datos del recurso
   * @returns {Promise<Resource>} Recurso creado
   */
  static async create(resourceData) {
    const db = getDB();

    try {
      const query = `
        INSERT INTO resources
          (original_filename, stored_filename, file_path, file_size, file_type, title,
           description, career, course, semester, uploader_id, chunks_count, is_public)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING *;
      `;

      const values = [
        resourceData.original_filename,
        resourceData.stored_filename,
        resourceData.file_path,
        resourceData.file_size,
        resourceData.file_type,
        resourceData.title,
        resourceData.description,
        resourceData.career,
        resourceData.course,
        resourceData.semester,
        resourceData.uploader_id,
        resourceData.chunks_count || 0,
        resourceData.is_public ?? true
      ];

      const result = await db.query(query, values);
      const resource = new Resource(result.rows[0]);

      logger.resourceOperation('RESOURCE_CREATED', resourceData.uploader_id, resource.id, {
        filename: resourceData.original_filename,
        career: resourceData.career,
        size: resourceData.file_size
      });

      return resource;
    } catch (error) {
      logger.error('Error creando recurso:', {
        error: error.message,
        filename: resourceData.original_filename,
        uploaderId: resourceData.uploader_id
      });
      throw error;
    }
  }

  /**
   * Busca un recurso por ID
   * @param {number} id - ID del recurso
   * @returns {Promise<Resource|null>} Recurso encontrado o null
   */
  static async findById(id) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM resources WHERE id = $1';
      const result = await db.query(query, [id]);

      if (result.rows.length === 0) {
        return null;
      }

      return new Resource(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando recurso por ID:', {
        error: error.message,
        resourceId: id
      });
      throw error;
    }
  }

  /**
   * Busca recursos por carrera
   * @param {string} career - Carrera para filtrar
   * @param {number} limit - Límite de resultados
   * @param {number} offset - Desplazamiento para paginación
   * @returns {Promise<Resource[]>} Array de recursos
   */
  static async findByCareer(career, limit = 20, offset = 0) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM resources
        WHERE career = $1 AND status = $2
        ORDER BY upload_date DESC
        LIMIT $3 OFFSET $4
      `;

      const result = await db.query(query, [career, 'active', limit, offset]);
      return result.rows.map(row => new Resource(row));
    } catch (error) {
      logger.error('Error buscando recursos por carrera:', {
        error: error.message,
        career,
        limit,
        offset
      });
      throw error;
    }
  }

  /**
   * Busca recursos por usuario (uploader)
   * @param {number} uploaderId - ID del usuario que subió los recursos
   * @param {number} limit - Límite de resultados
   * @param {number} offset - Desplazamiento para paginación
   * @returns {Promise<Resource[]>} Array de recursos
   */
  static async findByUploader(uploaderId, limit = 20, offset = 0) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM resources
        WHERE uploader_id = $1 AND status = $2
        ORDER BY upload_date DESC
        LIMIT $3 OFFSET $4
      `;

      const result = await db.query(query, [uploaderId, 'active', limit, offset]);
      return result.rows.map(row => new Resource(row));
    } catch (error) {
      logger.error('Error buscando recursos por uploader:', {
        error: error.message,
        uploaderId,
        limit,
        offset
      });
      throw error;
    }
  }

  /**
   * Busca todos los recursos públicos
   * @param {number} limit - Límite de resultados
   * @param {number} offset - Desplazamiento para paginación
   * @returns {Promise<Resource[]>} Array de recursos
   */
  static async findAll(limit = 20, offset = 0) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM resources
        WHERE status = $1 AND is_public = $2
        ORDER BY upload_date DESC
        LIMIT $3 OFFSET $4
      `;

      const result = await db.query(query, ['active', true, limit, offset]);
      return result.rows.map(row => new Resource(row));
    } catch (error) {
      logger.error('Error buscando todos los recursos:', {
        error: error.message,
        limit,
        offset
      });
      throw error;
    }
  }

  /**
   * Busca recursos por título o descripción
   * @param {string} query - Término de búsqueda
   * @param {string} career - Carrera para filtrar (opcional)
   * @returns {Promise<Resource[]>} Array de recursos que coinciden
   */
  static async search(query, career = null) {
    const db = getDB();

    try {
      let sql = `
        SELECT * FROM resources
        WHERE status = $1 AND is_public = $2
        AND (title ILIKE $3 OR description ILIKE $3)
      `;

      const params = ['active', true, `%${query}%`];

      if (career) {
        sql += ` AND career = $${params.length + 1}`;
        params.push(career);
      }

      sql += ' ORDER BY upload_date DESC';

      const result = await db.query(sql, params);
      return result.rows.map(row => new Resource(row));
    } catch (error) {
      logger.error('Error buscando recursos:', {
        error: error.message,
        query,
        career
      });
      throw error;
    }
  }

  /**
   * Actualiza los datos de un recurso
   * @param {Object} updateData - Datos a actualizar
   * @returns {Promise<Resource>} Recurso actualizado
   */
  async update(updateData) {
    const db = getDB();

    try {
      const fields = Object.keys(updateData);
      if (fields.length === 0) {
        return this;
      }

      const setClause = fields.map((field, index) => `${field} = $${index + 1}`).join(', ');
      const values = Object.values(updateData);

      const query = `UPDATE resources SET ${setClause}, last_accessed = NOW() WHERE id = $${values.length + 1} RETURNING *`;
      values.push(this.id);

      const result = await db.query(query, values);
      const updatedResource = new Resource(result.rows[0]);

      logger.resourceOperation('RESOURCE_UPDATED', this.uploader_id, this.id, {
        updatedFields: fields
      });

      return updatedResource;
    } catch (error) {
      logger.error('Error actualizando recurso:', {
        error: error.message,
        resourceId: this.id,
        updateData
      });
      throw error;
    }
  }

  /**
   * Marca un recurso como accedido (actualiza last_accessed)
   * @returns {Promise<void>}
   */
  async markAsAccessed() {
    try {
      await this.update({ last_accessed: new Date() });
    } catch (error) {
      logger.error('Error marcando recurso como accedido:', {
        error: error.message,
        resourceId: this.id
      });
      throw error;
    }
  }

  /**
   * Elimina un recurso de la base de datos
   * @returns {Promise<boolean>} True si se eliminó correctamente
   */
  async delete() {
    const db = getDB();

    try {
      const query = 'DELETE FROM resources WHERE id = $1 RETURNING *';
      const result = await db.query(query, [this.id]);

      if (result.rows.length > 0) {
        logger.resourceOperation('RESOURCE_DELETED', this.uploader_id, this.id, {
          filename: this.original_filename
        });
        return true;
      }

      return false;
    } catch (error) {
      logger.error('Error eliminando recurso:', {
        error: error.message,
        resourceId: this.id
      });
      throw error;
    }
  }

  /**
   * Verifica si un usuario tiene acceso a este recurso
   * @param {number} userId - ID del usuario
   * @returns {boolean} True si tiene acceso
   */
  hasAccess(userId) {
    // El usuario tiene acceso si:
    // 1. Es el propietario del recurso
    // 2. El recurso es público
    return this.uploader_id === userId || this.is_public;
  }

  /**
   * Obtiene información del usuario que subió el recurso
   * @returns {Promise<Object|null>} Información básica del uploader
   */
  async getUploader() {
    if (!this.uploader_id) {
      return null;
    }

    try {
      const { User } = await import('./user.js');
      const uploader = await User.findById(this.uploader_id);

      if (uploader) {
        return {
          id: uploader.id,
          username: uploader.username,
          full_name: uploader.full_name,
          career: uploader.career
        };
      }

      return null;
    } catch (error) {
      logger.error('Error obteniendo uploader del recurso:', {
        error: error.message,
        resourceId: this.id,
        uploaderId: this.uploader_id
      });
      return null;
    }
  }

  /**
   * Convierte el recurso a un objeto seguro para enviar al cliente
   * @param {number} userId - ID del usuario que solicita (para verificar permisos)
   * @returns {Object} Objeto seguro del recurso
   */
  toSafeJSON(userId = null) {
    const canAccess = !userId || this.hasAccess(userId);

    return {
      id: this.id,
      original_filename: this.original_filename,
      title: this.title,
      description: this.description,
      career: this.career,
      course: this.course,
      semester: this.semester,
      file_size: this.file_size,
      file_type: this.file_type,
      chunks_count: this.chunks_count,
      upload_date: this.upload_date,
      last_accessed: this.last_accessed,
      is_public: this.is_public,
      uploader: canAccess ? null : undefined, // No incluir información del uploader por defecto
      canAccess
    };
  }

  /**
   * Obtiene estadísticas del recurso
   * @returns {Promise<Object>} Estadísticas del recurso
   */
  async getStats() {
    // En una implementación futura, esto podría incluir:
    // - Número de veces que se ha consultado
    // - Número de usuarios que lo han usado
    // - Rating promedio si se implementa

    return {
      timesAccessed: 0, // Por implementar
      lastAccessed: this.last_accessed,
      uploadDate: this.upload_date,
      fileSize: this.file_size,
      chunksCount: this.chunks_count
    };
  }
}