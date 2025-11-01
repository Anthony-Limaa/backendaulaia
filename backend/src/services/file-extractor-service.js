import fs from 'fs/promises';
import logger from '../utils/logger.js';

/**
 * Extrae texto de un archivo PDF
 * @param {string} filePath - Ruta del archivo PDF
 * @returns {Promise<string>} Texto extraído
 */
export async function extractTextFromPDF(filePath) {
  try {
    // Importar pdf-parse dinámicamente
    const { default: pdfParse } = await import('pdf-parse');
    const dataBuffer = await fs.readFile(filePath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  } catch (error) {
    logger.error('Error extrayendo texto de PDF:', {
      error: error.message,
      filePath
    });
    throw error;
  }
}

/**
 * Extrae texto de un archivo DOCX
 * @param {string} filePath - Ruta del archivo DOCX
 * @returns {Promise<string>} Texto extraído
 */
export async function extractTextFromDOCX(filePath) {
  try {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  } catch (error) {
    logger.error('Error extrayendo texto de DOCX:', {
      error: error.message,
      filePath
    });
    throw error;
  }
}

/**
 * Extrae texto de un archivo TXT
 * @param {string} filePath - Ruta del archivo TXT
 * @returns {Promise<string>} Texto extraído
 */
export async function extractTextFromTXT(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return content;
  } catch (error) {
    logger.error('Error extrayendo texto de TXT:', {
      error: error.message,
      filePath
    });
    throw error;
  }
}

/**
 * Extrae texto de un archivo HTML
 * @param {string} filePath - Ruta del archivo HTML
 * @returns {Promise<string>} Texto extraído
 */
export async function extractTextFromHTML(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    // Remover etiquetas HTML y extraer solo texto
    const textContent = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return textContent;
  } catch (error) {
    logger.error('Error extrayendo texto de HTML:', {
      error: error.message,
      filePath
    });
    throw error;
  }
}

/**
 * Extrae texto de un archivo CSV
 * @param {string} filePath - Ruta del archivo CSV
 * @returns {Promise<string>} Texto extraído
 */
export async function extractTextFromCSV(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    // Para CSV, simplemente devolvemos el contenido tal cual
    return content;
  } catch (error) {
    logger.error('Error extrayendo texto de CSV:', {
      error: error.message,
      filePath
    });
    throw error;
  }
}

export default {
  extractTextFromPDF,
  extractTextFromDOCX,
  extractTextFromTXT,
  extractTextFromHTML,
  extractTextFromCSV
};