import { getDB } from '../config/database.js';
import logger from '../utils/logger.js';

/**
 * Modelo de Carrera para la aplicación AulaIA
 */
export class Career {
  constructor(data) {
    this.id = data.id;
    this.name = data.name;
    this.code = data.code;
    this.description = data.description;
    this.created_at = data.created_at || new Date();
    this.is_active = data.is_active ?? true;
  }

  /**
   * Crea una nueva carrera
   * @param {Object} careerData - Datos de la carrera
   * @returns {Promise<Career>} Carrera creada
   */
  static async create(careerData) {
    const db = getDB();

    try {
      // Verificar que el código no esté en uso
      const existingCareer = await db.query(
        'SELECT id FROM careers WHERE code = $1',
        [careerData.code]
      );

      if (existingCareer.rows.length > 0) {
        throw new Error('El código de carrera ya existe');
      }

      const query = `
        INSERT INTO careers (name, code, description)
        VALUES ($1, $2, $3)
        RETURNING *;
      `;

      const values = [
        careerData.name,
        careerData.code,
        careerData.description
      ];

      const result = await db.query(query, values);
      const career = new Career(result.rows[0]);

      logger.info('Carrera creada:', {
        careerId: career.id,
        name: career.name,
        code: career.code
      });

      return career;
    } catch (error) {
      logger.error('Error creando carrera:', {
        error: error.message,
        name: careerData.name,
        code: careerData.code
      });
      throw error;
    }
  }

  /**
   * Busca todas las carreras activas
   * @returns {Promise<Career[]>} Array de carreras
   */
  static async findAll() {
    const db = getDB();

    try {
      const query = 'SELECT * FROM careers WHERE is_active = $1 ORDER BY name';
      const result = await db.query(query, [true]);
      return result.rows.map(row => new Career(row));
    } catch (error) {
      logger.error('Error buscando todas las carreras:', error);
      throw error;
    }
  }

  /**
   * Busca una carrera por ID
   * @param {number} id - ID de la carrera
   * @returns {Promise<Career|null>} Carrera encontrada o null
   */
  static async findById(id) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM careers WHERE id = $1';
      const result = await db.query(query, [id]);

      if (result.rows.length === 0) {
        return null;
      }

      return new Career(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando carrera por ID:', {
        error: error.message,
        careerId: id
      });
      throw error;
    }
  }

  /**
   * Busca una carrera por código
   * @param {string} code - Código de la carrera
   * @returns {Promise<Career|null>} Carrera encontrada o null
   */
  static async findByCode(code) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM careers WHERE code = $1';
      const result = await db.query(query, [code]);

      if (result.rows.length === 0) {
        return null;
      }

      return new Career(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando carrera por código:', {
        error: error.message,
        code
      });
      throw error;
    }
  }

  /**
   * Busca carreras por nombre (búsqueda parcial)
   * @param {string} searchTerm - Término de búsqueda
   * @returns {Promise<Career[]>} Array de carreras que coinciden
   */
  static async searchByName(searchTerm) {
    const db = getDB();

    try {
      const query = `
        SELECT * FROM careers
        WHERE is_active = $1 AND name ILIKE $2
        ORDER BY name
      `;

      const result = await db.query(query, [true, `%${searchTerm}%`]);
      return result.rows.map(row => new Career(row));
    } catch (error) {
      logger.error('Error buscando carreras por nombre:', {
        error: error.message,
        searchTerm
      });
      throw error;
    }
  }

  /**
   * Actualiza los datos de una carrera
   * @param {Object} updateData - Datos a actualizar
   * @returns {Promise<Career>} Carrera actualizada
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

      const query = `UPDATE careers SET ${setClause} WHERE id = $${values.length + 1} RETURNING *`;
      values.push(this.id);

      const result = await db.query(query, values);
      const updatedCareer = new Career(result.rows[0]);

      logger.info('Carrera actualizada:', {
        careerId: updatedCareer.id,
        name: updatedCareer.name,
        updatedFields: fields
      });

      return updatedCareer;
    } catch (error) {
      logger.error('Error actualizando carrera:', {
        error: error.message,
        careerId: this.id,
        updateData
      });
      throw error;
    }
  }

  /**
   * Desactiva una carrera
   * @returns {Promise<void>}
   */
  async deactivate() {
    try {
      await this.update({ is_active: false });

      logger.info('Carrera desactivada:', {
        careerId: this.id,
        name: this.name,
        code: this.code
      });
    } catch (error) {
      logger.error('Error desactivando carrera:', {
        error: error.message,
        careerId: this.id
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas de una carrera
   * @returns {Promise<Object>} Estadísticas de la carrera
   */
  async getStats() {
    const db = getDB();

    try {
      // Obtener número de recursos en esta carrera
      const resourcesQuery = await db.query(
        'SELECT COUNT(*) as count FROM resources WHERE career = $1 AND status = $2',
        [this.code, 'active']
      );

      // Obtener número de consultas relacionadas con esta carrera
      const queriesQuery = await db.query(`
        SELECT COUNT(*) as count FROM query_history qh
        JOIN resources r ON r.id = ANY(string_to_array(qh.sources->>'document_ids', ',')::int[])
        WHERE r.career = $1
      `, [this.code]);

      return {
        careerId: this.id,
        name: this.name,
        code: this.code,
        resourcesCount: parseInt(resourcesQuery.rows[0].count),
        queriesCount: parseInt(queriesQuery.rows[0].count),
        createdAt: this.created_at,
        isActive: this.is_active
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas de carrera:', {
        error: error.message,
        careerId: this.id
      });
      throw error;
    }
  }

  /**
   * Convierte la carrera a un objeto seguro para enviar al cliente
   * @returns {Object} Objeto seguro de la carrera
   */
  toSafeJSON() {
    return {
      id: this.id,
      name: this.name,
      code: this.code,
      description: this.description,
      created_at: this.created_at,
      is_active: this.is_active
    };
  }
}