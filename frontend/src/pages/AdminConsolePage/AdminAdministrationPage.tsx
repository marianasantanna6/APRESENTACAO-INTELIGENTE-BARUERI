import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useMemo, useState } from "react";
import { FiBriefcase, FiPlus, FiSearch, FiTrash2, FiX } from "react-icons/fi";
import {
  AdminAvatar,
  AdminPanel,
  AdminStatusChip,
} from "../../components/AdminConsole";
import { useAdminConsole, useAuth } from "../../context";
import { useModalAccessibility } from "../../hooks";
import { formatDateTime } from "../../lib/formatters";
import type {
  ActivityLogEntry,
  EmployeeDirectoryEntry,
  NewEmployeePayload,
  NewSetorPayload,
  NewTimePayload,
  SetorEntry,
  TimeEntry,
} from "../../types/admin";
import type { AccountStatus } from "../../types/auth";

type LogPeriodFilter = "today" | "7d" | "30d" | "all";

function isPeriodMatch(timestamp: string, period: LogPeriodFilter): boolean {
  if (period === "all") return true;
  const diffMs = Date.now() - new Date(timestamp).getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (period === "today") return diffDays < 1;
  if (period === "7d")    return diffDays <= 7;
  return diffDays <= 30;
}

// ─────────────────────────────────────────────────────────────────────────────

type StatusFilter = "all" | AccountStatus;

type EmployeeFormState = {
  name: string;
  email: string;
  cpf: string;
  password: string;
  setorId: string;
  teamId: string;
};

type DeleteConfirmationFormState = {
  email: string;
  password: string;
};

const initialDeleteConfirmationForm: DeleteConfirmationFormState = {
  email: "",
  password: "",
};

function isInstitutionalEmail(value: string) {
  return value.trim().toLowerCase().endsWith("@barueri.sp.gov.br");
}

const initialEmployeeForm: EmployeeFormState = {
  name: "",
  email: "",
  cpf: "",
  password: "",
  setorId: "",
  teamId: "",
};

