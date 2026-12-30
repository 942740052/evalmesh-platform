import type { UserAccount, UserRole } from '@evalmesh/shared';

export function hasRole(user: UserAccount | null | undefined, ...allowed: UserRole[]): boolean {
  if (!user) return false;
  return allowed.includes(user.role);
}

export const canManageProjects = (u?: UserAccount | null) => hasRole(u, 'admin');
export const canManageDatasets = (u?: UserAccount | null) => hasRole(u, 'admin', 'qa', 'data_eng');
export const canManageMetrics = (u?: UserAccount | null) => hasRole(u, 'admin', 'qa');
export const canExecuteRuns = (u?: UserAccount | null) => hasRole(u, 'admin', 'engineer', 'qa');
export const canDeleteRuns = (u?: UserAccount | null) => hasRole(u, 'admin', 'qa');
export const canManageDataMesh = (u?: UserAccount | null) => hasRole(u, 'admin', 'data_eng');
export const canManageGovernance = (u?: UserAccount | null) => hasRole(u, 'admin', 'qa');
export const canManageUsers = (u?: UserAccount | null) => hasRole(u, 'admin');
export const canReadAudit = (u?: UserAccount | null) => hasRole(u, 'admin');

export const ROLE_SUMMARY: Record<UserRole, string> = {
  admin: '拥有全平台最高管理权限（项目 / 数据集 / 指标门禁 / 评测 / 数据中台 / 巡检 / 账号与审计）',
  engineer: '可发起/重跑/取消评测、查看报告、做多版本回归对比与沉淀线上 Bad Case；项目、门禁与账号配置受只读保护',
  qa: '可维护评测集、配置指标算子与质量门禁、执行评测与管理定时巡检/告警；项目注册、数据通道与成员管理受只读保护',
  data_eng: '可管理数据中台上下游通道、同步评测集与重推 Outbox；项目、门禁、评测执行与成员管理受只读保护',
};
