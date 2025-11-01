import LocalFilesMCP from './local-files-mcp.js';
import logger from '../utils/logger.js';
import { environment } from '../config/environment.js';

/**
 * Servidor principal MCP para el sistema AulaIA
 * Coordina diferentes servidores MCP y gestiona su inicio/parada
 */
class MCPServer {
  constructor() {
    this.localFilesMCP = new LocalFilesMCP();
    this.servers = [];
  }

  /**
   * Inicia todos los servidores MCP configurados
   */
  async startAll() {
    try {
      // Iniciar servidor MCP de archivos locales
      const localFilesPort = environment.MCP_LOCAL_FILES_PORT || 8080;
      const localFilesServer = await this.localFilesMCP.start(localFilesPort);
      this.servers.push(localFilesServer);

      logger.info('Todos los servidores MCP iniciados exitosamente', {
        localFilesPort,
        timestamp: new Date().toISOString()
      });

      return {
        localFilesMCP: {
          port: localFilesPort,
          url: `http://localhost:${localFilesPort}`,
          status: 'running'
        }
      };
    } catch (error) {
      logger.error('Error al iniciar servidores MCP:', {
        error: error.message
      });
      
      // Detener servidores que ya se hayan iniciado
      await this.stopAll();
      
      throw error;
    }
  }

 /**
   * Detiene todos los servidores MCP
   */
  async stopAll() {
    for (const server of this.servers) {
      if (server) {
        server.close();
      }
    }
    
    this.servers = [];
    
    logger.info('Todos los servidores MCP detenidos', {
      timestamp: new Date().toISOString()
    });
  }
}

// Crear instancia única
const mcpServer = new MCPServer();

// Manejar cierre del proceso para detener servidores MCP
process.on('SIGTERM', async () => {
  logger.info('Recibida señal SIGTERM, deteniendo servidores MCP...');
  await mcpServer.stopAll();
});

process.on('SIGINT', async () => {
  logger.info('Recibida señal SIGINT, deteniendo servidores MCP...');
  await mcpServer.stopAll();
});

export default mcpServer;