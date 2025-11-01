import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { environment } from '../config/environment.js';

// Obtener el directorio actual para construir rutas relativas
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Servidor MCP (Model Context Protocol) para acceso a archivos locales
 * Permite a Gemini acceder a archivos del sistema local de manera segura
 */
class LocalFilesMCP {
  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
    this.allowedPaths = this.getAllowedPaths();
  }

  /**
   * Configura middleware necesario para el servidor MCP
   */
  setupMiddleware() {
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));
    
    // Middleware para logging de solicitudes MCP
    this.app.use((req, res, next) => {
      logger.info('Solicitud MCP recibida', {
        method: req.method,
        path: req.path,
        timestamp: new Date().toISOString()
      });
      next();
    });
  }

  /**
   * Define las rutas MCP para operaciones de archivos
   */
 setupRoutes() {
    // Ruta raíz para verificar disponibilidad del servidor MCP
    this.app.get('/', async (req, res) => {
      res.json({
        name: 'AulaIA Local Files MCP Server',
        version: '1.0.0',
        description: 'Servidor MCP para acceso a archivos locales del sistema AulaIA',
        capabilities: ['read_file', 'list_directory', 'file_info']
      });
    });

    // Endpoint para leer contenido de archivos
    this.app.post('/read-file', async (req, res) => {
      try {
        const { filePath } = req.body;
        
        if (!filePath) {
          return res.status(400).json({
            error: 'Falta el parámetro filePath'
          });
        }

        // Validar que la ruta esté dentro de las rutas permitidas
        if (!this.isPathAllowed(filePath)) {
          return res.status(403).json({
            error: 'Acceso denegado: ruta no permitida'
          });
        }

        // Verificar que el archivo exista
        const stats = await fs.stat(filePath);
        if (!stats.isFile()) {
          return res.status(400).json({
            error: 'La ruta especificada no es un archivo'
          });
        }

        // Limitar tamaño de archivo para evitar problemas de memoria
        if (stats.size > 10 * 1024 * 1024) { // 10MB
          return res.status(400).json({
            error: 'El archivo es demasiado grande (>10MB)'
          });
        }

        // Leer el contenido del archivo
        const content = await fs.readFile(filePath, 'utf8');
        
        res.json({
          filePath,
          content,
          size: stats.size,
          lastModified: stats.mtime.toISOString()
        });

        logger.info('Archivo leído exitosamente por MCP', {
          filePath,
          size: stats.size
        });
      } catch (error) {
        logger.error('Error en operación MCP read-file:', {
          error: error.message,
          filePath: req.body?.filePath
        });
        
        res.status(500).json({
          error: `Error al leer el archivo: ${error.message}`
        });
      }
    });

    // Endpoint para listar contenido de directorios
    this.app.post('/list-directory', async (req, res) => {
      try {
        const { dirPath = environment.UPLOADS_DIR || './uploads' } = req.body;
        
        // Validar que la ruta esté dentro de las rutas permitidas
        if (!this.isPathAllowed(dirPath)) {
          return res.status(403).json({
            error: 'Acceso denegado: ruta no permitida'
          });
        }

        // Verificar que el directorio exista
        const stats = await fs.stat(dirPath);
        if (!stats.isDirectory()) {
          return res.status(400).json({
            error: 'La ruta especificada no es un directorio'
          });
        }

        // Leer contenido del directorio
        const items = await fs.readdir(dirPath, { withFileTypes: true });
        const directoryContents = items.map(item => ({
          name: item.name,
          type: item.isDirectory() ? 'directory' : 'file',
          path: path.join(dirPath, item.name)
        }));

        res.json({
          directory: dirPath,
          contents: directoryContents
        });

        logger.info('Directorio listado exitosamente por MCP', {
          dirPath,
          itemCount: directoryContents.length
        });
      } catch (error) {
        logger.error('Error en operación MCP list-directory:', {
          error: error.message,
          dirPath: req.body?.dirPath
        });
        
        res.status(500).json({
          error: `Error al listar el directorio: ${error.message}`
        });
      }
    });

    // Endpoint para obtener información de archivos
    this.app.post('/file-info', async (req, res) => {
      try {
        const { filePath } = req.body;
        
        if (!filePath) {
          return res.status(400).json({
            error: 'Falta el parámetro filePath'
          });
        }

        // Validar que la ruta esté dentro de las rutas permitidas
        if (!this.isPathAllowed(filePath)) {
          return res.status(403).json({
            error: 'Acceso denegado: ruta no permitida'
          });
        }

        // Obtener información del archivo
        const stats = await fs.stat(filePath);
        
        res.json({
          filePath,
          isFile: stats.isFile(),
          isDirectory: stats.isDirectory(),
          size: stats.size,
          lastModified: stats.mtime.toISOString(),
          created: stats.birthtime.toISOString(),
          permissions: stats.mode
        });

        logger.info('Información de archivo obtenida exitosamente por MCP', {
          filePath,
          size: stats.size
        });
      } catch (error) {
        logger.error('Error en operación MCP file-info:', {
          error: error.message,
          filePath: req.body?.filePath
        });
        
        res.status(500).json({
          error: `Error al obtener información del archivo: ${error.message}`
        });
      }
    });

    // Endpoint para búsqueda de archivos por patrón
    this.app.post('/search-files', async (req, res) => {
      try {
        const { pattern, searchPath = environment.UPLOADS_DIR || './uploads' } = req.body;
        
        if (!pattern) {
          return res.status(400).json({
            error: 'Falta el parámetro pattern'
          });
        }

        // Validar que la ruta esté dentro de las rutas permitidas
        if (!this.isPathAllowed(searchPath)) {
          return res.status(403).json({
            error: 'Acceso denegado: ruta no permitida'
          });
        }

        // Buscar archivos que coincidan con el patrón
        const files = await this.searchFiles(pattern, searchPath);
        
        res.json({
          pattern,
          searchPath,
          results: files
        });

        logger.info('Búsqueda de archivos realizada exitosamente por MCP', {
          pattern,
          searchPath,
          resultCount: files.length
        });
      } catch (error) {
        logger.error('Error en operación MCP search-files:', {
          error: error.message,
          pattern: req.body?.pattern,
          searchPath: req.body?.searchPath
        });
        
        res.status(500).json({
          error: `Error al buscar archivos: ${error.message}`
        });
      }
    });
  }

  /**
   * Obtiene las rutas permitidas para acceso MCP
   */
   getAllowedPaths() {
     // Si MCP_ALLOWED_PATHS está definido en el entorno, usarlo; de lo contrario, usar valores por defecto
     if (environment.MCP_ALLOWED_PATHS && environment.MCP_ALLOWED_PATHS.length > 0) {
       return environment.MCP_ALLOWED_PATHS.map(p => path.resolve(p));
     }
     
     // Valores por defecto
     return [
       path.resolve(environment.UPLOADS_DIR || path.join(__dirname, '../../../uploads')),
       path.resolve(environment.RESOURCES_DIR || path.join(__dirname, '../../../resources')),
       path.resolve(environment.DOCS_DIR || path.join(__dirname, '../../../docs')),
       path.resolve(environment.BACKEND_DOCS_DIR || path.join(__dirname, '../../../backend/docs'))
     ].filter(Boolean); // Filtrar valores nulos o indefinidos
   }

  /**
   * Valida si una ruta está permitida para acceso MCP
   */
  isPathAllowed(requestedPath) {
    // Normalizar la ruta para evitar ataques de navegación de directorio
    const normalizedPath = path.resolve(requestedPath);
    
    return this.allowedPaths.some(allowedPath => {
      const resolvedAllowedPath = path.resolve(allowedPath);
      return normalizedPath.startsWith(resolvedAllowedPath);
    });
  }

  /**
   * Busca archivos recursivamente que coincidan con un patrón
   */
  async searchFiles(pattern, searchPath, results = []) {
    try {
      const items = await fs.readdir(searchPath, { withFileTypes: true });
      
      for (const item of items) {
        const itemPath = path.join(searchPath, item.name);
        
        // Validar que el archivo esté en una ruta permitida
        if (!this.isPathAllowed(itemPath)) {
          continue;
        }
        
        if (item.isDirectory()) {
          await this.searchFiles(pattern, itemPath, results);
        } else if (item.name.toLowerCase().includes(pattern.toLowerCase())) {
          results.push(itemPath);
        }
      }
      
      return results;
    } catch (error) {
      logger.error('Error al buscar archivos:', {
        error: error.message,
        pattern,
        searchPath
      });
      return [];
    }
  }

 /**
   * Inicia el servidor MCP
   */
  async start(port = 8080) {
    return new Promise((resolve, reject) => {
      const server = this.app.listen(port, () => {
        logger.info(`Servidor MCP iniciado en el puerto ${port}`, {
          allowedPaths: this.allowedPaths,
          timestamp: new Date().toISOString()
        });
        resolve(server);
      });
      
      server.on('error', (error) => {
        logger.error('Error al iniciar servidor MCP:', {
          error: error.message
        });
        reject(error);
      });
    });
  }

  /**
   * Cierra el servidor MCP
   */
  close() {
    if (this.server) {
      this.server.close();
    }
 }
}

export default LocalFilesMCP;