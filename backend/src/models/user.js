import { getDB } from '../config/database.js';
import bcrypt from 'bcrypt';
import logger from '../utils/logger.js';

/**
 * Modelo de Usuario para la aplicación AulaIA
 */
export class User {
  constructor(data) {
    this.id = data.id;
    this.email = data.email;
    this.username = data.username;
    this.password_hash = data.password_hash;
    this.full_name = data.full_name;
    this.career = data.career;
    this.role = data.role || 'student';
    this.created_at = data.created_at || new Date();
    this.last_login = data.last_login;
    this.is_active = data.is_active ?? true;
  }

  /**
   * Crea un nuevo usuario en la base de datos
   * @param {Object} userData - Datos del usuario
   * @param {string} userData.email - Email único del usuario
   * @param {string} userData.username - Nombre de usuario único
   * @param {string} userData.password - Contraseña en texto plano (se hasheará)
   * @param {string} userData.full_name - Nombre completo del usuario
   * @param {string} userData.career - Carrera del estudiante
   * @returns {Promise<User>} Usuario creado
   */
  static async create(userData) {
    const db = getDB();

    try {
      // Verificar que el email no esté en uso
      const existingUser = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [userData.email]
      );

      if (existingUser.rows.length > 0) {
        throw new Error('El email ya está registrado');
      }

      // Verificar que el username no esté en uso
      const existingUsername = await db.query(
        'SELECT id FROM users WHERE username = $1',
        [userData.username]
      );

      if (existingUsername.rows.length > 0) {
        throw new Error('El nombre de usuario ya está en uso');
      }

      // Hashear la contraseña
      const saltRounds = 12;
      const password_hash = await bcrypt.hash(userData.password, saltRounds);

      // Crear el usuario
      const query = `
        INSERT INTO users (email, username, password_hash, full_name, career, role, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, email, username, full_name, career, role, created_at, last_login, is_active;
      `;

      const values = [
        userData.email,
        userData.username,
        password_hash,
        userData.full_name,
        userData.career,
        userData.role || 'student',
        userData.is_active ?? true
      ];

      const result = await db.query(query, values);
      const user = new User(result.rows[0]);

      logger.userActivity(user.id, 'USER_CREATED', {
        email: user.email,
        username: user.username,
        career: user.career
      });

      return user;
    } catch (error) {
      logger.error('Error creando usuario:', {
        error: error.message,
        email: userData.email,
        username: userData.username
      });
      throw error;
    }
  }

  /**
   * Busca un usuario por email
   * @param {string} email - Email del usuario
   * @returns {Promise<User|null>} Usuario encontrado o null
   */
  static async findByEmail(email) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM users WHERE email = $1';
      const result = await db.query(query, [email]);

      if (result.rows.length === 0) {
        return null;
      }

      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando usuario por email:', {
        error: error.message,
        email
      });
      throw error;
    }
  }

  /**
   * Busca un usuario por ID
   * @param {number} id - ID del usuario
   * @returns {Promise<User|null>} Usuario encontrado o null
   */
  static async findById(id) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM users WHERE id = $1';
      const result = await db.query(query, [id]);

      if (result.rows.length === 0) {
        return null;
      }

      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando usuario por ID:', {
        error: error.message,
        userId: id
      });
      throw error;
    }
  }

  /**
   * Busca un usuario por nombre de usuario
   * @param {string} username - Nombre de usuario
   * @returns {Promise<User|null>} Usuario encontrado o null
   */
  static async findByUsername(username) {
    const db = getDB();

    try {
      const query = 'SELECT * FROM users WHERE username = $1';
      const result = await db.query(query, [username]);

      if (result.rows.length === 0) {
        return null;
      }

      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error buscando usuario por username:', {
        error: error.message,
        username
      });
      throw error;
    }
  }

  /**
   * Valida la contraseña de un usuario
   * @param {string} password - Contraseña en texto plano
   * @returns {Promise<boolean>} True si la contraseña es válida
   */
  async validatePassword(password) {
    try {
      return await bcrypt.compare(password, this.password_hash);
    } catch (error) {
      logger.error('Error validando contraseña:', {
        error: error.message,
        userId: this.id
      });
      return false;
    }
  }

  /**
   * Actualiza la fecha del último login
   * @returns {Promise<void>}
   */
  async updateLastLogin() {
    const db = getDB();

    try {
      const query = 'UPDATE users SET last_login = NOW() WHERE id = $1';
      await db.query(query, [this.id]);

      logger.userActivity(this.id, 'USER_LOGIN', {
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.error('Error actualizando último login:', {
        error: error.message,
        userId: this.id
      });
      throw error;
    }
  }

  /**
   * Actualiza los datos del usuario
   * @param {Object} updateData - Datos a actualizar
   * @returns {Promise<User>} Usuario actualizado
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

      const query = `UPDATE users SET ${setClause} WHERE id = $${values.length + 1} RETURNING *`;
      values.push(this.id);

      const result = await db.query(query, values);
      const updatedUser = new User(result.rows[0]);

      logger.userActivity(this.id, 'USER_UPDATED', {
        updatedFields: fields
      });

      return updatedUser;
    } catch (error) {
      logger.error('Error actualizando usuario:', {
        error: error.message,
        userId: this.id,
        updateData
      });
      throw error;
    }
  }

  /**
   * Desactiva la cuenta del usuario
   * @returns {Promise<void>}
   */
  async deactivate() {
    try {
      await this.update({ is_active: false });

      logger.userActivity(this.id, 'USER_DEACTIVATED', {
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.error('Error desactivando usuario:', {
        error: error.message,
        userId: this.id
      });
      throw error;
    }
  }

  /**
   * Convierte el usuario a un objeto seguro para enviar al cliente
   * @returns {Object} Objeto seguro del usuario
   */
  toSafeJSON() {
    return {
      id: this.id,
      email: this.email,
      username: this.username,
      full_name: this.full_name,
      career: this.career,
      role: this.role,
      created_at: this.created_at,
      last_login: this.last_login,
      is_active: this.is_active
    };
  }

  /**
   * Obtiene estadísticas básicas del usuario
   * @returns {Promise<Object>} Estadísticas del usuario
   */
  async getStats() {
    const db = getDB();

    try {
      // Obtener número de recursos subidos
      const resourcesQuery = await db.query(
        'SELECT COUNT(*) as count FROM resources WHERE uploader_id = $1',
        [this.id]
      );

      // Obtener número de consultas realizadas
      const queriesQuery = await db.query(
        'SELECT COUNT(*) as count FROM query_history WHERE user_id = $1',
        [this.id]
      );

      return {
        resourcesUploaded: parseInt(resourcesQuery.rows[0].count),
        queriesMade: parseInt(queriesQuery.rows[0].count),
        memberSince: this.created_at,
        lastActivity: this.last_login || this.created_at
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas del usuario:', {
        error: error.message,
        userId: this.id
      });
      throw error;
    }
  }
}