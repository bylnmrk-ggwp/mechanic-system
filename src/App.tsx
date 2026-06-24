import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  ListOrdered,
  PlayCircle,
  CheckCircle2,
  XCircle,
  Plus,
  Clock,
  User,
  Car as CarIcon,
  AlertCircle,
  TrendingUp,
  History,
  Timer,
  ChevronRight,
  Search,
  Filter,
  Moon,
  Sun,
  ChevronLeft,
  LayoutGrid,
  List,
  Wrench,
  Settings2,
  Star,
  ClipboardList,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Toaster, sileo } from 'sileo';
import useEmblaCarousel from 'embla-carousel-react';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { WorkOrder, PaintJob, Car, WorkOrderStatus, getCarImageUrl, formatDuration, AuditLog } from './types';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Normalize legacy paint_jobs.json data to WorkOrder shape
function normalizeJob(raw: any): WorkOrder {
  return {
    ...raw,
    assignedMechanic: raw.assignedMechanic || raw.assignedPainter || '',
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'queue' | 'ongoing' | 'completed' | 'cars' | 'auditlogs'>('dashboard');
  const [isLoading, setIsLoading] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('theme');
      return (saved as 'dark' | 'light') || 'dark';
    }
    return 'dark';
  });
  const [jobs, setJobs] = useState<WorkOrder[]>([]);
  const [cars, setCars] = useState<Car[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [selectedCarId, setSelectedCarId] = useState('');
  const [repairDescription, setRepairDescription] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [carSearchQuery, setCarSearchQuery] = useState('');
  const [termFilter, setTermFilter] = useState<'all' | 'cash' | 'assume'>('all');
  const [showCompletedCars, setShowCompletedCars] = useState(false);
  const [mechanicModalOpen, setMechanicModalOpen] = useState(false);
  const [mechanicName, setMechanicName] = useState('');
  const [pendingJobId, setPendingJobId] = useState<string | null>(null);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [repairNotes, setRepairNotes] = useState('');
  const [priorityModalOpen, setPriorityModalOpen] = useState(false);
  const [priorityReason, setPriorityReason] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelJobId, setCancelJobId] = useState<string | null>(null);
  const [queueView, setQueueView] = useState<'list' | 'grid'>('grid');
  const [completionsView, setCompletionsView] = useState<'list' | 'grid'>('grid');
  const [completedView, setCompletedView] = useState<'list' | 'grid'>('list');
  const [carsView, setCarsView] = useState<'list' | 'grid'>('grid');
  const [ongoingView, setOngoingView] = useState<'list' | 'grid'>('grid');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeJobsView, setActiveJobsView] = useState<'list' | 'grid'>('grid');
  const [ongoingTermFilter, setOngoingTermFilter] = useState<'all' | 'cash' | 'assume'>('all');
  const [completedTermFilter, setCompletedTermFilter] = useState<'all' | 'cash' | 'assume'>('all');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [jobsRes, carsRes] = await Promise.all([
          fetch('/api/jobs'),
          fetch('/api/cars')
        ]);
        const jobsData = await jobsRes.json();
        const carsData = await carsRes.json();
        setJobs(jobsData.map(normalizeJob));
        setCars(carsData);
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    localStorage.setItem('theme', theme);
    const html = document.documentElement;
    if (theme === 'light') {
      html.classList.add('light');
    } else {
      html.classList.remove('light');
    }
  }, [theme]);

  // Live timer for ongoing jobs (Philippine Time UTC+8)
  useEffect(() => {
    const interval = setInterval(() => {
      setJobs(prevJobs =>
        prevJobs.map(job => {
          if (job.status === 'ONGOING' && job.startTime) {
            const start = new Date(job.startTime).getTime();
            const now = Date.now();
            const diff = Math.floor((now - start) / 1000);
            // Only update if diff is positive (in case of timezone issues)
            if (diff >= 0) {
              return { ...job, durationSeconds: diff, duration: formatDuration(diff) };
            }
          }
          return job;
        })
      );
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const car = cars.find(c => c.id === selectedCarId);
    if (!car) return;

    if (carsInQueue.has(car.id)) {
      sileo.error({ title: `${car.name} already has an active work order`, duration: 3000, autopilot: { expand: 600, collapse: 600 } });
      return;
    }

    if (!repairDescription.trim()) {
      sileo.error({ title: 'Please enter a repair concern or issue', duration: 3000, autopilot: { expand: 600, collapse: 600 } });
      return;
    }

    const newJob: Partial<WorkOrder> = {
      carId: car.id,
      carName: car.name,
      brand: car.brand,
      model: car.model,
      plateNo: car.plateNo,
      arrivalDate: car.arrivalDate ? car.arrivalDate.split('T')[0] : '',
      requestDate: new Date().toISOString(),
      description: repairDescription.trim(),
      status: 'QUEUED',
      priority: false,
      image: car.image
    };

    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newJob)
      });
      const savedJob = await res.json();
      setJobs([...jobs, normalizeJob(savedJob)]);
      setIsRequestModalOpen(false);
      setIsRequestModalOpen(false);
      setSelectedCarId('');
      setRepairDescription('');
      sileo.success({ title: `Work order created for ${car.name}`, duration: 4000, autopilot: { expand: 800, collapse: 800 } });
    } catch (error) {
      console.error('Error creating job:', error);
      sileo.error({ title: 'Failed to create work order', duration: 4000, autopilot: { expand: 800, collapse: 800 } });
    }
  };

  const updateJobStatus = async (id: string, updates: Partial<WorkOrder>) => {
    try {
      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      const updatedJob = await res.json();
      setJobs(jobs.map(j => j.id === id ? normalizeJob(updatedJob) : j));
    } catch (error) {
      console.error('Error updating job:', error);
    }
  };

  const addAuditLog = (action: string, jobId?: string, carName?: string, details?: string, status?: string, plateNo?: string) => {
    const log: AuditLog = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      action,
      jobId,
      carName,
      plateNo,
      details: details || '',
      status,
      user: 'System'
    };
    setAuditLogs([log, ...auditLogs]);
  };

  const handleAcceptJob = (id: string) => {
    setPendingJobId(id);
    setMechanicName('');
    setMechanicModalOpen(true);
  };

  const handleConfirmMechanic = () => {
    if (!mechanicName.trim() || !pendingJobId) {
      sileo.error({ title: 'Please enter a mechanic name', duration: 3000, autopilot: { expand: 600, collapse: 600 } });
      return;
    }
    const job = jobs.find(j => j.id === pendingJobId);
    // Convert to Philippine Time string (UTC+8)
    const now = new Date();
    const phTime = new Date(now.getTime() + (8 * 60 * 60 * 1000)).toISOString().slice(0, 19).replace('T', ' ');
    updateJobStatus(pendingJobId, {
      status: 'ONGOING',
      acceptedDate: phTime,
      startTime: phTime,
      assignedMechanic: mechanicName
    });
    addAuditLog('Work Order Accepted', pendingJobId, job?.carName, `Accepted by mechanic: ${mechanicName}`, 'ONGOING');
    sileo.success({ title: `Work order accepted by ${mechanicName}`, duration: 4000, autopilot: { expand: 800, collapse: 800 } });    setMechanicModalOpen(false);
    setMechanicName('');
    setPendingJobId(null);
    setActiveTab('ongoing');
  };

  const handleCompleteJob = (id: string) => {
    const job = jobs.find(j => j.id === id);
    if (!job || !job.startTime) {
      sileo.error({ title: 'Invalid job or start time not found', duration: 3000, autopilot: { expand: 600, collapse: 600 } });
      return;
    }
    setPendingJobId(id);
    setRepairNotes('');
    setNotesModalOpen(true);
  };

  const handleConfirmCompletion = () => {
    if (!pendingJobId) return;
    const job = jobs.find(j => j.id === pendingJobId);
    if (!job || !job.startTime) return;

    // Convert to Philippine Time (UTC+8)
    const now = new Date();
    const phTime = new Date(now.getTime() + (8 * 60 * 60 * 1000)).toISOString().slice(0, 19).replace('T', ' ');
    
    const start = new Date(job.startTime).getTime();
    const end = new Date().getTime();
    const diff = Math.floor((end - start) / 1000);

    updateJobStatus(pendingJobId, {
      status: 'COMPLETED',
      endTime: phTime,
      completedDate: phTime,
      durationSeconds: diff,
      duration: formatDuration(diff),
      notes: repairNotes || 'No notes provided'
    });
    addAuditLog('Work Order Completed', pendingJobId, job.carName, `Completed by ${job.assignedMechanic}. Notes: ${repairNotes || 'No notes provided'}`, 'COMPLETED');
    sileo.success({ title: `Repair completed for ${job.carName}`, duration: 4000, autopilot: { expand: 800, collapse: 800 } });    setNotesModalOpen(false);
    setRepairNotes('');
    setPendingJobId(null);
    setActiveTab('completed');
  };

  const handleTogglePriority = (id: string) => {
    const job = jobs.find(j => j.id === id);
    if (!job) return;

    if (job.priority) {
      updateJobStatus(id, { priority: false, status: 'QUEUED' });
      sileo.info({ title: `${job.carName} priority disabled`, duration: 3000, autopilot: { expand: 600, collapse: 600 } });
    } else {
      setPendingJobId(id);
      setPriorityReason('');
      setPriorityModalOpen(true);
    }
  };

  const handleConfirmPriority = () => {
    if (!priorityReason.trim() || !pendingJobId) {
      sileo.error({ title: 'Please select a priority reason', duration: 3000, autopilot: { expand: 600, collapse: 600 } });
      return;
    }
    const job = jobs.find(j => j.id === pendingJobId);
    if (!job) return;

    updateJobStatus(pendingJobId, { priority: true, status: 'PRIORITY', priorityReason });
    sileo.success({ title: `${job.carName} marked as priority`, duration: 4000, autopilot: { expand: 800, collapse: 800 } });
    setPriorityModalOpen(false);
    setPriorityReason('');
    setPendingJobId(null);
  };

  const handleCancelJob = (id: string) => {
    setCancelJobId(id);
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = () => {
    if (!cancelJobId) return;
    const job = jobs.find(j => j.id === cancelJobId);
    updateJobStatus(cancelJobId, { status: 'CANCELLED' });
    sileo.error({ title: `Work order cancelled for ${job?.carName}`, duration: 4000, autopilot: { expand: 800, collapse: 800 } });
    setCancelModalOpen(false);
    setCancelJobId(null);
  };

  const filteredJobs = useMemo(() => {
    return jobs.filter(j =>
      j.carName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.assignedMechanic?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [jobs, searchQuery]);

  const filteredCars = useMemo(() => {
    const hours48 = 48 * 60 * 60 * 1000;
    const now = Date.now();
    return cars
      .filter(car =>
        (car.name.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.brand?.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.color?.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.plateNo?.toLowerCase().includes(carSearchQuery.toLowerCase())) &&
        car.status !== 'SOLD' &&
        (termFilter === 'all' || car.term?.toLowerCase() === termFilter)
      )
      .sort((a, b) => {
        const aNew = a.arrivalDate && (now - new Date(a.arrivalDate).getTime()) <= hours48 ? 1 : 0;
        const bNew = b.arrivalDate && (now - new Date(b.arrivalDate).getTime()) <= hours48 ? 1 : 0;
        if (bNew !== aNew) return bNew - aNew;
        return new Date(b.arrivalDate).getTime() - new Date(a.arrivalDate).getTime();
      });
  }, [cars, carSearchQuery, termFilter]);

  const stats = {
    queued: jobs.filter(j => j.status === 'QUEUED' || j.status === 'PRIORITY').length,
    ongoing: jobs.filter(j => j.status === 'ONGOING').length,
    completed: jobs.filter(j => j.status === 'COMPLETED').length,
    priority: jobs.filter(j => j.status === 'PRIORITY').length,
    cancelled: jobs.filter(j => j.status === 'CANCELLED').length,
    fastestTime: (() => {
      const completedJobs = jobs.filter(j => j.status === 'COMPLETED' && j.durationSeconds);
      if (completedJobs.length === 0) return 0;
      return Math.min(...completedJobs.map(j => j.durationSeconds || 0));
    })(),
    longestTime: (() => {
      const completedJobs = jobs.filter(j => j.status === 'COMPLETED' && j.durationSeconds);
      if (completedJobs.length === 0) return 0;
      return Math.max(...completedJobs.map(j => j.durationSeconds || 0));
    })()
  };

  // Derive all audit events from jobs (persists across refresh)
  const derivedLogs = useMemo(() => {
    const entries: AuditLog[] = [];
    jobs.forEach(job => {
      const base = { jobId: job.id, carName: job.carName, plateNo: job.plateNo };
      // Created
      if (job.requestDate) entries.push({ ...base, id: `${job.id}-created`, timestamp: job.requestDate, action: 'Work Order Created', details: `Repair requested: ${job.description}`, status: 'QUEUED', user: 'System' });
      // Accepted / Started
      if (job.acceptedDate) entries.push({ ...base, id: `${job.id}-accepted`, timestamp: job.acceptedDate, action: 'Work Order Accepted', details: `Accepted by mechanic: ${job.assignedMechanic}`, status: 'ONGOING', user: job.assignedMechanic });
      // Priority set
      if (job.priority && job.priorityReason) entries.push({ ...base, id: `${job.id}-priority`, timestamp: job.acceptedDate || job.requestDate, action: 'Priority Set', details: `Priority reason: ${job.priorityReason}`, status: 'PRIORITY', user: 'System' });
      // Completed
      if (job.status === 'COMPLETED' && job.completedDate) entries.push({ ...base, id: `${job.id}-completed`, timestamp: job.completedDate, action: 'Work Order Completed', details: `Completed by ${job.assignedMechanic}. Notes: ${job.notes || 'No notes provided'}`, status: 'COMPLETED', user: job.assignedMechanic });
      // Cancelled
      if (job.status === 'CANCELLED') entries.push({ ...base, id: `${job.id}-cancelled`, timestamp: job.requestDate, action: 'Work Order Cancelled', details: 'Work order was cancelled', status: 'CANCELLED', user: 'System' });
    });
    // Merge with in-session logs (for actions not yet in jobs state)
    const sessionIds = new Set(entries.map(e => e.id));
    auditLogs.forEach(log => { if (!sessionIds.has(log.id)) entries.push(log); });
    return entries.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
  }, [jobs, auditLogs]);

  // Cars already in an active/queued/ongoing work order
  const carsInQueue = useMemo(() => new Set(
    jobs.filter(j => j.status === 'QUEUED' || j.status === 'PRIORITY' || j.status === 'ONGOING').map(j => j.carId)
  ), [jobs]);

  const availableCarsForRequest = useMemo(() => {
    return cars.filter(car => {
      const matchesSearch =
        car.name.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.brand?.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.color?.toLowerCase().includes(carSearchQuery.toLowerCase()) ||
        car.plateNo?.toLowerCase().includes(carSearchQuery.toLowerCase());
      const matchesTerm = termFilter === 'all' || car.term?.toLowerCase() === termFilter;
      const notSold = car.status !== 'SOLD';
      return matchesSearch && matchesTerm && notSold;
    });
  }, [cars, carSearchQuery, termFilter]);

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — drawer on mobile, fixed-width panel on desktop */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 flex flex-col bg-brand-dark border-r border-white/10 transition-all duration-300 ease-in-out",
          "md:relative md:translate-x-0 md:flex-shrink-0 md:h-screen md:overflow-hidden",
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
        style={{ width: typeof window !== 'undefined' && window.innerWidth >= 768 ? (sidebarOpen ? 256 : 64) : 256 }}
      >
        {/* Desktop sidebar — collapses to icon-only */}
        <div
          className="hidden md:flex flex-col gap-8 p-3 h-full overflow-hidden transition-all duration-300 ease-in-out"
          style={{ width: sidebarOpen ? 256 : 64 }}
        >
          <div className={cn("flex items-center", sidebarOpen ? "justify-center px-3" : "justify-center")}>
            {sidebarOpen ? (
              <img src={theme === 'light' ? '/logo/main.png' : '/logo/mcars.png'} alt="MCARS Logo" className="w-40 h-22 rounded-xl object-contain" />
            ) : (
              <img src="/logo/icon.png" alt="MCARS" className="w-9 h-9 rounded-xl object-contain" />
            )}
          </div>
          <nav className="flex flex-col gap-2">
            <NavItem active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={20} />} label="Dashboard" collapsed={!sidebarOpen} />
            <NavItem active={activeTab === 'queue'} onClick={() => setActiveTab('queue')} icon={<ListOrdered size={20} />} label="Work Order Queue" badge={stats.queued} collapsed={!sidebarOpen} />
            <NavItem active={activeTab === 'ongoing'} onClick={() => setActiveTab('ongoing')} icon={<Wrench size={20} />} label="Ongoing Repairs" badge={stats.ongoing} collapsed={!sidebarOpen} />
            <NavItem active={activeTab === 'completed'} onClick={() => setActiveTab('completed')} icon={<CheckCircle2 size={20} />} label="Completed Work" badge={stats.completed} collapsed={!sidebarOpen} />
            <NavItem active={activeTab === 'cars'} onClick={() => setActiveTab('cars')} icon={<CarIcon size={20} />} label="Available Cars" badge={cars.length} collapsed={!sidebarOpen} />
            <NavItem active={activeTab === 'auditlogs'} onClick={() => setActiveTab('auditlogs')} icon={<ClipboardList size={20} />} label="Audit Logs" badge={derivedLogs.length} collapsed={!sidebarOpen} />
          </nav>
          <div className="mt-auto space-y-2">
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className={cn("w-full flex items-center gap-2 p-3 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors", !sidebarOpen && "justify-center")}
              title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
              {sidebarOpen && <span className="text-sm font-bold">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
            </button>
            <button
              onClick={() => setIsRequestModalOpen(true)}
              className={cn("w-full flex items-center gap-2 rounded-xl font-bold justify-center bg-brand-red hover:bg-brand-red-dark text-white transition-all active:scale-95", sidebarOpen ? "py-3 px-4" : "p-3")}
              title="New Work Order"
            >
              <Plus size={20} className="shrink-0 !text-white" />
              {sidebarOpen && <span>New Work Order</span>}
            </button>
          </div>
        </div>

        {/* Mobile sidebar — always full width drawer */}
        <div className="md:hidden flex flex-col gap-8 p-3 h-full overflow-y-auto" style={{ width: 256 }}>
          <div className="flex items-center justify-between px-3 pt-2">
            <img src={theme === 'light' ? '/logo/main.png' : '/logo/mcars.png'} alt="MCARS Logo" className="w-32 rounded-xl object-contain" />
            <button onClick={() => setSidebarOpen(false)} className="p-2 rounded-xl bg-white/5 text-white/50 hover:text-white">
              <XCircle size={20} />
            </button>
          </div>
          <nav className="flex flex-col gap-2">
            <NavItem active={activeTab === 'dashboard'} onClick={() => { setActiveTab('dashboard'); setSidebarOpen(false); }} icon={<LayoutDashboard size={20} />} label="Dashboard" collapsed={false} />
            <NavItem active={activeTab === 'queue'} onClick={() => { setActiveTab('queue'); setSidebarOpen(false); }} icon={<ListOrdered size={20} />} label="Work Order Queue" badge={stats.queued} collapsed={false} />
            <NavItem active={activeTab === 'ongoing'} onClick={() => { setActiveTab('ongoing'); setSidebarOpen(false); }} icon={<Wrench size={20} />} label="Ongoing Repairs" badge={stats.ongoing} collapsed={false} />
            <NavItem active={activeTab === 'completed'} onClick={() => { setActiveTab('completed'); setSidebarOpen(false); }} icon={<CheckCircle2 size={20} />} label="Completed Work" badge={stats.completed} collapsed={false} />
            <NavItem active={activeTab === 'cars'} onClick={() => { setActiveTab('cars'); setSidebarOpen(false); }} icon={<CarIcon size={20} />} label="Available Cars" badge={cars.length} collapsed={false} />
            <NavItem active={activeTab === 'auditlogs'} onClick={() => { setActiveTab('auditlogs'); setSidebarOpen(false); }} icon={<ClipboardList size={20} />} label="Audit Logs" badge={derivedLogs.length} collapsed={false} />
          </nav>
          <div className="mt-auto space-y-2 pb-4">
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="w-full flex items-center gap-2 p-3 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
              <span className="text-sm font-bold">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
            <button
              onClick={() => { setIsRequestModalOpen(true); setSidebarOpen(false); }}
              className="w-full flex items-center gap-2 py-3 px-4 rounded-xl font-bold justify-center bg-brand-red hover:bg-brand-red-dark text-white transition-all active:scale-95"
            >
              <Plus size={20} className="shrink-0 !text-white" />
              <span>New Work Order</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:h-screen overflow-y-auto p-4 md:p-8 light:bg-gray-50 transition-all duration-300">
        {/* Header */}
        <header className="flex items-center gap-3 mb-8">
          <button
            onClick={() => setSidebarOpen(prev => !prev)}
            className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/50 hover:text-white transition-colors light:bg-gray-200 light:hover:bg-gray-300 light:text-gray-700"
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <List size={20} />
          </button>
          {activeTab !== 'dashboard' && (
            <div className="relative flex-1 min-w-0 md:flex-none md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={18} />
              <input
                type="text"
                placeholder={activeTab === 'cars' ? "Search cars..." : activeTab === 'auditlogs' ? "Search logs..." : "Search..."}
                className="w-full bg-white/5 border border-white/10 rounded-xl py-2 pl-10 pr-4 focus:outline-none focus:border-brand-red transition-colors"
                value={activeTab === 'cars' ? carSearchQuery : activeTab === 'auditlogs' ? auditSearch : searchQuery}
                onChange={(e) => activeTab === 'cars' ? setCarSearchQuery(e.target.value) : activeTab === 'auditlogs' ? setAuditSearch(e.target.value) : setSearchQuery(e.target.value)}
              />
            </div>
          )}
          <button
            onClick={() => setIsRequestModalOpen(true)}
            className="md:hidden fixed top-4 right-4 z-10 p-2 rounded-xl bg-brand-red text-white shadow-lg"
            title="New Work Order"
          >
            <Plus size={20} />
          </button>
        </header>

        <AnimatePresence mode="wait">
          {/* DASHBOARD */}
          {activeTab === 'dashboard' && (
            <motion.div key="dashboard" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-6">
                <StatCard label="In Queue" value={stats.queued} icon={<ListOrdered className="text-blue-400" />} />
                <StatCard label="Ongoing" value={stats.ongoing} icon={<Wrench className="text-brand-red" />} />
                <StatCard label="Completed" value={stats.completed} icon={<CheckCircle2 className="text-green-400" />} />
                <StatCard label="Priority" value={stats.priority} icon={<AlertCircle className="text-yellow-400" />} />
                <StatCard label="Cancelled" value={stats.cancelled} icon={<XCircle className="text-red-400" />} />
                <StatCard label="Fastest Repair" value={stats.fastestTime} icon={<TrendingUp className="text-purple-400" />} isTime={true} />
                <StatCard label="Longest Repair" value={stats.longestTime} icon={<Timer className="text-orange-400" />} isTime={true} />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Active Repairs */}
                <div className="glass-card p-6">
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="font-bold text-lg flex items-center gap-2">
                      <Timer size={20} className="text-brand-red" />
                      Active Repairs
                    </h3>
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1 bg-white/5 rounded-lg p-1">
                        <button onClick={() => setActiveJobsView('list')} className={cn("p-1.5 rounded-md transition-colors", activeJobsView === 'list' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="List View"><List size={15} /></button>
                        <button onClick={() => setActiveJobsView('grid')} className={cn("p-1.5 rounded-md transition-colors", activeJobsView === 'grid' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="Grid View"><LayoutGrid size={15} /></button>
                      </div>
                      <button onClick={() => setActiveTab('ongoing')} className="text-xs text-brand-red hover:underline">View All</button>
                    </div>
                  </div>
                  <div className={cn(activeJobsView === 'grid' ? "grid grid-cols-2 sm:grid-cols-3 gap-3" : "space-y-4")}>
                    {jobs.filter(j => j.status === 'ONGOING').map(job => (
                      <OngoingMiniCard key={job.id} job={job} car={cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo)} isGrid={activeJobsView === 'grid'} onComplete={() => handleCompleteJob(job.id)} />
                    ))}
                    {stats.ongoing === 0 && <EmptyState message="No active repairs." />}
                  </div>
                </div>
                {/* Recent Completions */}
                <div className="glass-card p-6">
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="font-bold text-lg flex items-center gap-2">
                      <History size={20} className="text-brand-red" />
                      Recent Completions
                    </h3>
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1 bg-white/5 rounded-lg p-1">
                        <button onClick={() => setCompletionsView('list')} className={cn("p-1.5 rounded-md transition-colors", completionsView === 'list' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="List View"><List size={15} /></button>
                        <button onClick={() => setCompletionsView('grid')} className={cn("p-1.5 rounded-md transition-colors", completionsView === 'grid' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="Grid View"><LayoutGrid size={15} /></button>
                      </div>
                      <button onClick={() => setActiveTab('completed')} className="text-xs text-brand-red hover:underline">View All</button>
                    </div>
                  </div>
                  <div className={cn(completionsView === 'grid' ? "grid grid-cols-2 sm:grid-cols-3 gap-3 content-start" : "space-y-4")}>
                    {jobs.filter(j => j.status === 'COMPLETED').sort((a, b) => new Date(b.completedDate || b.requestDate).getTime() - new Date(a.completedDate || a.requestDate).getTime()).map(job => {
                      const matchedCar = cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo);
                      const imageUrl = getCarImageUrl(job.image || matchedCar?.image || '');
                      return completionsView === 'grid' ? (
                        <div key={job.id} className="glass-card p-3 flex flex-col gap-2 rounded-xl border border-white/5">
                          <img src={imageUrl} alt={job.carName} className="w-full h-32 object-cover rounded-lg" referrerPolicy="no-referrer" />
                          <div>
                            <p className="font-bold text-xs uppercase leading-tight">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</p>
                            <p className="text-[10px] text-white/50 mt-0.5">{job.assignedMechanic} • {job.duration}</p>
                          </div>
                        </div>
                      ) : (
                        <div key={job.id} className="flex items-center gap-4 p-3 rounded-xl bg-white/5 border border-white/5">
                          <img src={imageUrl} alt={job.carName} className="w-12 h-12 rounded-lg object-cover" referrerPolicy="no-referrer" />
                          <div className="flex-1">
                            <p className="font-bold text-sm uppercase">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</p>
                            <p className="text-xs text-white/50">{job.assignedMechanic} • {job.duration}</p>
                          </div>
                          <CheckCircle2 size={16} className="text-green-400" />
                        </div>
                      );
                    })}
                    {stats.completed === 0 && <EmptyState message="No completed repairs yet." />}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* QUEUE */}
          {activeTab === 'queue' && (
            <motion.div key="queue" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-bold">Work Order Queue</h3>
                <div className="flex gap-2 items-center flex-wrap justify-end">
                  <span className="flex items-center gap-1 text-xs text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded-full border border-yellow-400/20">
                    <AlertCircle size={12} /> Priority
                  </span>
                  <span className="flex items-center gap-1 text-xs text-blue-400 bg-blue-400/10 px-2 py-1 rounded-full border border-blue-400/20">
                    <Clock size={12} /> Regular
                  </span>
                  <div className="flex gap-1 ml-2 bg-white/5 rounded-lg p-1">
                    <button onClick={() => setQueueView('list')} className={cn("p-1.5 rounded-md transition-colors", queueView === 'list' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="List View"><List size={15} /></button>
                    <button onClick={() => setQueueView('grid')} className={cn("p-1.5 rounded-md transition-colors", queueView === 'grid' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="Grid View"><LayoutGrid size={15} /></button>
                  </div>
                </div>
              </div>
              <div className={cn(queueView === 'grid' ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4" : "grid grid-cols-1 gap-4")}>
                {filteredJobs
                  .filter(j => j.status === 'QUEUED' || j.status === 'PRIORITY')
                  .sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0))
                  .map(job => (
                    <QueueCard
                      key={job.id}
                      job={job}
                      car={cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo)}
                      isGrid={queueView === 'grid'}
                      onAccept={() => handleAcceptJob(job.id)}
                      onPriority={() => handleTogglePriority(job.id)}
                      onCancel={() => handleCancelJob(job.id)}
                    />
                  ))}
                {stats.queued === 0 && <EmptyState message="Queue is empty. Add a new work order to begin." />}
              </div>
            </motion.div>
          )}

          {/* ONGOING */}
          {activeTab === 'ongoing' && (
            <motion.div key="ongoing" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-bold">Ongoing Repairs</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {(['all', 'cash', 'assume'] as const).map(t => (
                    <button key={t} onClick={() => setOngoingTermFilter(t)}
                      className={cn("px-3 py-1.5 rounded-full text-xs font-bold border transition-all",
                        ongoingTermFilter === t
                          ? t === 'cash' ? "bg-green-500/20 border-green-500/40 text-green-400"
                          : t === 'assume' ? "bg-brand-red/20 border-brand-red/40 text-brand-red"
                          : "bg-white/15 border-white/30 text-white"
                          : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30"
                      )}>
                      {t === 'all' ? 'All' : t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                  <div className="flex gap-1 bg-white/5 rounded-lg p-1">
                    <button onClick={() => setOngoingView('list')} className={cn("p-1.5 rounded-md transition-colors", ongoingView === 'list' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="List View"><List size={15} /></button>
                    <button onClick={() => setOngoingView('grid')} className={cn("p-1.5 rounded-md transition-colors", ongoingView === 'grid' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70")} title="Grid View"><LayoutGrid size={15} /></button>
                  </div>
                </div>
              </div>

              {ongoingView === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {filteredJobs.filter(j => j.status === 'ONGOING').filter(j => {
                    if (ongoingTermFilter === 'all') return true;
                    const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                    return car?.term?.toLowerCase() === ongoingTermFilter;
                  }).sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0)).map(job => (
                    <OngoingCard key={job.id} job={job} car={cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo)} onComplete={() => handleCompleteJob(job.id)} />
                  ))}
                  {filteredJobs.filter(j => j.status === 'ONGOING').filter(j => {
                    if (ongoingTermFilter === 'all') return true;
                    const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                    return car?.term?.toLowerCase() === ongoingTermFilter;
                  }).length === 0 && (
                    <div className="col-span-full"><EmptyState message="No vehicles currently being repaired." /></div>
                  )}
                </div>
              ) : (
                <div className="glass-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left min-w-[640px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-brand-dark border-b border-white/10">
                          <th className="p-4 font-bold text-sm w-[35%]">Vehicle</th>
                          <th className="p-4 font-bold text-sm w-[20%]">Repair Issue</th>
                          <th className="p-4 font-bold text-sm w-[15%]">Mechanic</th>
                          <th className="p-4 font-bold text-sm w-[15%]">Start Time</th>
                          <th className="p-4 font-bold text-sm w-[10%]">Duration</th>
                          <th className="p-4 font-bold text-sm w-[5%]">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 light:divide-gray-300">
                        {filteredJobs.filter(j => j.status === 'ONGOING').filter(j => {
                          if (ongoingTermFilter === 'all') return true;
                          const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                          return car?.term?.toLowerCase() === ongoingTermFilter;
                        }).map(job => {
                          const matchedCar = cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo);
                          return (
                          <tr key={job.id} className="hover:bg-white/5 transition-colors light:hover:bg-gray-100">
                            <td className="p-4 w-[35%]">
                              <div className="flex items-center gap-3">
                                <img src={getCarImageUrl(job.image || matchedCar?.image || '')} alt={job.carName} className="w-10 h-10 rounded-lg object-cover shrink-0" referrerPolicy="no-referrer" />
                                <span className="font-bold text-sm uppercase">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</span>
                              </div>
                            </td>
                            <td className="p-4 text-sm text-white/70 w-[20%] truncate max-w-0">{job.description}</td>
                            <td className="p-4 text-sm font-bold w-[15%]">{job.assignedMechanic || '—'}</td>
                            <td className="p-4 text-sm font-mono text-white/70 w-[15%]">{job.startTime ? format(new Date(job.startTime), 'hh:mm:ss a') : '—'}</td>
                            <td className="p-4 text-sm text-brand-red font-bold w-[10%]">{job.duration || '0h 0m 0s'}</td>
                            <td className="p-4 w-[5%]">
                              <button onClick={() => handleCompleteJob(job.id)} className="btn-primary px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap">
                                <CheckCircle2 size={13} /> Complete
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                        {filteredJobs.filter(j => j.status === 'ONGOING').filter(j => {
                          if (ongoingTermFilter === 'all') return true;
                          const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                          return car?.term?.toLowerCase() === ongoingTermFilter;
                        }).length === 0 && (
                          <tr><td colSpan={6} className="p-12"><EmptyState message="No vehicles currently being repaired." /></td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* COMPLETED WORK LIST */}
          {activeTab === 'completed' && (
            <motion.div key="completed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-bold">Completed Work List</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {(['all', 'cash', 'assume'] as const).map(t => (
                    <button key={t} onClick={() => setCompletedTermFilter(t)}
                      className={cn("px-3 py-1.5 rounded-full text-xs font-bold border transition-all",
                        completedTermFilter === t
                          ? t === 'cash' ? "bg-green-500/20 border-green-500/40 text-green-400"
                          : t === 'assume' ? "bg-brand-red/20 border-brand-red/40 text-brand-red"
                          : "bg-white/15 border-white/30 text-white"
                          : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30"
                      )}>
                      {t === 'all' ? 'All' : t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                  <p className="text-sm text-white/50">Total: {jobs.filter(j => j.status === 'COMPLETED').length} completed</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredJobs.filter(j => j.status === 'COMPLETED').filter(j => {
                  if (completedTermFilter === 'all') return true;
                  const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                  return car?.term?.toLowerCase() === completedTermFilter;
                }).sort((a, b) => new Date(b.completedDate || b.requestDate).getTime() - new Date(a.completedDate || a.requestDate).getTime()).map(job => {
                  const matchedCar = cars.find(c => c.plateNo && job.plateNo && c.plateNo === job.plateNo);
                  return (
                  <div key={job.id} className="glass-card p-4 flex flex-col gap-3 rounded-xl border-l-4 border-l-green-400">
                    <div className="relative">
                      <img src={getCarImageUrl(job.image || matchedCar?.image || '')} alt={job.carName} className="w-full h-60 object-cover rounded-lg" referrerPolicy="no-referrer" />
                      <CarTags car={matchedCar} arrivalDate={matchedCar?.arrivalDate || job.arrivalDate} />
                    </div>
                    <div>
                      <p className="font-bold text-sm uppercase">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</p>
                      <p className="text-xs text-white/50 mt-1">{job.description}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-xs">
                      <div><span className="text-white/60 light-label">Mechanic</span><p className="font-bold">{job.assignedMechanic || '—'}</p></div>
                      <div><span className="text-white/60 light-label">Duration</span><p className="font-bold text-green-400">{job.duration || '—'}</p></div>
                      <div><span className="text-white/60 light-label">Completed</span><p className="font-bold">{job.completedDate ? format(new Date(job.completedDate), 'MMM dd, yyyy') : '—'}</p></div>
                      <div><span className="text-white/60 light-label">Arrival</span><p className="font-bold">{job.arrivalDate ? format(new Date(job.arrivalDate), 'MMM dd, yyyy') : '—'}</p></div>
                    </div>
                    {job.notes && <p className="text-xs text-white/50 border-t border-white/10 pt-2">{job.notes}</p>}
                  </div>
                  );
                })}
                {filteredJobs.filter(j => j.status === 'COMPLETED').filter(j => {
                  if (completedTermFilter === 'all') return true;
                  const car = cars.find(c => c.plateNo && j.plateNo && c.plateNo === j.plateNo);
                  return car?.term?.toLowerCase() === completedTermFilter;
                }).length === 0 && (
                  <div className="col-span-full"><EmptyState message="No completed work orders yet." /></div>
                )}
              </div>
            </motion.div>
          )}

          {/* AVAILABLE CARS */}
          {activeTab === 'cars' && (
            <motion.div key="cars" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              {/* Header row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-bold">Available Cars</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Term filter pills */}
                  {(['all', 'cash', 'assume'] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setTermFilter(t)}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-xs font-bold border transition-all",
                        termFilter === t
                          ? t === 'cash'
                            ? "bg-green-500/20 border-green-500/40 text-green-400"
                            : t === 'assume'
                            ? "bg-blue-500/20 border-blue-500/40 text-blue-400"
                            : "bg-white/15 border-white/30 text-white"
                          : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30 light:bg-gray-100 light:border-gray-300 light:text-gray-500 light:hover:text-gray-800"
                      )}
                    >
                      {t === 'all' ? 'All' : t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                  {/* View toggle */}
                  <div className="flex gap-1 bg-white/5 light:bg-gray-100 rounded-lg p-1">
                    <button onClick={() => setCarsView('list')} className={cn("p-1.5 rounded-md transition-colors", carsView === 'list' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70 light:text-gray-400 light:hover:text-gray-700")} title="List View"><List size={15} /></button>
                    <button onClick={() => setCarsView('grid')} className={cn("p-1.5 rounded-md transition-colors", carsView === 'grid' ? "bg-brand-red text-white" : "text-white/40 hover:text-white/70 light:text-gray-400 light:hover:text-gray-700")} title="Grid View"><LayoutGrid size={15} /></button>
                  </div>
                </div>
              </div>

              {carsView === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {filteredCars.length > 0 ? filteredCars.map(car => (
                    <div key={car.id} className="glass-card p-4 rounded-2xl overflow-hidden hover:border-brand-red/50 transition-all">
                      <div className="relative mb-4">
                        <img src={getCarImageUrl(car.image, car.bodyType)} alt={car.name} className="w-full h-52 rounded-xl object-cover" referrerPolicy="no-referrer" />
                        {/* Term tag — top left */}
                        {car.term && (
                          <span className="absolute top-2 left-2 bg-brand-red text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg z-10">
                            {car.term}
                          </span>
                        )}
                        {/* Transmission tag — top right */}
                        {car.transmission && (
                          <span className="absolute top-2 right-2 bg-blue-600 text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg flex items-center gap-1 z-10">
                            <Settings2 size={11} className="!text-white" /> {car.transmission}
                          </span>
                        )}
                        {/* New Arrival tag — bottom left */}
                        {car.arrivalDate && (Date.now() - new Date(car.arrivalDate).getTime()) <= 48 * 60 * 60 * 1000 && (
                          <span className="absolute bottom-2 left-2 bg-green-500 text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg flex items-center gap-1 z-10">
                            <Star size={11} className="!text-white fill-white" /> New Arrival
                          </span>
                        )}
                      </div>
                      <div className="space-y-2">
                        <h3 className="font-bold text-sm uppercase leading-tight">{car.brand} {car.name} {car.model} {car.plateNo ? `(${car.plateNo})` : ''}</h3>
                        <div className="grid grid-cols-2 gap-1 text-xs">
                          <div>
                            <p className="text-white/50 light:text-gray-500">Year</p>
                            <p className="font-bold">{car.year}</p>
                          </div>
                          {car.color && (
                            <div>
                              <p className="text-white/50 light:text-gray-500">Color</p>
                              <p className="font-bold">{car.color}</p>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-white/10 light:border-gray-200">
                          <p className="text-xs text-white/40 light:text-gray-400">Arrived: {car.arrivalDate}</p>
                          {car.status && (
                            <span className="text-xs capitalize px-2 py-0.5 rounded-full bg-white/10 text-white/70 light:bg-gray-100 light:text-gray-600">
                              {car.status}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )) : (
                    <div className="col-span-full"><EmptyState message="No cars found matching your search." /></div>
                  )}
                </div>
              ) : (
                <div className="glass-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left min-w-[640px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-brand-dark light:bg-gray-100 border-b border-white/10 light:border-gray-200">
                          <th className="p-4 font-bold text-sm w-[35%] light:text-gray-700">Vehicle</th>
                          <th className="p-4 font-bold text-sm w-[8%] light:text-gray-700">Year</th>
                          <th className="p-4 font-bold text-sm w-[12%] light:text-gray-700">Color</th>
                          <th className="p-4 font-bold text-sm w-[15%] light:text-gray-700">Plate No.</th>
                          <th className="p-4 font-bold text-sm w-[10%] light:text-gray-700">Term</th>
                          <th className="p-4 font-bold text-sm w-[12%] light:text-gray-700">Date Arrived</th>
                          <th className="p-4 font-bold text-sm w-[8%] light:text-gray-700">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 light:divide-gray-200">
                        {filteredCars.length > 0 ? filteredCars.map(car => (
                          <tr key={car.id} className="hover:bg-white/5 light:hover:bg-gray-50 transition-colors">
                            <td className="p-4 w-[35%]">
                              <div className="flex items-center gap-3">
                                <img src={getCarImageUrl(car.image, car.bodyType)} alt={car.name} className="w-10 h-10 rounded-lg object-cover shrink-0" referrerPolicy="no-referrer" />
                                <span className="font-bold text-sm uppercase light:text-gray-900">{car.brand} {car.name} {car.model}</span>
                              </div>
                            </td>
                            <td className="p-4 text-sm text-white/70 light:text-gray-600 w-[8%]">{car.year}</td>
                            <td className="p-4 text-sm text-white/70 light:text-gray-600 w-[12%]">{car.color || '—'}</td>
                            <td className="p-4 text-sm font-bold light:text-gray-900 w-[15%]">{car.plateNo || '—'}</td>
                            <td className="p-4 text-sm w-[10%]">
                              {car.term ? (
                                <span className={cn(
                                  "text-xs font-bold px-2.5 py-1 rounded-full",
                                  car.term.toLowerCase() === 'cash'
                                    ? "bg-green-500/20 text-green-400 light:bg-green-100 light:text-green-700"
                                    : "bg-blue-500/20 text-blue-400 light:bg-blue-100 light:text-blue-700"
                                )}>
                                  {car.term}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="p-4 text-sm text-white/70 light:text-gray-600 w-[12%]">{car.arrivalDate}</td>
                            <td className="p-4 text-sm capitalize text-white/70 light:text-gray-600 w-[8%]">{car.status || '—'}</td>
                          </tr>
                        )) : (
                          <tr><td colSpan={7} className="p-12"><EmptyState message="No cars found matching your search." /></td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* AUDIT LOGS */}
          {activeTab === 'auditlogs' && (
            <motion.div key="auditlogs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                <h3 className="text-xl font-bold">Audit Logs</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Action filter pills */}
                  {(['all', 'Work Order Created', 'Work Order Accepted', 'Work Order Completed', 'Work Order Cancelled', 'Priority Set'] as const).map(f => (
                    <button key={f} onClick={() => setAuditActionFilter(f)}
                      className={cn("text-xs font-bold px-3 py-1.5 rounded-full border transition-colors", auditActionFilter === f
                        ? f === 'Work Order Cancelled' ? 'bg-red-400/20 border-red-400/40 text-red-400'
                        : f === 'Work Order Completed' ? 'bg-green-400/20 border-green-400/40 text-green-400'
                        : f === 'Work Order Created' ? 'bg-blue-400/20 border-blue-400/40 text-blue-400'
                        : f === 'Priority Set' ? 'bg-yellow-400/20 border-yellow-400/40 text-yellow-400'
                        : f === 'Work Order Accepted' ? 'bg-brand-red/20 border-brand-red/40 text-brand-red'
                        : 'bg-white/10 border-white/20 text-white'
                        : 'bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30')}>
                      {f === 'all' ? 'All' : f.replace('Work Order ', '')}
                    </button>
                  ))}
                  {/* Search */}
                  <p className="text-xs text-white/40">{derivedLogs.filter(l =>
                    (auditActionFilter === 'all' || l.action === auditActionFilter) &&
                    (!auditSearch || [l.carName, l.plateNo, l.details, l.action].some(v => v?.toLowerCase().includes(auditSearch.toLowerCase())))
                  ).length} entries</p>
                </div>
              </div>
              <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left min-w-[640px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-brand-dark border-b border-white/10">
                        <th className="p-4 font-bold text-sm w-[18%]">Timestamp</th>
                        <th className="p-4 font-bold text-sm w-[18%]">Action</th>
                        <th className="p-4 font-bold text-sm w-[20%]">Vehicle</th>
                        <th className="p-4 font-bold text-sm w-[10%]">Plate No.</th>
                        <th className="p-4 font-bold text-sm w-[10%]">Status</th>
                        <th className="p-4 font-bold text-sm w-[24%]">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(() => {
                        const filtered = derivedLogs.filter(l =>
                          (auditActionFilter === 'all' || l.action === auditActionFilter) &&
                          (!auditSearch || [l.carName, l.plateNo, l.details, l.action].some(v => v?.toLowerCase().includes(auditSearch.toLowerCase())))
                        );
                        if (filtered.length === 0) return <tr><td colSpan={6} className="p-12"><EmptyState message="No logs match your filter." /></td></tr>;
                        return filtered.map(log => {
                        const actionColor =
                          log.action === 'Work Order Cancelled' ? 'text-red-400' :
                          log.action === 'Work Order Completed' ? 'text-green-400' :
                          log.action === 'Work Order Created' ? 'text-blue-400' :
                          log.action === 'Priority Set' ? 'text-yellow-400' :
                          'text-white/70';
                        const statusColor =
                          log.status === 'COMPLETED' ? 'bg-green-400/20 text-green-400' :
                          log.status === 'CANCELLED' ? 'bg-red-400/20 text-red-400' :
                          log.status === 'ONGOING' ? 'bg-brand-red/20 text-brand-red' :
                          log.status === 'PRIORITY' ? 'bg-yellow-400/20 text-yellow-400' :
                          log.status === 'QUEUED' ? 'bg-blue-400/20 text-blue-400' :
                          'bg-white/10 text-white/50';
                        return (
                          <tr key={log.id} className="hover:bg-white/5 transition-colors">
                            <td className="p-4 text-xs font-mono text-white/50 w-[18%]">{format(new Date(log.timestamp), 'MMM dd, yyyy hh:mm:ss a')}</td>
                            <td className={`p-4 text-xs font-bold w-[18%] ${actionColor}`}>{log.action}</td>
                            <td className="p-4 text-sm font-bold uppercase w-[20%]">{log.carName || '—'}</td>
                            <td className="p-4 text-sm w-[10%] text-white/70">{log.plateNo || '—'}</td>
                            <td className="p-4 w-[10%]">
                              {log.status && <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${statusColor}`}>{log.status}</span>}
                            </td>
                            <td className="p-4 text-xs text-white/60 w-[24%]">{log.details}</td>
                          </tr>
                        );
                      });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* NEW WORK ORDER MODAL */}
      <AnimatePresence mode="wait">
        {isRequestModalOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.2 }} className="modal-card w-full max-w-lg p-8 relative overflow-visible max-h-[90vh] overflow-y-auto">
              <button type="button" onClick={() => setIsRequestModalOpen(false)} className="absolute top-4 right-4 text-white/50 hover:text-white"><XCircle size={24} /></button>
              <h3 className="text-2xl font-display font-bold mb-6">New Work Order Request</h3>
              <form onSubmit={handleCreateRequest} className="space-y-6">
                <div>
                  <label className="block text-sm font-bold mb-4 text-white/70">Select Vehicle</label>
                  <div className="mb-4 relative">
                    <Search size={18} className="absolute left-3 top-3 text-white/40" />
                    <input type="text" placeholder="Search by car name, brand, or color..." className="w-full bg-white/5 border border-white/10 rounded-xl py-2 pl-10 pr-4 focus:outline-none focus:border-brand-red text-sm" value={carSearchQuery} onChange={(e) => setCarSearchQuery(e.target.value)} />
                  </div>
                  <div className="mb-4 flex gap-2">
                    {(['all', 'cash', 'assume'] as const).map(t => (
                      <button key={t} type="button" onClick={() => setTermFilter(t)} className={cn("flex-1 py-2 px-3 rounded-lg text-sm font-bold transition-all", termFilter === t ? "bg-brand-red text-white" : "bg-white/5 text-white/70 hover:bg-white/10")}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {availableCarsForRequest.map(car => {
                      const inQueue = carsInQueue.has(car.id);
                      return (
                        <button
                          key={car.id}
                          type="button"
                          disabled={inQueue}
                          onClick={() => !inQueue && setSelectedCarId(car.id)}
                          className={cn(
                            "w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left",
                            inQueue
                              ? "border-white/5 bg-white/5 opacity-50 cursor-not-allowed"
                              : selectedCarId === car.id
                              ? "border-brand-red bg-brand-red/10"
                              : "border-white/10 bg-white/5 hover:border-white/30"
                          )}
                        >
                          <img src={getCarImageUrl(car.image, car.bodyType)} alt={car.name} className="w-12 h-12 rounded-lg object-cover shrink-0" referrerPolicy="no-referrer" />
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm uppercase truncate">{car.brand} {car.name} {car.model}</p>
                            <p className="text-xs text-white/50">{car.plateNo || car.year} • Arrived: {car.arrivalDate}</p>
                          </div>
                          {inQueue
                            ? <span className="text-xs text-yellow-400 font-bold shrink-0 bg-yellow-400/10 px-2 py-0.5 rounded-full">In Queue</span>
                            : selectedCarId === car.id && <CheckCircle2 size={18} className="text-brand-red shrink-0" />
                          }
                        </button>
                      );
                    })}
                    {availableCarsForRequest.length === 0 && <p className="text-center text-white/40 text-sm py-4">No vehicles found.</p>}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold mb-2 text-white/70">Repair Concern / Issue</label>
                  <textarea
                    placeholder="Describe the repair concern or issue..."
                    className="w-full bg-white/5 border border-white/10 rounded-xl p-4 focus:outline-none focus:border-brand-red resize-none text-sm"
                    rows={3}
                    value={repairDescription}
                    onChange={(e) => setRepairDescription(e.target.value)}
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setIsRequestModalOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 font-bold transition-colors">Cancel</button>
                  <button type="submit" disabled={!selectedCarId} className="flex-1 btn-primary py-3 rounded-xl disabled:opacity-40">Add to Queue</button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ASSIGN MECHANIC MODAL */}
      <AnimatePresence mode="wait">
        {mechanicModalOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="modal-card w-full max-w-sm p-8 relative">
              <button type="button" onClick={() => setMechanicModalOpen(false)} className="absolute top-4 right-4 text-white/50 hover:text-white"><XCircle size={24} /></button>
              <h3 className="text-xl font-bold mb-2">Accept Work Order</h3>
              <p className="text-sm text-white/50 mb-6">Enter the mechanic's name to begin the repair.</p>
              <div className="space-y-4">
                <div className="relative">
                  <User size={18} className="absolute left-3 top-3 text-white/40" />
                  <input type="text" placeholder="Mechanic name..." className="w-full bg-white/5 border border-white/10 rounded-xl py-2 pl-10 pr-4 focus:outline-none focus:border-brand-red" value={mechanicName} onChange={(e) => setMechanicName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleConfirmMechanic()} autoFocus />
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setMechanicModalOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 font-bold transition-colors">Cancel</button>
                  <button type="button" onClick={handleConfirmMechanic} className="flex-1 btn-primary py-3 rounded-xl">Start Repair</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* REPAIR NOTES MODAL */}
      <AnimatePresence mode="wait">
        {notesModalOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="modal-card w-full max-w-sm p-8 relative">
              <button type="button" onClick={() => setNotesModalOpen(false)} className="absolute top-4 right-4 text-white/50 hover:text-white"><XCircle size={24} /></button>
              <h3 className="text-xl font-bold mb-2">Complete Repair</h3>
              <p className="text-sm text-white/50 mb-6">Add repair notes or a summary of work performed.</p>
              <div className="space-y-4">
                <textarea placeholder="Repair notes / actions performed..." className="w-full bg-white/5 border border-white/10 rounded-xl p-4 focus:outline-none focus:border-brand-red resize-none text-sm" rows={4} value={repairNotes} onChange={(e) => setRepairNotes(e.target.value)} autoFocus />
                <div className="flex gap-3">
                  <button type="button" onClick={() => setNotesModalOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 font-bold transition-colors">Cancel</button>
                  <button type="button" onClick={handleConfirmCompletion} className="flex-1 btn-primary py-3 rounded-xl">Mark Complete</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* PRIORITY MODAL */}
      <AnimatePresence mode="wait">
        {priorityModalOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="modal-card w-full max-w-sm p-8 relative">
              <button type="button" onClick={() => setPriorityModalOpen(false)} className="absolute top-4 right-4 text-white/50 hover:text-white"><XCircle size={24} /></button>
              <h3 className="text-xl font-bold mb-2">Set Priority</h3>
              <p className="text-sm text-white/50 mb-6">Select the reason for prioritizing this work order.</p>
              <div className="space-y-3">
                {['Vehicle scheduled for viewing', 'Vehicle ready to be sold', 'Urgent inspection or release'].map(reason => (
                  <button key={reason} type="button" onClick={() => setPriorityReason(reason)} className={cn("w-full p-3 rounded-xl border text-left text-sm font-bold transition-all", priorityReason === reason ? "border-yellow-400 bg-yellow-400/10 text-yellow-400" : "border-white/10 bg-white/5 hover:border-white/30")}>
                    {reason}
                  </button>
                ))}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setPriorityModalOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 font-bold transition-colors">Cancel</button>
                  <button type="button" onClick={handleConfirmPriority} className="flex-1 btn-primary py-3 rounded-xl">Confirm Priority</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CANCEL MODAL */}
      <AnimatePresence mode="wait">
        {cancelModalOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="modal-card w-full max-w-sm p-8 relative">
              <button type="button" onClick={() => setCancelModalOpen(false)} className="absolute top-4 right-4 text-white/50 hover:text-white"><XCircle size={24} /></button>
              <h3 className="text-xl font-bold mb-2">Cancel Work Order</h3>
              <p className="text-sm text-white/50 mb-6">Are you sure you want to cancel this work order? It can be re-submitted later.</p>
              <div className="flex gap-3">
                <button type="button" onClick={() => setCancelModalOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 font-bold transition-colors">Keep</button>
                <button type="button" onClick={handleConfirmCancel} className="flex-1 py-3 rounded-xl bg-red-500/20 border border-red-500/30 text-red-400 hover:bg-red-500/30 font-bold transition-colors">Cancel Order</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Toaster />
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function NavItem({ active, onClick, icon, label, badge, collapsed }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number; collapsed?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={cn(
        "nav-item relative w-full flex items-center gap-3 px-3 py-3 rounded-xl font-bold text-sm transition-all",
        collapsed ? "justify-center" : "",
        active && "active"
      )}
    >
      <span className="shrink-0">{icon}</span>
      {!collapsed && <span className="flex-1 text-left">{label}</span>}
      {!collapsed && badge !== undefined && badge > 0 && (
        <span className={cn("text-xs px-2 py-0.5 rounded-full font-bold", active ? "bg-white/20 text-white" : "bg-brand-red/20 text-brand-red")}>
          {badge}
        </span>
      )}
      {collapsed && badge !== undefined && badge > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-red text-white text-[10px] font-bold flex items-center justify-center leading-none">
          {badge}
        </span>
      )}
    </button>
  );
}

function StatCard({ label, value, icon, isTime }: { label: string; value: number; icon: React.ReactNode; isTime?: boolean }) {
  return (
    <div className="glass-card p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-white/50 font-bold leading-tight">{label}</span>
        <span className="shrink-0 [&>svg]:w-4 [&>svg]:h-4">{icon}</span>
      </div>
      <p className="text-xl font-bold truncate">{isTime ? formatDuration(value) : value}</p>
    </div>
  );
}

function QueueCard({ job, car, isGrid, onAccept, onPriority, onCancel }: { key?: any; job: WorkOrder; car?: any; isGrid: boolean; onAccept: () => void; onPriority: () => void; onCancel: () => void }) {
  const isPriority = job.status === 'PRIORITY';
  const imageUrl = getCarImageUrl(job.image || car?.image || '');
  if (isGrid) {
    return (
      <div className={cn("glass-card p-4 flex flex-col gap-3 rounded-2xl border-l-4 transition-all", isPriority ? "border-l-yellow-400" : "border-l-blue-400")}>
        <div className="relative">
          <img src={imageUrl} alt={job.carName} className="w-full h-48 rounded-xl object-cover" referrerPolicy="no-referrer" />
          <CarTags car={car} arrivalDate={job.arrivalDate} />
        </div>
        <div className="flex justify-between items-start gap-2">
          <p className="font-bold text-sm uppercase leading-tight">{job.brand} {job.carName} {job.model}{job.plateNo ? ` (${job.plateNo})` : ''}</p>
          <span className={cn("text-xs px-2 py-0.5 rounded-full font-bold shrink-0", isPriority ? "bg-yellow-400/20 text-yellow-400" : "bg-blue-400/20 text-blue-400")}>
            {job.status}
          </span>
        </div>
        <div className="text-xs text-white/50 space-y-1">
          <p>Arrived: {job.arrivalDate ? format(new Date(job.arrivalDate), 'MMM dd, yyyy') : '—'}</p>
          <p>Requested: {job.requestDate && !isNaN(new Date(job.requestDate).getTime()) ? format(new Date(job.requestDate), 'MMM dd, yyyy') : 'N/A'}</p>
          <p className="text-white/70 font-bold">{job.description}</p>
        </div>
        {isPriority && job.priorityReason && (
          <p className="text-xs text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded-lg">{job.priorityReason}</p>
        )}
        <div className="grid grid-cols-3 gap-2 mt-auto pt-2">
          <button onClick={onAccept} className="btn-primary py-2 rounded-lg text-xs">Accept</button>
          <button onClick={onPriority} className={cn("py-2 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center gap-1", isPriority ? "border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10" : "border-white/10 text-white/50 hover:text-white hover:border-white/30")}>
            <AlertCircle size={12} /> Priority
          </button>
          <button onClick={onCancel} className="py-2 rounded-lg text-xs font-bold border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-colors flex items-center justify-center gap-1">
            <XCircle size={12} /> Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("glass-card p-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-l-4", isPriority ? "border-l-yellow-400" : "border-l-blue-400")}>
      <img src={imageUrl} alt={job.carName} className="w-16 h-16 rounded-xl object-cover shrink-0" referrerPolicy="no-referrer" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <p className="font-bold text-sm uppercase truncate">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</p>
          <span className={cn("text-xs px-2 py-0.5 rounded-full font-bold shrink-0", isPriority ? "bg-yellow-400/20 text-yellow-400" : "bg-blue-400/20 text-blue-400")}>{job.status}</span>
        </div>
        <p className="text-xs text-white/50">Arrived: {job.arrivalDate ? format(new Date(job.arrivalDate), 'MMM dd, yyyy') : '—'} • Requested: {format(new Date(job.requestDate), 'MMM dd, yyyy')}</p>
        <p className="text-xs text-white/70 font-bold mt-1 truncate">{job.description}</p>
      </div>
      <div className="flex gap-2 shrink-0 flex-wrap sm:flex-nowrap">
        <button onClick={onAccept} className="btn-primary flex-1 sm:flex-none sm:w-20 py-2 rounded-lg text-xs">Accept</button>
        <button onClick={onPriority} className={cn("flex-1 sm:flex-none sm:w-20 py-2 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center gap-1", isPriority ? "border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10" : "border-white/10 text-white/50 hover:text-white hover:border-white/30")}>
          <AlertCircle size={12} /> Priority
        </button>
        <button onClick={onCancel} className="flex-1 sm:flex-none sm:w-20 py-2 rounded-lg text-xs font-bold border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-colors flex items-center justify-center gap-1">
          <XCircle size={12} /> Cancel
        </button>
      </div>
    </div>
  );
}

function OngoingCard({ job, car, onComplete }: { key?: any; job: WorkOrder; car?: any; onComplete: () => void }) {
  const imageUrl = getCarImageUrl(job.image || car?.image || '');
  return (
    <div className="glass-card p-5 flex flex-col rounded-2xl border-l-4 border-l-brand-red">
      <div className="relative mb-4">
        <img src={imageUrl} alt={job.carName} className="w-full h-60 rounded-xl object-cover" referrerPolicy="no-referrer" />
        <CarTags car={car} arrivalDate={job.arrivalDate} priority={job.priority} />
      </div>
      <div className="flex-1 flex flex-col gap-3">
        <div>
          <p className="font-bold text-sm uppercase">{job.brand} {job.carName} {job.model} {job.plateNo ? `(${job.plateNo})` : ''}</p>
          <p className="text-xs text-white/50 mt-1">{job.description}</p>
        </div>
        <div className="text-xs space-y-1">
          <div className="flex items-center gap-2 text-white/70">
            <User size={12} />
            <span className="font-bold">{job.assignedMechanic}</span>
          </div>
          <div className="flex items-center gap-2 text-white/70">
            <Clock size={12} />
            <span>Started: {job.startTime ? format(new Date(job.startTime), 'hh:mm:ss a') : '—'}</span>
          </div>
          <div className="flex items-center gap-2 text-brand-red font-bold">
            <Timer size={12} />
            <span>{job.duration || '0h 0m 0s'}</span>
          </div>
        </div>
      </div>
      <button onClick={onComplete} className="btn-primary w-full py-2 rounded-xl text-sm flex items-center justify-center gap-2 mt-4">
        <CheckCircle2 size={16} /> Complete Repair
      </button>
    </div>
  );
}

function OngoingMiniCard({ job, car, isGrid, onComplete }: { key?: any; job: WorkOrder; car?: any; isGrid: boolean; onComplete: () => void }) {
  const imageUrl = getCarImageUrl(job.image || car?.image || '');
  if (isGrid) {
    return (
      <div className="glass-card p-3 flex flex-col rounded-xl border border-brand-red/20">
        <div className="relative mb-2">
          <img src={imageUrl} alt={job.carName} className="w-full h-30 object-cover rounded-lg" referrerPolicy="no-referrer" />
        </div>
        <div className="flex flex-col flex-1 gap-1 mb-2">
          <p className="font-bold text-xs uppercase leading-tight">{job.brand} {job.carName} {job.model}{job.plateNo ? ` (${job.plateNo})` : ''}</p>
          <p className="text-[10px] text-brand-red font-bold">{job.duration || '0h 0m 0s'}</p>
        </div>
        <button onClick={onComplete} className="btn-primary w-full py-1.5 rounded-lg text-xs mt-auto">complete</button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/5">
      <img src={imageUrl} alt={job.carName} className="w-10 h-10 rounded-lg object-cover shrink-0" referrerPolicy="no-referrer" />
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm uppercase truncate">{job.brand} {job.carName}</p>
        <p className="text-xs text-white/50">{job.assignedMechanic}</p>
      </div>
      <p className="text-xs text-brand-red font-bold shrink-0">{job.duration || '0h 0m 0s'}</p>
      <button onClick={onComplete} className="btn-primary px-3 py-1.5 rounded-lg text-xs shrink-0">complete</button>
    </div>
  );
}

function CarTags({ car, arrivalDate, priority }: { car?: any; arrivalDate?: string; priority?: boolean }) {
  const hours48 = 48 * 60 * 60 * 1000;
  const isNew = arrivalDate && (Date.now() - new Date(arrivalDate).getTime()) <= hours48;
  return (
    <>
      {car?.term && (
        <span className="absolute top-2 left-2 bg-brand-red text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg z-10">
          {car.term}
        </span>
      )}
      {car?.transmission && (
        <span className="absolute top-2 right-2 bg-blue-600 text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg flex items-center gap-1 z-10">
          <Settings2 size={11} className="!text-white" /> {car.transmission}
        </span>
      )}
      {priority && (
        <span className="absolute bottom-2 right-2 bg-yellow-400 text-black text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg flex items-center gap-1 z-10">
          <AlertCircle size={11} className="!text-black" /> Priority
        </span>
      )}
      {isNew && (
        <span className="absolute bottom-2 left-2 bg-green-500 text-white text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wide shadow-lg flex items-center gap-1 z-10">
          <Star size={11} className="!text-white fill-white" /> New Arrival
        </span>
      )}
    </>
  );
}
function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-white/30 gap-3">
      <Wrench size={40} />
      <p className="text-sm">{message}</p>
    </div>
  );
}

