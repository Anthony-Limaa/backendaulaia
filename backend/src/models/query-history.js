import { getDB } from '../config/database.js';
import logger from '../utils/logger.js';

/**
 * Modelo para el historial de consultas de chat en AulaIA
 */
export class QueryHistory {
  constructor(data) {
    this.id = data.id;
    this.user_id = data.user_id;
    this.query = data.query;
    this.response = data.response;
    this.sources = data.sources;
    this.timestamp = data.timestamp || new Date();
    this.response_time = data.response_time;
    this.success = data.success ?? true;
  }

  /**
   * Crea una nueva entrada en el historial de consultas
   * @param {Object} queryData - Datos de la consulta
   * @returns {Promise<QueryHistory>} Entrada creada
   */
  static async create(queryData) {
    const db = getDB();

    try {
      const query = `
        INSERT INTO query_history (user_id, query, response, sources, response_time)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *;
      `;

      const values = [
        queryData.user_id,
        queryData.query,
        queryData.response,
        queryData.sources || null,
        queryData.response_time || null
      ];

      const result = await db.query(query, values);
      const queryHistory = new QueryHistory(result.rows[0]);

      // Loggear la consulta si el usuario está identificado
      if (queryData.user_id) {
        logger.aiQuery(queryData.user_id, queryData.query, queryData.response_time, {
          sources: queryData.sources,
          success: true
        });
      }

      return queryHistory;
    } catch (error) {
      logger.error('Error creando historial de consulta:', {
        error: error.message,
        userId: queryData.user_id,
        query: queryData.query?.substring(0, 100) // Solo primeros 100 caracteres
      });
      throw error;
    }
  }

