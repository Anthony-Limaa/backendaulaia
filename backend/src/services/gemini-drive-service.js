import { GoogleAuth } from 'google-auth-library';
import { google } from 'googleapis';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';
import fs from 'fs/promises';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

class GeminiDriveService {
  constructor() {
    this.geminiApiKey = environment.GEMINI_API_KEY;
    this.driveFolderId = environment.GOOGLE_DRIVE_FOLDER_ID;
    this.sheetsSpreadsheetId = environment.GOOGLE_SHEETS_SPREADSHEET_ID;
    
    // Inicializar cliente de Google
    this.auth = new GoogleAuth({
      credentials: {
        client_email: environment.GOOGLE_CLIENT_EMAIL,
        private_key: environment.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      },
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/spreadsheets'
      ],
    });
    
    this.drive = google.drive({ version: 'v3', auth: this.auth });
    this.sheets = google.sheets({ version: 'v4', auth: this.auth });
  }

  /**
   * Procesa archivos de una carpeta de Google Drive con Gemini
   */
  async processDriveFolder() {
    try {
      // Listar archivos en la carpeta
      const files = await this.listFilesInFolder(this.driveFolderId);
      
      // Procesar cada archivo con Gemini
      for (const file of files) {
        await this.processFileWithGemini(file);
      }
      
      logger.info('Procesamiento de carpeta de Drive completado', { 
        folderId: this.driveFolderId, 
        filesProcessed: files.length 
      });
      
      return { success: true, filesProcessed: files.length };
    } catch (error) {
      logger.error('Error procesando carpeta de Drive:', {
        error: error.message,
        folderId: this.driveFolderId
      });
      
      throw error;
    }
 }

  /**
   * Lista archivos en una carpeta de Google Drive
   */
  async listFilesInFolder(folderId) {
    try {
      const res = await this.drive.files.list({
        q: `'${folderId}' in parents`,
        fields: 'files(id, name, mimeType, modifiedTime)',
        orderBy: 'modifiedTime desc'
      });
      
      return res.data.files || [];
    } catch (error) {
      logger.error('Error listando archivos en carpeta de Drive:', {
        error: error.message,
        folderId
      });
      
      throw error;
    }
 }

  /**
   * Procesa un archivo específico con Gemini
   */
  async processFileWithGemini(file) {
    try {
      // Descargar archivo
      const tempPath = await this.downloadFile(file.id, file.name);
      
      // Extraer texto del archivo
      let fileText = '';
      if (file.mimeType === 'application/pdf') {
        fileText = await this.extractTextFromPdf(tempPath);
      } else if (file.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        fileText = await this.extractTextFromDocx(tempPath);
      } else if (file.mimeType === 'text/plain' || file.mimeType === 'text/html') {
        fileText = await fs.readFile(tempPath, 'utf8');
      } else {
        // Para otros tipos de archivo, intentar como texto
        fileText = await fs.readFile(tempPath, 'utf8');
      }
      
      // Analizar contenido con Gemini
      const analysis = await this.analyzeContentWithGemini(fileText, file.name);
      
      // Guardar análisis en Google Sheets
      await this.saveAnalysisToSheets(analysis, file);
      
      // Limpiar archivo temporal
      await fs.unlink(tempPath);
      
      logger.info('Archivo procesado exitosamente con Gemini', {
        fileId: file.id,
        fileName: file.name
      });
      
      return analysis;
    } catch (error) {
      logger.error('Error procesando archivo con Gemini:', {
        error: error.message,
        fileId: file.id,
        fileName: file.name
      });
      
      throw error;
    }
  }

  /**
   * Descarga un archivo de Google Drive
   */
  async downloadFile(fileId, fileName) {
    try {
      const tempDir = './temp';
      await fs.mkdir(tempDir, { recursive: true });
      
      const tempPath = path.join(tempDir, fileName);
      
      const response = await this.drive.files.get({
        fileId: fileId,
        alt: 'media'
      }, { responseType: 'stream' });
      
      const dest = fs.createWriteStream(tempPath);
      response.data.pipe(dest);
      
      return new Promise((resolve, reject) => {
        dest.on('finish', () => resolve(tempPath));
        dest.on('error', reject);
      });
    } catch (error) {
      logger.error('Error descargando archivo de Drive:', {
        error: error.message,
        fileId
      });
      
      throw error;
    }
  }

  /**
   * Extrae texto de un PDF
   */
  async extractTextFromPdf(pdfPath) {
    try {
      const { stdout } = await execAsync(`pdftotext "${pdfPath}" -`);
      return stdout;
    } catch (error) {
      logger.warn('Error extrayendo texto de PDF con pdftotext, intentando alternativa:', {
        error: error.message,
        pdfPath
      });
      
      // Alternativa: usar pdf.js o alguna librería de node
      // Por ahora, devolver mensaje indicando que no se pudo extraer
      return `No se pudo extraer texto del PDF: ${path.basename(pdfPath)}`;
    }
  }

  /**
   * Extrae texto de un DOCX
   */
  async extractTextFromDocx(docxPath) {
    try {
      const { stdout } = await execAsync(`docx2txt "${docxPath}"`);
      return stdout;
    } catch (error) {
      logger.warn('Error extrayendo texto de DOCX con docx2txt, intentando alternativa:', {
        error: error.message,
        docxPath
      });
      
      // Alternativa: devolver mensaje indicando que no se pudo extraer
      return `No se pudo extraer texto del DOCX: ${path.basename(docxPath)}`;
    }
  }

  /**
   * Analiza contenido con Gemini
   */
  async analyzeContentWithGemini(content, fileName) {
    try {
      // Limitar el tamaño del contenido para evitar errores de API
      const maxContentLength = 100000; // Aproximadamente 100KB
      const truncatedContent = content.length > maxContentLength 
        ? content.substring(0, maxContentLength) 
        : content;

      const prompt = `Analiza el siguiente contenido académico del archivo "${fileName}" y proporciona:

1. Un resumen conciso de los temas principales
2. Los conceptos clave y definiciones importantes
3. Las fórmulas o teoremas relevantes (si aplica)
4. Ejemplos o casos de estudio importantes
5. Palabras clave o términos técnicos relevantes

Contenido:
${truncatedContent}`;

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${this.geminiApiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: prompt
            }]
          }],
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens: 2000,
            topP: 0.8,
            topK: 40
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Error de API de Gemini: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.candidates || data.candidates.length === 0) {
        throw new Error('No se recibió respuesta válida de Gemini');
      }

      const analysis = data.candidates[0].content.parts[0].text;
      
      logger.info('Contenido analizado exitosamente con Gemini', {
        fileName,
        contentLength: truncatedContent.length
      });
      
      return {
        fileName,
        originalContent: truncatedContent,
        analysis,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error analizando contenido con Gemini:', {
        error: error.message,
        fileName
      });
      
      throw error;
    }
  }

  /**
   * Guarda análisis en Google Sheets
   */
  async saveAnalysisToSheets(analysis, file) {
    try {
      const values = [
        [
          file.id,
          file.name,
          file.mimeType,
          file.modifiedTime,
          analysis.analysis.substring(0, 5000), // Limitar longitud
          analysis.timestamp
        ]
      ];

      await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.sheetsSpreadsheetId,
        range: 'Analisis!A:F', // Asumiendo una hoja llamada 'Analisis'
        valueInputOption: 'RAW',
        resource: {
          values
        }
      });

      logger.info('Análisis guardado en Google Sheets', {
        fileId: file.id,
        fileName: file.name,
        spreadsheetId: this.sheetsSpreadsheetId
      });
    } catch (error) {
      logger.error('Error guardando análisis en Google Sheets:', {
        error: error.message,
        fileId: file.id,
        fileName: file.name
      });
      
      throw error;
    }
 }

  /**
   * Busca información relevante en los análisis almacenados
   */
  async searchRelevantContent(query) {
    try {
      // Obtener todos los análisis de la hoja
      const response = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.sheetsSpreadsheetId,
        range: 'Analisis!A:F'
      });

      const rows = response.data.values;
      if (!rows || rows.length === 0) {
        return [];
      }

      // Extraer encabezados y datos
      const headers = rows[0];
      const dataRows = rows.slice(1);

      // Buscar coincidencias simples basadas en la consulta
      const relevantResults = [];
      const queryLower = query.toLowerCase();

      for (const row of dataRows) {
        const fileId = row[0] || '';
        const fileName = row[1] || '';
        const mimeType = row[2] || '';
        const modifiedTime = row[3] || '';
        const analysis = row[4] || '';
        const timestamp = row[5] || '';

        // Calcular relevancia simple basada en coincidencias de palabras
        const analysisLower = analysis.toLowerCase();
        const queryWords = queryLower.split(/\s+/).filter(word => word.length > 2);
        
        let relevanceScore = 0;
        for (const word of queryWords) {
          if (analysisLower.includes(word)) {
            relevanceScore += 1;
          }
        }

        if (relevanceScore > 0) {
          relevantResults.push({
            fileId,
            fileName,
            mimeType,
            modifiedTime,
            analysis,
            timestamp,
            relevanceScore
          });
        }
      }

      // Ordenar por relevancia (puntuación más alta primero)
      relevantResults.sort((a, b) => b.relevanceScore - a.relevanceScore);

      logger.info('Búsqueda en contenido analizado completada', {
        queryLength: query.length,
        resultsFound: relevantResults.length
      });

      return relevantResults.slice(0, 5); // Devolver top 5 resultados
    } catch (error) {
      logger.error('Error buscando contenido relevante en Sheets:', {
        error: error.message,
        query
      });
      
      throw error;
    }
  }

  /**
   * Responde una pregunta usando contenido analizado previamente
   */
  async answerQuestion(query) {
    try {
      // Verificar si la API key está configurada
      if (!this.geminiApiKey) {
        throw new Error('GEMINI_API_KEY no está configurada en las variables de entorno');
      }

      // Buscar contenido relevante
      let relevantContent = [];
      try {
        relevantContent = await this.searchRelevantContent(query);
      } catch (searchError) {
        logger.warn('Error buscando contenido relevante, continuando con pregunta general:', {
          error: searchError.message,
          query
        });
      }
      
      let context = '';
      if (relevantContent.length > 0) {
        // Combinar los análisis más relevantes
        context = 'Información relevante encontrada:\n\n';
        for (const item of relevantContent) {
          context += `Documento: ${item.fileName}\n`;
          context += `Contenido: ${item.analysis}\n\n`;
        }
      } else {
        context = 'No se encontró información relevante en los documentos analizados.';
      }

      // Formular prompt para Gemini
      const prompt = `${context}\n\nPregunta: ${query}\n\nResponde la pregunta basándote en la información proporcionada. Si no puedes responder con base en la información, indica claramente que no se encontró información relevante.`;

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${this.geminiApiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: prompt
            }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 100,
            topP: 0.9,
            topK: 40
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Error de API de Gemini: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.candidates || data.candidates.length === 0) {
        throw new Error('No se recibió respuesta válida de Gemini');
      }

      const answer = data.candidates[0].content.parts[0].text;
      
      // Registrar la interacción en Sheets
      await this.logInteraction(query, answer, relevantContent);
      
      logger.info('Pregunta respondida exitosamente contenido de Drive', {
        queryLength: query.length,
        relevantDocs: relevantContent.length
      });
      
      return answer;
    } catch (error) {
      logger.error('Error respondiendo pregunta con contenido de Drive:', {
        error: error.message,
        query
      });
      
      // No lanzar el error sino devolver un mensaje de fallback
      return `Lo siento, no pude procesar tu pregunta en este momento. Por favor, verifica que las credenciales de Gemini estén correctamente configuradas.`;
    }
  }

  /**
   * Registra interacción en Google Sheets
   */
  async logInteraction(query, response, relevantContent) {
    try {
      const values = [
        [
          new Date().toISOString(),
          query.substring(0, 1000), // Limitar longitud
          response.substring(0, 2000), // Limitar longitud
          relevantContent.length,
          JSON.stringify(relevantContent.map(item => item.fileName)).substring(0, 1000)
        ]
      ];

      await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.sheetsSpreadsheetId,
        range: 'Interacciones!A:E', // Hoja de interacciones
        valueInputOption: 'RAW',
        resource: {
          values
        }
      });
    } catch (error) {
      logger.error('Error registrando interacción en Google Sheets:', {
        error: error.message
      });
      // No lanzar error aquí para no afectar la respuesta principal
    }
  }
}

// Exportar instancia única
const geminiDriveService = new GeminiDriveService();
export default geminiDriveService;