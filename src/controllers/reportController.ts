import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middleware/auth';

export const getDashboardSummary = async (req: AuthRequest, res: Response) => {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    // Run parallel queries for dashboard speeds
    const [
      totalCustomers,
      totalVehicles,
      totalWeighments,
      todaysWeighmentsCount,
      todaysCompletedWeighments,
      monthlyCompletedWeighments,
      recentWeighments
    ] = await Promise.all([
      prisma.customer.count({ where: { status: 'ACTIVE' } }),
      prisma.vehicle.count({ where: { status: 'ACTIVE' } }),
      prisma.weighment.count(),
      prisma.weighment.count({
        where: {
          createdAt: { gte: todayStart, lte: todayEnd }
        }
      }),
      prisma.weighment.findMany({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: todayStart, lte: todayEnd }
        },
        select: { totalAmount: true }
      }),
      prisma.weighment.findMany({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: monthStart }
        },
        select: { totalAmount: true }
      }),
      prisma.weighment.findMany({
        take: 5,
        orderBy: { id: 'desc' },
        include: {
          customer: { select: { name: true } },
          operator: { select: { name: true } }
        }
      })
    ]);

    // Calculate revenue aggregates
    const todayRevenue = todaysCompletedWeighments.reduce((sum, w) => sum + (w.totalAmount || 0), 0);
    const monthlyRevenue = monthlyCompletedWeighments.reduce((sum, w) => sum + (w.totalAmount || 0), 0);

    // Chart aggregations: Daily Revenue and Weight Trends (Last 7 Days)
    const dailyData: { date: string; revenue: number; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      
      const dayStart = new Date(d);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(d);
      dayEnd.setHours(23, 59, 59, 999);

      const dayWeighments = await prisma.weighment.findMany({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: dayStart, lte: dayEnd }
        },
        select: { totalAmount: true }
      });

      const dayRev = dayWeighments.reduce((sum, w) => sum + (w.totalAmount || 0), 0);
      dailyData.push({
        date: dateStr,
        revenue: Number(dayRev.toFixed(2)),
        count: dayWeighments.length
      });
    }

    // Chart aggregations: Monthly Revenue (Last 6 Months)
    const monthlyData: { month: string; revenue: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const monthStr = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

      const mStart = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);

      const mWeighments = await prisma.weighment.findMany({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: mStart, lte: mEnd }
        },
        select: { totalAmount: true }
      });

      const mRev = mWeighments.reduce((sum, w) => sum + (w.totalAmount || 0), 0);
      monthlyData.push({
        month: monthStr,
        revenue: Number(mRev.toFixed(2))
      });
    }

    return res.status(200).json({
      metrics: {
        totalCustomers,
        totalVehicles,
        totalWeighments,
        todaysWeighmentsCount,
        todayRevenue: Number(todayRevenue.toFixed(2)),
        monthlyRevenue: Number(monthlyRevenue.toFixed(2))
      },
      recentWeighments,
      charts: {
        daily: dailyData,
        monthly: monthlyData
      }
    });
  } catch (error) {
    console.error('getDashboardSummary error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getReports = async (req: AuthRequest, res: Response) => {
  try {
    const { startDate, endDate, customerId, vehicleNumber, reportType } = req.query;

    const where: any = { status: 'COMPLETED' };

    // Apply customer filters
    if (customerId) {
      where.customerId = Number(customerId);
    }

    // Apply vehicle filters
    if (vehicleNumber) {
      where.vehicleNumber = String(vehicleNumber).toUpperCase().trim();
    }

    // Apply Date Range filters
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(String(startDate));
      }
      if (endDate) {
        const end = new Date(String(endDate));
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    // Apply Preset Report Type filters
    const now = new Date();
    if (reportType === 'daily') {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      where.createdAt = { gte: todayStart, lte: todayEnd };
    } else if (reportType === 'monthly') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      where.createdAt = { gte: monthStart };
    } else if (reportType === 'yearly') {
      const yearStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      where.createdAt = { gte: yearStart };
    }

    const records = await prisma.weighment.findMany({
      where,
      include: {
        customer: { select: { name: true, gstNumber: true } },
        operator: { select: { name: true } },
        invoice: true
      },
      orderBy: { id: 'desc' }
    });

    // Calculate aggregated totals
    const totalVehiclesCount = records.length;
    const totalWeight = records.reduce((sum, r) => sum + (r.netWeight || 0), 0);
    const totalRevenue = records.reduce((sum, r) => sum + (r.totalAmount || 0), 0);

    return res.status(200).json({
      records,
      summary: {
        totalVehicles: totalVehiclesCount,
        totalWeight,
        totalRevenue: Number(totalRevenue.toFixed(2))
      }
    });
  } catch (error) {
    console.error('getReports error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
