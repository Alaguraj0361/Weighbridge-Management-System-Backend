import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';
import logActivity from '../utils/logger';

export const getInvoices = async (req: AuthRequest, res: Response) => {
  try {
    const { search, paidStatus, page = 1, limit = 10 } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (paidStatus && (paidStatus === 'PAID' || paidStatus === 'UNPAID')) {
      where.paidStatus = paidStatus;
    }

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: String(search) } },
        { customer: { name: { contains: String(search) } } }
      ];
    }

    const total = await prisma.invoice.count({ where });
    const invoices = await prisma.invoice.findMany({
      where,
      skip,
      take: limitNum,
      include: {
        customer: {
          select: { id: true, name: true, gstNumber: true, mobile: true }
        },
        weighments: true
      },
      orderBy: { id: 'desc' }
    });

    return res.status(200).json({
      invoices,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    console.error('getInvoices error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getInvoiceById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const invoice = await prisma.invoice.findUnique({
      where: { id: Number(id) },
      include: {
        customer: true,
        weighments: {
          include: {
            operator: { select: { id: true, name: true } }
          }
        }
      }
    });

    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    return res.status(200).json(invoice);
  } catch (error) {
    console.error('getInvoiceById error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateInvoiceStatus = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { paidStatus } = req.body;

    if (!paidStatus || (paidStatus !== 'PAID' && paidStatus !== 'UNPAID')) {
      return res.status(400).json({ message: 'Invalid paidStatus value (must be PAID or UNPAID)' });
    }

    const invoice = await prisma.invoice.update({
      where: { id: Number(id) },
      data: { paidStatus },
      include: { customer: true }
    });

    await logActivity(
      req.user?.id || null,
      'UPDATE_INVOICE_STATUS',
      `Changed invoice: ${invoice.invoiceNumber} status to ${paidStatus}`,
      req.ip
    );

    return res.status(200).json(invoice);
  } catch (error) {
    console.error('updateInvoiceStatus error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
