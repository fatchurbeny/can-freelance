import Link from 'next/link';
import prisma from '@/lib/prisma';
import { getLatestSyncStatus } from '@/app/actions/sync';
import { getPlatformRates, getBundleOrdersForPeriod, getBundleClosingQueue, getProductionTotalsForMonth } from '@/lib/queries';
import TopBar from '@/components/TopBar';
import { 
  Gavel, 
  Archive, 
  ChevronDown, 
  Printer,
  FileText,
  Files,
  Package,
  Layers,
  Users,
  Trophy,
  ArrowUpRight,
  ArrowDownRight,
  LayoutGrid,
  CheckSquare
} from 'lucide-react';
import React from 'react';
import MonthFilter from './MonthFilter';
import PayrollStatusToggle from '@/components/PayrollStatusToggle';
import { getPayrollStatusMap } from '@/app/actions/payroll-status';
import ApprovalPayrollTable from '@/components/ApprovalPayrollTable';
import { formatDateStringToTaskMonth } from '@/lib/period-utils';
import { requireAccess } from '@/lib/access';
import OwnBillingView from '@/components/billing/OwnBillingView';
import BundleOrdersSection from '@/components/billing/BundleOrdersSection';
import BundleStats from '@/components/billing/BundleStats';
import BundlePayoutGroup from '@/components/billing/BundlePayoutGroup';
import BundleClosingQueue from '@/components/billing/BundleClosingQueue';
import ProductionBreakdown, { type ProductionCompareRow } from '@/components/billing/ProductionBreakdown';

function formatCurrency(amount: number) {
  return `IDR ${amount.toLocaleString('id-ID')}`;
}

function getInitials(name: string) {
  return name.substring(0, 2).toUpperCase();
}

function getBrandColor(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes('antler')) return 'text-[#fae48c]';
  if (normalized.includes('zahra')) return 'text-[#3ecf8e]';
  if (normalized.includes('chital')) return 'text-[#ec4899]';
  if (normalized.includes('ui creative') || normalized.includes('uicreative')) return 'text-[#6646b1]';
  if (normalized.includes('teman siswa') || normalized.includes('temansiswa')) return 'text-white';
  if (normalized.includes('improstd')) return 'text-[#f0a848]';
  return 'text-pink-500 dark:text-[#ec4899]';
}

const INDONESIAN_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function getPreviousMonth(monthStr: string): string | null {
  const parts = monthStr.split('-');
  if (parts.length !== 2) return null;
  const [month, yearStr] = parts;
  const monthIdx = INDONESIAN_MONTHS.findIndex(m => m.toLowerCase() === month.toLowerCase());
  if (monthIdx === -1) return null;
  
  let prevMonthIdx = monthIdx - 1;
  let year = parseInt(yearStr, 10);
  
  if (prevMonthIdx < 0) {
    prevMonthIdx = 11;
    year -= 1;
  }
  
  return `${INDONESIAN_MONTHS[prevMonthIdx]}-${year}`;
}

function getMonthValue(monthStr: string): number {
  const parts = monthStr.split('-');
  if (parts.length !== 2) return 0;
  const monthIdx = INDONESIAN_MONTHS.findIndex(m => m.toLowerCase() === parts[0].toLowerCase());
  const year = parseInt(parts[1], 10);
  return year * 100 + (monthIdx >= 0 ? monthIdx : 0);
}

function StatIndicator({ current, prev }: { current: number, prev: number }) {
  if (current === prev || prev === 0) {
    return (
      <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-500/20 border border-gray-300 dark:border-gray-500 text-gray-600 dark:text-gray-400 px-2 py-1 rounded-full text-[10px] font-medium">
        <span>-</span>
      </div>
    );
  }
  
  const percentage = Math.abs(Math.round(((current - prev) / prev) * 100));
  
  if (current > prev) {
    return (
      <div className="flex items-center gap-1 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500 text-green-600 dark:text-green-500 px-2 py-1 rounded-full text-[10px] font-medium">
        <ArrowUpRight className="w-3 h-3" />
        <span>{percentage}%</span>
      </div>
    );
  }
  
  return (
    <div className="flex items-center gap-1 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500 text-red-600 dark:text-red-500 px-2 py-1 rounded-full text-[10px] font-medium">
      <ArrowDownRight className="w-3 h-3" />
      <span>{percentage}%</span>
    </div>
  );
}

