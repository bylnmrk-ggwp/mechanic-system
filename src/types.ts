import { format, differenceInMinutes, differenceInSeconds } from 'date-fns';

export type WorkOrderStatus = 'QUEUED' | 'PRIORITY' | 'ONGOING' | 'COMPLETED' | 'CANCELLED';

export interface Car {
  id: string;
  name: string;
  model?: string;
  year: string;
  arrivalDate: string;
  image: string;
  brand?: string;
  color?: string;
  price?: string;
  status?: string;
  variant?: string;
  transmission?: string;
  bodyType?: string;
  term?: string;
  plateNo?: string;
}

export interface WorkOrder {
  id: string;
  carId: string;
  carName: string;
  plateNo?: string;
  brand?: string;
  model?: string;
  arrivalDate: string;
  requestDate: string;
  description: string; // repair concern/issue
  status: WorkOrderStatus;
  priority: boolean;
  priorityReason?: string;
  acceptedDate?: string;
  startTime?: string;
  endTime?: string;
  completedDate?: string;
  duration?: string;
  durationSeconds?: number;
  assignedMechanic?: string;
  notes?: string; // repair notes
  image?: string;
}

// Keep PaintJob as alias for backward compat with existing JSON data
export type PaintJob = WorkOrder & {
  assignedPainter?: string; // legacy field
};

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  jobId?: string;
  carName?: string;
  plateNo?: string;
  details: string;
  status?: string;
  user?: string;
}

export const getCarImageUrl = (filename: string, bodyType?: string) => {
  if (!filename) {
    return '/logo/default.png';
  }
  return `https://portal.mcars.ph/upload/car/${filename}`;
};

export const formatDuration = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hours}h ${minutes}m ${secs}s`;
};
