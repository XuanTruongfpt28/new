import { Request } from 'express';
import prisma from '../config/database';
import { AuthUser } from '../middlewares/auth';
import { getClientIp } from '../middlewares/security';

export type ActivityActionType =
  | 'LOGIN'
  | 'LOGOUT'
  | 'TRANSFER'
  | 'DELETE'
  | 'STATUS_CHANGE'
  | 'IMPORT'
  | 'SALE';

export const logServerActivity = async (params: {
  actionType: ActivityActionType;
  description: string;
  user?: AuthUser;
  req?: Request;
}) => {
  try {
    const username = params.user?.username || 'system';
    const fullName = params.user?.fullName || 'Hệ thống';
    const branch = params.user?.branch || 'N/A';
    const ipAddress = params.req ? getClientIp(params.req) : 'server';

    await prisma.$executeRaw`
      INSERT INTO "ActivityLog" ("username", "full_name", "branch", "action_type", "description", "ip_address")
      VALUES (${username}, ${fullName}, ${branch}, ${params.actionType}, ${params.description.slice(0, 1000)}, ${ipAddress})
    `;
  } catch (error) {
    console.error('Failed to record ActivityLog:', error);
  }
};
