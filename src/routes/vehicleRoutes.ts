import { Router } from 'express';
import {
  getVehicles,
  getVehicleByNumber,
  createVehicle,
  updateVehicle,
  deleteVehicle
} from '../controllers/vehicleController';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Protect all vehicle routes
router.use(authenticateJWT);

router.get('/', getVehicles);
router.get('/number/:vehicleNumber', getVehicleByNumber);
router.post('/', createVehicle);
router.put('/:id', updateVehicle);
router.delete('/:id', deleteVehicle);

export default router;
