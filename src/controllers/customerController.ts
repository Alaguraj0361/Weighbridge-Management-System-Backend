import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';
import logActivity from '../utils/logger';

export const getCustomers = async (req: AuthRequest, res: Response) => {
  try {
    // If 'all=true' is passed, fetch all without pagination (useful for dropdowns in UI)
    if (req.query.all === 'true') {
      const customers = await prisma.customer.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' }
      });
      return res.status(200).json({ customers });
    }

    const { search, status, page = 1, limit = 10 } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (status && (status === 'ACTIVE' || status === 'INACTIVE')) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { name: { contains: String(search) } },
        { mobile: { contains: String(search) } },
        { gstNumber: { contains: String(search) } },
        { email: { contains: String(search) } }
      ];
    }

    const total = await prisma.customer.count({ where });
    const customers = await prisma.customer.findMany({
      where,
      skip,
      take: limitNum,
      orderBy: { id: 'desc' }
    });

    return res.status(200).json({
      customers,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    console.error('getCustomers error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getCustomerById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const customer = await prisma.customer.findUnique({
      where: { id: Number(id) }
    });

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    return res.status(200).json(customer);
  } catch (error) {
    console.error('getCustomerById error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const createCustomer = async (req: AuthRequest, res: Response) => {
  try {
    const { name, mobile, address, gstNumber, email, status } = req.body;

    if (!name || !mobile || !address || !gstNumber || !email) {
      return res.status(400).json({ message: 'All customer fields are required' });
    }

    const customer = await prisma.customer.create({
      data: {
        name,
        mobile,
        address,
        gstNumber,
        email,
        status: status || 'ACTIVE'
      }
    });

    await logActivity(
      req.user?.id || null,
      'CREATE_CUSTOMER',
      `Created customer: ${name} (${customer.id})`,
      req.ip
    );

    return res.status(201).json(customer);
  } catch (error) {
    console.error('createCustomer error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateCustomer = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { name, mobile, address, gstNumber, email, status } = req.body;
    const customerId = Number(id);

    const checkExists = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!checkExists) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const customer = await prisma.customer.update({
      where: { id: customerId },
      data: {
        name,
        mobile,
        address,
        gstNumber,
        email,
        status
      }
    });

    await logActivity(
      req.user?.id || null,
      'UPDATE_CUSTOMER',
      `Updated customer profile: ${customer.name}`,
      req.ip
    );

    return res.status(200).json(customer);
  } catch (error) {
    console.error('updateCustomer error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteCustomer = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const customerId = Number(id);

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    // Check dependency link to prevent broken database relations
    const linkedWeighments = await prisma.weighment.count({ where: { customerId } });
    if (linkedWeighments > 0) {
      await prisma.customer.update({
        where: { id: customerId },
        data: { status: 'INACTIVE' }
      });
      await logActivity(
        req.user?.id || null,
        'DEACTIVATE_CUSTOMER',
        `Deactivated customer ID ${customerId} due to existing weighments`,
        req.ip
      );
      return res.status(200).json({
        message: 'Customer has historical transaction data. Deactivated status instead of physical deletion.'
      });
    }

    await prisma.customer.delete({ where: { id: customerId } });
    await logActivity(req.user?.id || null, 'DELETE_CUSTOMER', `Deleted customer: ${customer.name}`, req.ip);

    return res.status(200).json({ message: 'Customer deleted successfully' });
  } catch (error) {
    console.error('deleteCustomer error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
