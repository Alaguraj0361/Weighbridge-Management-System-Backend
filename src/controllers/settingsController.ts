import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';
import logActivity from '../utils/logger';

export const getSettings = async (req: AuthRequest, res: Response) => {
  try {
    let settings = await prisma.companySetting.findFirst();
    if (!settings) {
      settings = await prisma.companySetting.create({
        data: {
          id: 1,
          companyName: 'Smart Weighbridge Inc.',
          gstNumber: '27AADCS1234F1Z1',
          address: 'Plot 42, Industrial Area Gate 3, Mumbai, MH, 400001',
          phone: '+91 9999988888',
          weighmentCharge: 100.0,
          gstPercentage: 18.0
        }
      });
    }
    return res.status(200).json(settings);
  } catch (error) {
    console.error('getSettings error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateSettings = async (req: AuthRequest, res: Response) => {
  try {
    const { companyName, gstNumber, address, phone, weighmentCharge, gstPercentage, logoUrl } = req.body;

    const data: any = {};
    if (companyName) data.companyName = companyName;
    if (gstNumber) data.gstNumber = gstNumber;
    if (address) data.address = address;
    if (phone) data.phone = phone;
    if (weighmentCharge !== undefined) data.weighmentCharge = Number(weighmentCharge);
    if (gstPercentage !== undefined) data.gstPercentage = Number(gstPercentage);
    if (logoUrl !== undefined) data.logoUrl = logoUrl;

    const settings = await prisma.companySetting.upsert({
      where: { id: 1 },
      update: data,
      create: {
        id: 1,
        companyName: companyName || 'Smart Weighbridge Inc.',
        gstNumber: gstNumber || '27AADCS1234F1Z1',
        address: address || 'Plot 42, Industrial Area Gate 3, Mumbai, MH, 400001',
        phone: phone || '+91 9999988888',
        weighmentCharge: weighmentCharge !== undefined ? Number(weighmentCharge) : 100.0,
        gstPercentage: gstPercentage !== undefined ? Number(gstPercentage) : 18.0,
        logoUrl: logoUrl || null
      }
    });

    await logActivity(
      req.user?.id || null,
      'UPDATE_SETTINGS',
      'Updated company profile, billing charges, or GST settings',
      req.ip
    );

    return res.status(200).json(settings);
  } catch (error) {
    console.error('updateSettings error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
export default { getSettings, updateSettings };
