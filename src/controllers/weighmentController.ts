import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';
import logActivity from '../utils/logger';

// Utility to generate dynamic unique Slip Number
const generateSlipNumber = async (): Promise<string> => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
  const count = await prisma.weighment.count({
    where: {
      slipNumber: {
        startsWith: `SL-${dateStr}`
      }
    }
  });
  const seq = String(count + 1).padStart(4, '0');
  return `SL-${dateStr}-${seq}`;
};

// Utility to generate dynamic unique Invoice Number
const generateInvoiceNumber = async (): Promise<string> => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
  const count = await prisma.invoice.count({
    where: {
      invoiceNumber: {
        startsWith: `INV-${dateStr}`
      }
    }
  });
  const seq = String(count + 1).padStart(4, '0');
  return `INV-${dateStr}-${seq}`;
};

export const getWeighments = async (req: AuthRequest, res: Response) => {
  try {
    const { search, status, startDate, endDate, page = 1, limit = 10 } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (status) {
      where.status = status as 'PENDING' | 'COMPLETED';
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(String(startDate));
      }
      if (endDate) {
        // Set to end of day
        const end = new Date(String(endDate));
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (search) {
      where.OR = [
        { slipNumber: { contains: String(search) } },
        { vehicleNumber: { contains: String(search) } },
        { material: { contains: String(search) } },
        { customer: { name: { contains: String(search) } } }
      ];
    }

    const total = await prisma.weighment.count({ where });
    const weighments = await prisma.weighment.findMany({
      where,
      skip,
      take: limitNum,
      include: {
        customer: {
          select: { id: true, name: true, gstNumber: true, mobile: true, address: true }
        },
        operator: {
          select: { id: true, name: true }
        },
        invoice: true
      },
      orderBy: { id: 'desc' }
    });

    return res.status(200).json({
      weighments,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    console.error('getWeighments error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getWeighmentById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const weighment = await prisma.weighment.findUnique({
      where: { id: Number(id) },
      include: {
        customer: true,
        operator: { select: { id: true, name: true } },
        invoice: true
      }
    });

    if (!weighment) {
      return res.status(404).json({ message: 'Weighment record not found' });
    }

    return res.status(200).json(weighment);
  } catch (error) {
    console.error('getWeighmentById error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Step 1: Gross Weight Entry
export const saveGrossWeight = async (req: AuthRequest, res: Response) => {
  try {
    const { vehicleNumber, customerId, material, grossWeight } = req.body;
    const operatorId = req.user?.id;

    if (!vehicleNumber || !customerId || !material || grossWeight === undefined) {
      return res.status(400).json({ message: 'Vehicle number, customer, material, and gross weight are required' });
    }

    if (Number(grossWeight) <= 0) {
      return res.status(400).json({ message: 'Gross weight must be positive' });
    }

    if (!operatorId) {
      return res.status(401).json({ message: 'Operator user session missing' });
    }

    // Check if vehicle has a pending weighment already
    const pendingWeighment = await prisma.weighment.findFirst({
      where: {
        vehicleNumber: String(vehicleNumber).toUpperCase().trim(),
        status: 'PENDING'
      }
    });

    if (pendingWeighment) {
      return res.status(400).json({
        message: 'This vehicle already has a pending Gross weight slip. Complete Tare entry first.',
        weighment: pendingWeighment
      });
    }

    const slipNumber = await generateSlipNumber();

    const weighment = await prisma.weighment.create({
      data: {
        slipNumber,
        vehicleNumber: String(vehicleNumber).toUpperCase().trim(),
        customerId: Number(customerId),
        material,
        grossWeight: Number(grossWeight),
        grossDateTime: new Date(),
        status: 'PENDING',
        operatorId
      },
      include: {
        customer: true
      }
    });

    await logActivity(
      operatorId,
      'GROSS_WEIGHT_ENTRY',
      `Saved Gross weight for vehicle ${weighment.vehicleNumber}: ${weighment.grossWeight} kg (Slip: ${slipNumber})`,
      req.ip
    );

    return res.status(201).json(weighment);
  } catch (error) {
    console.error('saveGrossWeight error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Step 2: Tare Weight Entry & Final Calc & GST Invoice Generation
export const saveTareWeight = async (req: AuthRequest, res: Response) => {
  try {
    const { slipNumber, vehicleNumber, tareWeight } = req.body;
    const operatorId = req.user?.id;

    if ((!slipNumber && !vehicleNumber) || tareWeight === undefined) {
      return res.status(400).json({ message: 'Slip Number or Vehicle Number, and Tare Weight are required' });
    }

    if (Number(tareWeight) <= 0) {
      return res.status(400).json({ message: 'Tare weight must be positive' });
    }

    if (!operatorId) {
      return res.status(401).json({ message: 'Operator user session missing' });
    }

    // Find the pending weighment record
    const weighment = await prisma.weighment.findFirst({
      where: {
        OR: [
          slipNumber ? { slipNumber: String(slipNumber) } : {},
          vehicleNumber ? { vehicleNumber: String(vehicleNumber).toUpperCase().trim(), status: 'PENDING' } : {}
        ].filter(Boolean) as any,
        status: 'PENDING'
      }
    });

    if (!weighment) {
      return res.status(404).json({ message: 'No active pending weighment found for this reference' });
    }

    const gross = weighment.grossWeight;
    const tare = Number(tareWeight);

    // In weighbridges, net weight is gross minus tare. Typically Gross > Tare, but handle absolute values if needed
    const net = gross - tare;
    if (net <= 0) {
      return res.status(400).json({ message: `Invalid weights: Tare weight (${tare} kg) cannot be greater than or equal to Gross weight (${gross} kg)` });
    }

    // Load defaults from System Settings (CompanySetting)
    let companySetting = await prisma.companySetting.findFirst();
    if (!companySetting) {
      // Fallback setting
      companySetting = {
        id: 1,
        companyName: 'Smart Weighbridge Inc.',
        gstNumber: '27AADCS1234F1Z1',
        address: 'Plot 42, Industrial Area, Mumbai',
        phone: '+91 9999988888',
        logoUrl: null,
        weighmentCharge: 100.0,
        gstPercentage: 18.0,
        createdAt: new Date(),
        updatedAt: new Date()
      };
    }

    const charge = companySetting.weighmentCharge;
    const gstRate = companySetting.gstPercentage;
    const gstAmount = Number(((charge * gstRate) / 100).toFixed(2));
    const totalAmount = Number((charge + gstAmount).toFixed(2));

    // Auto Generate Invoice Record
    const invoiceNumber = await generateInvoiceNumber();
    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        customerId: weighment.customerId,
        subTotal: charge,
        gstRate,
        gstAmount,
        totalAmount,
        paidStatus: 'UNPAID'
      }
    });

    // Update weighment record to COMPLETED
    const updatedWeighment = await prisma.weighment.update({
      where: { id: weighment.id },
      data: {
        tareWeight: tare,
        netWeight: net,
        tareDateTime: new Date(),
        status: 'COMPLETED',
        charge,
        gstRate,
        gstAmount,
        totalAmount,
        invoiceId: invoice.id
      },
      include: {
        customer: true,
        invoice: true
      }
    });

    await logActivity(
      operatorId,
      'TARE_WEIGHT_ENTRY',
      `Saved Tare weight for vehicle ${weighment.vehicleNumber}: ${tare} kg. Net: ${net} kg. Invoice generated: ${invoiceNumber}`,
      req.ip
    );

    return res.status(200).json(updatedWeighment);
  } catch (error) {
    console.error('saveTareWeight error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Generate and stream PDF Slip
export const downloadSlipPDF = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const weighment = await prisma.weighment.findUnique({
      where: { id: Number(id) },
      include: {
        customer: true,
        operator: { select: { id: true, name: true } }
      }
    });

    if (!weighment) {
      return res.status(404).json({ message: 'Weighment slip not found' });
    }

    const company = await prisma.companySetting.findFirst() || {
      companyName: 'Smart Weighbridge Inc.',
      gstNumber: '27AADCS1234F1Z1',
      address: 'Plot 42, Industrial Area Gate 3, Mumbai, MH, 400001',
      phone: '+91 9999988888',
      weighmentCharge: 100.0,
      gstPercentage: 18.0
    };

    const generateWeighmentPDF = require('../utils/pdfGenerator').default;
    generateWeighmentPDF(weighment, company, res);
  } catch (error) {
    console.error('downloadSlipPDF error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Generate URL to share PDF details on WhatsApp
export const shareWhatsAppSlip = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const weighment = await prisma.weighment.findUnique({
      where: { id: Number(id) },
      include: { customer: true }
    });

    if (!weighment) {
      return res.status(404).json({ message: 'Weighment slip not found' });
    }

    const cleanMobile = weighment.customer.mobile.replace(/\D/g, '');
    const phone = cleanMobile.length === 10 ? `91${cleanMobile}` : cleanMobile;

    const message = `*Smart Weighbridge System*
*Slip Number:* ${weighment.slipNumber}
*Vehicle Number:* ${weighment.vehicleNumber}
*Customer:* ${weighment.customer.name}
*Material:* ${weighment.material}

*Gross Weight:* ${weighment.grossWeight} kg
*Tare Weight:* ${weighment.tareWeight || 0} kg
*Net Weight:* ${weighment.netWeight || 0} kg

*Invoice Total:* INR ${(weighment.totalAmount || 0).toFixed(2)}
*Operator:* Ticket Generated.

Download PDF: http://localhost:5000/api/weighments/${weighment.id}/pdf`;

    const encodedText = encodeURIComponent(message);
    const whatsappUrl = `https://api.whatsapp.com/send?phone=${phone}&text=${encodedText}`;

    await logActivity(
      req.user?.id || null,
      'WHATSAPP_SHARE',
      `Generated WhatsApp share redirect link for slip: ${weighment.slipNumber}`,
      req.ip
    );

    return res.status(200).json({ whatsappUrl });
  } catch (error) {
    console.error('shareWhatsAppSlip error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