  /**
   * Busca consultas por usuario
   * @param {number} userId - ID del usuario
   * @param {number} limit - Límite de resultados
   * @param {number} offset - Desplazamiento para paginación
   * @returns {Promise<QueryHistory[]>} Array de consultas del usuario
   */
  static async findByUser(userId, limit = 20, offset = 0) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM query_history
        WHERE user_id = $1
        ORDER BY timestamp DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await db.query(query, [userId, limit, offset]);
      return result.rows.map(row => new QueryHistory(row));
    } catch (error) {
      logger.error('Error buscando consultas por usuario:', {
        error: error.message,
        userId,
        limit,
        offset
      });
      throw error;
    }
  }

  /**
   * Busca una consulta específica por ID y usuario
   * @param {number} queryId - ID de la consulta
   * @param {number} userId - ID del usuario
   * @returns {Promise<QueryHistory|null>} Consulta encontrada o null
   */
  static async findByIdAndUser(queryId, userId) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM query_history
        WHERE id = $1 AND user_id = $2
      `;

      const result = await db.query(query, [queryId, userId]);

      if (result.rows.length === 0) {
        return null;
      }

      return new QueryHistory(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando consulta por ID y usuario:', {
        error: error.message,
        queryId,
        userId
      });
      throw error;
    }
  }

  /**
   * Busca todas las consultas (para análisis del sistema)
   * @param {number} limit - Límite de resultados
   * @param {number} offset - Desplazamiento para paginación
   * @returns {Promise<QueryHistory[]>} Array de consultas
   */
  static async findAll(limit = 100, offset = 0) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM query_history
        ORDER BY timestamp DESC
        LIMIT $1 OFFSET $2
      `;

      const result = await db.query(query, [limit, offset]);
      return result.rows.map(row => new QueryHistory(row));
    } catch (error) {
      logger.error('Error buscando todas las consultas:', {
        error: error.message,
        limit,
        offset
      });
      throw error;
    }
  }

  /**
   * Busca consultas recientes (últimas N horas)
   * @param {number} hours - Número de horas hacia atrás
   * @returns {Promise<QueryHistory[]>} Array de consultas recientes
   */
  static async findRecent(hours = 24) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM query_history
        WHERE timestamp > NOW() - INTERVAL '${hours} hours'
        ORDER BY timestamp DESC
      `;

      const result = await db.query(query);
      return result.rows.map(row => new QueryHistory(row));
    } catch (error) {
      logger.error('Error buscando consultas recientes:', {
        error: error.message,
        hours
      });
      throw error;
    }
  }

  /**
   * Busca consultas por término de búsqueda
   * @param {string} searchTerm - Término a buscar
   * @param {number} userId - ID del usuario (opcional, para filtrar por usuario)
   * @returns {Promise<QueryHistory[]>} Array de consultas que contienen el término
   */
  static async searchByQuery(searchTerm, userId = null) {
    const db = getDB();

    try {
      let query = `
        SELECT * FROM query_history
        WHERE query ILIKE $1
      `;

      const params = [`%${searchTerm}%`];

      if (userId) {
        query += ` AND user_id = $${params.length + 1}`;
        params.push(userId);
      }

      query += ' ORDER BY timestamp DESC';

      const result = await db.query(query, params);
      return result.rows.map(row => new QueryHistory(row));
    } catch (error) {
      logger.error('Error buscando consultas por término:', {
        error: error.message,
        searchTerm,
        userId
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas de consultas por período
   * @param {string} period - Período ('day', 'week', 'month')
   * @returns {Promise<Array>} Array con estadísticas por período
   */
  static async getStatsByPeriod(period = 'day') {
    const db = getDB();

    try {
      let dateTrunc;
      let interval;

      switch (period) {
        case 'day':
          dateTrunc = 'day';
          interval = '30 days';
          break;
        case 'week':
          dateTrunc = 'week';
          interval = '12 weeks';
          break;
        case 'month':
          dateTrunc = 'month';
          interval = '12 months';
          break;
        default:
          throw new Error('Período no válido');
      }

      const query = `
        SELECT
          DATE_TRUNC('${dateTrunc}', timestamp) as period,
          COUNT(*) as query_count,
          AVG(response_time) as avg_response_time,
          COUNT(CASE WHEN success = true THEN 1 END) as successful_queries
        FROM query_history
        WHERE timestamp > NOW() - INTERVAL '${interval}'
        GROUP BY DATE_TRUNC('${dateTrunc}', timestamp)
        ORDER BY period DESC
      `;

      const result = await db.query(query);
      return result.rows;
    } catch (error) {
      logger.error('Error obteniendo estadísticas por período:', {
        error: error.message,
        period
      });
      throw error;
    }
  }

  /**
   * Obtiene las consultas más frecuentes (sin revelar contenido específico)
   * @param {number} limit - Número de resultados
   * @returns {Promise<Array>} Array con consultas frecuentes anonimizadas
   */
  static async getFrequentQueries(limit = 10) {
    const db = getDB();

    try {
      const query = `
        SELECT
          SUBSTRING(query, 1, 50) as query_preview,
          COUNT(*) as count,
          AVG(response_time) as avg_response_time
        FROM query_history
        WHERE timestamp > NOW() - INTERVAL '30 days'
        GROUP BY SUBSTRING(query, 1, 50)
        ORDER BY count DESC
        LIMIT $1
      `;

      const result = await db.query(query, [limit]);
      return result.rows;
    } catch (error) {
      logger.error('Error obteniendo consultas frecuentes:', {
        error: error.message,
        limit
      });
      throw error;
    }
  }

  /**
   * Elimina consultas antiguas (para mantenimiento)
   * @param {number} days - Número de días después de los cuales eliminar
   * @returns {Promise<number>} Número de consultas eliminadas
   */
  static async deleteOldQueries(days = 90) {
    const db = getDB();

    try {
      const query = `
        DELETE FROM query_history
        WHERE timestamp < NOW() - INTERVAL '${days} days'
        RETURNING id
      `;

      const result = await db.query(query);

      if (result.rows.length > 0) {
        logger.info('Consultas antiguas eliminadas:', {
          deletedCount: result.rows.length,
          olderThanDays: days
        });
      }

      return result.rows.length;
    } catch (error) {
      logger.error('Error eliminando consultas antiguas:', {
        error: error.message,
        days
      });
      throw error;
    }
  }

  /**
   * Convierte la consulta a un objeto seguro para enviar al cliente
   * @returns {Object} Objeto seguro de la consulta
   */
  toSafeJSON() {
    return {
      id: this.id,
      query: this.query,
      response: this.response,
      timestamp: this.timestamp,
      response_time: this.response_time,
      success: this.success,
      sources_count: this.sources ? (Array.isArray(this.sources) ? this.sources.length : 0) : 0
    };
  }

  /**
   * Obtiene metadatos de la consulta para análisis
   * @returns {Object} Metadatos anonimizados
   */
  getMetadata() {
    return {
      id: this.id,
      timestamp: this.timestamp,
      response_time: this.response_time,
      success: this.success,
      query_length: this.query.length,
      response_length: this.response.length,
      sources_count: this.sources ? (Array.isArray(this.sources) ? this.sources.length : 0) : 0,
      has_sources: this.sources !== null && this.sources !== undefined
    };
  }
}