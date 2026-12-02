export type UserAccessLevel = "employee" | "admin_level_1" | "admin_level_2";

export type AccountStatus = "active" | "inactive";

/** Usuário autenticado, montado a partir da resposta de POST /login. */
export type UserAccount = {
  id: string;
  name: string;
  cpf: string;
  email: string;
  username: string;
  accessLevel: UserAccessLevel;
  /** Cargo explícito no novo modelo RBAC. Quando presente, tem prioridade sobre accessLevel. */
  role?: string;
  department: string;
  team: string;
  status: AccountStatus;
  avatarDataUrl?: string | null;
  master_admin?: boolean;
  head_manager?: boolean;
  approver?: boolean;
  areaManager?: boolean;
  sectorManager?: boolean;
  /** Times dos setores que a pessoa gerencia (nesses times ela tem papel de gerente). */
  sectorManagerTeamIds?: string[];
  teams?: Array<{ id: string; name: string; sectorId: string; sectorName: string; areaManager: boolean; approver: boolean }>;
};

export type AuthSessionUser = UserAccount;
