import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';
import logActivity from '../utils/logger';

export const getVehicles = async (req: AuthRequest, res: Response) => {
  try {
    const { search, customerId, status, page = 1, limit = 10 } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (status && (status === 'ACTIVE' || status === 'INACTIVE')) {
      where.status = status;
    }

    if (customerId) {
      where.customerId = Number(customerId);
    }

    if (search) {
      where.OR = [
        { vehicleNumber: { contains: String(search) } },
        { driverName: { contains: String(search) } },
        { driverMobile: { contains: String(search) } },
        { vehicleType: { contains: String(search) } }
      ];
    }

    const total = await prisma.vehicle.count({ where });
    const vehicles = await prisma.vehicle.findMany({
      where,
      skip,
      take: limitNum,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            mobile: true
          }
        }
      },
      orderBy: { id: 'desc' }
    });

    return res.status(200).json({
      vehicles,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    console.error('getVehicles error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getVehicleByNumber = async (req: AuthRequest, res: Response) => {
  try {
    const { vehicleNumber } = req.params;
    const vehicle = await prisma.vehicle.findUnique({
      where: { vehicleNumber: String(vehicleNumber).toUpperCase().trim() },
      include: {
        customer: true
      }
    });

    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle number not registered' });
    }

    return res.status(200).json(vehicle);
  } catch (error) {
    console.error('getVehicleByNumber error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const createVehicle = async (req: AuthRequest, res: Response) => {
  try {
    const { vehicleNumber, driverName, driverMobile, vehicleType, customerId, status } = req.body;

    if (!vehicleNumber || !driverName || !driverMobile || !vehicleType || !customerId) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    const uppercaseVehicleNum = String(vehicleNumber).toUpperCase().trim();

    const existingVehicle = await prisma.vehicle.findUnique({
      where: { vehicleNumber: uppercaseVehicleNum }
    });

    if (existingVehicle) {
      return res.status(400).json({ message: 'Vehicle number is already registered' });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
        vehicleNumber: uppercaseVehicleNum,
        driverName,
        driverMobile,
        vehicleType,
        customerId: Number(customerId),
        status: status || 'ACTIVE'
      },
      include: {
        customer: true
      }
    });

    await logActivity(
      req.user?.id || null,
      'CREATE_VEHICLE',
      `Registered vehicle: ${uppercaseVehicleNum}`,
      req.ip
    );

    return res.status(201).json(vehicle);
  } catch (error) {
    console.error('createVehicle error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateVehicle = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { vehicleNumber, driverName, driverMobile, vehicleType, customerId, status } = req.body;
    const vehicleId = Number(id);

    const vehicleExists = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicleExists) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    const data: any = {};
    if (vehicleNumber) data.vehicleNumber = String(vehicleNumber).toUpperCase().trim();
    if (driverName) data.driverName = driverName;
    if (driverMobile) data.driverMobile = driverMobile;
    if (vehicleType) data.vehicleType = vehicleType;
    if (customerId) data.customerId = Number(customerId);
    if (status) data.status = status;

    if (data.vehicleNumber && data.vehicleNumber !== vehicleExists.vehicleNumber) {
      const duplicate = await prisma.vehicle.findUnique({
        where: { vehicleNumber: data.vehicleNumber }
      });
      if (duplicate) {
        return res.status(400).json({ message: 'Vehicle number already exists' });
      }
    }

    const updatedVehicle = await prisma.vehicle.update({
      where: { id: vehicleId },
      data,
      include: {
        customer: true
      }
    });

    await logActivity(
      req.user?.id || null,
      'UPDATE_VEHICLE',
      `Updated details for vehicle: ${updatedVehicle.vehicleNumber}`,
      req.ip
    );

    return res.status(200).json(updatedVehicle);
  } catch (error) {
    console.error('updateVehicle error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteVehicle = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const vehicleId = Number(id);

    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    await prisma.vehicle.delete({ where: { id: vehicleId } });
    await logActivity(
      req.user?.id || null,
      'DELETE_VEHICLE',
      `Deleted vehicle registration: ${vehicle.vehicleNumber}`,
      req.ip
    );

    return res.status(200).json({ message: 'Vehicle deleted successfully' });
  } catch (error) {
    console.error('deleteVehicle error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
