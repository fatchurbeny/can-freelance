'use client';

import type { ColumnConfig } from './kanban/kanban-config';
import { useState } from 'react';
import ProductionTabNav, { ProductionTab } from './ProductionTabNav';
import ProductionOverview from './ProductionOverview';
import SortableTaskLists from './SortableTaskLists';
import ParameterIssueTable from './ParameterIssueTable';
import EmailNotificationView from './EmailNotificationView';
import CanvaInsightsTab from './canva-insights/CanvaInsightsTab';
import { useRouter, useSearchParams } from 'next/navigation';
import CreateTaskSlideModal from './CreateTaskSlideModal';

interface Props {
  productionUnitId: string;
  kanbanTasks: any[];
  issueTasks: any[];
  selectedMonths?: string[];
  accounts?: any[];
  unresolvedEmailCount?: number;
  onCreateTask?: () => void;
  canCreateTask?: boolean;
  /** false = sembunyikan tab Parameter Issue & Email Notifications. */
  canSeeIssueTabs?: boolean;
  /** Tab Canva Insights: `insights.view` dan platform punya akun dengan Canva brand ID. */
  canSeeInsights?: boolean;
  /** Kolom Kanban production (getBoardColumns). */
  columns: ColumnConfig[];
  /** Production lokal (tanpa Notion). */
  isLocal?: boolean;
}

export default function ProductionView({
  productionUnitId,
  kanbanTasks,
  issueTasks,
  selectedMonths,
  accounts = [],
  unresolvedEmailCount = 0,
  canCreateTask = true,
  canSeeIssueTabs = true,
  canSeeInsights = false,
  columns,
  isLocal = false,
}: Props) {
  // `?task=<id>` (tautan webhook agent) → langsung ke Kanban, SortableTaskLists membuka drawer task
  const deepLinkTask = useSearchParams().has('task');
  const [activeTab, setActiveTab] = useState<ProductionTab>(!canSeeIssueTabs || deepLinkTask ? 'kanban' : 'overview');
  const [createOpen, setCreateOpen] = useState(false);
  const router = useRouter();

  const handleRefresh = () => {
    router.refresh();
  };

  const handleTaskCreated = () => {
    setActiveTab('kanban');
    router.refresh();
  };

  return (
    <div className="w-full rounded-none border border-[#f0f0f0] dark:border-[#272a34] bg-white dark:bg-[#0d0e12] divide-y divide-[#f0f0f0] dark:divide-[#272a34] shadow-none">
      <ProductionTabNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        issueCount={issueTasks.length}
        emailIssueCount={unresolvedEmailCount}
        hiddenTabs={[
          ...(canSeeIssueTabs ? [] : (['parameterIssue', 'emailNotification'] as const)),
          ...(canSeeInsights ? [] : (['insights'] as const)),
        ]}
      />

      {activeTab === 'overview' && (
        <ProductionOverview tasks={kanbanTasks} selectedMonths={selectedMonths} columns={isLocal ? columns : undefined} />
      )}

      {activeTab === 'kanban' && (
        <SortableTaskLists tasks={kanbanTasks} columns={columns} selectedMonths={selectedMonths} onCreateTask={canCreateTask ? () => setCreateOpen(true) : undefined} />
      )}

      {canSeeIssueTabs && activeTab === 'parameterIssue' && (
        <ParameterIssueTable initialTasks={issueTasks} onParametersUpdated={handleRefresh} />
      )}

      {canSeeIssueTabs && activeTab === 'emailNotification' && (
        <EmailNotificationView accounts={accounts} />
      )}

      {canSeeInsights && activeTab === 'insights' && <CanvaInsightsTab productionUnitId={productionUnitId} />}

      <CreateTaskSlideModal productionUnitId={productionUnitId} open={createOpen} onClose={() => setCreateOpen(false)} onCreated={handleTaskCreated} />
    </div>
  );
}
