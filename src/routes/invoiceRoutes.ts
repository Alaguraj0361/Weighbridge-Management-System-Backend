import { Router } from 'express';
import { getInvoices, getInvoiceById, updateInvoiceStatus } from '../controllers/invoiceController';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

router.get('/', getInvoices);
router.get('/:id', getInvoiceById);
router.put('/:id/status', updateInvoiceStatus);

export default router;
