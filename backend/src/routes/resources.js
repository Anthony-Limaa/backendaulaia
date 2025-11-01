import express from 'express';
import multer from 'multer';
import Joi from 'joi';
import { environment } from '../config/environment.js';
import { ResourcesController } from '../controllers/resources-controller.js';
import { ResourceService } from '../services/resource-service.js';
import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

const router = express.Router();

/**
 * Configuración de multer para subida de archivos
 */
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // Los archivos se guardan temporalmente aquí, luego se mueven por el servicio
    cb(null, environment.UPLOAD_DIR + '/temp/');
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB máximo
    files: 1 // Solo un archivo por solicitud
  },
  fileFilter: (req, file, cb) => {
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

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Tipo de archivo no soportado: ${file.mimetype}. Tipos permitidos: PDF, DOCX, TXT, JPG, PNG, GIF, WEBP`), false);
    }
  }
});

/**
 * Esquemas de validación
 */
const uploadSchema = Joi.object({
  title: Joi.string().min(1).max(200).required().messages({
    'string.min': 'El título debe tener al menos 1 caracter',
    'string.max': 'El título no puede exceder 200 caracteres',
    'any.required': 'El título es requerido'
  }),
  description: Joi.string().max(1000).allow('').optional().messages({
    'string.max': 'La descripción no puede exceder 1000 caracteres'
  }),
  career: Joi.string().min(2).max(50).required().messages({
    'string.min': 'La carrera debe tener al menos 2 caracteres',
    'string.max': 'La carrera no puede exceder 50 caracteres',
    'any.required': 'La carrera es requerida'
  }),
  course: Joi.string().max(100).optional().messages({
    'string.max': 'El curso no puede exceder 100 caracteres'
  }),
  semester: Joi.number().integer().min(1).max(12).optional().messages({
    'number.integer': 'El semestre debe ser un número entero',
    'number.min': 'El semestre debe ser al menos 1',
    'number.max': 'El semestre no puede ser mayor a 12'
  }),
  is_public: Joi.boolean().optional().default(true)
});

const getResourcesSchema = Joi.object({
  career: Joi.string().min(2).max(50).optional(),
  course: Joi.string().max(100).optional(),
  semester: Joi.number().integer().min(1).max(12).optional(),
  limit: Joi.number().integer().min(1).max(100).optional().default(20),
  offset: Joi.number().integer().min(0).optional().default(0),
  includeUploader: Joi.boolean().optional().default(false)
});

const searchSchema = Joi.object({
  q: Joi.string().min(1).max(200).required().messages({
    'string.min': 'El término de búsqueda debe tener al menos 1 caracter',
    'string.max': 'El término de búsqueda no puede exceder 200 caracteres',
    'any.required': 'El término de búsqueda es requerido'
  }),
  career: Joi.string().min(2).max(50).optional(),
  course: Joi.string().max(100).optional(),
  semester: Joi.number().integer().min(1).max(12).optional()
});

const updateResourceSchema = Joi.object({
  title: Joi.string().min(1).max(200).optional(),
  description: Joi.string().max(1000).allow('').optional(),
  career: Joi.string().min(2).max(50).optional(),
  course: Joi.string().max(100).optional(),
  semester: Joi.number().integer().min(1).max(12).optional(),
  is_public: Joi.boolean().optional()
}).min(1);

/**
 * Importar middleware de autenticación
 */
import { authenticateToken } from '../middleware/auth.js';

/**
 * POST /api/resources/upload
 * Sube un nuevo recurso académico
 */
router.post('/upload', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    // Validar datos del formulario
    const { error, value } = uploadSchema.validate({
      title: req.body.title,
      description: req.body.description,
      career: req.body.career,
      course: req.body.course,
      semester: req.body.semester ? parseInt(req.body.semester) : undefined,
      is_public: req.body.is_public === 'true'
    });

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Datos de entrada inválidos',
        details: errors
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: 'No se proporcionó ningún archivo'
      });
    }

    // Subir recurso
    const resource = await ResourceService.uploadResource(
      req.file,
      value,
      req.user.id
    );

    logger.info('Recurso subido exitosamente:', {
      resourceId: resource.id,
      uploaderId: req.user.id,
      filename: req.file.originalname,
      size: req.file.size
    });

    res.status(201).json({
      success: true,
      message: 'Recurso subido exitosamente',
      resource: {
        id: resource.id,
        original_filename: resource.original_filename,
        title: resource.title,
        career: resource.career,
        upload_date: resource.upload_date
      }
    });
  } catch (error) {
    logger.error('Error en ruta de subida:', {
      error: error.message,
      uploaderId: req.user?.id,
      filename: req.file?.originalname
    });

    if (error.message.includes('Tipo de archivo no soportado')) {
      res.status(400).json({
        error: error.message
      });
    } else if (error.message.includes('Archivo demasiado grande')) {
      res.status(413).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * GET /api/resources
 * Lista recursos con filtros y paginación
 */
router.get('/', async (req, res) => {
  try {
    const { error, value } = getResourcesSchema.validate(req.query);

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Parámetros de consulta inválidos',
        details: errors
      });
    }

    // Si se solicita información del uploader, verificar autenticación
    if (value.includeUploader) {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          error: 'Token de autenticación requerido para ver información del uploader'
        });
      }

      const token = authHeader.substring(7);
      const user = await AuthService.getUserFromToken(token);

      if (!user) {
        return res.status(401).json({
          error: 'Token inválido o usuario no encontrado'
        });
      }

      req.user = user;
    }

    const resources = await ResourceService.getResources(
      {
        career: value.career,
        course: value.course,
        semester: value.semester,
        includeUploader: value.includeUploader
      },
      {
        limit: value.limit,
        offset: value.offset
      }
    );

    // Obtener total para paginación (simplificado)
    const total = resources.length; // En una implementación real, esto vendría de la consulta

    res.json({
      success: true,
      data: resources,
      pagination: {
        limit: value.limit,
        offset: value.offset,
        total: total
      }
    });
  } catch (error) {
    logger.error('Error en ruta obteniendo recursos:', {
      error: error.message,
      filters: req.query
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/resources/:id
 * Obtiene un recurso específico por ID
 */
router.get('/:id', async (req, res) => {
  try {
    const resourceId = parseInt(req.params.id);
    if (isNaN(resourceId)) {
      return res.status(400).json({
        error: 'ID de recurso inválido'
      });
    }

    let userId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const user = await AuthService.getUserFromToken(token);
      if (user) {
        userId = user.id;
        req.user = user;
      }
    }

    const resource = await ResourceService.getResourceById(resourceId, userId);

    res.json({
      success: true,
      data: resource
    });
  } catch (error) {
    logger.error('Error en ruta obteniendo recurso por ID:', {
      error: error.message,
      resourceId: req.params.id,
      userId: 'unknown'
    });

    if (error.message.includes('no encontrado')) {
      res.status(404).json({
        error: error.message
      });
    } else if (error.message.includes('Acceso denegado')) {
      res.status(403).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * GET /api/resources/search
 * Busca recursos por término de búsqueda
 */
router.get('/search', async (req, res) => {
  try {
    const { error, value } = searchSchema.validate(req.query);

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Parámetros de búsqueda inválidos',
        details: errors
      });
    }

    const resources = await ResourceService.searchResources(value.q, {
      career: value.career,
      course: value.course,
      semester: value.semester
    });

    res.json({
      success: true,
      data: resources,
      query: value.q,
      total_results: resources.length
    });
  } catch (error) {
    logger.error('Error buscando recursos:', {
      error: error.message,
      query: req.query.q
    });

    if (error.message.includes('Término de búsqueda requerido')) {
      res.status(400).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * DELETE /api/resources/:id
 * Elimina un recurso (requiere ser el propietario)
 */
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const resourceId = parseInt(req.params.id);
    if (isNaN(resourceId)) {
      return res.status(400).json({
        error: 'ID de recurso inválido'
      });
    }

    await ResourceService.deleteResource(resourceId, req.user.id);

    logger.info('Recurso eliminado exitosamente:', {
      resourceId: resourceId,
      deletedBy: req.user.id
    });

    res.json({
      success: true,
      message: 'Recurso eliminado exitosamente'
    });
  } catch (error) {
    logger.error('Error en ruta eliminando recurso:', {
      error: error.message,
      resourceId: req.params.id,
      userId: req.user.id
    });

    if (error.message.includes('no encontrado')) {
      res.status(404).json({
        error: error.message
      });
    } else if (error.message.includes('No tienes permiso')) {
      res.status(403).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * PUT /api/resources/:id
 * Actualiza los metadatos de un recurso (requiere ser el propietario)
 */
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const resourceId = parseInt(req.params.id);
    if (isNaN(resourceId)) {
      return res.status(400).json({
        error: 'ID de recurso inválido'
      });
    }

    const { error, value } = updateResourceSchema.validate(req.body);

    if (error) {
      const errors = error.details.map(detail => detail.message);
      return res.status(400).json({
        error: 'Datos de actualización inválidos',
        details: errors
      });
    }

    // Procesar valores especiales
    if (value.semester !== undefined) {
      value.semester = parseInt(value.semester);
    }
    if (value.is_public !== undefined) {
      value.is_public = value.is_public === true;
    }

    const updatedResource = await ResourceService.updateResource(
      resourceId,
      value,
      req.user.id
    );

    logger.info('Recurso actualizado exitosamente:', {
      resourceId: resourceId,
      updatedBy: req.user.id,
      updatedFields: Object.keys(value)
    });

    res.json({
      success: true,
      message: 'Recurso actualizado exitosamente',
      resource: updatedResource
    });
  } catch (error) {
    logger.error('Error actualizando recurso:', {
      error: error.message,
      resourceId: req.params.id,
      userId: req.user.id,
      updateData: req.body
    });

    if (error.message.includes('no encontrado')) {
      res.status(404).json({
        error: error.message
      });
    } else if (error.message.includes('No tienes permiso')) {
      res.status(403).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

export default router;