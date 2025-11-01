import pkg from 'pg';
const { Pool } = pkg;
import { environment } from './environment.js';
import logger from '../utils/logger.js';

let pool = null;

/**
 * Crea y configura el pool de conexiones a PostgreSQL
 */
export const connectDB = async () => {
  try {
    // Crear el pool de conexiones
    pool = new Pool({
      host: environment.DB_HOST,
      port: environment.DB_PORT,
      database: environment.DB_NAME,
      user: environment.DB_USER,
      password: environment.DB_PASSWORD,
      max: 20, // Máximo número de clientes en el pool
      idleTimeoutMillis: 30000, // Cerrar clientes inactivos después de 30 segundos
      connectionTimeoutMillis: 5000, // Timeout de conexión de 5 segundos
      retryInterval: 1000, // Intervalo de reintento de 1 segundo
    });

    // Configurar manejo de errores del pool
    pool.on('error', (err) => {
      logger.error('Error inesperado en el pool de conexiones:', err);
      // No salir del proceso, solo loggear el error
    });

    // Probar la conexión
    const client = await pool.connect();

    // Verificar que la base de datos esté lista
    await client.query('SELECT 1');

    // Verificar si la extensión pgvector está instalada
    const result = await client.query(`
      SELECT installed_version
      FROM pg_available_extensions
      WHERE name = 'vector' AND installed_version IS NOT NULL
    `);
    
    if (result.rows.length > 0) {
      logger.info('✅ Extensión pgvector instalada - RAG con PostgreSQL disponible');
    } else {
      logger.warn('⚠️  Advertencia: La extensión pgvector no está instalada. Instale la extensión pgvector para funcionalidad RAG con PostgreSQL.');
    }

    client.release();

    // Inicializar tablas necesarias
    await initializeTables();

    logger.info('Conexión a PostgreSQL establecida exitosamente');
    logger.info(`Conectado a: ${environment.DB_HOST}:${environment.DB_PORT}/${environment.DB_NAME}`);

    return pool;
  } catch (error) {
    logger.error('Error conectando a PostgreSQL:', error);
    throw new Error(`Error de conexión a base de datos: ${error.message}`);
  }
};

/**
 * Obtiene el pool de conexiones
 * @returns {Pool} Pool de conexiones PostgreSQL
 */
export const getDB = () => {
  if (!pool) {
    throw new Error('Pool de base de datos no inicializado. Llame a connectDB() primero.');
  }
  return pool;
};

/**
 * Cierra el pool de conexiones
 */
export const closeDB = async () => {
  if (pool) {
    await pool.end();
    pool = null;
    logger.info('Pool de conexiones cerrado');
  }
};

/**
 * Ejecuta una consulta de salud de la base de datos
 */
export const healthCheck = async () => {
  try {
    const db = getDB();
    const result = await db.query('SELECT NOW() as current_time, version() as version');
    return {
      status: 'healthy',
      timestamp: result.rows[0].current_time,
      version: result.rows[0].version,
      message: 'Base de datos funcionando correctamente'
    };
  } catch (error) {
    logger.error('Error en health check de base de datos:', error);
    return {
      status: 'unhealthy',
      error: error.message,
      message: 'Base de datos no disponible'
    };
  }
};

/**
 * Función helper para ejecutar transacciones
 */
export const withTransaction = async (callback) => {
  const db = getDB();
  const client = await db.connect();

  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Error en transacción:', error);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Inicializa las tablas necesarias para el sistema
 */
export const initializeTables = async () => {
  const db = getDB();
  const client = await db.connect();
  try {
    // Verificar si la extensión pgvector está instalada
    const extensionResult = await client.query(`
      SELECT installed_version
      FROM pg_available_extensions
      WHERE name = 'vector' AND installed_version IS NOT NULL
    `);
    
    if (extensionResult.rows.length === 0) {
      logger.warn('⚠️  Advertencia: La extensión pgvector no está instalada. Instale la extensión pgvector para funcionalidad RAG con PostgreSQL.');
      return;
    }
    
    logger.info('✅ Extensión pgvector instalada - RAG con PostgreSQL disponible');
    
    // Crear tabla para almacenar embeddings de documentos si no existe
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_embeddings (
        id SERIAL PRIMARY KEY,
        document_id INTEGER NOT NULL,
        user_id INTEGER,
        chunk_text TEXT NOT NULL,
        embedding vector(1536), -- Dimensiones para text-embedding-004 de Google
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    // Crear índices si no existen
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_document_embeddings_embedding 
      ON document_embeddings 
      USING ivfflat (embedding vector_cosine_ops) 
      WITH (lists = 100)
    `);
    
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_document_embeddings_document_id 
      ON document_embeddings (document_id)
    `);
    
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_document_embeddings_user_id 
      ON document_embeddings (user_id)
    `);
    
    // Crear función para actualizar la fecha de modificación si no existe
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = CURRENT_TIMESTAMP;
        RETURN NEW;
      END;
      $$ language 'plpgsql'
    `);
    
    // Crear trigger para actualizar la fecha de modificación si no existe
    await client.query(`
      DROP TRIGGER IF EXISTS update_document_embeddings_updated_at ON document_embeddings;
      CREATE TRIGGER update_document_embeddings_updated_at 
      BEFORE UPDATE ON document_embeddings 
      FOR EACH ROW 
      EXECUTE FUNCTION update_updated_at_column()
    `);
    
    logger.info('✅ Tablas de base de datos inicializadas exitosamente');
  } catch (error) {
    logger.error('Error inicializando tablas de base de datos:', error);
    throw error;
  } finally {
    client.release();
  }
};

export default {
  connectDB,
  getDB,
  closeDB,
  healthCheck,
  withTransaction
};