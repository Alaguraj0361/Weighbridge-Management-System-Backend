import { Router } from 'express';
import {
  getWeighments,
  getWeighmentById,
  saveGrossWeight,
  saveTareWeight,
  downloadSlipPDF,
  shareWhatsAppSlip
} from '../controllers/weighmentController';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Protect all weighment routes
router.use(authenticateJWT);

router.get('/', getWeighments);
router.get('/:id', getWeighmentById);
router.post('/gross', saveGrossWeight);
router.post('/tare', saveTareWeight);
router.get('/:id/pdf', downloadSlipPDF);
router.get('/:id/share', shareWhatsAppSlip);

export default router;