export default async function BillingStatementPage(props: {
  searchParams: Promise<{ paymentMonth?: string; tab?: string; view?: string; compare?: string }>;
}) {
  const searchParams = await props.searchParams;
  const access = await requireAccess(['billing.view', 'billing.view.own']);
  const latestSyncLog = await getLatestSyncStatus();
  const platformRates = await getPlatformRates();

  const tasksWithMonths = await prisma.task.findMany({
    where: { payrollMonth: { not: null } },
    select: { payrollMonth: true },
    distinct: ['payrollMonth'],
  });
  
  const availableMonths = tasksWithMonths
    .map(t => formatDateStringToTaskMonth(t.payrollMonth) || t.payrollMonth!)
    .sort((a, b) => getMonthValue(b) - getMonthValue(a));
  
  const selectedMonth = formatDateStringToTaskMonth(searchParams.paymentMonth) || searchParams.paymentMonth || availableMonths[0] || 'Unknown';
  if (!access.allows('billing.view')) {
    return <OwnBillingView designerId={access.user?.designerId ?? null} selectedMonth={selectedMonth} availableMonths={availableMonths} />;
  }
  const activeTab = searchParams.tab || 'summary';
  const view: 'kontrak' | 'bundle' = searchParams.view === 'bundle' ? 'bundle' : 'kontrak';

  const bundleCurrent = await getBundleOrdersForPeriod(selectedMonth);
  const bundleQueue = await getBundleClosingQueue();
  // Designer AI (isAgent) tidak dibayar → tidak ikut Billing Statement
  const designersData = await prisma.designer.findMany({
    where: { isAgent: false },
    include: {
      tasks: {
        where: {
          payrollMonth: selectedMonth,
          bundleOrderId: null,
          designStatus: { countsAsApproved: true }
        },
        include: {
          doctype: true,
          taskAccounts: {
            include: { account: true }
          }
        }
      }
    }
  });

  let totalMonthlyPayout = 0;
  let unpricedTasks = 0;
  let totalTasks = 0;
  let totalTemplates = 0;
  let totalPages = 0;
  
  const uniqueDoctypes = new Set<string>();
  // Akumulasi payout per ProductionUnit (Fase 7)
  const productionTotals = new Map<string, { tasks: number; templates: number; pages: number; payout: number }>();

  const designers = designersData.map(d => {
    let designerPayroll = 0;
    const designerTasksCount = d.tasks.length;
    let designerTemplates = 0;
    let designerPages = 0;

    const processedTasks = d.tasks.map(t => {
      const qty = Number(t.qtySubmit || 0);
      const pages = Number(t.pages || 0);
      const poolRate = Number(t.doctype?.poolRate || 0);
      const price = platformRates.priceFor(t.doctype, t.payrollMonth);
      const payment = d.status === 'Resign' || t.bundleOrderId || !price.priced ? 0 : qty * pages * poolRate * price.rate;
      if (!price.priced) unpricedTasks += 1;
      
      designerPayroll += payment;
      const bucket = productionTotals.get(t.productionUnitId) ?? { tasks: 0, templates: 0, pages: 0, payout: 0 };
      bucket.tasks += 1;
      bucket.templates += qty;
      bucket.pages += qty * pages;
      bucket.payout += payment;
      productionTotals.set(t.productionUnitId, bucket);
      designerTemplates += qty;
      designerPages += qty * pages;
      if (t.doctypeId) uniqueDoctypes.add(t.doctypeId);

      return {
        ...t,
        qty,
        pages,
        poolRate,
        rate: price.rate,
        unpriced: !price.priced,
        payment,
        accountName: t.taskAccounts.length > 0 ? t.taskAccounts[0].account.displayName : 'Unknown'
      };
    });

    const satuanPayroll = designerPayroll;
    designerPayroll += bundleCurrent.payoutByDesigner.get(d.id) ?? 0;
    totalMonthlyPayout += designerPayroll;
    totalTasks += designerTasksCount;
    totalTemplates += designerTemplates;
    totalPages += designerPages;

    return {
      ...d,
      tasks: processedTasks,
      totalTasks: designerTasksCount,
      totalTemplates: designerTemplates,
      totalPages: designerPages,
      totalPayroll: designerPayroll,
      satuanPayroll,
    };
  }).sort((a, b) => b.totalPayroll - a.totalPayroll);

  const bundleOptions = (await prisma.bundle.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, price: true } }))
    .map((b) => ({ id: b.id, name: b.name, price: Number(b.price) }));
  const designerOptions = (await prisma.designer.findMany({ where: { status: { not: 'Resign' } }, orderBy: { displayName: 'asc' }, select: { id: true, displayName: true, isAgency: true } }));

  const productionUnits = await prisma.productionUnit.findMany({
    include: { platform: true },
    orderBy: { createdAt: 'asc' },
  });
  const designLeader = designers.length > 0 && designers[0].totalPayroll > 0 ? designers[0].displayName : 'None';

  const previousMonth = selectedMonth !== 'Unknown' ? getPreviousMonth(selectedMonth) : null;
  const bundlePrev = previousMonth ? await getBundleOrdersForPeriod(previousMonth) : null;
  const prevDesignersData = previousMonth ? await prisma.designer.findMany({
    where: { isAgent: false },
    include: {
      tasks: {
        where: {
          payrollMonth: previousMonth,
          bundleOrderId: null,
          designStatus: { countsAsApproved: true }
        },
        include: { doctype: true }
      }
    }
  }) : [];
  
  let prevTotalMonthlyPayout = 0;
  let prevTotalTasks = 0;
  let prevTotalTemplates = 0;
  let prevTotalPages = 0;
  const prevUniqueDoctypes = new Set<string>();
  
  const prevDesigners = prevDesignersData.map(d => {
    let designerPayroll = 0;

    d.tasks.forEach(t => {
      const qty = Number(t.qtySubmit || 0);
      const pages = Number(t.pages || 0);
      const poolRate = Number(t.doctype?.poolRate || 0);
      const price = platformRates.priceFor(t.doctype, t.payrollMonth);
      const payment = d.status === 'Resign' || t.bundleOrderId || !price.priced ? 0 : qty * pages * poolRate * price.rate;
      
      designerPayroll += payment;
      prevTotalTemplates += qty;
      prevTotalPages += qty * pages;
      if (t.doctypeId) prevUniqueDoctypes.add(t.doctypeId);
    });

    designerPayroll += bundlePrev?.payoutByDesigner.get(d.id) ?? 0;
    prevTotalMonthlyPayout += designerPayroll;
    prevTotalTasks += d.tasks.length;

    return { displayName: d.displayName, totalPayroll: designerPayroll };
  }).sort((a, b) => b.totalPayroll - a.totalPayroll);
  
  const prevDesignLeader = prevDesigners.length > 0 && prevDesigners[0].totalPayroll > 0 ? prevDesigners[0].displayName : 'None';

  const upcomingTasksData = JSON.parse(JSON.stringify(
    await prisma.task.findMany({
      where: {
        payrollMonth: null,
        bundleOrderId: null,
        designStatus: {
          countsAsApproved: true,
        }
      },
      include: {
        doctype: true,
        designer: true,
        taskAccounts: {
          include: { account: true }
        }
      }
    })
  )) as Array<any>;

  // Perbandingan per production: bulan terpilih vs bulan pembanding (default bulan lalu) + antrian bulan depan
  const compareMonth = formatDateStringToTaskMonth(searchParams.compare) || searchParams.compare || previousMonth || '';
  const compareTotals = compareMonth ? await getProductionTotalsForMonth(compareMonth, platformRates) : new Map();
  const queueByUnit = new Map<string, { tasks: number; payout: number }>();
  upcomingTasksData.forEach((t) => {
    const qty = Number(t.qtySubmit || 0);
    const pages = Number(t.pages || 0);
    const price = platformRates.priceFor(t.doctype, null);
    const payment = t.bundleOrderId || !price.priced ? 0 : qty * pages * Number(t.doctype?.poolRate || 0) * price.rate;
    const bucket = queueByUnit.get(t.productionUnitId) ?? { tasks: 0, payout: 0 };
    bucket.tasks += 1;
    bucket.payout += payment;
    queueByUnit.set(t.productionUnitId, bucket);
  });
  const emptyTotals = { tasks: 0, templates: 0, pages: 0, payout: 0 };
  const productionCompareRows: ProductionCompareRow[] = productionUnits.map((u) => ({
    unitId: u.id,
    name: u.name,
    platformName: u.platform.name,
    cur: productionTotals.get(u.id) ?? emptyTotals,
    cmp: compareTotals.get(u.id) ?? emptyTotals,
    queue: queueByUnit.get(u.id) ?? { tasks: 0, payout: 0 },
  }));
  const nextOfSelected = (() => {
    const [m, y] = selectedMonth.split('-');
    const idx = INDONESIAN_MONTHS.findIndex((x) => x.toLowerCase() === (m || '').toLowerCase());
    if (idx < 0) return '';
    return `${INDONESIAN_MONTHS[(idx + 1) % 12]}-${idx === 11 ? Number(y) + 1 : y}`;
  })();

  const payrollStatusMap = selectedMonth !== 'Unknown'
    ? await getPayrollStatusMap(designers.map((designer) => designer.id), selectedMonth)
    : new Map<string, boolean>();

  const activeAssignedDesigners = designers.filter((designer) => designer.status === 'Active' && designer.totalTasks > 0);
  const activeAssignedDesignerIds = new Set(activeAssignedDesigners.map((designer) => designer.id));
  const paidDesignerCount = Array.from(payrollStatusMap.entries()).filter(([designerId, isPaid]) => isPaid && activeAssignedDesignerIds.has(designerId)).length;
  const unpaidDesignerCount = activeAssignedDesigners.length - paidDesignerCount;
  let upcomingPayout = 0;
  let upcomingTemplates = 0;
  let upcomingPages = 0;
  const upcomingDoctypes = new Set<string>();
  const upcomingDesigners = new Set<string>();

  upcomingTasksData.forEach(t => {
    const qty = Number(t.qtySubmit || 0);
    const pages = Number(t.pages || 0);
    const poolRate = Number(t.doctype?.poolRate || 0);
    const payment = t.bundleOrderId ? 0 : qty * pages * poolRate * platformRates.priceFor(t.doctype, null).rate;
    
    upcomingPayout += payment;
    upcomingTemplates += qty;
    upcomingPages += qty * pages;
    if (t.doctype?.id) upcomingDoctypes.add(t.doctype.id);
    if (t.designer?.id) upcomingDesigners.add(t.designer.id);
  });

  const now = new Date();
  const currentMonthStr = `${INDONESIAN_MONTHS[now.getMonth()]}-${now.getFullYear()}`;
  const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextMonthStr = `${INDONESIAN_MONTHS[nextMonthDate.getMonth()]}-${nextMonthDate.getFullYear()}`;
  const approvalMonthOptions = Array.from(new Set([...availableMonths, currentMonthStr, nextMonthStr]));

  return (
    <div className="min-h-screen bg-white dark:bg-[#0d0e12] text-[#262626] dark:text-[#f4f4f5] transition-colors">
      <TopBar badgeLabel="BILLING" />
      <div className="flex min-h-[calc(100vh-56px)] flex-col md:flex-row">

        <main className="flex min-h-0 min-w-0 flex-1 md:ml-56 flex-col p-3 sm:p-6 md:p-8 bg-grid-pattern">

          {/* Single Continuous Outer Container */}
          <div className="w-full rounded-none border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#0d0e12] divide-y divide-[#f0f0f0] dark:divide-[#272a34] shadow-none">
            
            {/* Block 0: Sticky Navigation Tabs (Proportional Spacing) */}
            <div className="sticky top-[56px] z-30 flex items-stretch overflow-x-auto border-b border-[#f0f0f0] dark:border-[#272a34] bg-[#f8f9fa] dark:bg-[#0d0e12] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              <div className="flex items-stretch divide-x divide-[#f0f0f0] dark:divide-[#272a34] border-r border-[#f0f0f0] dark:border-[#272a34]">
                <Link
                  href={`?paymentMonth=${selectedMonth}&tab=summary`}
                  className={`relative flex items-center justify-center gap-2 px-5 sm:px-6 py-3.5 text-sm font-sans transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    activeTab === 'summary'
                      ? 'bg-white dark:bg-[#16181d] text-gray-900 dark:text-white font-bold'
                      : 'bg-[#f8f9fa] dark:bg-[#0d0e12] text-gray-600 dark:text-gray-400 font-medium hover:bg-[#f0f1f3] dark:hover:bg-[#16181d]/50 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  <LayoutGrid className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'summary' ? 'text-[#ff5e1f]' : 'text-gray-400 dark:text-gray-500'}`} />
                  <span>Summary</span>
                  {activeTab === 'summary' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ff5e1f]" />
                  )}
                </Link>
                <Link
                  href={`?paymentMonth=${selectedMonth}&tab=approval-payroll`}
                  className={`relative flex items-center justify-center gap-2 px-5 sm:px-6 py-3.5 text-sm font-sans transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    activeTab === 'approval-payroll'
                      ? 'bg-white dark:bg-[#16181d] text-gray-900 dark:text-white font-bold'
                      : 'bg-[#f8f9fa] dark:bg-[#0d0e12] text-gray-600 dark:text-gray-400 font-medium hover:bg-[#f0f1f3] dark:hover:bg-[#16181d]/50 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  <CheckSquare className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'approval-payroll' ? 'text-[#ff5e1f]' : 'text-gray-400 dark:text-gray-500'}`} />
                  <span>Closing</span>
                  {upcomingTasksData.length + bundleQueue.length > 0 && (
                    <span className={`rounded px-2 py-0.5 text-[10px] font-sans font-bold ${
                      activeTab === 'approval-payroll'
                        ? 'bg-[#ff5e1f]/10 text-[#ff5e1f]'
                        : 'bg-gray-200/60 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                    }`}>
                      {upcomingTasksData.length + bundleQueue.length}
                    </span>
                  )}
                  {activeTab === 'approval-payroll' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ff5e1f]" />
                  )}
                </Link>
                <Link
                  href={`?paymentMonth=${selectedMonth}&tab=order-bundle`}
                  className={`relative flex items-center justify-center gap-2 px-5 sm:px-6 py-3.5 text-sm font-sans transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    activeTab === 'order-bundle'
                      ? 'bg-white dark:bg-[#16181d] text-gray-900 dark:text-white font-bold'
                      : 'bg-[#f8f9fa] dark:bg-[#0d0e12] text-gray-600 dark:text-gray-400 font-medium hover:bg-[#f0f1f3] dark:hover:bg-[#16181d]/50 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  <Package className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'order-bundle' ? 'text-[#ff5e1f]' : 'text-gray-400 dark:text-gray-500'}`} />
                  <span>Order Bundle</span>
                  {bundleCurrent.rows.length > 0 && (
                    <span className={`rounded px-2 py-0.5 text-[10px] font-sans font-bold ${activeTab === 'order-bundle' ? 'bg-[#ff5e1f]/10 text-[#ff5e1f]' : 'bg-gray-200/60 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>{bundleCurrent.rows.length}</span>
                  )}
                  {activeTab === 'order-bundle' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ff5e1f]" />
                  )}
                </Link>
              </div>
            </div>

            {activeTab === 'summary' ? (
              <>
                {/* Block 1: Contract Rules Banner Header (Full-Height Symmetrical Table Style) */}
                <div className="flex flex-col md:flex-row items-stretch justify-between bg-gray-50/50 dark:bg-[#0d0e12]">
                  {/* Left Title Cell */}
                  <div className="flex items-center gap-3 p-4 sm:p-5 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#ff5e1f]/10 text-[#ff5e1f] border border-[#ff5e1f]/20 flex items-center justify-center shrink-0">
                      <Gavel className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-bold text-sm text-gray-900 dark:text-white capitalize truncate">
                        Ketentuan & Aturan Kontrak Freelance
                      </h2>
                      <p className="text-xs text-gray-400 dark:text-gray-500 font-sans mt-0.5 truncate">
                        Kontrak dimulai sejak 26 Januari 2026
                      </p>
                    </div>
                  </div>

                  {/* Right Full-Height Table Cells */}
                  <div className="grid grid-cols-2 lg:w-1/2 items-stretch divide-x divide-[#f0f0f0] dark:divide-[#272a34] border-t md:border-t-0 md:border-l border-[#f0f0f0] dark:border-[#272a34] shrink-0 font-sans text-xs">
                    <div className="flex items-center gap-2.5 px-3.5 sm:px-6 py-3 sm:py-4 bg-white dark:bg-[#0d0e12] text-gray-700 dark:text-gray-300 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#ff5e1f] shrink-0 self-start sm:self-center mt-1 sm:mt-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                          Kalender:
                        </span>
                        <strong className="text-xs sm:text-xs font-bold text-gray-900 dark:text-white truncate">
                          25 Hari Kerja/Bulan
                        </strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 px-3.5 sm:px-6 py-3 sm:py-4 bg-white dark:bg-[#0d0e12] text-gray-700 dark:text-gray-300 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#ff5e1f] shrink-0 self-start sm:self-center mt-1 sm:mt-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                          Tarif Dasar:
                        </span>
                        <strong className="text-xs sm:text-xs font-bold text-gray-900 dark:text-white truncate">
                          {platformRates.label}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Segmen: Freelance Kontrak vs Order Bundle + total gabungan */}
                <div className="grid grid-cols-1 lg:grid-cols-4 items-stretch bg-white dark:bg-[#0d0e12] border-b border-[#f0f0f0] dark:border-[#272a34] font-sans">
                  <div className="contents">
                    {([['kontrak', 'Freelance Kontrak', formatCurrency(designers.reduce((n, d) => n + d.satuanPayroll, 0))], ['bundle', 'Order Bundle', formatCurrency(bundleCurrent.payoutTotal)]] as const).map(([key, label, amount]) => (
                      <Link key={key} href={`?paymentMonth=${selectedMonth}&tab=summary&view=${key}`} className={`flex flex-col justify-center px-6 py-3 transition-colors border-b lg:border-b-0 lg:border-r border-[#f0f0f0] dark:border-[#272a34] ${view === key ? 'bg-[#16181d] text-white' : 'bg-gray-50/50 dark:bg-[#16181d]/40 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-[#16181d]'}`}>
                        <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
                        <span className={`text-sm font-bold ${view === key ? 'text-white' : 'text-gray-900 dark:text-white'}`}>{amount}</span>
                        {key === 'bundle' && bundleCurrent.pendingTotal > 0 && (
                          <span className="text-[11px] font-medium text-amber-500">+ {formatCurrency(bundleCurrent.pendingTotal)} menunggu task approved</span>
                        )}
                      </Link>
                    ))}
                  </div>
                  <div className="hidden lg:block" />
                  <div className="flex items-center justify-between gap-3 px-6 py-3 lg:border-l border-[#f0f0f0] dark:border-[#272a34]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Total payout bulan ini</span>
                    <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(totalMonthlyPayout)}</span>
                  </div>
                </div>

                {view === 'kontrak' && (<>
                {/* Block 2: Continuous KPI Grid (Refrensi Image 3) */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 divide-[#f0f0f0] dark:divide-[#272a34] bg-white dark:bg-[#0d0e12]">
                  
                  {/* Card 1: Total Unpaid This Month */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 md:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center w-full">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Total Unpaid This Month
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-[#ff5e1f]/10 text-[#ff5e1f] flex items-center justify-center">
                        <FileText className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center">
                        <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">
                          {formatCurrency(totalMonthlyPayout)}
                        </span>
                        <StatIndicator current={totalMonthlyPayout} prev={prevTotalMonthlyPayout} />
                      </div>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">
                        Bulan Lalu : {formatCurrency(prevTotalMonthlyPayout)}
                      </p>
                    </div>
                  </div>

                  {/* Card 2: Approved, No Payroll Month */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 lg:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center w-full">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Approved, No Payroll Month
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-[#ff5e1f]/10 text-[#ff5e1f] flex items-center justify-center">
                        <FileText className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">
                        {formatCurrency(upcomingPayout)}
                      </span>
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] font-sans text-gray-400 dark:text-gray-500 whitespace-nowrap overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                        <span>{upcomingTasksData.length} Task</span>
                        <span>•</span>
                        <span>{upcomingTemplates} Template</span>
                        <span>•</span>
                        <span>{upcomingPages} Pages</span>
                        <span>•</span>
                        <span>{upcomingDoctypes.size} Doctype</span>
                        <span>•</span>
                        <span>{upcomingDesigners.size} Designer</span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Design Leader */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 md:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Design Leader
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                        <Trophy className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <span className="text-2xl font-bold font-sans text-amber-500">{designLeader}</span>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">Bulan lalu : {prevDesignLeader}</p>
                    </div>
                  </div>

                  {/* Card 4: Total Tasks */}
                  <div className="p-5 flex flex-col justify-between h-[130px] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Total Tasks
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                        <Layers className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center">
                        <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">{totalTasks}</span>
                        <StatIndicator current={totalTasks} prev={prevTotalTasks} />
                      </div>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">Bulan lalu : {prevTotalTasks}</p>
                    </div>
                  </div>

                </div>

                {/* Second KPI Grid Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 divide-[#f0f0f0] dark:divide-[#272a34] bg-white dark:bg-[#0d0e12]">
                  
                  {/* Card 5: Total Template */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 md:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Total Template
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-orange-500/10 text-orange-500 flex items-center justify-center">
                        <Package className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center">
                        <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">{totalTemplates}</span>
                        <StatIndicator current={totalTemplates} prev={prevTotalTemplates} />
                      </div>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">Bulan lalu : {prevTotalTemplates}</p>
                    </div>
                  </div>

                  {/* Card 6: Total Pages */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 lg:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Total Pages
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center">
                        <Files className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center">
                        <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">{totalPages}</span>
                        <StatIndicator current={totalPages} prev={prevTotalPages} />
                      </div>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">Bulan lalu : {prevTotalPages}</p>
                    </div>
                  </div>

                  {/* Card 7: Total Doctype */}
                  <div className="p-5 flex flex-col justify-between h-[130px] border-b md:border-b-0 md:border-r border-[#f0f0f0] dark:border-[#272a34] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Total Doctype
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-pink-500/10 text-pink-500 flex items-center justify-center">
                        <FileText className="w-4 h-4" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between items-center">
                        <span className="text-2xl font-bold font-sans text-gray-900 dark:text-white">{uniqueDoctypes.size}</span>
                        <StatIndicator current={uniqueDoctypes.size} prev={prevUniqueDoctypes.size} />
                      </div>
                      <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500 mt-1">Bulan lalu : {prevUniqueDoctypes.size}</p>
                    </div>
                  </div>

                  {/* Card 8: Designer Status */}
                  <div className="p-5 flex flex-col justify-between h-[130px] hover:bg-gray-50/50 dark:hover:bg-[#16181d]/50 transition-colors">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-sans font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Designer Status
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                        <Users className="w-4 h-4" />
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-3 flex-1 min-h-0">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-sans font-bold text-xs mb-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          Paid
                        </div>
                        <div className="text-2xl font-bold font-sans text-gray-900 dark:text-white leading-none">
                          {paidDesignerCount}
                        </div>
                      </div>

                      <div className="shrink-0 self-stretch flex items-center px-1 text-gray-300 dark:text-gray-700 font-semibold select-none">
                        |
                      </div>

                      <div className="flex-1 min-w-0 text-right">
                        <div className="flex items-center justify-end gap-1.5 text-rose-600 dark:text-rose-400 font-sans font-bold text-xs mb-1">
                          <span className="w-2 h-2 rounded-full bg-rose-500" />
                          Unpaid
                        </div>
                        <div className="text-2xl font-bold font-sans text-gray-900 dark:text-white leading-none">
                          {unpaidDesignerCount}
                        </div>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Block 2b: Per Production (Fase 7) */}
                <ProductionBreakdown
                  rows={productionCompareRows}
                  curLabel={selectedMonth}
                  cmpLabel={compareMonth || '-'}
                  nextLabel={nextOfSelected}
                  availableMonths={availableMonths}
                />

                </>)}
                {/* Block 2c: Statistik Order Bundle */}
                {view === 'bundle' && <BundleStats rows={bundleCurrent.rows} prevTotalPrice={(bundlePrev?.rows ?? []).reduce((n, r) => n + r.price, 0)} />}

                {/* Block 3: Payout Breakdown Section */}
                <div className="flex flex-col bg-white dark:bg-[#0d0e12] rounded-none">
                  {/* Toolbar Header (Full-Height Symmetrical Table Style) */}
                  <div className="flex flex-col lg:flex-row items-stretch justify-between bg-white dark:bg-[#0d0e12] border-b border-[#f0f0f0] dark:border-[#272a34] min-h-[52px] relative z-30 overflow-visible">
                    {/* Left 25% Cell (PAYOUT BREAKDOWN + MonthFilter Aligned Right to Card 1 / Card 5 Above) */}
                    <div className="flex items-stretch justify-between w-full lg:w-1/4 shrink-0 font-sans text-xs font-bold uppercase tracking-wider text-gray-900 dark:text-white border-b lg:border-b-0 lg:border-r border-[#f0f0f0] dark:border-[#272a34] relative overflow-visible">
                      {/* Left Title Text */}
                      <div className="flex items-center px-4 py-3.5 whitespace-nowrap min-w-0">
                        <span className="truncate">Payout Breakdown</span>
                      </div>

                      {/* Right MonthFilter Dropdown (Align Right at 25% Vertical Line) */}
                      <div className="flex items-stretch border-l border-[#f0f0f0] dark:border-[#272a34] shrink-0 relative overflow-visible">
                        <MonthFilter availableMonths={availableMonths} selectedMonth={selectedMonth} />
                      </div>
                    </div>

                    {/* Right Download Action Cell (Full-Height Flat Table Style) */}
                    <div className="flex items-stretch border-t lg:border-t-0 shrink-0 font-sans text-xs">
                      <a
                        href={`/api/billing/download-all?month=${selectedMonth}`}
                        className="w-full lg:w-auto flex items-center justify-center lg:justify-start gap-2 px-5 py-3.5 bg-[#ff5e1f] hover:bg-[#ff7038] text-white font-sans text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap rounded-none"
                      >
                        <Archive className="w-4 h-4 stroke-[2.5]" />
                        <span>Download all Statement</span>
                      </a>
                    </div>
                  </div>

                  {/* Designer Payout Accordions */}
                  <div className="divide-y divide-[#f0f0f0] dark:divide-[#272a34] bg-white dark:bg-[#0d0e12] rounded-none">
                    {view === 'kontrak' && (<>
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[#fff7f2] dark:bg-[#ff5e1f]/5 font-sans text-xs font-bold text-gray-900 dark:text-white">
                      <span>Satuan · Production Board <span className="font-medium text-gray-500">· {designers.filter(d => d.totalTasks > 0).length} designer · {totalTasks} task</span></span>
                      <span className="flex items-center gap-3">{unpricedTasks > 0 && <span className="px-2 py-0.5 text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400">{unpricedTasks} task belum ada harga</span>}<span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(designers.reduce((n, d) => n + d.satuanPayroll, 0))}</span></span>
                    </div>
                    {designers.filter(d => d.totalTasks > 0).map((designer) => (
                      <details key={designer.id} className={`group bg-white dark:bg-[#0d0e12] marker:content-[''] ${designer.status !== 'Active' ? 'opacity-60 grayscale-[50%]' : ''}`}>
                        <summary className="flex flex-col lg:flex-row items-start lg:items-center justify-between p-4 cursor-pointer hover:bg-gray-50/60 dark:hover:bg-[#16181d]/60 transition-colors list-none gap-4">
                          
                          <div className="flex items-center gap-3 w-[220px] shrink-0">
                            <div className="w-9 h-9 rounded-full border border-[#f0f0f0] dark:border-[#272a34] flex items-center justify-center font-sans font-bold text-gray-900 dark:text-white bg-gray-50 dark:bg-[#16181d] text-xs">
                              {getInitials(designer.displayName)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className={`font-bold text-xs font-sans ${designer.status === 'Resign' ? 'text-gray-400 line-through' : 'text-gray-900 dark:text-white'}`}>
                                  {designer.displayName}
                                </h3>
                                {designer.status !== 'Active' && (
                                  <span className={`px-1.5 py-0.5 text-[9px] font-sans font-bold tracking-wider rounded uppercase ${
                                    designer.status === 'Resign' ? 'text-rose-500 bg-rose-500/10' : 'text-amber-500 bg-amber-500/10'
                                  }`}>
                                    {designer.status}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-sans text-gray-400 dark:text-gray-500">Designer</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap lg:flex-nowrap items-center gap-4 lg:gap-8 flex-1 w-full justify-between lg:justify-start">
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-sans text-gray-400 dark:text-gray-500 uppercase">Task</span>
                              <span className="font-sans font-bold text-indigo-600 dark:text-indigo-400 text-xs">{designer.totalTasks}</span>
                            </div>
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-sans text-gray-400 dark:text-gray-500 uppercase">Templates</span>
                              <span className="font-sans font-bold text-amber-600 dark:text-amber-500 text-xs">{designer.totalTemplates}</span>
                            </div>
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-sans text-gray-400 dark:text-gray-500 uppercase">QTY Pages</span>
                              <span className="font-sans font-bold text-blue-600 dark:text-blue-400 text-xs">{designer.totalPages}</span>
                            </div>
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-sans text-gray-400 dark:text-gray-500 uppercase">Total Payroll</span>
                              <span className="font-sans font-bold text-emerald-600 dark:text-[#ff5e1f] text-xs">{formatCurrency(designer.satuanPayroll)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 w-full lg:w-auto justify-end">
                            <PayrollStatusToggle
                              designerId={designer.id}
                              payrollMonth={selectedMonth}
                              isPaid={payrollStatusMap.get(designer.id) ?? false}
                            />
                            <Link 
                              href={`/billing-statement/print?designerId=${designer.id}&paymentMonth=${selectedMonth}`}
                              target="_blank"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#16181d] px-3 py-1 text-xs font-sans font-medium text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700 hover:text-[#ff5e1f] dark:hover:text-[#ff5e1f] transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </Link>
                            <ChevronDown className="w-4 h-4 text-gray-400 dark:text-gray-500 transition-transform group-open:rotate-180" />
                          </div>
                        </summary>

                        <div className="p-4 border-t border-[#f0f0f0] dark:border-[#272a34] bg-gray-50/50 dark:bg-[#0d0e12]">
                          <h4 className="text-xs font-sans font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-3">
                            Itemized Task Calculations
                          </h4>
                          
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse font-sans text-xs min-w-[800px]">
                              <thead>
                                <tr className="border-b border-[#f0f0f0] dark:border-[#272a34] text-[11px] font-sans font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                                  <th className="pb-2 px-2 font-semibold">TASK TITLE</th>
                                  <th className="pb-2 px-2 font-semibold">DOCTYPE</th>
                                  <th className="pb-2 px-2 font-semibold">CANVA ACCOUNT</th>
                                  <th className="pb-2 px-2 text-center font-semibold">QTY SUBMIT</th>
                                  <th className="pb-2 px-2 text-center font-semibold">PAGES</th>
                                  <th className="pb-2 px-2 text-center font-semibold">POLL SCORE</th>
                                  <th className="pb-2 px-2 text-right font-semibold">RATE/POLL</th>
                                  <th className="pb-2 px-2 text-right font-semibold">TOTAL PAYMENT</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#f0f0f0] dark:divide-[#272a34]">
                                {designer.tasks.map((task) => (
                                  <tr key={task.id} className="hover:bg-gray-100/50 dark:hover:bg-[#16181d]/50 transition-colors">
                                    <td className="py-2.5 px-2 text-gray-900 dark:text-white font-bold truncate max-w-[200px]" title={task.name || 'Untitled'}>
                                      {task.name || 'Untitled'}
                                    </td>
                                    <td className="py-2.5 px-2 text-gray-600 dark:text-gray-400">
                                      {task.doctype?.displayName || '-'}
                                    </td>
                                    <td className={`py-2.5 px-2 font-bold ${getBrandColor(task.accountName)}`}>
                                      {task.accountName}
                                    </td>
                                    <td className="py-2.5 px-2 text-center text-gray-900 dark:text-white font-bold">
                                      {task.qty}
                                    </td>
                                    <td className="py-2.5 px-2 text-center text-gray-600 dark:text-gray-400">
                                      {task.pages}
                                    </td>
                                    <td className="py-2.5 px-2 text-center text-indigo-600 dark:text-indigo-400 font-bold">
                                      {task.poolRate}
                                    </td>
                                    <td className="py-2.5 px-2 text-right text-gray-600 dark:text-gray-400">
                                      {task.unpriced ? '-' : formatCurrency(task.rate)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right text-emerald-600 dark:text-[#ff5e1f] font-bold">
                                      {task.unpriced ? <span className="text-amber-600 dark:text-amber-400 text-[11px]">Belum ada harga</span> : formatCurrency(task.payment)}
                                    </td>
                                  </tr>
                                ))}
                                {designer.tasks.length === 0 && (
                                  <tr>
                                    <td colSpan={8} className="py-4 text-center text-gray-400 dark:text-gray-500 text-xs">
                                      No approved tasks for this period.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </details>
                    ))}

                    {designers.filter(d => d.totalTasks > 0).length === 0 && (
                      <div className="p-8 text-center text-xs font-sans text-gray-400 dark:text-gray-500">
                        No payroll data available for {selectedMonth}.
                      </div>
                    )}

                    </>)}

                    {view === 'bundle' && <BundlePayoutGroup rows={bundleCurrent.rows.filter((r) => r.inPayout)} pending={bundleCurrent.pendingTotal} tabHref={`?paymentMonth=${selectedMonth}&tab=order-bundle`} />}
                  </div>
                </div>
              </>
            ) : activeTab === 'order-bundle' ? (
              <BundleOrdersSection
                rows={bundleCurrent.rows}
                periodLabel={selectedMonth}
                bundles={bundleOptions}
                designers={designerOptions}
                months={availableMonths}
              />
            ) : (
              <>
                <BundleClosingQueue rows={bundleQueue} defaultMonth={selectedMonth} />
                <ApprovalPayrollTable tasks={upcomingTasksData as any} allMonthOptions={approvalMonthOptions} />
              </>
            )}
          </div>
        </main>
    </div>
  </div>
  );
}
