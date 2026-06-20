import { Router } from 'express';
import { getDashboardSummary, getReports } from '../controllers/reportController';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

router.get('/dashboard-summary', getDashboardSummary);
router.get('/data', getReports);

export default router;