function MobileInfoField({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <div className="space-y-1">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[#9aa7b2]">
        {label}
      </p>
      <div className="text-[0.92rem] font-medium text-[#5f6974]">{children}</div>
    </div>
  );
}

function EmployeeMobileCard({
  canManageEmployees,
  isHeadManager,
  employee,
  onRemove,
  onHardDelete,
  teamText,
}: {
  canManageEmployees: boolean;
  isHeadManager: boolean;
  employee: EmployeeDirectoryEntry;
  teamText: string;
  onRemove: (employee: EmployeeDirectoryEntry) => void;
  onHardDelete: (employee: EmployeeDirectoryEntry) => void;
}) {
  return (
    <article className="rounded-[22px] border border-[#e4ebf2] bg-white/88 p-4 shadow-[0_16px_40px_-28px_rgba(20,33,51,0.28)] md:hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AdminAvatar
            name={employee.name}
            sizeClassName="h-10 w-10"
            textClassName="text-[0.82rem]"
            className="shadow-none"
          />
          <div className="min-w-0">
            <p className="truncate text-[1rem] font-semibold text-[#3a4651]">
              {employee.name}
            </p>
            <p className="truncate text-[0.78rem] text-[#8f9aa6]">
              {employee.email}
            </p>
          </div>
        </div>

        {canManageEmployees && employee.status === "active" ? (
          <button
            type="button"
            onClick={() => onRemove(employee)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff3f3] text-[#c45b5b] transition hover:bg-[#ffe9e9]"
            aria-label={`Inativar ${employee.name}`}
            title="Inativar funcionário"
          >
            <FiTrash2 className="h-4.5 w-4.5" />
          </button>
        ) : canManageEmployees && isHeadManager && employee.status === "inactive" ? (
          <button
            type="button"
            onClick={() => onHardDelete(employee)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fef2f2] text-[#991b1b] transition hover:bg-[#fee2e2]"
            aria-label={`Excluir permanentemente ${employee.name}`}
            title="Excluir permanentemente"
          >
            <FiTrash2 className="h-4.5 w-4.5" />
          </button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <MobileInfoField label="Equipe">{teamText}</MobileInfoField>
        <MobileInfoField label="Setor">{employee.department}</MobileInfoField>
        <MobileInfoField label="Estado">
          <AdminStatusChip
            tone={employee.status}
            label={employee.status === "active" ? "Ativo" : "Inativo"}
          />
        </MobileInfoField>
      </div>
    </article>
  );
}

function ActivityLogMobileCard({ entry }: { entry: ActivityLogEntry }) {
  const displayAction = entry.action ?? entry.type;

  return (
    <article className="rounded-[22px] border border-[#e4ebf2] bg-white/88 p-4 shadow-[0_16px_40px_-28px_rgba(20,33,51,0.28)] md:hidden">
      <div className="min-w-0">
        <p className="text-[0.78rem] font-semibold text-[#8f9aa6]">
          {formatDateTime(entry.timestamp)}
        </p>
        <p className="mt-1 text-[0.97rem] font-bold text-[#3a4651] leading-snug">
          {displayAction}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {entry.userName && (
            <p className="text-[0.82rem] text-[#5d6c78]">{entry.userName}</p>
          )}
          {entry.entityName && (
            <p className="text-[0.82rem] text-[#9aa5b0]">Projeto {entry.entityName}</p>
          )}
        </div>
      </div>
    </article>
  );
}

function EmptyMobileState({
  description,
  title,
}: {
  description: string;
  title: string;
}) {
  return (
    <div className="rounded-[22px] border border-dashed border-[#d6dee7] bg-white/80 px-4 py-6 text-center md:hidden">
      <p className="text-[1rem] font-semibold text-[#3a4651]">{title}</p>
      <p className="mt-2 text-[0.88rem] leading-6 text-[#7a8694]">{description}</p>
    </div>
  );
}

export default function AdminAdministrationPage() {
  const {
    activityLog,
    addEmployee,
    addSetor,
    addTime,
    canManageEmployees,
    isHeadManager,
    employees,
    removeEmployee,
    permanentDeleteEmployee,
    removeSetor,
    removeTime,
    setores,
    times,
  } = useAdminConsole();
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [setorFilter, setSetorFilter] = useState<string>("all");
  const [timeFilter, setTimeFilter] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // ── Filtros do Log de Atividades ───────────────────────────────────────────
  const [logPeriod, setLogPeriod] = useState<LogPeriodFilter>("all");
  const [logSearch, setLogSearch] = useState("");
  const [employeePendingRemoval, setEmployeePendingRemoval] =
    useState<EmployeeDirectoryEntry | null>(null);
  // ── Estado: Setores ────────────────────────────────────────────────────────
  const [isSetorModalOpen, setIsSetorModalOpen] = useState(false);
  const [setorForm, setSetorForm] = useState<NewSetorPayload>({ nome: "" });
  const [setorFormError, setSetorFormError] = useState("");
  const [setorPendingRemoval, setSetorPendingRemoval] = useState<SetorEntry | null>(null);

  // ── Estado: Times ──────────────────────────────────────────────────────────
  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [timeForm, setTimeForm] = useState<NewTimePayload>({ nome: "", secretariaId: setores[0]?.id ?? "", levelAcess: 1 });
  const [timeFormError, setTimeFormError] = useState("");
  const [timePendingRemoval, setTimePendingRemoval] = useState<TimeEntry | null>(null);

  // ── Ordenação alfabética ───────────────────────────────────────────────────
  const setoresSorted = useMemo(
    () => [...setores].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [setores],
  );
  const timesSorted = useMemo(
    () => [...times].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [times],
  );

  const [formValues, setFormValues] = useState<EmployeeFormState>(initialEmployeeForm);
  const [formStep, setFormStep] = useState<1 | 2>(1);

  const teamOptions = times.filter((t) => t.secretariaId === formValues.setorId);
  const [formError, setFormError] = useState("");
  const [deleteConfirmationForm, setDeleteConfirmationForm] = useState(
    initialDeleteConfirmationForm,
  );
  const [deleteConfirmationError, setDeleteConfirmationError] = useState("");
  const [employeePendingHardDelete, setEmployeePendingHardDelete] =
    useState<EmployeeDirectoryEntry | null>(null);
  const [hardDeleteEmail, setHardDeleteEmail] = useState("");
  const [hardDeletePassword, setHardDeletePassword] = useState("");
  const [hardDeleteError, setHardDeleteError] = useState("");

  const isSectorManager = !user?.master_admin && !user?.head_manager && (user?.accessLevel === "admin_level_2" || !!user?.sectorManager);
  const isTeamManager = !user?.master_admin && !user?.head_manager && !isSectorManager && user?.accessLevel === "admin_level_1";

  // Times do filtro do gestor de setor: todos os times dos setores que ele gerencia
  // (o login já traz esses ids), mesmo que também seja gestor ou aprovador de algum deles.
  const timesInMySetor = useMemo(() => {
    const ids = new Set(user?.sectorManagerTeamIds ?? []);
    return times
      .filter((t) => ids.has(t.id) || (ids.size === 0 && t.secretariaNome === user?.department))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [times, user]);

  // Uma pessoa pode estar em vários times: o filtro mostra quem está no time escolhido,
  // e não só quem tem esse time como primeiro vínculo.
  const filteredEmployees = useMemo(() =>
    employees.filter((emp) => {
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      // head_manager vê filtro de setor
      if (setorFilter !== "all" && !(emp.departments ?? [emp.department]).includes(setorFilter)) return false;
      // sector_manager vê filtro de time dentro do seu setor
      if (timeFilter !== "all" && !(emp.teams ?? [emp.team]).includes(timeFilter)) return false;
      return true;
    }),
  [employees, statusFilter, setorFilter, timeFilter]);

  // Com um time filtrado, a coluna Equipe mostra esse time; sem filtro, todos os times.
  const teamLabel = (emp: EmployeeDirectoryEntry) =>
    timeFilter !== "all" ? timeFilter : emp.team;

  const filteredActivityLog = useMemo(() => {
    const query = logSearch.trim().toLowerCase();
    return activityLog.filter((entry) => {
      if (!isPeriodMatch(entry.timestamp, logPeriod)) return false;
      if (query) {
        const haystack = [entry.action, entry.type].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [activityLog, logPeriod, logSearch]);
  const scopeDescription = (user?.master_admin || user?.head_manager)
    ? "Você está visualizando funcionários de todos os setores."
    : isSectorManager
    ? "Você está visualizando as pessoas dos setores e times que você gerencia."
    : `Você está visualizando as pessoas dos times que você gerencia: ${
        (user?.teams ?? []).filter((t) => t.areaManager).map((t) => t.name).join(", ") || user?.team || ""
      }.`;

  function resetForm() {
    setFormValues(initialEmployeeForm);
    setFormStep(1);
    setFormError("");
  }

  function closeModal() {
    resetForm();
    setIsModalOpen(false);
  }

  function handleStep1Next() {
    if (
      !formValues.name.trim()
      || !formValues.email.trim()
      || !formValues.cpf.trim()
      || !formValues.password.trim()
    ) {
      setFormError("Preencha todos os campos antes de continuar.");
      return;
    }
    if (!isInstitutionalEmail(formValues.email)) {
      setFormError("Cadastre apenas emails institucionais com o domínio @barueri.sp.gov.br.");
      return;
    }
    if (formValues.password.trim().length < 6) {
      setFormError("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    setFormError("");
    setFormStep(2);
  }

  function resetDeleteConfirmation() {
    setDeleteConfirmationForm(initialDeleteConfirmationForm);
    setDeleteConfirmationError("");
  }

  function closeDeleteConfirmationModal() {
    resetDeleteConfirmation();
    setEmployeePendingRemoval(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!formValues.teamId) {
      setFormError("Selecione o setor e a equipe para concluir o cadastro.");
      return;
    }

    const payload: NewEmployeePayload = {
      name: formValues.name.trim(),
      email: formValues.email.trim().toLowerCase(),
      cpf: formValues.cpf.trim(),
      password: formValues.password,
      teamId: formValues.teamId,
    };
    const result = await addEmployee(payload);

    if ("message" in result) {
      setFormError(result.message);
      return;
    }

    closeModal();
  }

  function handleDeleteConfirmationFieldChange(
    field: keyof DeleteConfirmationFormState,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setDeleteConfirmationForm((current) => ({
      ...current,
      [field]: event.target.value,
    }));
    setDeleteConfirmationError("");
  }

  function handleOpenDeleteConfirmation(employee: EmployeeDirectoryEntry) {
    resetDeleteConfirmation();
    setEmployeePendingRemoval(employee);
  }

  async function handleRemoveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!employeePendingRemoval) return;

    if (!deleteConfirmationForm.email.trim() || !deleteConfirmationForm.password.trim()) {
      setDeleteConfirmationError("Informe o e-mail e senha do head-manager.");
      return;
    }

    const result = await removeEmployee(
      employeePendingRemoval.id,
      deleteConfirmationForm.email,
      deleteConfirmationForm.password,
    );

    if ("message" in result) {
      setDeleteConfirmationError(result.message);
      return;
    }

    closeDeleteConfirmationModal();
  }

  async function handleHardDeleteEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employeePendingHardDelete) return;
    if (!hardDeleteEmail.trim() || !hardDeletePassword.trim()) {
      setHardDeleteError("Informe o e-mail e senha do head-manager.");
      return;
    }
    const result = await permanentDeleteEmployee(employeePendingHardDelete.id, hardDeleteEmail, hardDeletePassword);
    if ("message" in result) {
      setHardDeleteError(result.message);
      return;
    }
    setEmployeePendingHardDelete(null);
    setHardDeleteEmail("");
    setHardDeletePassword("");
    setHardDeleteError("");
  }

  // ── Handlers: Setores ─────────────────────────────────────────────────────
  async function handleSubmitSetor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSetorFormError("");
    const result = await addSetor(setorForm);
    if ("message" in result) { setSetorFormError(result.message); return; }
    setIsSetorModalOpen(false);
    setSetorForm({ nome: "" });
  }

  async function handleConfirmRemoveSetor() {
    if (!setorPendingRemoval) return;
    await removeSetor(setorPendingRemoval.id);
    setSetorPendingRemoval(null);
  }

  // ── Handlers: Times ───────────────────────────────────────────────────────
  async function handleSubmitTime(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTimeFormError("");
    const result = await addTime(timeForm);
    if ("message" in result) { setTimeFormError(result.message); return; }
    setIsTimeModalOpen(false);
    setTimeForm({ nome: "", secretariaId: setores[0]?.id ?? "", levelAcess: 1 });
  }

  async function handleConfirmRemoveTime() {
    if (!timePendingRemoval) return;
    await removeTime(timePendingRemoval.id);
    setTimePendingRemoval(null);
  }

  const createEmployeeModalRef = useModalAccessibility({
    isOpen: isModalOpen,
    onClose: closeModal,
    initialFocusSelector: "[data-modal-initial-focus]",
  });
  const deleteEmployeeModalRef = useModalAccessibility({
    isOpen: employeePendingRemoval !== null,
    onClose: closeDeleteConfirmationModal,
    initialFocusSelector: "[data-modal-initial-focus]",
  });
  const hardDeleteEmployeeModalRef = useModalAccessibility({
    isOpen: employeePendingHardDelete !== null,
    onClose: () => { setEmployeePendingHardDelete(null); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); },
    initialFocusSelector: "[data-hard-delete-focus]",
  });
  const setorModalRef = useModalAccessibility({
    isOpen: isSetorModalOpen,
    onClose: () => { setIsSetorModalOpen(false); setSetorFormError(""); },
    initialFocusSelector: "[data-modal-initial-focus]",
  });
  const deleteSetorModalRef = useModalAccessibility({
    isOpen: setorPendingRemoval !== null,
    onClose: () => setSetorPendingRemoval(null),
    initialFocusSelector: "[data-delete-confirm-focus]",
  });
  const timeModalRef = useModalAccessibility({
    isOpen: isTimeModalOpen,
    onClose: () => { setIsTimeModalOpen(false); setTimeFormError(""); },
    initialFocusSelector: "[data-modal-initial-focus]",
  });
  const deleteTimeModalRef = useModalAccessibility({
    isOpen: timePendingRemoval !== null,
    onClose: () => setTimePendingRemoval(null),
    initialFocusSelector: "[data-delete-confirm-focus]",
  });

  return (
    <section className="space-y-7">
      <div>
        <h1 className="page-title text-[2.2rem] font-extrabold tracking-[-0.05em] text-[#1e1e1e] sm:text-[2.8rem]">
          Administração
        </h1>
      </div>

      <AdminPanel className="space-y-5 px-5 py-5 sm:px-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-[1.6rem] font-bold tracking-[-0.03em] text-[#262626]">
              Funcionários
            </h2>
            <p className="mt-1 text-[0.9rem] font-medium text-[#8f8f8f]">
              {scopeDescription}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {canManageEmployees ? (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-4 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 sm:w-auto"
              >
                <FiPlus className="h-4.5 w-4.5" />
                Novo funcionário
              </button>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
                className="h-11 appearance-none rounded-full bg-[#f1f1f4] px-4 pr-8 text-[0.9rem] font-medium text-[#818181] outline-none"
              >
                <option value="all">Todos</option>
                <option value="active">Ativos</option>
                <option value="inactive">Inativos</option>
              </select>

              {/* head_manager / master_admin: filtro por setor */}
              {(user?.master_admin || user?.head_manager) ? (
                <select
                  value={setorFilter}
                  onChange={(event) => setSetorFilter(event.target.value)}
                  className="h-11 appearance-none rounded-full bg-[#f1f1f4] px-4 pr-8 text-[0.9rem] font-medium text-[#818181] outline-none"
                >
                  <option value="all">Todos os setores</option>
                  {setoresSorted.map((s) => (
                    <option key={s.id} value={s.nome}>{s.nome}</option>
                  ))}
                </select>
              ) : null}

              {/* sector_manager: filtro por time dentro do seu setor */}
              {isSectorManager && timesInMySetor.length > 0 ? (
                <select
                  value={timeFilter}
                  onChange={(event) => setTimeFilter(event.target.value)}
                  className="h-11 appearance-none rounded-full bg-[#f1f1f4] px-4 pr-8 text-[0.9rem] font-medium text-[#818181] outline-none"
                >
                  <option value="all">Todos os times</option>
                  {timesInMySetor.map((t) => (
                    <option key={t.id} value={t.nome}>{t.nome}</option>
                  ))}
                </select>
              ) : null}
            </div>
          </div>
        </div>

        {filteredEmployees.length ? (
          <>
            <div className="space-y-3 md:hidden">
              {filteredEmployees.map((employee) => (
                <EmployeeMobileCard
                  key={employee.id}
                  canManageEmployees={canManageEmployees}
                  isHeadManager={isHeadManager}
                  employee={employee}
                  teamText={teamLabel(employee)}
                  onRemove={handleOpenDeleteConfirmation}
                  onHardDelete={(emp) => { setEmployeePendingHardDelete(emp); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); }}
                />
              ))}
            </div>

            <div className="hidden md:block">
              <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
                <table className="min-w-[760px] w-full border-separate border-spacing-y-4 text-left">
                  <thead>
                    <tr className="text-[0.78rem] font-semibold uppercase tracking-[0.08em] text-[#b1b1b1]">
                      <th className="w-[38%] pb-2 pr-4">Nome</th>
                      <th className="w-[22%] pb-2 px-4">Equipe</th>
                      <th className="w-[20%] pb-2 px-4">Setor</th>
                      <th className="w-[14%] pb-2 px-4">Estado</th>
                      {canManageEmployees ? <th className="pb-1">Ações</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.map((employee) => (
                      <tr key={employee.id} className="text-[0.95rem] font-medium text-[#7a7a7a]">
                        <td className="rounded-l-[18px] bg-white/72 px-0 py-2.5">
                          <div className="flex items-center gap-3.5 px-5">
                            <AdminAvatar
                              name={employee.name}
                              sizeClassName="h-8.5 w-8.5"
                              textClassName="text-[0.78rem]"
                              className="shadow-none"
                            />
                            <div className="min-w-0">
                              <p className="text-[0.96rem] text-[#747474]">{employee.name}</p>
                              <p className="text-[0.76rem] text-[#b1b1b1]">{employee.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="bg-white/72 px-5 py-2.5 text-[0.92rem] text-[#9b9b9b]">
                          {teamLabel(employee)}
                        </td>
                        <td className="bg-white/72 px-5 py-2.5 text-[0.92rem] text-[#9b9b9b]">
                          {employee.department}
                        </td>
                        <td className={`${canManageEmployees ? "" : "rounded-r-[18px]"} bg-white/72 px-5 py-2.5`}>
                          <AdminStatusChip
                            tone={employee.status}
                            label={employee.status === "active" ? "Ativo" : "Inativo"}
                          />
                        </td>
                        {canManageEmployees ? (
                          <td className="rounded-r-[18px] bg-white/72 px-5 py-2.5 text-right">
                            {employee.status === "active" ? (
                              <button
                                type="button"
                                onClick={() => handleOpenDeleteConfirmation(employee)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#fff3f3] text-[#c45b5b] transition hover:bg-[#ffe9e9]"
                                aria-label={`Inativar ${employee.name}`}
                                title="Inativar funcionário"
                              >
                                <FiTrash2 className="h-4.5 w-4.5" />
                              </button>
                            ) : isHeadManager ? (
                              <button
                                type="button"
                                onClick={() => { setEmployeePendingHardDelete(employee); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); }}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#fef2f2] text-[#991b1b] transition hover:bg-[#fee2e2]"
                                aria-label={`Excluir permanentemente ${employee.name}`}
                                title="Excluir permanentemente"
                              >
                                <FiTrash2 className="h-4.5 w-4.5" />
                              </button>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <EmptyMobileState
            title="Nenhum funcionário encontrado"
            description="Ajuste o filtro atual para visualizar os funcionários disponíveis."
          />
        )}
      </AdminPanel>

      {/* ── Painel Setores + Times agrupados ───────────────────────────────── */}
      {canManageEmployees ? (
        <AdminPanel className="space-y-5 px-5 py-5 sm:px-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h2 className="text-[1.6rem] font-bold tracking-[-0.03em] text-[#262626]">
                Setores
              </h2>
              <p className="mt-1 text-[0.9rem] font-medium text-[#8f8f8f]">
                Cada setor agrupa os seus times de trabalho.
              </p>
            </div>
            {user?.master_admin && (
              <button
                type="button"
                onClick={() => { setSetorFormError(""); setIsSetorModalOpen(true); }}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-4 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 self-start"
              >
                <FiPlus className="h-4.5 w-4.5" />
                Novo setor
              </button>
            )}
          </div>

          {setoresSorted.length ? (
            <div className="space-y-4">
              {setoresSorted.map((sec) => {
                const timesDoSetor = timesSorted.filter((t) => t.secretariaId === sec.id);
                return (
                  <div
                    key={sec.id}
                    className="rounded-[20px] border border-[#dde6f0] bg-[#f6f9fc] p-4 sm:p-5"
                  >
                    {/* Cabeçalho do setor */}
                    <div className="flex items-center justify-between gap-3 mb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ddeaf6] text-[#3d83bc]">
                          <FiBriefcase className="h-4 w-4" />
                        </span>
                        <span className="text-[1rem] font-bold text-[#1e3a52] truncate">{sec.nome}</span>
                        <span className="shrink-0 rounded-full bg-[#ddeaf6] px-2.5 py-0.5 text-[0.72rem] font-semibold text-[#3d83bc]">
                          {timesDoSetor.length} {timesDoSetor.length === 1 ? "time" : "times"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {user?.master_admin && (
                          <button
                            type="button"
                            onClick={() => {
                              setTimeFormError("");
                              setTimeForm({ nome: "", secretariaId: sec.id, levelAcess: 1 });
                              setIsTimeModalOpen(true);
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#e8f2fb] px-3 text-[0.78rem] font-semibold text-[#3d83bc] transition hover:bg-[#d4e8f7]"
                          >
                            <FiPlus className="h-3.5 w-3.5" />
                            Novo time
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSetorPendingRemoval(sec)}
                          aria-label={`Remover ${sec.nome}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#fff3f3] text-[#c45b5b] transition hover:bg-[#ffe9e9]"
                        >
                          <FiTrash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Times do setor */}
                    {timesDoSetor.length ? (
                      <div className="space-y-2 pl-0 sm:pl-12">
                        {timesDoSetor.map((time) => (
                          <div
                            key={time.id}
                            className="flex items-center justify-between gap-3 rounded-[14px] border border-[#e4ebf2] bg-white px-4 py-2.5"
                          >
                            <span className="text-[0.92rem] font-semibold text-[#3a4651] truncate">
                              {time.nome}
                            </span>
                            {user?.master_admin && (
                              <button
                                type="button"
                                onClick={() => setTimePendingRemoval(time)}
                                aria-label={`Remover ${time.nome}`}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#fff3f3] text-[#c45b5b] transition hover:bg-[#ffe9e9]"
                              >
                                <FiTrash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="pl-0 sm:pl-12">
                        <p className="rounded-[14px] border border-dashed border-[#d6dee7] bg-white/60 px-4 py-3 text-center text-[0.82rem] text-[#9aa5b0]">
                          Nenhum time neste setor ainda.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyMobileState
              title="Nenhum setor cadastrado"
              description="Clique em Novo setor para começar o registro."
            />
          )}
        </AdminPanel>
      ) : null}

      <AdminPanel className="space-y-5 px-5 py-5 sm:px-7">
        {/* Cabeçalho */}
        <div className="flex flex-col gap-1">
          <h2 className="text-[1.6rem] font-bold tracking-[-0.03em] text-[#262626]">
            Log de Atividades
          </h2>
          <p className="text-[0.88rem] font-medium text-[#8f8f8f]">
            Auditoria completa de todas as ações realizadas na plataforma.
          </p>
        </div>

        {/* Filtros — busca + período */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <FiSearch className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9aa5b0]" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Buscar ação…"
              className="h-10 w-full rounded-full bg-[#f1f1f4] pl-10 pr-4 text-[0.88rem] font-medium text-[#1e1e1e] outline-none placeholder:text-[#ababab]"
            />
          </div>

          <select
            value={logPeriod}
            onChange={(e) => setLogPeriod(e.target.value as LogPeriodFilter)}
            className="h-10 appearance-none rounded-full bg-[#f1f1f4] px-4 pr-8 text-[0.85rem] font-medium text-[#6a7a88] outline-none"
          >
            <option value="today">Hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="all">Todo o período</option>
          </select>
        </div>

        {/* Contagem de resultados */}
        <p className="text-[0.82rem] font-medium text-[#9aa5b0]">
          {filteredActivityLog.length === activityLog.length
            ? `${activityLog.length} registro${activityLog.length !== 1 ? "s" : ""}`
            : `${filteredActivityLog.length} de ${activityLog.length} registro${activityLog.length !== 1 ? "s" : ""}`}
        </p>

        {filteredActivityLog.length ? (
          <>
            {/* Mobile */}
            <div className="space-y-3 md:hidden">
              {filteredActivityLog.map((entry) => (
                <ActivityLogMobileCard key={entry.id} entry={entry} />
              ))}
            </div>

            {/* Desktop */}
            <div className="hidden md:block">
              <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
                <table className="w-full border-separate border-spacing-y-3 text-left">
                  <thead>
                    <tr className="text-[0.75rem] font-semibold uppercase tracking-[0.08em] text-[#b1b1b1]">
                      <th className="w-[16%] pb-2 pr-4">Data / Hora</th>
                      <th className="w-[32%] pb-2 px-4">Ação</th>
                      <th className="w-[28%] pb-2 px-4">Usuário</th>
                      <th className="pb-2 px-4">Projeto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivityLog.map((entry) => {
                      const displayAction = entry.action ?? entry.type;
                      return (
                        <tr key={entry.id} className="text-[0.88rem] font-medium text-[#7a7a7a]">
                          <td className="rounded-l-[18px] bg-white/72 px-5 py-3 text-[0.8rem] text-[#9b9b9b] leading-snug whitespace-nowrap">
                            {formatDateTime(entry.timestamp)}
                          </td>
                          <td className="bg-white/72 px-4 py-3">
                            <p className="font-semibold text-[#353535] leading-snug">{displayAction}</p>
                          </td>
                          <td className="bg-white/72 px-4 py-3 text-[0.85rem] text-[#5d6c78]">
                            {entry.userName || "—"}
                          </td>
                          <td className="rounded-r-[18px] bg-white/72 px-4 py-3 text-[0.82rem] text-[#9b9b9b]">
                            {entry.entityName ?? "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-[22px] border border-dashed border-[#d6dee7] bg-white/80 px-4 py-8 text-center">
            <p className="text-[1rem] font-semibold text-[#3a4651]">
              {logSearch || logPeriod !== "all"
                ? "Nenhum registro encontrado com esses filtros"
                : "Nenhum log disponível"}
            </p>
            <p className="mt-2 text-[0.88rem] leading-6 text-[#7a8694]">
              {logSearch || logPeriod !== "all"
                ? "Ajuste os filtros para visualizar outros registros."
                : "Os registros de atividade aparecerão aqui conforme novas ações forem executadas."}
            </p>
          </div>
        )}
      </AdminPanel>

      {/* ── Modal Confirmação Exclusão Setor ────────────────────────────── */}
      {setorPendingRemoval ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={() => setSetorPendingRemoval(null)}
        >
          <div
            ref={deleteSetorModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="del-sec-title"
            tabIndex={-1}
            className="w-full max-w-[440px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <h3 id="del-sec-title" className="text-[1.5rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]">
                Remover setor?
              </h3>
              <button
                type="button"
                onClick={() => setSetorPendingRemoval(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-5 rounded-[18px] border border-[#f0dcdc] bg-[#fff7f7] px-4 py-3">
              <p className="text-[1rem] font-semibold text-[#5d3a3a]">{setorPendingRemoval.nome}</p>
              <p className="mt-2 text-[0.8rem] text-[#c45b5b]">
                Todos os times vinculados a este setor também serão removidos.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setSetorPendingRemoval(null)}
                className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-delete-confirm-focus
                onClick={handleConfirmRemoveSetor}
                className="h-11 w-full rounded-full bg-[#d86b6b] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(216,107,107,0.24)] transition hover:-translate-y-0.5 hover:bg-[#ca5a5a] sm:w-auto"
              >
                Sim, remover
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── Modal Confirmação Exclusão Time ──────────────────────────────── */}
      {timePendingRemoval ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={() => setTimePendingRemoval(null)}
        >
          <div
            ref={deleteTimeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="del-time-title"
            tabIndex={-1}
            className="w-full max-w-[440px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <h3 id="del-time-title" className="text-[1.5rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]">
                Remover time?
              </h3>
              <button
                type="button"
                onClick={() => setTimePendingRemoval(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-5 rounded-[18px] border border-[#f0dcdc] bg-[#fff7f7] px-4 py-3">
              <p className="text-[1rem] font-semibold text-[#5d3a3a]">{timePendingRemoval.nome}</p>
              <p className="mt-0.5 text-[0.82rem] text-[#b16c6c]">{timePendingRemoval.secretariaNome}</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setTimePendingRemoval(null)}
                className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-delete-confirm-focus
                onClick={handleConfirmRemoveTime}
                className="h-11 w-full rounded-full bg-[#d86b6b] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(216,107,107,0.24)] transition hover:-translate-y-0.5 hover:bg-[#ca5a5a] sm:w-auto"
              >
                Sim, remover
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── Modal Novo Setor ─────────────────────────────────────────────── */}
      {isSetorModalOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={() => { setIsSetorModalOpen(false); setSetorFormError(""); }}
        >
          <div
            ref={setorModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="setor-dialog-title"
            tabIndex={-1}
            className="w-full max-w-[480px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <h3 id="setor-dialog-title" className="text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]">
                Novo setor
              </h3>
              <button
                type="button"
                onClick={() => { setIsSetorModalOpen(false); setSetorFormError(""); }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleSubmitSetor}>
              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                Nome do setor
                <input
                  type="text"
                  value={setorForm.nome}
                  onChange={(e) => setSetorForm((c) => ({ ...c, nome: e.target.value }))}
                  data-modal-initial-focus
                  placeholder="Ex.: Secretaria de Educação"
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>
              {setorFormError ? (
                <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">{setorFormError}</p>
              ) : null}
              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => { setIsSetorModalOpen(false); setSetorFormError(""); }}
                  className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-11 w-full rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 sm:w-auto"
                >
                  Salvar setor
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ── Modal Novo Time ───────────────────────────────────────────────── */}
      {isTimeModalOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={() => { setIsTimeModalOpen(false); setTimeFormError(""); }}
        >
          <div
            ref={timeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="time-dialog-title"
            tabIndex={-1}
            className="w-full max-w-[480px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <h3 id="time-dialog-title" className="text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]">
                Novo time
              </h3>
              <button
                type="button"
                onClick={() => { setIsTimeModalOpen(false); setTimeFormError(""); }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleSubmitTime}>
              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                Nome do time
                <input
                  type="text"
                  value={timeForm.nome}
                  onChange={(e) => setTimeForm((c) => ({ ...c, nome: e.target.value }))}
                  data-modal-initial-focus
                  placeholder="Ex.: Planejamento Estratégico"
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>
              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                Setor responsável
                <select
                  value={timeForm.secretariaId}
                  onChange={(e) => setTimeForm((c) => ({ ...c, secretariaId: e.target.value }))}
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                >
                  {setores.map((sec) => (
                    <option key={sec.id} value={sec.id}>{sec.nome}</option>
                  ))}
                </select>
              </label>
              {timeFormError ? (
                <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">{timeFormError}</p>
              ) : null}
              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => { setIsTimeModalOpen(false); setTimeFormError(""); }}
                  className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-11 w-full rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 sm:w-auto"
                >
                  Salvar time
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {isModalOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={closeModal}
        >
          <div
            ref={createEmployeeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-employee-dialog-title"
            tabIndex={-1}
            data-modal-surface="dialog"
            className="w-full max-w-[540px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Cabeçalho + indicador de etapa */}
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3
                  id="create-employee-dialog-title"
                  className="text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]"
                >
                  {formStep === 1 ? "Cadastrar funcionário" : "Vincular à equipe"}
                </h3>
                <p className="mt-1 text-[0.82rem] font-medium text-[#9aa7b2]">
                  Etapa {formStep} de 2
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            {/* Indicador visual de progresso */}
            <div className="mb-6 flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1675b8] text-[0.78rem] font-bold text-white">
                {formStep === 1 ? "1" : "✓"}
              </div>
              <div className={`h-1 flex-1 rounded-full transition-all ${formStep === 2 ? "bg-[#1675b8]" : "bg-[#e5e7eb]"}`} />
              <div className={`flex h-7 w-7 items-center justify-center rounded-full text-[0.78rem] font-bold transition-all ${formStep === 2 ? "bg-[#1675b8] text-white" : "bg-[#e5e7eb] text-[#9ca3af]"}`}>
                2
              </div>
            </div>

            {/* ── Etapa 1: dados pessoais ── */}
            {formStep === 1 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    Nome
                    <input
                      type="text"
                      value={formValues.name}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, name: event.target.value }))
                      }
                      data-modal-initial-focus
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                    />
                  </label>

                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    E-mail
                    <input
                      type="email"
                      value={formValues.email}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, email: event.target.value }))
                      }
                      placeholder="nome@barueri.sp.gov.br"
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                    />
                    <span className="text-[0.76rem] font-medium text-[#9aa7b2]">
                      Apenas @barueri.sp.gov.br
                    </span>
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    CPF
                    <input
                      type="text"
                      value={formValues.cpf}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, cpf: event.target.value }))
                      }
                      placeholder="000.000.000-00"
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                    />
                  </label>

                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    Senha provisória
                    <input
                      type="password"
                      value={formValues.password}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, password: event.target.value }))
                      }
                      placeholder="Mínimo 6 caracteres"
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                    />
                  </label>
                </div>

                {formError && (
                  <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">
                    {formError}
                  </p>
                )}

                <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleStep1Next}
                    className="h-11 w-full rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 sm:w-auto"
                  >
                    Próximo →
                  </button>
                </div>
              </div>
            )}

            {/* ── Etapa 2: setor e equipe ── */}
            {formStep === 2 && (
              <form className="space-y-4" onSubmit={handleSubmit}>
                {/* Resumo do funcionário criado */}
                <div className="rounded-[14px] bg-[#f0f7ff] px-4 py-3">
                  <p className="text-[0.78rem] font-bold uppercase tracking-wide text-[#4f84c4]">Funcionário</p>
                  <p className="mt-0.5 text-[0.95rem] font-semibold text-[#1f1f1f]">{formValues.name}</p>
                  <p className="text-[0.82rem] text-[#6b7280]">{formValues.email}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    Setor
                    <select
                      value={formValues.setorId}
                      onChange={(event) =>
                        setFormValues((current) => ({
                          ...current,
                          setorId: event.target.value,
                          teamId: "",
                        }))
                      }
                      data-modal-initial-focus
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                    >
                      <option value="">Selecione o setor</option>
                      {setoresSorted.map((s) => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                    Equipe
                    <select
                      value={formValues.teamId}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, teamId: event.target.value }))
                      }
                      disabled={!formValues.setorId}
                      className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4] disabled:opacity-50"
                    >
                      <option value="">Selecione a equipe</option>
                      {teamOptions.map((t) => (
                        <option key={t.id} value={t.id}>{t.nome}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {formError && (
                  <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">
                    {formError}
                  </p>
                )}

                <p className="rounded-[14px] bg-[#fffbeb] px-4 py-2.5 text-[0.78rem] font-medium text-[#92400e]">
                  Cancelar agora removerá o funcionário recém-criado do sistema.
                </p>

                <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="h-11 w-full rounded-full bg-[linear-gradient(90deg,#7fb4db_0%,#6ea7d4_100%)] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(103,156,203,0.24)] transition hover:-translate-y-0.5 sm:w-auto"
                  >
                    Confirmar cadastro
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}

      {employeePendingRemoval ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-[#142133]/40 px-4 py-4 backdrop-blur-[3px] sm:items-center sm:py-6"
          onClick={closeDeleteConfirmationModal}
        >
          <div
            ref={deleteEmployeeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-employee-dialog-title"
            aria-describedby="delete-employee-dialog-description"
            tabIndex={-1}
            data-modal-surface="dialog"
            className="w-full max-w-[540px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3
                  id="delete-employee-dialog-title"
                  className="text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]"
                >
                  Inativar funcionário
                </h3>
                <p
                  id="delete-employee-dialog-description"
                  className="mt-1 text-[0.92rem] font-medium text-[#8a8a8a]"
                >
                  Confirme com as credenciais do head-manager para prosseguir.
                </p>
              </div>

              <button
                type="button"
                onClick={closeDeleteConfirmationModal}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar confirmação de exclusão"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-5 rounded-[20px] border border-[#f0dcdc] bg-[#fff7f7] px-4 py-4">
              <div className="flex items-center gap-3">
                <AdminAvatar
                  name={employeePendingRemoval.name}
                  sizeClassName="h-11 w-11"
                  textClassName="text-[0.9rem]"
                  className="shadow-none"
                />
                <div>
                  <p className="text-[1rem] font-semibold text-[#5d3a3a]">
                    {employeePendingRemoval.name}
                  </p>
                  <p className="text-[0.82rem] font-medium text-[#b16c6c]">
                    {employeePendingRemoval.email}
                  </p>
                </div>
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleRemoveEmployee}>
              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                E-mail do head-manager
                <input
                  type="email"
                  value={deleteConfirmationForm.email}
                  onChange={(event) =>
                    handleDeleteConfirmationFieldChange("email", event)
                  }
                  data-modal-initial-focus
                  placeholder="headmanager@barueri.sp.gov.br"
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>

              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                Senha do head-manager
                <input
                  type="password"
                  value={deleteConfirmationForm.password}
                  onChange={(event) =>
                    handleDeleteConfirmationFieldChange("password", event)
                  }
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>

              {deleteConfirmationError ? (
                <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">
                  {deleteConfirmationError}
                </p>
              ) : null}

              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeDeleteConfirmationModal}
                  className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-11 w-full rounded-full bg-[#d86b6b] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(216,107,107,0.24)] transition hover:-translate-y-0.5 hover:bg-[#ca5a5a] sm:w-auto"
                >
                  Inativar funcionário
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Excluir permanentemente (head_manager) */}
      {employeePendingHardDelete !== null ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => { setEmployeePendingHardDelete(null); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); }}
        >
          <div
            ref={hardDeleteEmployeeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hard-delete-dialog-title"
            tabIndex={-1}
            data-modal-surface="dialog"
            className="w-full max-w-[540px] rounded-[26px] bg-white p-6 shadow-[0_24px_80px_rgba(20,33,51,0.24)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3
                  id="hard-delete-dialog-title"
                  className="text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#1f1f1f]"
                >
                  Excluir permanentemente
                </h3>
                <p className="mt-1 text-[0.92rem] font-medium text-[#8a8a8a]">
                  Esta ação é irreversível. Confirme com as credenciais do head-manager.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setEmployeePendingHardDelete(null); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f4f7] text-[#7a7a7a] transition hover:bg-[#e6ecf3]"
                aria-label="Fechar"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-5 rounded-[20px] border border-[#f0dcdc] bg-[#fff7f7] px-4 py-4">
              <div className="flex items-center gap-3">
                <AdminAvatar
                  name={employeePendingHardDelete.name}
                  sizeClassName="h-11 w-11"
                  textClassName="text-[0.9rem]"
                  className="shadow-none"
                />
                <div>
                  <p className="text-[1rem] font-semibold text-[#5d3a3a]">
                    {employeePendingHardDelete.name}
                  </p>
                  <p className="text-[0.82rem] font-medium text-[#b16c6c]">
                    {employeePendingHardDelete.email}
                  </p>
                </div>
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleHardDeleteEmployee}>
              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                E-mail do head-manager
                <input
                  type="email"
                  value={hardDeleteEmail}
                  onChange={(e) => { setHardDeleteEmail(e.target.value); setHardDeleteError(""); }}
                  data-hard-delete-focus
                  placeholder="headmanager@barueri.sp.gov.br"
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>

              <label className="flex flex-col gap-2 text-[0.86rem] font-semibold text-[#656565]">
                Senha do head-manager
                <input
                  type="password"
                  value={hardDeletePassword}
                  onChange={(e) => { setHardDeletePassword(e.target.value); setHardDeleteError(""); }}
                  placeholder="Senha"
                  className="h-12 rounded-[16px] border border-[#dde2e8] bg-[#f9fbfc] px-4 text-[0.95rem] font-medium text-[#1f1f1f] outline-none focus:border-[#72a8d4]"
                />
              </label>

              {hardDeleteError ? (
                <p className="rounded-[16px] bg-[#fff5f5] px-4 py-3 text-[0.9rem] font-medium text-[#be3232]">
                  {hardDeleteError}
                </p>
              ) : null}

              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => { setEmployeePendingHardDelete(null); setHardDeleteEmail(""); setHardDeletePassword(""); setHardDeleteError(""); }}
                  className="h-11 w-full rounded-full border border-[#d7dde4] px-5 text-[0.92rem] font-semibold text-[#6a6a6a] transition hover:bg-[#f5f7f9] sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-11 w-full rounded-full bg-[#991b1b] px-5 text-[0.92rem] font-semibold text-white shadow-[0_10px_24px_rgba(153,27,27,0.24)] transition hover:-translate-y-0.5 hover:bg-[#7f1d1d] sm:w-auto"
                >
                  Excluir permanentemente
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
