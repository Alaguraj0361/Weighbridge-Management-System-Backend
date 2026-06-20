import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/settingsController';
import { authenticateJWT, requireAdmin } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

router.get('/', getSettings);
router.put('/', requireAdmin, updateSettings);

export default router;
