import prisma from './prisma';

/**
 * Logs user and system activities to the audit_logs table.
 */
export const logActivity = async (
  userId: number | null,
  action: string,
  details: string,
  ipAddress?: string
) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        details,
        ipAddress: ipAddress || '127.0.0.1'
      }
    });
  } catch (error) {
    console.error('Audit logging failed:', error);
  }
};
export default logActivity;
